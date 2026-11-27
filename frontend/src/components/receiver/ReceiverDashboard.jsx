import React, { useState, useEffect, useRef } from 'react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { socketService } from '../../services/socket';
import { 
  Compass, 
  MapPin, 
  Clock, 
  Filter, 
  ShoppingBag, 
  CheckCircle2, 
  AlertTriangle, 
  Layers, 
  UtensilsCrossed,
  Truck,
  ArrowRight,
  ShieldCheck,
  X,
  Navigation,
  Sparkles,
  AlertCircle
} from 'lucide-react';
import LeafletMap from '../LeafletMap';

export default function ReceiverDashboard({ initialTab = 'overview', onTrackDelivery }) {
  const { 
    user, 
    userLocation, 
    requestLocation, 
    locationPermission, 
    setManualLocation 
  } = useAuth();
  
  const [viewMode, setViewMode] = useState(initialTab === 'map_discovery' ? 'map' : 'list'); // 'list' | 'map'
  const [activeTab, setActiveTab] = useState(initialTab === 'my_requests' ? 'my_requests' : 'discover'); // 'discover' | 'my_requests'

  const [donations, setDonations] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [liveVolunteerTracking, setLiveVolunteerTracking] = useState({});

  // Filters (Part 4 Requirement: 2km, 5km, 10km, 20km, and All)
  const [radiusFilter, setRadiusFilter] = useState('all'); 
  const [categoryFilter, setCategoryFilter] = useState('All'); // All, Veg, Non-Veg
  const [foodTypeFilter, setFoodTypeFilter] = useState('All');
  const [sortBy, setSortBy] = useState('distance'); // distance, urgency, newest

  // Request Food Modal State
  const [selectedDonation, setSelectedDonation] = useState(null);
  const [requestQty, setRequestQty] = useState('');
  const [requestRemarks, setRequestRemarks] = useState('');
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [requestSuccess, setRequestSuccess] = useState(null);

  // Manual Coordinates Input
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [manualName, setManualName] = useState(user?.profile?.organization_name || 'Selected Receiver Location');

  // Load Initial Data from Backend
  const loadData = async () => {
    try {
      setLoading(true);
      if (userLocation?.lat == null || userLocation?.lng == null) {
        setDonations([]);
        setMyRequests(await api.getMyRequests());
        return;
      }

      const params = {
        lat: userLocation.lat,
        lng: userLocation.lng,
        radius: radiusFilter,
        category: categoryFilter,
        food_type: foodTypeFilter,
        sort_by: sortBy,
        available_only: 'true'
      };
      const dons = await api.getDonations(params);
      setDonations(dons || []);

      const reqs = await api.getMyRequests();
      setMyRequests(reqs || []);
    } catch (err) {
      console.error('Failed to load receiver data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [userLocation?.lat, userLocation?.lng, radiusFilter, categoryFilter, foodTypeFilter, sortBy]);

  useEffect(() => {
    if (initialTab === 'map_discovery') {
      setActiveTab('discover');
      setViewMode('map');
    } else if (initialTab === 'my_requests') {
      setActiveTab('my_requests');
    }
  }, [initialTab]);

  // =========================================================================
  // PART 2: REAL-TIME DATA SYNCHRONIZATION VIA SOCKET.IO
  // =========================================================================
  useEffect(() => {
    const socket = socketService.connect();

    // 1. When a new donation is created by ANY donor in the database
    const handleDonationCreated = (newDonation) => {
      console.log('⚡ Socket event: donation:created received in ReceiverDashboard', newDonation);
      loadData();
    };

    // 2. When donation details or quantities change (e.g. donor changes 25kg -> 20kg, or claimed)
    const handleDonationUpdated = (updatedDonation) => {
      console.log('⚡ Socket event: donation:updated received in ReceiverDashboard', updatedDonation);
      setDonations((prev) => {
        // If food became fully claimed, expired, or cancelled: remove immediately!
        if (
          updatedDonation.available_quantity <= 0 || 
          updatedDonation.status === 'FULLY_ALLOCATED' || 
          updatedDonation.status === 'COMPLETED' || 
          updatedDonation.status === 'CANCELLED' || 
          updatedDonation.status === 'EXPIRED'
        ) {
          return prev.filter((d) => d.id !== updatedDonation.id);
        }

        // If exists in current list, update quantity and status immediately without refreshing!
        const exists = prev.some((d) => d.id === updatedDonation.id);
        if (exists) {
          return prev.map((d) => (d.id === updatedDonation.id ? { ...d, ...updatedDonation } : d));
        }

        // Otherwise reload to calculate radius and distance
        loadData();
        return prev;
      });
    };

    // 3. When a donation is cancelled or expired
    const handleDonationCancelled = ({ id }) => {
      console.log('⚡ Socket event: donation:cancelled', id);
      setDonations((prev) => prev.filter((d) => d.id !== id));
    };

    const handleDonationExpired = ({ donationId }) => {
      console.log('⚡ Socket event: donation:expired', donationId);
      setDonations((prev) => prev.filter((d) => d.id !== donationId));
    };

    // 4. When request / volunteer / delivery changes
    const handleAssignmentCreated = (assignment) => {
      console.log('⚡ Socket event: assignment:created', assignment);
      loadData();
    };

    const handleStatusChange = (statusData) => {
      console.log('⚡ Socket event: assignment:status_change', statusData);
      setMyRequests((prev) =>
        prev.map((r) =>
          r.assignment_id === statusData.assignmentId || r.id === statusData.requestId
            ? { ...r, status: statusData.status, volunteer_status: statusData.status }
            : r
        )
      );
    };

    const handleDeliveryCompleted = (deliveryData) => {
      console.log('⚡ Socket event: delivery:completed', deliveryData);
      loadData();
    };

    // 5. Live Volunteer GPS tracking
    const handleLiveTracking = (track) => {
      if (track.assignmentId) {
        setLiveVolunteerTracking((prev) => ({
          ...prev,
          [track.assignmentId]: track
        }));
      }
    };

    socketService.on('donation:created', handleDonationCreated);
    socketService.on('donation:updated', handleDonationUpdated);
    socketService.on('donation:cancelled', handleDonationCancelled);
    socketService.on('donation:expired', handleDonationExpired);
    socketService.on('assignment:created', handleAssignmentCreated);
    socketService.on('assignment:status_change', handleStatusChange);
    socketService.on('delivery:completed', handleDeliveryCompleted);
    socketService.on('tracking:live', handleLiveTracking);

    return () => {
      socketService.off('donation:created', handleDonationCreated);
      socketService.off('donation:updated', handleDonationUpdated);
      socketService.off('donation:cancelled', handleDonationCancelled);
      socketService.off('donation:expired', handleDonationExpired);
      socketService.off('assignment:created', handleAssignmentCreated);
      socketService.off('assignment:status_change', handleStatusChange);
      socketService.off('delivery:completed', handleDeliveryCompleted);
      socketService.off('tracking:live', handleLiveTracking);
    };
  }, []);

  const handleOpenRequestModal = (donation) => {
    setSelectedDonation(donation);
    setRequestQty(Math.min(10, donation.available_quantity));
    setRequestRemarks(`Surplus food request for ${user?.profile?.beneficiary_count || 50} residents at ${user?.profile?.organization_name || user?.full_name}`);
    setRequestError('');
    setRequestSuccess(null);
  };

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    if (userLocation?.lat == null || userLocation?.lng == null) {
      setRequestError('Select or detect your delivery location before requesting food.');
      setShowLocationModal(true);
      return;
    }
    setRequestError('');
    setRequestSubmitting(true);

    try {
      const res = await api.createRequest({
        donation_id: selectedDonation.id,
        requested_quantity: parseFloat(requestQty),
        receiver_address: userLocation.address || user?.address || 'Selected receiver location',
        receiver_lat: userLocation.lat,
        receiver_lng: userLocation.lng,
        receiver_phone: user?.phone || '+91 98765 22222',
        remarks: requestRemarks
      });

      setRequestSuccess(res.request);
      loadData();
    } catch (err) {
      setRequestError(err.message || 'Failed to place food request.');
    } finally {
      setRequestSubmitting(false);
    }
  };

  const handleConfirmDelivery = async (requestId) => {
    try {
      await api.confirmReceipt(requestId, {
        feedback: 'Food received fresh, inspected, and served to beneficiaries.'
      });
      alert('Delivery confirmed! Donation history and quantity updated.');
      loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAcceptRequest = async (requestId) => {
    try {
      const result = await api.acceptRequest(requestId);
      alert(`${result.message}\nRoad distance: ${result.roadDistanceKm ?? 'n/a'} km\nEstimated travel: ${result.estimatedTravelMinutes} minutes${result.sms?.status === 'FAILED' ? '\nSMS delivery could not be completed.' : ''}`);
      loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleApplyManualLocation = (lat, lng, name) => {
    setManualLocation(lat, lng, name);
    setShowLocationModal(false);
  };

  // Map Markers for OpenStreetMap
  const mapMarkers = [
    ...(userLocation?.lat != null && userLocation?.lng != null ? [{
      lat: userLocation.lat,
      lng: userLocation.lng,
      type: 'receiver',
      title: 'Your Location: ' + (user?.profile?.organization_name || user?.full_name),
      popup: `<b>${user?.profile?.organization_name || 'Your Location'}</b><br/>${userLocation?.address || 'Receiver Coordinates'}`
    }] : []),
    // Available Donations Markers
    ...donations.map((d) => ({
      lat: d.pickup_lat,
      lng: d.pickup_lng,
      type: 'donor',
      title: `${d.food_name} (${d.available_quantity} ${d.unit})`,
      popup: `
        <div style="min-width: 180px;">
          <b style="color: #15803d;">${d.donor_name}</b><br/>
          <strong>${d.food_name}</strong><br/>
          <span>Available: <b>${d.available_quantity} ${d.unit}</b> (${d.food_category})</span><br/>
          <span style="color: #64748b; font-size: 11px;">Distance: <b>${d.distanceKm != null ? `${d.distanceKm} km` : 'Calculated'}</b></span><br/>
          <span style="color: #059669; font-weight: bold; font-size: 11px;">${d.freshness?.label || 'Safe'}</span>
        </div>
      `
    }))
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      
      {/* Top GPS Status & Location Header */}
      <div className="bg-gradient-to-r from-blue-700 via-blue-800 to-indigo-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-wider font-extrabold text-blue-200">
              Receiver Dashboard
            </span>
            <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
              locationPermission === 'granted'
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                : 'bg-amber-500/20 text-amber-200 border-amber-400/30'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${locationPermission === 'granted' ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`}></span>
              {locationPermission === 'granted' ? 'GPS Proximity Radar Active' : 'Location Fallback Active'}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">
            Available Surplus Food Near You
          </h1>
          <p className="text-xs sm:text-sm text-blue-100 mt-1 max-w-xl">
            {user?.profile?.organization_name || user?.full_name} • Serving ~{user?.profile?.beneficiary_count || 50} beneficiaries.
          </p>
          <div className="flex items-center gap-1.5 text-xs text-blue-200 mt-2 font-mono">
            <MapPin className="w-3.5 h-3.5" />
            <span>{userLocation?.address} ({userLocation?.lat?.toFixed(4)}, {userLocation?.lng?.toFixed(4)})</span>
          </div>
        </div>

        {/* Location Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={requestLocation}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5 transition border border-white/20"
            title="Detect GPS through Browser Geolocation"
          >
            <Navigation className="w-3.5 h-3.5 text-brand-300" />
            <span>Detect Device GPS</span>
          </button>

          <button
            onClick={() => setShowLocationModal(true)}
            className="px-3.5 py-2 rounded-xl bg-white text-blue-900 hover:bg-blue-50 font-bold text-xs flex items-center gap-1.5 shadow-md transition"
          >
            <MapPin className="w-3.5 h-3.5 text-blue-700" />
            <span>Select Location / Hub</span>
          </button>
        </div>
      </div>

      {/* GPS Warning if Denied */}
      {locationPermission === 'denied' && (
        <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 flex items-center justify-between text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>GPS Notice:</strong> Browser geolocation is denied or operating on non-HTTPS context.               Location was not obtained. You can select your location manually anytime.
            </span>
          </div>
          <button
            onClick={() => setShowLocationModal(true)}
            className="font-bold underline text-amber-800 ml-2 whitespace-nowrap"
          >
            Change Location
          </button>
        </div>
      )}

      {/* Sub-Tabs: Food Radar vs My Orders */}
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('discover')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 ${
              activeTab === 'discover'
                ? 'bg-brand-600 text-white shadow-md shadow-brand-600/30'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Compass className="w-4 h-4" />
            <span>Available Food Radar ({donations.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('my_requests')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 ${
              activeTab === 'my_requests'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>My Requests & Orders ({myRequests.length})</span>
          </button>
        </div>

        {activeTab === 'discover' && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                viewMode === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              List View
            </button>
            <button
              onClick={() => setViewMode('map')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                viewMode === 'map' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              🗺️ Map View
            </button>
          </div>
        )}
      </div>

      {/* =========================================================================
          DISCOVER TAB: NEARBY SURPLUS FOOD WITH RADIUS & DIETARY FILTERS
          ========================================================================= */}
      {activeTab === 'discover' && (
        <div className="space-y-6">
          
          {/* Filters Bar (Part 4 Requirement: 2km, 5km, 10km, 20km, and All) */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
            
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" /> Distance Radius:
              </span>
              {[
                { label: 'Within 2 km', value: '2' },
                { label: 'Within 5 km', value: '5' },
                { label: 'Within 10 km', value: '10' },
                { label: 'Within 20 km', value: '20' },
                { label: 'All Distances', value: 'all' }
              ].map((rf) => (
                <button
                  key={rf.value}
                  onClick={() => setRadiusFilter(rf.value)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    radiusFilter === rf.value
                      ? 'bg-brand-600 text-white font-bold shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {rf.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Category */}
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCategoryFilter('All')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${categoryFilter === 'All' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}
                >
                  All Food
                </button>
                <button
                  onClick={() => setCategoryFilter('Veg')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${categoryFilter === 'Veg' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'}`}
                >
                  🌱 Pure Veg
                </button>
                <button
                  onClick={() => setCategoryFilter('Non-Veg')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${categoryFilter === 'Non-Veg' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700'}`}
                >
                  🍗 Non-Veg
                </button>
              </div>

              {/* Sort */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-3 py-1 rounded-lg text-xs font-semibold border border-slate-200 bg-white"
              >
                <option value="distance">📍 Closest Distance First</option>
                <option value="urgency">⚡ Shortest Safe Time First</option>
                <option value="newest">🕒 Recently Prepared</option>
              </select>
            </div>

          </div>

          {/* Interactive Map View */}
          {viewMode === 'map' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold px-1">
                <span>Displaying {donations.length} active surplus batches on OpenStreetMap</span>
                <span className="text-brand-600 font-bold">🟢 Donors with Food | 🔵 Your Location</span>
              </div>
              <LeafletMap
                center={userLocation ? [userLocation.lat, userLocation.lng] : undefined}
                zoom={13}
                markers={mapMarkers}
                style={{ height: '480px' }}
              />
            </div>
          )}

          {/* Food Cards Grid (Part 4 Requirements) */}
          {loading ? (
            <div className="py-16 text-center text-xs text-slate-400">
              Scanning central database for nearby active food donations...
            </div>
          ) : donations.length === 0 ? (
            <div className="py-16 text-center bg-white rounded-3xl border border-slate-200 p-8">
              <span className="text-4xl">🔍</span>
              <p className="font-bold text-slate-800 text-sm mt-3">
                No Surplus Food Found Within {radiusFilter === 'all' ? 'All Distances' : `${radiusFilter} km`}
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                No active surplus batches match the current radius. Switch to <strong>All Distances</strong> or select a location closer to donor venues.
              </p>
              <button
                onClick={() => setRadiusFilter('all')}
                className="mt-4 px-4 py-2 rounded-xl bg-brand-600 text-white font-bold text-xs shadow-md"
              >
                Show All Available Food
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {donations.map((d) => (
                <div
                  key={d.id}
                  className="bg-white rounded-3xl border border-slate-200 shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    {/* Header: Donor & Category */}
                    <div className="p-5 pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {d.donor_type || 'Marriage Hall'}
                          </span>
                          <h3 className="font-extrabold text-base text-slate-900 mt-1 leading-snug">
                            {d.food_name}
                          </h3>
                          <p className="text-xs font-bold text-brand-700 mt-0.5">
                            {d.donor_name}
                          </p>
                        </div>

                        {/* Veg / Non-Veg Indicator */}
                        <div className={`shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center ${d.food_category === 'Veg' ? 'border-emerald-600' : 'border-rose-600'}`}>
                          <div className={`w-2.5 h-2.5 rounded-full ${d.food_category === 'Veg' ? 'bg-emerald-600' : 'bg-rose-600'}`} />
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 mt-3 leading-relaxed line-clamp-2">
                        {d.description || 'Freshly prepared surplus food preserved hygienically in food-grade containers.'}
                      </p>
                    </div>

                    {/* Freshness Badge & Expiry Countdown (Part 8) */}
                    <div className="px-5 py-2.5 bg-slate-50 border-y border-slate-100 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase ${d.freshness?.badgeColor || 'bg-slate-200 text-slate-700'}`}>
                          {d.freshness?.label || 'Safe'}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        Consume before: <strong>{d.consume_before_time}</strong>
                      </span>
                    </div>

                    {/* Quantity, Distance & Estimated Travel Time (Part 4) */}
                    <div className="p-5 grid grid-cols-2 gap-3 text-xs">
                      <div className="p-2.5 bg-slate-50 rounded-xl">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase block">Available Food</span>
                        <span className="font-extrabold text-slate-900 text-sm">
                          {d.available_quantity} {d.unit}
                        </span>
                        <span className="text-[10px] text-slate-500 block">Serves ~{d.people_served || Math.round(d.available_quantity * 2.5)} meals</span>
                      </div>

                      <div className="p-2.5 bg-slate-50 rounded-xl">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase block">Distance & ETA</span>
                        <span className="font-extrabold text-brand-700 text-sm">
                          {d.distanceKm != null ? `${d.distanceKm} KM` : 'Calculating...'}
                        </span>
                        <span className="text-[10px] text-slate-500 block">
                          ETA: ~{d.feasibility?.totalMissionMinutes || 20} mins
                        </span>
                      </div>
                    </div>

                    {/* Pickup Address & Preparation Time */}
                    <div className="px-5 pb-3 text-[11px] text-slate-500 space-y-1">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="truncate">{d.pickup_address}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-400">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Prepared at: <strong>{d.prep_time}</strong></span>
                      </div>
                    </div>
                  </div>

                  {/* REQUEST FOOD Button */}
                  <div className="p-5 pt-0">
                    <button
                      onClick={() => handleOpenRequestModal(d)}
                      disabled={d.freshness?.isBlocked || d.available_quantity <= 0}
                      className="w-full py-2.5 rounded-xl font-bold text-xs bg-brand-600 hover:bg-brand-700 text-white shadow-md shadow-brand-600/20 transition flex items-center justify-center gap-2 disabled:opacity-50 disabled:bg-slate-300"
                    >
                      <span>REQUEST FOOD</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

        </div>
      )}

      {/* =========================================================================
          MY REQUESTS / ORDERS TAB: TRACKING & DELIVERY CONFIRMATION
          ========================================================================= */}
      {activeTab === 'my_requests' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-extrabold text-base text-slate-900">
              My Food Orders & Live Deliveries
            </h3>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
              {myRequests.length} Orders
            </span>
          </div>

          {myRequests.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-400">
              You haven't requested any food donations yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {myRequests.map((r) => {
                const liveTrack = liveVolunteerTracking[r.assignment_id];
                return (
                  <div key={r.id} className="p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hover:bg-slate-50 transition">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-xs text-slate-700">{r.request_code}</span>
                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase ${
                          r.status === 'DELIVERED' ? 'bg-blue-100 text-blue-800' :
                          r.status === 'PICKED_UP' ? 'bg-amber-100 text-amber-800 animate-pulse' :
                          r.status === 'VOLUNTEER_ASSIGNED' ? 'bg-purple-100 text-purple-800' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {r.status}
                        </span>
                      </div>

                      <h4 className="font-bold text-sm text-slate-900 mt-1">
                        {r.requested_quantity} {r.unit} of {r.food_name}
                      </h4>

                      <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                        <span>Donor: <strong>{r.donor_name}</strong></span>
                        <span>•</span>
                        <span>Distance: {r.distanceKm != null ? `${r.distanceKm} km` : 'Nearby'}</span>
                        {r.volunteer_name && (
                          <>
                            <span>•</span>
                            <span className="text-brand-700 font-semibold">
                              Volunteer: {r.volunteer_name} ({r.volunteer_phone || r.volunteer_vehicle})
                            </span>
                          </>
                        )}
                      </div>

                      {/* Live GPS badge if in transit */}
                      {liveTrack && r.status !== 'DELIVERED' && (
                        <div className="mt-2 text-[11px] font-mono text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping"></span>
                          <span>Live Volunteer Location: {liveTrack.lat?.toFixed(4)}, {liveTrack.lng?.toFixed(4)} • Dist Rem: {liveTrack.distanceRemainingKm} km • ETA: ~{liveTrack.etaMinutes}m</span>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 shrink-0">
                      {r.status === 'REQUESTED' && (
                        <button
                          onClick={() => handleAcceptRequest(r.id)}
                          className="px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs"
                        >
                          Accept Food
                        </button>
                      )}
                      {r.assignment_id && r.status !== 'DELIVERED' && (
                        <button
                          onClick={() => onTrackDelivery(r.assignment_id)}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>Track Live GPS</span>
                        </button>
                      )}

                      {/* Confirm Receipt (Section 18 Step 14) */}
                      {r.status !== 'DELIVERED' && (
                        <button
                          onClick={() => handleConfirmDelivery(r.id)}
                          className="px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-brand-600/20 transition"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Confirm Delivery Receipt</span>
                        </button>
                      )}

                      {r.status === 'DELIVERED' && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Received & Distributed
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          REQUEST SURPLUS FOOD MODAL (PART 7 ATOMIC CLAIM)
          ========================================================================= */}
      {selectedDonation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-8 animate-in fade-in zoom-in-95">
            
            <div className="p-6 bg-gradient-to-r from-brand-700 to-brand-600 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-brand-200">
                  Surplus Food Claim
                </span>
                <h3 className="font-extrabold text-xl">{selectedDonation.food_name}</h3>
                <p className="text-xs text-brand-100 mt-0.5">
                  Donor: {selectedDonation.donor_name} ({selectedDonation.donor_type})
                </p>
              </div>
              <button
                onClick={() => setSelectedDonation(null)}
                className="p-1.5 rounded-full hover:bg-white/20 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {requestSuccess ? (
              <div className="p-8 text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto text-3xl">
                  🎉
                </div>
                <h4 className="font-extrabold text-lg text-slate-900">
                  Food Request Successfully Placed!
                </h4>
                <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                  Request Code: <strong>{requestSuccess.request_code}</strong>. The central database has updated available quantity to <strong>{requestSuccess.remaining_quantity} {requestSuccess.unit}</strong>.
                </p>
                <button
                  onClick={() => { setSelectedDonation(null); setActiveTab('my_requests'); }}
                  className="w-full py-2.5 rounded-xl bg-brand-600 text-white font-bold text-xs"
                >
                  View My Orders & Track Delivery
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitRequest} className="p-6 space-y-4 text-xs">
                {requestError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                    {requestError}
                  </div>
                )}

                {/* Feasibility Summary Box */}
                <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 space-y-1">
                  <div className="flex items-center justify-between font-bold text-emerald-800">
                    <span>Safe Time Evaluation</span>
                    <span className="uppercase text-[10px] bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-full">
                      SAFE TIME AVAILABLE
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-700">
                    Distance: <strong>{selectedDonation.distanceKm != null ? `${selectedDonation.distanceKm} km` : 'Nearby'}</strong> • Estimated Travel Time: <strong>~{selectedDonation.feasibility?.totalMissionMinutes || 20} mins</strong> • Consume Before: <strong>{selectedDonation.consume_before_time}</strong>.
                  </p>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Requested Quantity (Currently Available: {selectedDonation.available_quantity} {selectedDonation.unit}) *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    max={selectedDonation.available_quantity}
                    min="1"
                    required
                    value={requestQty}
                    onChange={(e) => setRequestQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-extrabold text-sm"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Remaining food (e.g. {Math.max(0, selectedDonation.available_quantity - (parseFloat(requestQty) || 0))} {selectedDonation.unit}) stays available for other orphanages in real-time.
                  </p>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Delivery Destination Address *</label>
                  <input
                    type="text"
                    required
                    defaultValue={user?.address || 'Hope Haven Children Orphanage, Shanti Nagar, Bengaluru'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Remarks & Beneficiary Notes</label>
                  <textarea
                    rows={2}
                    value={requestRemarks}
                    onChange={(e) => setRequestRemarks(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>

                <button
                  type="submit"
                  disabled={requestSubmitting}
                  className="w-full py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold text-sm shadow-lg shadow-brand-600/30 transition disabled:opacity-50"
                >
                  {requestSubmitting ? 'Submitting Request...' : 'Confirm Surplus Food Request'}
                </button>
              </form>
            )}

          </div>
        </div>
      )}

      {/* =========================================================================
          MANUAL LOCATION PICKER MODAL (PART 3 FALLBACK)
          ========================================================================= */}
      {showLocationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-100 p-6 animate-in fade-in zoom-in-95 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-extrabold text-base text-slate-900">
                  Select Receiver Location / Hub
                </h3>
                <p className="text-xs text-slate-500">Pick a registered shelter hub or drop pin on map</p>
              </div>
              <button onClick={() => setShowLocationModal(false)} className="p-1 rounded-full hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div className="my-4 space-y-3">
              <span className="font-bold text-slate-700 block">Predefined Shelter Hubs:</span>
              <div className="space-y-2">
                {presetHubs.map((h, i) => (
                  <button
                    key={i}
                    onClick={() => handleApplyManualLocation(h.lat, h.lng, h.name)}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-brand-500 hover:bg-brand-50/50 transition flex items-center justify-between"
                  >
                    <div>
                      <p className="font-bold text-slate-800">{h.name}</p>
                      <p className="text-[11px] text-slate-400 font-mono">{h.lat}, {h.lng}</p>
                    </div>
                    <span className="text-xs font-bold text-brand-600">Select</span>
                  </button>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-100">
                <span className="font-bold text-slate-700 block mb-2">Or Click on Map to Set Coordinates:</span>
                <div className="h-44 rounded-xl overflow-hidden border border-slate-200">
                  <LeafletMap
                    center={[parseFloat(manualLat), parseFloat(manualLng)]}
                    zoom={13}
                    markers={[{ lat: parseFloat(manualLat), lng: parseFloat(manualLng), type: 'receiver', title: 'Selected Location' }]}
                    onLocationSelect={(lat, lng) => {
                      setManualLat(lat.toFixed(6));
                      setManualLng(lng.toFixed(6));
                    }}
                    style={{ height: '176px' }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <input
                    type="text"
                    value={manualLat}
                    onChange={(e) => setManualLat(e.target.value)}
                    placeholder="Latitude"
                    className="p-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <input
                    type="text"
                    value={manualLng}
                    onChange={(e) => setManualLng(e.target.value)}
                    placeholder="Longitude"
                    className="p-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
                <button
                  onClick={() => handleApplyManualLocation(parseFloat(manualLat), parseFloat(manualLng), manualName)}
                  className="w-full mt-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow"
                >
                  Apply Custom GPS Coordinates
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
