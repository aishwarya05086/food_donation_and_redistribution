import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { socketService } from '../../services/socket';
import { 
  X, 
  Truck, 
  MapPin, 
  Phone, 
  Clock, 
  Navigation, 
  ShieldCheck, 
  CheckCircle2
} from 'lucide-react';
import LeafletMap from '../LeafletMap';

export default function LiveTrackingModal({ assignmentId, onClose }) {
  if (!assignmentId) return null;

  const [tracking, setTracking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const loadTrackingData = async () => {
    try {
      setLoading(true);
      const data = await api.getTracking(assignmentId);
      setTracking(data);
    } catch (err) {
      setError(err.message || 'Tracking details unavailable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTrackingData();

    const handleLiveLocation = (payload) => {
      if (payload.assignmentId === assignmentId || payload.assignmentId === Number(assignmentId)) {
        setTracking((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            live_lat: payload.lat,
            live_lng: payload.lng,
            distance_remaining_km: payload.distanceRemainingKm,
            eta_minutes: payload.etaMinutes,
            status_label: payload.statusLabel || prev.status_label
          };
        });
      }
    };

    const handleTrackingStopped = (payload) => {
      if (payload.assignmentId === assignmentId || payload.assignmentId === Number(assignmentId)) {
        setTracking((prev) => prev
          ? { ...prev, isCompleted: true, assignment_status: payload.status }
          : prev);
      }
    };

    socketService.on('tracking:live', handleLiveLocation);
    socketService.on('tracking:stopped', handleTrackingStopped);
    socketService.joinTracking(assignmentId);

    return () => {
      socketService.off('tracking:live', handleLiveLocation);
      socketService.off('tracking:stopped', handleTrackingStopped);
    };
  }, [assignmentId]);

  if (loading && !tracking) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
        <div className="bg-white p-6 rounded-3xl shadow-xl text-center">
          <div className="w-8 h-8 border-4 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <p className="text-xs font-bold text-slate-700">Connecting to Volunteer GPS Feed...</p>
        </div>
      </div>
    );
  }

  if (error || !tracking) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
        <div className="bg-white p-6 rounded-3xl shadow-xl text-center max-w-sm">
          <p className="text-xs text-rose-600 font-bold mb-4">{error || 'Unable to track this delivery'}</p>
          <button onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold">
            Close
          </button>
        </div>
      </div>
    );
  }

  const hasVolunteerLocation = tracking.live_lat != null &&
    tracking.live_lng != null &&
    Number.isFinite(Number(tracking.live_lat)) &&
    Number.isFinite(Number(tracking.live_lng));

  // Markers
  const markers = [
    {
      key: `pickup-${tracking.assignment_id}`,
      lat: tracking.pickup_lat,
      lng: tracking.pickup_lng,
      type: 'donor',
      title: `Pickup: ${tracking.donor_name}`,
      popup: `<b>Pickup: ${tracking.donor_name}</b><br/>${tracking.pickup_address}`
    },
    {
      key: `receiver-${tracking.assignment_id}`,
      lat: tracking.receiver_lat,
      lng: tracking.receiver_lng,
      type: 'receiver',
      title: `Dropoff: ${tracking.receiver_name}`,
      popup: `<b>Destination: ${tracking.receiver_name}</b><br/>${tracking.receiver_address}`
    },
    ...(hasVolunteerLocation ? [{
      key: `volunteer-${tracking.assignment_id}`,
      lat: tracking.live_lat,
      lng: tracking.live_lng,
      type: 'volunteer',
      title: `Volunteer: ${tracking.volunteer_name}`,
      popup: `<b>${tracking.volunteer_name} (${tracking.vehicle_type})</b><br/>Status: ${tracking.assignment_status}`
    }] : [])
  ];

  const routeCoords = [
    [tracking.pickup_lat, tracking.pickup_lng],
    ...(hasVolunteerLocation ? [[tracking.live_lat, tracking.live_lng]] : []),
    [tracking.receiver_lat, tracking.receiver_lng]
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-8 animate-in fade-in zoom-in-95">
        
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-amber-600 to-amber-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center text-xl">
              🛵
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg tracking-tight">Live Volunteer GPS Tracking</span>
                <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-white/20 text-white ${tracking.isCompleted ? '' : 'animate-pulse'}`}>
                  {tracking.isCompleted ? 'Completed' : 'Live'}
                </span>
              </div>
              <p className="text-xs text-amber-100">
                Order: {tracking.request_code} • {tracking.food_name}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Map Display */}
        <div className="h-80 w-full relative">
          <LeafletMap
            center={[tracking.live_lat ?? tracking.pickup_lat, tracking.live_lng ?? tracking.pickup_lng]}
            zoom={14}
            markers={markers}
            route={routeCoords}
            style={{ height: '320px' }}
          />
        </div>

        {/* Real-time Status Card (Section 7 Display Requirements) */}
        <div className="p-6 space-y-4 text-xs">
          
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Volunteer</span>
              <p className="font-extrabold text-slate-900 text-sm mt-0.5">{tracking.volunteer_name}</p>
              <p className="text-[11px] text-slate-500">{tracking.vehicle_type} • {tracking.volunteer_phone}</p>
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Distance Remaining</span>
              <p className="font-extrabold text-brand-700 text-sm mt-0.5">
                {tracking.distance_remaining_km == null ? 'Unavailable' : `${tracking.distance_remaining_km} km`}
              </p>
              <p className="text-[11px] text-slate-500">
                Straight-line distance: {tracking.fullRouteDistKm ?? 'Unavailable'} km
                {tracking.fullRoadRouteKm != null ? ` • Road distance: ${tracking.fullRoadRouteKm} km` : ''}
              </p>
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Estimated Arrival</span>
              <p className="font-extrabold text-amber-700 text-sm mt-0.5">
                {tracking.calculatedEtaMinutes ?? tracking.eta_minutes ?? 'Unavailable'}
                {tracking.calculatedEtaMinutes ?? tracking.eta_minutes ? ' mins' : ''}
              </p>
              <p className="text-[11px] text-slate-500">
                {tracking.speed_kmh == null ? 'GPS speed unavailable' : `GPS speed: ${tracking.speed_kmh} km/h`}
              </p>
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Delivery Status</span>
              <span className="inline-block font-extrabold text-blue-700 text-xs mt-1 uppercase">
                {tracking.assignment_status}
              </span>
            </div>
          </div>

          {/* Safe time comparison reminder */}
          <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="text-emerald-800 font-semibold text-[11px]">
                Safe Consumption Window: Food safe until <strong>{tracking.consume_before_time}</strong> ({tracking.freshness?.label})
              </span>
            </div>

          </div>

          {/* Action Footer */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-400">
              Live updates via OpenStreetMap & WebSockets
            </span>

            <button
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs"
            >
              Stop Tracking / Close
            </button>
          </div>

        </div>

      </div>
    </div>
  );
}
