import React, { useState, useEffect, useRef } from 'react';
import { api } from '../../services/api';
import { socketService } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import { 
  Bike, 
  MapPin, 
  Clock, 
  CheckCircle2, 
  Navigation, 
  Truck, 
  Phone, 
  AlertCircle, 
  Sparkles, 
  Camera,
  Play,
  RotateCcw,
  Radio
} from 'lucide-react';
import LeafletMap from '../LeafletMap';

export default function VolunteerDashboard({ initialTab = 'overview', onTrackDelivery }) {
  const { user, userLocation } = useAuth();
  const [data, setData] = useState({ stats: {}, assignments: [] });
  const [availableTasks, setAvailableTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isAvailable, setIsAvailable] = useState(true);

  // Active Mission State
  const [activeAssignment, setActiveAssignment] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [statusNotes, setStatusNotes] = useState('');
  const [proofFile, setProofFile] = useState(null);

  // Simulation & Periodic Tracking State
  const [simulating, setSimulating] = useState(false);
  const [simProgress, setSimProgress] = useState(0);
  const [autoTrackingActive, setAutoTrackingActive] = useState(true);
  const [lastGpsPingTime, setLastGpsPingTime] = useState(null);
  const [gpsTrackingError, setGpsTrackingError] = useState('');

  const loadVolunteerData = async () => {
    try {
      setLoading(true);
      const [dash, tasks] = await Promise.all([
        api.getVolunteerDashboard(),
        api.getAvailableVolunteerTasks()
      ]);

      setData(dash);
      setAvailableTasks(tasks);
      setIsAvailable(dash.stats?.isAvailable ?? true);

      // Set first active or assigned mission as current
      const inProgress = dash.assignments?.find(
        (a) => a.status !== 'DELIVERED' && a.status !== 'CANCELLED'
      );
      if (inProgress) {
        setActiveAssignment(inProgress);
      } else if (dash.assignments?.length > 0) {
        setActiveAssignment(dash.assignments[0]);
      }
    } catch (err) {
      console.error('Failed to load volunteer data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVolunteerData();

    // Real-time synchronization for volunteer assignments and tasks
    const unsubReqCreated = socketService.subscribe('request:created', () => {
      loadVolunteerData();
    });
    const unsubAssignCreated = socketService.subscribe('assignment:created', () => {
      loadVolunteerData();
    });
    const unsubAssignStatus = socketService.subscribe('assignment:status_change', () => {
      loadVolunteerData();
    });
    const unsubDonUpdated = socketService.subscribe('donation:updated', () => {
      loadVolunteerData();
    });
    const unsubDeliv = socketService.subscribe('delivery:completed', () => {
      loadVolunteerData();
    });

    return () => {
      unsubReqCreated();
      unsubAssignCreated();
      unsubAssignStatus();
      unsubDonUpdated();
      unsubDeliv();
    };
  }, []);

  // Broadcast verified device coordinates every 6 seconds during an active mission.
  useEffect(() => {
    if (!activeAssignment || !autoTrackingActive) return;
    const isMissionActive = ['ACCEPTED', 'EN_ROUTE_PICKUP', 'PICKED_UP', 'EN_ROUTE_DELIVERY'].includes(activeAssignment.status);
    if (!isMissionActive) return;

    let active = true;
    const reportPosition = async (position) => {
      try {
        await api.updateVolunteerLocation(
          activeAssignment.id,
          position.coords.latitude,
          position.coords.longitude
        );
        if (active) {
          setLastGpsPingTime(new Date().toLocaleTimeString());
          setGpsTrackingError('');
        }
      } catch (err) {
        console.error('Failed to broadcast volunteer GPS location:', err);
        if (active) setGpsTrackingError(`GPS update failed: ${err.message}`);
      }
    };
    const handleLocationError = (err) => {
      const message = `Unable to read live GPS location: ${err.message}`;
      console.warn(message, err);
      if (active) setGpsTrackingError(message);
    };
    const captureAndReport = () => {
      if (!navigator.geolocation) {
        setGpsTrackingError('This browser does not support live GPS tracking.');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        reportPosition,
        handleLocationError,
        { timeout: 8000, enableHighAccuracy: true, maximumAge: 3000 }
      );
    };

    captureAndReport();
    const intervalId = setInterval(captureAndReport, 6000);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [activeAssignment?.id, activeAssignment?.status, autoTrackingActive]);

  const handleToggleAvailability = async () => {
    try {
      const res = await api.toggleVolunteerAvailability();
      setIsAvailable(res.is_available);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAcceptAssignment = async (assignmentId) => {
    try {
      await api.acceptAssignment(assignmentId);
      loadVolunteerData();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleUpdateStatus = async (newStatus) => {
    if (!activeAssignment) return;
    setStatusUpdating(true);

    try {
      const formData = new FormData();
      formData.append('status', newStatus);
      formData.append('notes', statusNotes || `Status updated to ${newStatus}`);
      if (proofFile) {
        formData.append('proof_photo', proofFile);
      }
      if (userLocation?.lat != null && userLocation?.lng != null) {
        formData.append('current_lat', userLocation.lat);
        formData.append('current_lng', userLocation.lng);
      }

      await api.updateAssignmentStatus(activeAssignment.id, formData);
      setStatusNotes('');
      setProofFile(null);
      loadVolunteerData();
    } catch (err) {
      alert('Error updating status: ' + err.message);
    } finally {
      setStatusUpdating(false);
    }
  };

  // Run a live GPS movement simulation
  const handleSimulateGPSMove = async () => {
    if (!activeAssignment) return;
    setSimulating(true);

    const nextProgress = simProgress >= 100 ? 25 : simProgress + 25;
    setSimProgress(nextProgress);

    try {
      await api.simulateTrackingStep(activeAssignment.id, nextProgress);
      loadVolunteerData();
    } catch (err) {
      console.error(err);
    } finally {
      setSimulating(false);
    }
  };

  const { stats = {}, assignments = [] } = data;

  // Active mission route coordinates for Leaflet
  const liveLatitude = activeAssignment?.live_lat ?? userLocation?.lat;
  const liveLongitude = activeAssignment?.live_lng ?? userLocation?.lng;
  const hasLiveCoordinates = liveLatitude != null && liveLongitude != null;
  const activeRoute = activeAssignment
    ? [
        [activeAssignment.pickup_lat, activeAssignment.pickup_lng],
        ...(hasLiveCoordinates ? [[liveLatitude, liveLongitude]] : []),
        [activeAssignment.receiver_lat, activeAssignment.receiver_lng]
      ]
    : null;

  const activeMarkers = activeAssignment
    ? [
        {
          lat: activeAssignment.pickup_lat,
          lng: activeAssignment.pickup_lng,
          type: 'donor',
          title: `Pickup: ${activeAssignment.donor_name}`,
          popup: `<b>Pickup: ${activeAssignment.donor_name}</b><br/>${activeAssignment.pickup_address}`
        },
        {
          lat: activeAssignment.receiver_lat,
          lng: activeAssignment.receiver_lng,
          type: 'receiver',
          title: `Deliver to: ${activeAssignment.receiver_name}`,
          popup: `<b>Dropoff: ${activeAssignment.receiver_name}</b><br/>${activeAssignment.receiver_address}`
        },
        ...(hasLiveCoordinates ? [{
          lat: liveLatitude,
          lng: liveLongitude,
          type: 'volunteer',
          title: 'You (Volunteer Rider)',
          popup: `<b>Your Live GPS Position</b><br/>Vehicle: ${user?.profile?.vehicle_type || 'Bike'}`
        }] : [])
      ]
    : [];

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      
      {/* Top Banner & Availability Toggle */}
      <div className="bg-gradient-to-r from-amber-700 to-orange-800 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-wider font-extrabold text-amber-200">
              Volunteer Rider Dashboard
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isAvailable ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/30' : 'bg-slate-700 text-slate-300'}`}>
              {isAvailable ? '🟢 Online & Ready for Missions' : '⚪ Offline'}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">
            {user?.full_name}
          </h1>
          <p className="text-xs sm:text-sm text-amber-100 mt-1 max-w-xl">
            Vehicle: <strong>{user?.profile?.vehicle_type || 'Bike'}</strong> • Service Radius: <strong>{user?.profile?.service_radius_km || 15} km</strong>. Turn surplus food into warm meals for children.
          </p>
        </div>

        <button
          onClick={handleToggleAvailability}
          className={`px-4 py-2.5 rounded-2xl font-bold text-xs shadow-md transition ${
            isAvailable ? 'bg-white text-amber-900 hover:bg-amber-50' : 'bg-emerald-600 text-white hover:bg-emerald-700'
          }`}
        >
          {isAvailable ? 'Go Offline' : 'Go Online for Tasks'}
        </button>
      </div>

      {/* 4 Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <span className="text-xs font-bold text-slate-400 uppercase block">Available Tasks</span>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{availableTasks.length}</p>
          <span className="text-[11px] text-brand-600 font-semibold">Nearby food pickups</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <span className="text-xs font-bold text-slate-400 uppercase block">Active Missions</span>
          <p className="text-2xl font-extrabold text-amber-600 mt-1">{stats.pendingTasks || 0}</p>
          <span className="text-[11px] text-slate-400">Assigned / In transit</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <span className="text-xs font-bold text-slate-400 uppercase block">Completed Deliveries</span>
          <p className="text-2xl font-extrabold text-emerald-600 mt-1">{stats.completedDeliveries || 0}</p>
          <span className="text-[11px] text-slate-400">Successfully delivered</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <span className="text-xs font-bold text-slate-400 uppercase block">Volunteer Rating</span>
          <p className="text-2xl font-extrabold text-purple-600 mt-1">⭐ {user?.profile?.rating || '5.0'}</p>
          <span className="text-[11px] text-slate-400">Community Trust Score</span>
        </div>
      </div>

      {/* ACTIVE MISSION CARD WITH WORKFLOW BUTTONS (Section 6 & 18 Step 8-13) */}
      {activeAssignment ? (
        <div className="bg-white rounded-3xl border-2 border-brand-500/50 shadow-xl overflow-hidden">
          
          {/* Mission Header */}
          <div className="p-5 bg-gradient-to-r from-slate-900 to-slate-800 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-brand-500/30 text-brand-300 border border-brand-400/30">
                  Active Rescue Task
                </span>
                <span className="font-mono text-xs text-slate-400">{activeAssignment.assignment_code}</span>
              </div>
              <h3 className="font-extrabold text-lg text-white mt-1">
                {activeAssignment.requested_quantity} {activeAssignment.unit} of {activeAssignment.food_name}
              </h3>
            </div>

            <div className="flex items-center gap-2">
              <span className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase ${
                activeAssignment.status === 'DELIVERED' ? 'bg-blue-500/20 text-blue-300' :
                activeAssignment.status === 'PICKED_UP' ? 'bg-emerald-500/20 text-emerald-300 animate-pulse' :
                'bg-amber-500/20 text-amber-300'
              }`}>
                Current Status: {activeAssignment.status}
              </span>
            </div>
          </div>

          <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Left: Workflow Progression Steps */}
            <div className="space-y-4">
              
              {/* Pickup & Destination Details */}
              <div className="space-y-3 p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-brand-700 uppercase block">1. Pickup Location (Donor)</span>
                  <p className="font-bold text-slate-900 text-sm mt-0.5">{activeAssignment.donor_name}</p>
                  <p className="text-slate-600 mt-0.5">{activeAssignment.pickup_address}</p>
                  <p className="text-slate-500 mt-0.5">Contact: <strong>{activeAssignment.donor_phone}</strong></p>
                </div>

                <div className="pt-2 border-t border-slate-200">
                  <span className="text-[10px] font-bold text-blue-700 uppercase block">2. Delivery Location (Receiver)</span>
                  <p className="font-bold text-slate-900 text-sm mt-0.5">{activeAssignment.receiver_name}</p>
                  <p className="text-slate-600 mt-0.5">{activeAssignment.receiver_address}</p>
                  <p className="text-slate-500 mt-0.5">Contact: <strong>{activeAssignment.receiver_phone}</strong></p>
                </div>

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-slate-500">
                  <span>Distance: <strong>~{activeAssignment.distPickupToDeliveryKm || 3.5} km</strong></span>
                  <span>Safe Deadline: <strong className="text-emerald-700">{activeAssignment.consume_before_time}</strong></span>
                </div>
              </div>

              {/* Status Progression Buttons (Section 6 Workflow) */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Update Mission Progress:
                </span>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleUpdateStatus('EN_ROUTE_PICKUP')}
                    disabled={statusUpdating}
                    className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 font-bold text-xs text-slate-800 border border-slate-300 transition"
                  >
                    1. Heading to Donor 🏍️
                  </button>

                  {/* Section 18 Step 10: Volunteer collects 10 kg food & updates status to PICKED UP */}
                  <button
                    onClick={() => handleUpdateStatus('PICKED_UP')}
                    disabled={statusUpdating}
                    className="py-2.5 px-3 rounded-xl bg-brand-600 hover:bg-brand-700 font-bold text-xs text-white shadow-md shadow-brand-600/30 transition"
                  >
                    2. Mark PICKED UP 📦
                  </button>

                  <button
                    onClick={() => handleUpdateStatus('EN_ROUTE_DELIVERY')}
                    disabled={statusUpdating}
                    className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 font-bold text-xs text-white shadow-md shadow-amber-500/20 transition"
                  >
                    3. On The Way to Dropoff 🛵
                  </button>

                  {/* Section 18 Step 13: Volunteer delivers food to the orphanage */}
                  <button
                    onClick={() => handleUpdateStatus('DELIVERED')}
                    disabled={statusUpdating}
                    className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 font-bold text-xs text-white shadow-md shadow-blue-600/20 transition"
                  >
                    4. Mark DELIVERED ✅
                  </button>
                </div>
              </div>

              {/* Live Demonstration Simulator Step Button */}
              <div className="p-3 bg-amber-50 rounded-2xl border border-amber-200 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-xs text-amber-900 block flex items-center gap-1">
                      <Radio className={`w-3.5 h-3.5 ${autoTrackingActive ? 'text-emerald-600 animate-pulse' : 'text-slate-400'}`} />
                      🛰️ Live GPS Auto-Transmitter: {autoTrackingActive ? 'Active (Every 6s)' : 'Paused'}
                    </span>
                    <span className="text-[11px] text-amber-700">
                      {gpsTrackingError || (lastGpsPingTime
                        ? `Last GPS location sent at ${lastGpsPingTime}`
                        : 'Waiting for a verified device GPS location.')}
                    </span>
                  </div>
                  <button
                    onClick={() => setAutoTrackingActive(!autoTrackingActive)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition ${
                      autoTrackingActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {autoTrackingActive ? 'Pause Auto-GPS' : 'Resume Auto-GPS'}
                  </button>
                </div>

                <div className="pt-2 border-t border-amber-200/60 flex items-center justify-between">
                  <span className="text-[11px] text-slate-600">Manual step testing:</span>
                  <button
                    onClick={handleSimulateGPSMove}
                    disabled={simulating}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1 shadow-sm"
                  >
                    <Play className="w-3 h-3" />
                    <span>Step Forward (+25%)</span>
                  </button>
                </div>
              </div>

            </div>

            {/* Right: Live Interactive GPS Map */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold px-1">
                <span>Live Route & GPS Waypoints</span>
                <span className="text-amber-600 font-mono">
                  {hasLiveCoordinates ? 'Live GPS location available' : 'Waiting for GPS location'}
                </span>
              </div>
              <div className="rounded-2xl overflow-hidden border border-slate-200 h-80">
                <LeafletMap
                  center={[activeAssignment.pickup_lat, activeAssignment.pickup_lng]}
                  zoom={13}
                  markers={activeMarkers}
                  route={activeRoute}
                  style={{ height: '320px' }}
                />
              </div>
            </div>

          </div>
        </div>
      ) : null}

      {/* AVAILABLE PICKUP TASKS WAITING FOR VOLUNTEER (Section 6 Step 1-2) */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-extrabold text-base text-slate-900">
            Available Pickup Tasks Near You
          </h3>
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
            {availableTasks.length} Available
          </span>
        </div>

        {availableTasks.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No pending food pickup tasks right now. You will be notified when a new order is placed!
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {availableTasks.map((t) => (
              <div key={t.request_id} className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-slate-50 transition text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-700">{t.request_code}</span>
                    <span className="text-brand-600 font-bold">• {t.food_category}</span>
                    <span className="text-slate-400">• Consume by {t.consume_before_time}</span>
                  </div>

                  <h4 className="font-bold text-sm text-slate-900 mt-1">
                    {t.requested_quantity} {t.unit} of {t.food_name}
                  </h4>

                  <p className="text-slate-500 mt-1">
                    Pickup: <strong>{t.donor_name}</strong> ({t.pickup_address}) ➔ Deliver to: <strong>{t.receiver_name}</strong>
                  </p>

                  <span className="inline-block mt-1 font-semibold text-brand-700">
                    Route Distance: ~{t.routeDistanceKm || 3.5} km
                  </span>
                </div>

                <div className="shrink-0">
                  <button
                    onClick={() => handleAcceptAssignment(t.request_id)}
                    className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-md shadow-brand-600/20 transition"
                  >
                    Accept Pickup Mission
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}
