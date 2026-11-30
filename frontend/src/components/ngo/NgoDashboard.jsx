import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { socketService } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import { 
  LayoutDashboard, 
  CheckCircle2, 
  XCircle, 
  Truck, 
  Layers, 
  Users, 
  AlertTriangle, 
  UtensilsCrossed, 
  ShoppingBag, 
  Clock, 
  MapPin, 
  Phone,
  Sparkles,
  Search,
  X,
  Radio
} from 'lucide-react';

export default function NgoDashboard({ initialTab = 'overview', onTrackDelivery }) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState(initialTab === 'central_redistribution' ? 'redistribution' : initialTab === 'pending_donations' ? 'verify' : 'overview');

  const [stats, setStats] = useState({});
  const [donations, setDonations] = useState([]);
  const [redistributionList, setRedistributionList] = useState([]);
  const [volunteers, setVolunteers] = useState([]);
  const [receivers, setReceivers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Assign Volunteer Modal with 5km Radius Filter
  const [selectedRequestToAssign, setSelectedRequestToAssign] = useState(null);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState('');
  const [volunteerRadius, setVolunteerRadius] = useState(5);
  const [nearbyVolunteers, setNearbyVolunteers] = useState([]);
  const [loadingVolunteers, setLoadingVolunteers] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [assignMsg, setAssignMsg] = useState('');

  // Rejection Modal
  const [rejectingDonationId, setRejectingDonationId] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('Safety/temperature guidelines not confirmed');

  const loadAllNgoData = async () => {
    try {
      setLoading(true);
      const [statsRes, donsRes, redisRes, volsRes, recsRes] = await Promise.all([
        api.getNgoDashboard(),
        api.getDonations({ available_only: 'false' }),
        api.getCentralRedistribution(),
        api.getNgoVolunteers(),
        api.getNgoReceivers()
      ]);

      setStats(statsRes.stats || {});
      setDonations(donsRes || []);
      setRedistributionList(redisRes || []);
      setVolunteers(volsRes || []);
      setReceivers(recsRes || []);
    } catch (err) {
      console.error('Failed to load NGO data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllNgoData();

    // Subscribe to real-time events across the platform
    const unsubDonCreated = socketService.subscribe('donation:created', () => {
      loadAllNgoData();
    });
    const unsubDonUpdated = socketService.subscribe('donation:updated', () => {
      loadAllNgoData();
    });
    const unsubDonCancelled = socketService.subscribe('donation:cancelled', () => {
      loadAllNgoData();
    });
    const unsubDonExpired = socketService.subscribe('donation:expired', () => {
      loadAllNgoData();
    });
    const unsubReqCreated = socketService.subscribe('request:created', () => {
      loadAllNgoData();
    });
    const unsubReqUpdated = socketService.subscribe('request:updated', () => {
      loadAllNgoData();
    });
    const unsubAssignCreated = socketService.subscribe('assignment:created', () => {
      loadAllNgoData();
    });
    const unsubAssignStatus = socketService.subscribe('assignment:status_change', () => {
      loadAllNgoData();
    });
    const unsubDeliv = socketService.subscribe('delivery:completed', () => {
      loadAllNgoData();
    });

    return () => {
      unsubDonCreated();
      unsubDonUpdated();
      unsubDonCancelled();
      unsubDonExpired();
      unsubReqCreated();
      unsubReqUpdated();
      unsubAssignCreated();
      unsubAssignStatus();
      unsubDeliv();
    };
  }, []);

  // Fetch nearby volunteers within specified radius for current assignment modal
  useEffect(() => {
    if (!selectedRequestToAssign) return;

    const fetchNearby = async () => {
      setLoadingVolunteers(true);
      try {
        const lat = selectedRequestToAssign.pickup_lat;
        const lng = selectedRequestToAssign.pickup_lng;
        if (lat == null || lng == null) {
          throw new Error('The donor pickup location has no valid GPS coordinates.');
        }
        const res = await api.getNearbyVolunteers(lat, lng, volunteerRadius);
        setNearbyVolunteers(res || []);
      } catch (err) {
        console.error('Failed to load nearby volunteers:', err);
        setNearbyVolunteers(volunteers.filter(v => v.is_available));
      } finally {
        setLoadingVolunteers(false);
      }
    };

    fetchNearby();
  }, [selectedRequestToAssign, volunteerRadius]);

  const handleVerifyDonation = async (donationId, status, reason = '') => {
    try {
      await api.verifyDonation(donationId, status, reason);
      setRejectingDonationId(null);
      loadAllNgoData();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAssignVolunteer = async (e) => {
    e.preventDefault();
    setAssigning(true);
    setAssignMsg('');
    try {
      const res = await api.assignVolunteer(selectedRequestToAssign.request_id, selectedVolunteerId || null);
      setAssignMsg(res.message);
      setTimeout(() => {
        setSelectedRequestToAssign(null);
        setAssignMsg('');
        loadAllNgoData();
      }, 1200);
    } catch (err) {
      setAssignMsg('Error: ' + err.message);
    } finally {
      setAssigning(false);
    }
  };

  const pendingRequests = redistributionList.filter(
    (r) => r.request_status === 'REQUESTED' || r.request_status === 'APPROVED' || !r.assignment_id
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      
      {/* Top NGO Banner */}
      <div className="bg-gradient-to-r from-purple-800 to-indigo-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-wider font-extrabold text-purple-200">
            NGO Coordination Central
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">
            {user?.profile?.ngo_name || user?.full_name}
          </h1>
          <p className="text-xs sm:text-sm text-purple-100 mt-1 max-w-xl">
            Centralized food redistribution matrix. Verify surplus listings, review orphanage requests, and dispatch GPS volunteers for rapid hot meal rescue.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('redistribution')}
            className="px-4 py-2.5 rounded-2xl bg-white text-purple-900 font-extrabold text-xs shadow-md hover:bg-purple-50 transition flex items-center gap-2"
          >
            <Layers className="w-4 h-4 text-purple-700" />
            <span>Central Redistribution Matrix</span>
          </button>
        </div>
      </div>

      {/* 7 Stats Cards (Section 5 Requirement) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Registered Donors</span>
          <p className="text-xl font-extrabold text-slate-900 mt-1">{stats.totalDonors || 0}</p>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Donations</span>
          <p className="text-xl font-extrabold text-slate-900 mt-1">{stats.totalDonations || 0}</p>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Available Food</span>
          <p className="text-xl font-extrabold text-emerald-600 mt-1">{stats.availableFood || 0}</p>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Pending Requests</span>
          <p className="text-xl font-extrabold text-amber-600 mt-1">{stats.pendingRequests || 0}</p>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Active Volunteers</span>
          <p className="text-xl font-extrabold text-blue-600 mt-1">{stats.activeVolunteers || 0}</p>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Completed Deliveries</span>
          <p className="text-xl font-extrabold text-purple-600 mt-1">{stats.completedDistributions || 0}</p>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm text-center col-span-2 sm:col-span-1">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Expired Donations</span>
          <p className="text-xl font-extrabold text-rose-600 mt-1">{stats.expiredDonations || 0}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('redistribution')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
            activeTab === 'redistribution'
              ? 'bg-purple-700 text-white shadow-md shadow-purple-700/20'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Central Redistribution Matrix ({redistributionList.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('verify')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
            activeTab === 'verify'
              ? 'bg-purple-700 text-white shadow-md shadow-purple-700/20'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>Inspect Donations ({donations.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('volunteers')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
            activeTab === 'volunteers'
              ? 'bg-purple-700 text-white shadow-md shadow-purple-700/20'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Volunteers ({volunteers.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('receivers')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
            activeTab === 'receivers'
              ? 'bg-purple-700 text-white shadow-md shadow-purple-700/20'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Beneficiaries ({receivers.length})</span>
        </button>
      </div>

      {/* CENTRAL REDISTRIBUTION MATRIX (Section 5 & 11 Requirement) */}
      {activeTab === 'redistribution' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="font-extrabold text-base text-slate-900">
                Centralized Food Redistribution Matrix
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Complete traceability: Available Food ➔ Where It Is ➔ Who Requested It ➔ Assigned Volunteer
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-400 uppercase tracking-wider font-extrabold border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4">Request Code</th>
                  <th className="py-3 px-4">Surplus Food Item</th>
                  <th className="py-3 px-4">Source (Donor)</th>
                  <th className="py-3 px-4">Destination (Receiver)</th>
                  <th className="py-3 px-4">Assigned Volunteer</th>
                  <th className="py-3 px-4">Status & Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {redistributionList.map((item) => (
                  <tr key={item.request_id} className="hover:bg-slate-50 transition">
                    <td className="py-3 px-4 font-mono font-bold text-slate-700">
                      {item.request_code}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{item.food_name}</div>
                      <div className="text-[11px] text-slate-500">
                        Claimed: <strong>{item.requested_quantity} {item.unit}</strong> • Rem: {item.available_quantity} {item.unit}
                      </div>
                      <span className={`inline-block mt-1 px-1.5 py-0.2 rounded text-[10px] font-bold ${item.freshness?.badgeColor || 'bg-slate-100'}`}>
                        {item.freshness?.label || 'Safe'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{item.donor_name}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                        {item.pickup_address}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{item.receiver_name}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                        {item.receiver_address}
                      </div>
                      <span className="text-[10px] font-semibold text-brand-700">
                        Straight-line distance: {item.routeDistanceKm == null ? 'Unavailable' : `${item.routeDistanceKm} km`}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {item.volunteer_name ? (
                        <div>
                          <div className="font-bold text-slate-900">{item.volunteer_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.volunteer_vehicle} • {item.volunteer_phone}
                          </div>
                          {item.assignment_id && item.request_status !== 'DELIVERED' && (
                            <button
                              onClick={() => onTrackDelivery(item.assignment_id)}
                              className="mt-1 text-[10px] text-amber-700 font-bold bg-amber-50 hover:bg-amber-100 px-2 py-0.5 rounded border border-amber-200 transition"
                            >
                              Track Live GPS
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-rose-600 font-bold text-[11px] bg-rose-50 px-2 py-0.5 rounded">
                          Unassigned
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="space-y-1">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          item.request_status === 'DELIVERED' ? 'bg-blue-100 text-blue-800' :
                          item.request_status === 'PICKED_UP' ? 'bg-amber-100 text-amber-800' :
                          item.request_status === 'VOLUNTEER_ASSIGNED' ? 'bg-purple-100 text-purple-800' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {item.request_status}
                        </span>

                        {!item.volunteer_name && item.request_status !== 'DELIVERED' && (
                          <div>
                            <button
                              onClick={() => setSelectedRequestToAssign(item)}
                              className="px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-bold text-[11px] transition shadow-sm"
                            >
                              Assign Volunteer
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* INSPECT & VERIFY DONATIONS TAB */}
      {activeTab === 'verify' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-extrabold text-base text-slate-900">
              Verify Food Safety & Donor Quality
            </h3>
            <span className="text-xs text-slate-500 font-semibold">
              Approve or reject surplus batches before volunteer dispatch
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {donations.map((d) => (
              <div key={d.id} className="p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hover:bg-slate-50 transition">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs text-slate-700">{d.donation_code}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${d.food_category === 'Veg' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                      {d.food_category}
                    </span>
                    <span className="text-xs text-slate-400">•</span>
                    <span className="text-xs text-slate-600 font-semibold">{d.donor_name}</span>
                  </div>

                  <h4 className="font-bold text-base text-slate-900 mt-1">
                    {d.food_name} ({d.available_quantity} {d.unit})
                  </h4>

                  <p className="text-xs text-slate-500 mt-1">
                    Prepared: {d.prep_date} at {d.prep_time} • Consume Before: <strong className="text-slate-800">{d.consume_before_time}</strong> • Storage: {d.storage_instructions}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {d.verification_status === 'APPROVED' ? (
                    <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> Verified Safe
                    </span>
                  ) : d.verification_status === 'REJECTED' ? (
                    <span className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1">
                      <XCircle className="w-4 h-4" /> Rejected
                    </span>
                  ) : (
                    <>
                      <button
                        onClick={() => handleVerifyDonation(d.id, 'APPROVED')}
                        className="px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-sm transition"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => setRejectingDonationId(d.id)}
                        className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs border border-rose-200 transition"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VOLUNTEERS DIRECTORY TAB */}
      {activeTab === 'volunteers' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-extrabold text-base text-slate-900">
              Registered Food Rescue Volunteers
            </h3>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700">
              {volunteers.length} Active Riders
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {volunteers.map((v) => (
              <div key={v.id} className="p-4 flex items-center justify-between hover:bg-slate-50 transition text-xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-extrabold text-sm">
                    🛵
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-slate-900">{v.full_name}</h4>
                    <p className="text-slate-500">{v.phone} • Vehicle: <strong>{v.vehicle_type}</strong></p>
                  </div>
                </div>

                <div className="text-right">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${v.is_available ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                    {v.is_available ? 'Online & Available' : 'Offline'}
                  </span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {v.total_deliveries} Missions • ⭐ {v.rating}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* RECEIVERS DIRECTORY TAB */}
      {activeTab === 'receivers' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-extrabold text-base text-slate-900">
              Registered Orphanages & Shelters
            </h3>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
              {receivers.length} Registered
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {receivers.map((r) => (
              <div key={r.id} className="p-4 flex items-center justify-between hover:bg-slate-50 transition text-xs">
                <div>
                  <h4 className="font-bold text-sm text-slate-900">{r.organization_name}</h4>
                  <p className="text-slate-500">{r.receiver_type} • Contact: {r.contact_person || r.full_name} ({r.phone})</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{r.address}</p>
                </div>

                <div className="text-right">
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold text-[10px]">
                    ~{r.beneficiary_count || 45} Beneficiaries
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ASSIGN VOLUNTEER MODAL */}
      {selectedRequestToAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 p-6 animate-in fade-in zoom-in-95 text-xs">
            
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-extrabold text-base text-slate-900">
                  Assign Volunteer to Mission
                </h3>
                <p className="text-xs text-slate-500">Request: {selectedRequestToAssign.request_code}</p>
              </div>
              <button
                onClick={() => setSelectedRequestToAssign(null)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {assignMsg && (
              <div className="my-3 p-2.5 rounded-xl bg-emerald-50 text-emerald-800 font-semibold">
                {assignMsg}
              </div>
            )}

            <form onSubmit={handleAssignVolunteer} className="space-y-4 my-4">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
                <p><strong>Food:</strong> {selectedRequestToAssign.food_name} ({selectedRequestToAssign.requested_quantity} {selectedRequestToAssign.unit})</p>
                <p><strong>Pickup:</strong> {selectedRequestToAssign.donor_name} ({selectedRequestToAssign.pickup_address})</p>
                <p><strong>Deliver To:</strong> {selectedRequestToAssign.receiver_name}</p>
              </div>

              {/* Volunteer Search Radius Filter (Part 5 Requirement) */}
              <div className="p-3 bg-purple-50 rounded-2xl border border-purple-100 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-extrabold text-purple-900 flex items-center gap-1.5">
                    <Radio className="w-4 h-4 text-purple-700 animate-pulse" />
                    Volunteer Search Radius:
                  </label>
                  <select
                    value={volunteerRadius}
                    onChange={(e) => setVolunteerRadius(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                    className="px-2 py-1 rounded-lg border border-purple-200 bg-white font-bold text-purple-900 text-xs shadow-sm"
                  >
                    <option value={2}>Within 2 KM</option>
                    <option value={5}>Within 5 KM (Default)</option>
                    <option value={10}>Within 10 KM</option>
                    <option value={20}>Within 20 KM</option>
                    <option value="all">All Distances</option>
                  </select>
                </div>
                <div className="text-[11px] text-purple-700 flex items-center justify-between">
                  <span>Found <strong>{nearbyVolunteers.length}</strong> available volunteers near pickup point.</span>
                  {loadingVolunteers && <span className="font-semibold text-purple-600 animate-pulse">Calculating proximity...</span>}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Select Volunteer (Or leave blank to Auto-Assign Nearest Available)
                </label>
                <select
                  value={selectedVolunteerId}
                  onChange={(e) => setSelectedVolunteerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="">⚡ Auto-Assign Nearest Available Volunteer ({nearbyVolunteers.length > 0
                    ? nearbyVolunteers[0].distanceToPickupKm != null
                      ? `${nearbyVolunteers[0].distanceToPickupKm} km away`
                      : 'GPS unavailable'
                    : 'Auto-Match'})</option>
                  {nearbyVolunteers.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.full_name} ({v.distanceToPickupKm != null ? `${v.distanceToPickupKm} km away` : 'GPS unavailable'}) • {v.vehicle_type} • {v.total_deliveries || 0} deliveries
                    </option>
                  ))}
                </select>
                {nearbyVolunteers.length === 0 && !loadingVolunteers && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    No active volunteers within {volunteerRadius} km. Try expanding the search radius above.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={assigning}
                className="w-full py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold shadow-md shadow-purple-700/20 transition disabled:opacity-50"
              >
                {assigning ? 'Assigning...' : 'Dispatch Volunteer'}
              </button>
            </form>

          </div>
        </div>
      )}

      {/* REJECT DONATION REASON MODAL */}
      {rejectingDonationId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="relative w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 border border-slate-100 text-xs">
            <h3 className="font-extrabold text-base text-slate-900">Reject Food Donation</h3>
            <p className="text-slate-500 mt-1">Specify safety/hygiene reason for rejecting this surplus food:</p>

            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              className="w-full p-2.5 my-3 rounded-xl border border-slate-200"
            />

            <div className="flex gap-2">
              <button
                onClick={() => handleVerifyDonation(rejectingDonationId, 'REJECTED', rejectionReason)}
                className="w-full py-2 rounded-xl bg-rose-600 text-white font-bold"
              >
                Confirm Rejection
              </button>
              <button
                onClick={() => setRejectingDonationId(null)}
                className="w-full py-2 rounded-xl bg-slate-100 text-slate-700 font-bold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
