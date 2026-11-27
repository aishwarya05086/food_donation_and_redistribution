import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { X, Lock, Mail, User, Phone, MapPin, Building, ShieldCheck, Bike, Sparkles } from 'lucide-react';

export default function AuthModal({ isOpen, onClose, initialRole = 'DONOR', initialMode = 'login' }) {
  const { login, register, userLocation, locationError, requestLocation } = useAuth();
  const [mode, setMode] = useState(initialMode); // 'login' | 'register'
  const [role, setRole] = useState(initialRole);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Form State
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    address: 'Bengaluru Central, Karnataka',
    // Donor
    organization_name: '',
    donor_type: 'Restaurant',
    license_or_reg_number: '',
    fssai_number: '',
    // Receiver
    receiver_type: 'Orphanage',
    beneficiary_count: 50,
    contact_person: '',
    // NGO
    ngo_name: '',
    registration_number: '',
    darpan_id: '',
    mission_statement: '',
    operating_areas: 'Bengaluru Urban & Rural',
    // Volunteer
    vehicle_available: 1,
    vehicle_type: 'Bike',
    service_radius_km: 15
  });

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setRole(initialRole);
    if (initialRole === 'ADMIN') setMode('login');
    setError('');
    if (initialMode === 'register') {
      requestLocation();
    }
  }, [isOpen, initialMode, initialRole, requestLocation]);

  const demoAccounts = {
    DONOR: { email: 'donor@zerohunger.org', pass: 'password123', label: 'Royal Grand Marriage Hall' },
    RECEIVER: { email: 'receiver@zerohunger.org', pass: 'password123', label: 'Hope Haven Orphanage' },
    NGO: { email: 'ngo@zerohunger.org', pass: 'password123', label: 'Feeding Hands Foundation' },
    VOLUNTEER: { email: 'volunteer@zerohunger.org', pass: 'password123', label: 'Rahul Sharma (Bike)' }
  };

  const handleDemoFill = (selectedRole = role) => {
    const creds = demoAccounts[selectedRole] || demoAccounts.DONOR;
    setRole(selectedRole);
    setMode('login');
    setFormData((prev) => ({
      ...prev,
      email: creds.email,
      password: creds.pass
    }));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (mode === 'login') {
        await login(formData.email, formData.password, role);
      } else {
        if (role === 'ADMIN') {
          throw new Error('Administrator accounts cannot be registered publicly.');
        }
        await register({
          ...formData,
          role
        });
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Authentication failed. Please check credentials.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-8 animate-in fade-in zoom-in-95">
        
        {/* Header Banner */}
        <div className="p-6 bg-gradient-to-r from-brand-700 to-brand-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center text-xl">
              🍲
            </div>
            <div>
              <h3 className="font-extrabold text-lg tracking-tight">
                {mode === 'login' ? 'Sign In to Your Account' : 'Register New Account'}
              </h3>
              <p className="text-xs text-brand-100">
                Zero Hunger Hub – Role Based Access
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 text-white/80 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Role Tabs */}
        <div className="px-6 pt-5 pb-2">
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
            Select Active Role
          </label>
          <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 p-1 bg-slate-100 rounded-xl">
            {['DONOR', 'RECEIVER', 'NGO', 'VOLUNTEER', 'ADMIN'].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => { setRole(r); if (r === 'ADMIN') setMode('login'); setError(''); }}
                className={`py-2 text-[11px] font-bold rounded-lg transition ${
                  role === r
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {/* Demo Fast-Fill Button (excluded for administrators) */}
        {role !== 'ADMIN' && (
        <div className="px-6 py-2">
          <button
            type="button"
            onClick={() => handleDemoFill(role)}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold transition"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>Fill Demo Credentials for <strong>{role}</strong></span>
          </button>
        </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="mx-6 mt-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[60vh] overflow-y-auto">
          
          {mode === 'register' && (
            <>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Full Name / Contact Person *</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. Vikram Singhania"
                    value={formData.full_name}
                    onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Phone Number *</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="tel"
                    required
                    placeholder="+91 98765 43210"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>

              {/* Role specific registration inputs */}
              {role === 'DONOR' && (
                <div className="space-y-3 p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-[11px] font-bold text-brand-700 uppercase">Donor Profile</span>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">Organization / Hotel Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Royal Grand Palace Marriage Hall"
                      value={formData.organization_name}
                      onChange={(e) => setFormData({ ...formData, organization_name: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Donor Type</label>
                      <select
                        value={formData.donor_type}
                        onChange={(e) => setFormData({ ...formData, donor_type: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                      >
                        <option>Hotel</option>
                        <option>Restaurant</option>
                        <option>Marriage Hall</option>
                        <option>Event Organizer</option>
                        <option>Individual</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">FSSAI / Reg License</label>
                      <input
                        type="text"
                        placeholder="e.g. 11223344556677"
                        value={formData.fssai_number}
                        onChange={(e) => setFormData({ ...formData, fssai_number: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {role === 'RECEIVER' && (
                <div className="space-y-3 p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-[11px] font-bold text-blue-700 uppercase">Receiver Profile</span>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">Shelter / Organization Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Hope Haven Children Orphanage"
                      value={formData.organization_name}
                      onChange={(e) => setFormData({ ...formData, organization_name: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Receiver Type</label>
                      <select
                        value={formData.receiver_type}
                        onChange={(e) => setFormData({ ...formData, receiver_type: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                      >
                        <option>Orphanage</option>
                        <option>Old Age Home</option>
                        <option>Charitable Organization</option>
                        <option>People in Need</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">People / Beneficiaries</label>
                      <input
                        type="number"
                        placeholder="65"
                        value={formData.beneficiary_count}
                        onChange={(e) => setFormData({ ...formData, beneficiary_count: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {role === 'NGO' && (
                <div className="space-y-3 p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-[11px] font-bold text-purple-700 uppercase">NGO Foundation Profile</span>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">NGO Legal Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Feeding Hands Relief Foundation"
                      value={formData.ngo_name}
                      onChange={(e) => setFormData({ ...formData, ngo_name: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Darpan / NGO ID</label>
                      <input
                        type="text"
                        placeholder="KA/2021/0291"
                        value={formData.darpan_id}
                        onChange={(e) => setFormData({ ...formData, darpan_id: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Registration No</label>
                      <input
                        type="text"
                        placeholder="REG-4509"
                        value={formData.registration_number}
                        onChange={(e) => setFormData({ ...formData, registration_number: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {role === 'VOLUNTEER' && (
                <div className="space-y-3 p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-[11px] font-bold text-amber-700 uppercase">Volunteer Vehicle & Service</span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Vehicle Type</label>
                      <select
                        value={formData.vehicle_type}
                        onChange={(e) => setFormData({ ...formData, vehicle_type: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                      >
                        <option>Bike</option>
                        <option>Scooter</option>
                        <option>Car</option>
                        <option>Van</option>
                        <option>None</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Service Radius (km)</label>
                      <input
                        type="number"
                        placeholder="15"
                        value={formData.service_radius_km}
                        onChange={(e) => setFormData({ ...formData, service_radius_km: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Premises Address</label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    placeholder="e.g. Palace Cross Road, Bengaluru"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-700">
                    {userLocation
                      ? `Location captured: ${userLocation.lat.toFixed(6)}, ${userLocation.lng.toFixed(6)}`
                      : 'Capture your location to enable nearby food matching.'}
                  </p>
                  {locationError && (
                    <p className="text-xs text-rose-700 mt-1" role="status">{locationError}</p>
                  )}
                  {userLocation?.isManual && (
                    <p className="text-[11px] text-slate-500 mt-1">Using manually selected map coordinates.</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={requestLocation}
                  className="shrink-0 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {userLocation ? 'Refresh GPS' : 'Get GPS'}
                </button>
              </div>
            </>
          )}

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Email Address *</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="email"
                required
                placeholder="name@organization.org"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Password *</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="password"
                required
                placeholder="••••••••"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-brand-600/30 transition disabled:opacity-50 mt-4"
          >
            {loading ? 'Please wait...' : mode === 'login' ? `Sign In as ${role}` : `Register as ${role}`}
          </button>
        </form>

        {/* Toggle Mode Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 text-center text-xs text-slate-600">
          {role === 'ADMIN' ? (
            <span className="text-slate-500">Authorized administrator access only</span>
          ) : mode === 'login' ? (
            <span>
              Don't have an account yet?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  if (!userLocation) requestLocation();
                }}
                className="font-bold text-brand-600 hover:text-brand-700 hover:underline"
              >
                Register as {role}
              </button>
            </span>
          ) : (
            <span>
              Already registered?{' '}
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); }}
                className="font-bold text-brand-600 hover:text-brand-700 hover:underline"
              >
                Sign In here
              </button>
            </span>
          )}
        </div>

      </div>
    </div>
  );
}
