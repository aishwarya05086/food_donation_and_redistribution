import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { socketService } from '../../services/socket';
import { 
  PlusCircle, 
  Clock, 
  CheckCircle2, 
  AlertTriangle, 
  UtensilsCrossed, 
  Trash2, 
  Edit3, 
  MapPin, 
  Phone, 
  ShieldCheck, 
  Layers, 
  TrendingUp,
  X,
  Navigation
} from 'lucide-react';
import LeafletMap from '../LeafletMap';

export default function DonorDashboard({ initialTab = 'overview', onTrackDelivery }) {
  const { user, userLocation } = useAuth();
  const [data, setData] = useState({ stats: {}, donations: [] });
  const [loading, setLoading] = useState(true);
  const [showDonateModal, setShowDonateModal] = useState(initialTab === 'donate');
  const [selectedDonationHistory, setSelectedDonationHistory] = useState(null);
  const [editingDonation, setEditingDonation] = useState(null);
  const [editQuantity, setEditQuantity] = useState('');
  const [smsHistory, setSmsHistory] = useState([]);

  // Dynamic Current Time Helper (prevents expired-by-default bug)
  const getDynamicTimes = () => {
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const currentHour = now.getHours();
    const currentMin = String(now.getMinutes()).padStart(2, '0');
    const prepTime = `${String(currentHour).padStart(2, '0')}:${currentMin}`;
    const consumeTime = `${String((currentHour + 4) % 24).padStart(2, '0')}:${currentMin}`;
    return { today, prepTime, consumeTime };
  };

  const dynamic = getDynamicTimes();

  // Form State for 15-field Donation Form
  const [formData, setFormData] = useState({
    food_name: '',
    food_category: 'Veg',
    food_type: 'Cooked Meals',
    available_quantity: '',
    unit: 'kg',
    prep_date: dynamic.today,
    prep_time: dynamic.prepTime,
    available_time: dynamic.prepTime,
    consume_before_time: dynamic.consumeTime,
    people_served: '',
    description: '',
    pickup_address: user?.address || 'Palace Cross Road, Bengaluru',
    pickup_lat: userLocation?.lat ?? '',
    pickup_lng: userLocation?.lng ?? '',
    donor_phone: user?.phone || '+91 98765 11111',
    storage_instructions: 'Keep warm in sealed container. Do not expose to direct sun.',
    safety_confirmed: true
  });
  const [foodImage, setFoodImage] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState({ type: '', text: '' });

  // Update pickup GPS coords when userLocation resolves
  useEffect(() => {
    if (userLocation?.lat != null && userLocation?.lng != null) {
      setFormData((prev) => ({
        ...prev,
        pickup_lat: userLocation.lat,
        pickup_lng: userLocation.lng,
        pickup_address: userLocation.address && userLocation.address !== 'Current GPS Location' ? userLocation.address : prev.pickup_address
      }));
    }
  }, [userLocation]);

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await api.getMyDonations();
      setData(res);
      const sms = await api.getSmsHistory();
      setSmsHistory(Array.isArray(sms) ? sms : []);
    } catch (err) {
      console.error('Failed to load donor data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Real-time synchronization via Socket.IO
  useEffect(() => {
    const socket = socketService.connect();

    const handleDonationUpdated = () => loadData();
    const handleRequestCreated = () => loadData();
    const handleDeliveryCompleted = () => loadData();

    socketService.on('donation:updated', handleDonationUpdated);
    socketService.on('request:created', handleRequestCreated);
    socketService.on('delivery:completed', handleDeliveryCompleted);

    return () => {
      socketService.off('donation:updated', handleDonationUpdated);
      socketService.off('request:created', handleRequestCreated);
      socketService.off('delivery:completed', handleDeliveryCompleted);
    };
  }, []);

  useEffect(() => {
    if (initialTab === 'donate') {
      setShowDonateModal(true);
    }
  }, [initialTab]);

  const handleOpenDonateModal = () => {
    const freshTimes = getDynamicTimes();
    setFormData((prev) => ({
      ...prev,
      prep_date: freshTimes.today,
      prep_time: freshTimes.prepTime,
      available_time: freshTimes.prepTime,
      consume_before_time: freshTimes.consumeTime,
      pickup_lat: userLocation?.lat ?? prev.pickup_lat,
      pickup_lng: userLocation?.lng ?? prev.pickup_lng
    }));
    setShowDonateModal(true);
  };

  const handleCreateDonation = async (e) => {
    e.preventDefault();
    setFormMsg({ type: '', text: '' });
    setSubmitting(true);

    try {
      const dataPayload = new FormData();
      Object.entries(formData).forEach(([k, v]) => {
        dataPayload.append(k, v);
      });
      if (foodImage) {
        dataPayload.append('food_image', foodImage);
      }

      await api.createDonation(dataPayload);
      setFormMsg({ type: 'success', text: 'Food donation submitted successfully! Visible to nearby NGOs & receivers in real-time.' });
      loadData();
      setTimeout(() => {
        setShowDonateModal(false);
        setFormMsg({ type: '', text: '' });
      }, 1200);
    } catch (err) {
      setFormMsg({ type: 'error', text: err.message || 'Failed to submit donation.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Step 6 Test: Update Quantity from Donor Dashboard (e.g. 25kg -> 20kg)
  const handleOpenEditModal = (donation) => {
    setEditingDonation(donation);
    setEditQuantity(donation.available_quantity);
  };

  const handleSaveEditQuantity = async (e) => {
    e.preventDefault();
    if (!editingDonation) return;

    try {
      await api.updateDonation(editingDonation.id, {
        available_quantity: parseFloat(editQuantity)
      });
      setEditingDonation(null);
      loadData();
    } catch (err) {
      alert('Error updating donation quantity: ' + err.message);
    }
  };

  const handleCancelDonation = async (id) => {
    if (!window.confirm('Are you sure you want to cancel this surplus food donation?')) return;
    try {
      await api.cancelDonation(id);
      loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleViewHistory = async (id) => {
    try {
      const details = await api.getDonationDetails(id);
      setSelectedDonationHistory(details);
    } catch (err) {
      alert(err.message);
    }
  };

  const { stats = {}, donations = [] } = data;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      
      {/* Top Banner & Quick Action */}
      <div className="bg-gradient-to-r from-brand-800 to-brand-600 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-wider font-extrabold text-brand-200">
            Donor Dashboard
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">
            {user?.profile?.organization_name || user?.full_name}
          </h1>
          <p className="text-xs sm:text-sm text-brand-100 mt-1 max-w-xl">
            Register surplus food from banquets, kitchens, and events. Our smart food safety engine connects you to nearest orphanages and verified NGOs.
          </p>
        </div>

        <button
          onClick={handleOpenDonateModal}
          className="px-5 py-3 rounded-2xl bg-white text-brand-800 hover:bg-brand-50 font-bold text-xs sm:text-sm shadow-lg shadow-black/10 flex items-center gap-2 transition transform hover:scale-105 shrink-0"
        >
          <PlusCircle className="w-5 h-5 text-brand-600" />
          <span>Donate Surplus Food</span>
        </button>
      </div>

      {/* 5 Stats Cards (Section 3 requirement) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Total Donations</span>
            <UtensilsCrossed className="w-4 h-4 text-brand-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
            {stats.totalDonations || 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {stats.totalKgDonated || 0} kg surplus offered
          </p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Available Food</span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-emerald-600 mt-2">
            {stats.availableFood || 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Ready for receiver claim</p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Completed</span>
            <CheckCircle2 className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-blue-600 mt-2">
            {stats.completedDonations || 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {stats.totalKgDistributed || 0} kg delivered
          </p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Pending Pickups</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-amber-600 mt-2">
            {stats.pendingPickups || 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Volunteer assigned/transit</p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Expired / Claimed</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-rose-600 mt-2">
            {stats.expiredOrCancelled || 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Allocated or expired</p>
        </div>
      </div>

      {/* SMS notification history */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100">
          <h3 className="font-extrabold text-base text-slate-900">SMS Notification History</h3>
        </div>
        {smsHistory.length === 0 ? (
          <div className="p-5 text-xs text-slate-500">
            No SMS notifications yet. SMS status will appear here as PENDING, SENT, or FAILED.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {smsHistory.slice(0, 8).map((sms) => (
              <div key={sms.id} className="p-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-800">{sms.event_type.replaceAll('_', ' ')}</p>
                  <p className="text-[11px] text-slate-500 mt-1">{sms.message}</p>
                  {sms.error_message && <p className="text-[11px] text-rose-600 mt-1">{sms.error_message}</p>}
                </div>
                <span className={`text-[10px] font-bold px-2 py-1 rounded-full ${
                  sms.status === 'SENT' ? 'bg-emerald-100 text-emerald-700' :
                  sms.status === 'FAILED' ? 'bg-rose-100 text-rose-700' :
                  'bg-amber-100 text-amber-700'
                }`}>{sms.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Food Donations List / Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UtensilsCrossed className="w-5 h-5 text-brand-600" />
            <h3 className="font-extrabold text-base text-slate-900">
              Registered Food Donations
            </h3>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              {donations.length} records
            </span>
          </div>

          <button
            onClick={handleOpenDonateModal}
            className="text-xs font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add Donation</span>
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading food donations...</div>
        ) : donations.length === 0 ? (
          <div className="py-16 text-center">
            <span className="text-4xl">🍲</span>
            <p className="font-bold text-slate-800 text-sm mt-3">No Surplus Donations Listed Yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Whenever you have excess food from weddings, restaurant buffets, or events, list it here to feed nearby people in need.
            </p>
            <button
              onClick={handleOpenDonateModal}
              className="mt-4 px-4 py-2 rounded-xl bg-brand-600 text-white font-bold text-xs"
            >
              List Surplus Food
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-400 uppercase tracking-wider font-extrabold border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4">Donation Code</th>
                  <th className="py-3 px-4">Food Item</th>
                  <th className="py-3 px-4">Available Quantity</th>
                  <th className="py-3 px-4">Freshness & Safe Hours</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {donations.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3 px-4 font-mono font-bold text-slate-700">
                      {d.donation_code}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{d.food_name}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <span className={`px-1.5 py-0.2 rounded font-semibold text-[10px] ${d.food_category === 'Veg' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                          {d.food_category}
                        </span>
                        <span>•</span>
                        <span>{d.food_type}</span>
                        <span>•</span>
                        <span>Serves ~{d.people_served || 25} people</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-extrabold text-slate-900 text-sm">
                          {d.available_quantity} / {d.initial_quantity} {d.unit}
                        </span>
                        {d.status === 'AVAILABLE' && (
                          <button
                            onClick={() => handleOpenEditModal(d)}
                            title="Edit available quantity (Real-time sync test)"
                            className="p-1 hover:bg-slate-200 rounded text-slate-500 hover:text-brand-700 transition"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-col gap-1">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${d.freshness?.badgeColor || 'bg-slate-100 text-slate-700'}`}>
                          {d.freshness?.label || 'Fresh'}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          Consume by: {d.consume_before_time}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                        d.status === 'AVAILABLE' ? 'bg-emerald-100 text-emerald-800' :
                        d.status === 'PARTIALLY_CLAIMED' ? 'bg-teal-100 text-teal-800' :
                        d.status === 'PENDING_PICKUP' ? 'bg-amber-100 text-amber-800' :
                        d.status === 'COMPLETED' ? 'bg-blue-100 text-blue-800' :
                        d.status === 'FULLY_ALLOCATED' ? 'bg-purple-100 text-purple-800' :
                        'bg-rose-100 text-rose-800'
                      }`}>
                        {d.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5">
                      <button
                        onClick={() => handleOpenEditModal(d)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] transition"
                      >
                        Edit Qty
                      </button>

                      <button
                        onClick={() => handleViewHistory(d.id)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] transition"
                      >
                        History
                      </button>

                      {d.status === 'AVAILABLE' && (
                        <button
                          onClick={() => handleCancelDonation(d.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px] transition"
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* EDIT QUANTITY MODAL (STEP 6-7 TEST REQUIREMENT) */}
      {editingDonation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="relative w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 border border-slate-100 text-xs">
            <h3 className="font-extrabold text-base text-slate-900">
              Update Donation Quantity
            </h3>
            <p className="text-slate-500 mt-1">
              {editingDonation.food_name} ({editingDonation.donation_code})
            </p>

            <form onSubmit={handleSaveEditQuantity} className="space-y-4 my-4">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Available Quantity ({editingDonation.unit})
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  required
                  value={editQuantity}
                  onChange={(e) => setEditQuantity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base font-extrabold text-slate-900"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Changes sync immediately across the Receiver and NGO dashboards via Socket.IO.
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold"
                >
                  Save & Broadcast
                </button>
                <button
                  type="button"
                  onClick={() => setEditingDonation(null)}
                  className="w-full py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 15-FIELD DONATE SURPLUS FOOD MODAL (Section 3 Requirement) */}
      {showDonateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-8 animate-in fade-in zoom-in-95">
            
            {/* Modal Header */}
            <div className="p-6 bg-gradient-to-r from-brand-700 to-brand-600 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-brand-200">
                  Food Donation Submission
                </span>
                <h3 className="font-extrabold text-xl">Donate Surplus Food Form</h3>
                <p className="text-xs text-brand-100 mt-0.5">
                  Hotels, Restaurants, Marriage Halls & Caterers
                </p>
              </div>
              <button
                onClick={() => setShowDonateModal(false)}
                className="p-1.5 rounded-full hover:bg-white/20 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formMsg.text && (
              <div className={`mx-6 mt-4 p-3 rounded-xl text-xs font-medium ${formMsg.type === 'success' ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-rose-50 border border-rose-200 text-rose-800'}`}>
                {formMsg.text}
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleCreateDonation} className="p-6 space-y-4 max-h-[70vh] overflow-y-auto text-xs">
              
              {/* Field 1: Food Name */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">1. Food Name / Dish Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Vegetable Rice / South Indian Wedding Feast"
                  value={formData.food_name}
                  onChange={(e) => setFormData({ ...formData, food_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:ring-2 focus:ring-brand-500 font-medium"
                />
              </div>

              {/* Field 2 & 3: Category & Type */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">2. Food Category *</label>
                  <select
                    value={formData.food_category}
                    onChange={(e) => setFormData({ ...formData, food_category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="Veg">Vegetarian (Pure Veg)</option>
                    <option value="Non-Veg">Non-Vegetarian</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">3. Food Type *</label>
                  <select
                    value={formData.food_type}
                    onChange={(e) => setFormData({ ...formData, food_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option>Cooked Meals</option>
                    <option>Raw Groceries & Grains</option>
                    <option>Bakery & Bread</option>
                    <option>Packaged / Canned Food</option>
                    <option>Fruits & Vegetables</option>
                  </select>
                </div>
              </div>

              {/* Field 4 & 9: Available Quantity & People Served */}
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="font-bold text-slate-700 block mb-1">4. Available Quantity *</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      required
                      placeholder="e.g. 25"
                      value={formData.available_quantity}
                      onChange={(e) => {
                        const qty = parseFloat(e.target.value) || 0;
                        setFormData({
                          ...formData,
                          available_quantity: e.target.value,
                          people_served: Math.round(qty * 2.5)
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-extrabold text-sm"
                    />
                    <select
                      value={formData.unit}
                      onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold"
                    >
                      <option>kg</option>
                      <option>servings</option>
                      <option>packets</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">9. People It Can Serve</label>
                  <input
                    type="number"
                    placeholder="65"
                    value={formData.people_served}
                    onChange={(e) => setFormData({ ...formData, people_served: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              {/* Field 5, 6, 7, 8: Prep Date, Prep Time, Availability Time, Consume Before Time */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <span className="font-extrabold text-[11px] text-brand-700 uppercase tracking-wider block">
                  Food Safety & Time Windows
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">5. Prep Date *</label>
                    <input
                      type="date"
                      required
                      value={formData.prep_date}
                      onChange={(e) => setFormData({ ...formData, prep_date: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">6. Prep Time *</label>
                    <input
                      type="time"
                      required
                      value={formData.prep_time}
                      onChange={(e) => setFormData({ ...formData, prep_time: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">7. Available Time</label>
                    <input
                      type="time"
                      value={formData.available_time}
                      onChange={(e) => setFormData({ ...formData, available_time: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-red-600 block mb-1">8. Consume Before *</label>
                    <input
                      type="time"
                      required
                      value={formData.consume_before_time}
                      onChange={(e) => setFormData({ ...formData, consume_before_time: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border border-red-300 bg-red-50 text-red-900 font-extrabold"
                    />
                  </div>
                </div>
              </div>

              {/* Field 10 & 11: Description & Image Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">10. Food Description</label>
                  <textarea
                    rows={3}
                    placeholder="e.g. Prepared cleanly for banquet guests; surplus sealed in hot stainless steel food containers."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">11. Food Photo Upload (Optional)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setFoodImage(e.target.files[0])}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Upload an authentic picture of the food containers for NGO verification.
                  </p>
                </div>
              </div>

              {/* Field 12, 13, 14: Pickup Address, GPS Pin, Phone */}
              <div className="space-y-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">12. Pickup Address *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Royal Grand Convention Hall, Palace Cross Rd, Bengaluru"
                    value={formData.pickup_address}
                    onChange={(e) => setFormData({ ...formData, pickup_address: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>

                {/* Field 13: GPS Pin Drop & Map */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">13. GPS Pickup Location (Pin Drop) *</label>
                    <span className="text-[11px] text-brand-600 font-mono font-bold">
                      {formData.pickup_lat !== '' && formData.pickup_lng !== ''
                        ? `${Number(formData.pickup_lat).toFixed(4)}, ${Number(formData.pickup_lng).toFixed(4)}`
                        : 'Click the map to set coordinates'}
                    </span>
                  </div>
                  <div className="h-44 rounded-xl overflow-hidden border border-slate-200">
                    <LeafletMap
                      center={
                        formData.pickup_lat !== '' && formData.pickup_lng !== ''
                          ? [Number(formData.pickup_lat), Number(formData.pickup_lng)]
                          : [12.9716, 77.5946]
                      }
                      zoom={14}
                      markers={[{
                        lat: formData.pickup_lat,
                        lng: formData.pickup_lng,
                        title: 'Food Pickup Location',
                        type: 'donor',
                        popup: 'Pickup Point: ' + formData.pickup_address
                      }]}
                      onLocationSelect={(lat, lng) => {
                        setFormData((prev) => ({ ...prev, pickup_lat: lat, pickup_lng: lng }));
                      }}
                      style={{ height: '176px' }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">14. Contact Phone Number *</label>
                    <input
                      type="tel"
                      required
                      value={formData.donor_phone}
                      onChange={(e) => setFormData({ ...formData, donor_phone: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">15. Storage Instructions</label>
                    <input
                      type="text"
                      value={formData.storage_instructions}
                      onChange={(e) => setFormData({ ...formData, storage_instructions: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                </div>
              </div>

              {/* Safety Declaration Checkbox */}
              <div className="p-3 bg-brand-50 rounded-xl border border-brand-200 flex items-start gap-2">
                <input
                  type="checkbox"
                  id="safety_check"
                  required
                  checked={formData.safety_confirmed}
                  onChange={(e) => setFormData({ ...formData, safety_confirmed: e.target.checked })}
                  className="mt-0.5 rounded text-brand-600 focus:ring-brand-500"
                />
                <label htmlFor="safety_check" className="text-[11px] text-brand-900 leading-snug">
                  <strong>Food Safety Confirmation:</strong> I confirm this food was prepared hygienically, stored under food-grade safety conditions, and is wholesome for consumption.
                </label>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold text-sm shadow-lg shadow-brand-600/30 transition disabled:opacity-50"
              >
                {submitting ? 'Submitting Food Donation...' : 'Publish Surplus Food Donation'}
              </button>
            </form>

          </div>
        </div>
      )}

      {/* History Audit Modal */}
      {selectedDonationHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl p-6 border border-slate-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-extrabold text-base text-slate-900">
                  Donation Audit History: {selectedDonationHistory.donation_code}
                </h3>
                <p className="text-xs text-slate-500">{selectedDonationHistory.food_name}</p>
              </div>
              <button
                onClick={() => setSelectedDonationHistory(null)}
                className="p-1 rounded-full hover:bg-slate-100"
              >
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div className="my-4 max-h-60 overflow-y-auto space-y-3">
              {selectedDonationHistory.history?.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">No audit logs recorded.</p>
              ) : (
                selectedDonationHistory.history?.map((h) => (
                  <div key={h.id} className="p-3 bg-slate-50 rounded-xl text-xs border border-slate-100">
                    <div className="flex items-center justify-between font-bold text-slate-700">
                      <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-brand-100 text-brand-800">
                        {h.event_type}
                      </span>
                      <span className="text-[10px] text-slate-400">{h.created_at}</span>
                    </div>
                    <p className="text-slate-600 mt-1">{h.description}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">By: {h.actor_name} ({h.actor_role})</p>
                  </div>
                ))
              )}
            </div>

            <button
              onClick={() => setSelectedDonationHistory(null)}
              className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
            >
              Close
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
