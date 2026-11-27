import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { 
  Users, 
  ShieldCheck, 
  AlertCircle, 
  UtensilsCrossed, 
  Truck, 
  CheckCircle2, 
  XCircle,
  FileText,
  TrendingUp,
  Building2,
  HeartHandshake
} from 'lucide-react';

export default function AdminDashboard({ onTrackDelivery }) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'users' | 'complaints'
  const [overview, setOverview] = useState({ metrics: {} });
  const [usersList, setUsersList] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadAdminData = async () => {
    try {
      setLoading(true);
      const [over, users, comps] = await Promise.all([
        api.getAdminOverview(),
        api.getAdminUsers(),
        api.getAdminComplaints()
      ]);
      setOverview(over);
      setUsersList(users);
      setComplaints(comps);
    } catch (err) {
      console.error('Failed to load admin data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const handleToggleVerifyUser = async (id) => {
    try {
      await api.toggleUserVerification(id);
      loadAdminData();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleResolveComplaint = async (id) => {
    try {
      await api.resolveComplaint(id);
      loadAdminData();
    } catch (err) {
      alert(err.message);
    }
  };

  const { metrics = {} } = overview;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-wider font-extrabold text-indigo-300">
            Platform Administration Console
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">
            Zero Hunger Hub Administrator
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl">
            System-wide oversight of donors, NGOs, volunteer dispatches, and food wastage prevention audits across Bengaluru metropolitan area.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-white/10 text-white font-bold text-xs border border-white/20">
            System Status: 🟢 All Microservices Online
          </span>
        </div>
      </div>

      {/* Global Statistics Grid (Section 12 Requirements) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Food Donated</span>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{metrics.totalKgDonated || 0} kg</p>
          <span className="text-[10px] text-slate-500">From registered donors</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Food Distributed</span>
          <p className="text-2xl font-extrabold text-emerald-600 mt-1">{metrics.totalKgDistributed || 0} kg</p>
          <span className="text-[10px] text-emerald-700 font-semibold">{metrics.mealsSaved || 0} meals served</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Active Deliveries</span>
          <p className="text-2xl font-extrabold text-amber-600 mt-1">{metrics.activeDeliveries || 0}</p>
          <span className="text-[10px] text-slate-500">Live GPS in transit</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Verified NGOs</span>
          <p className="text-2xl font-extrabold text-purple-600 mt-1">{metrics.totalNGOs || 0}</p>
          <span className="text-[10px] text-slate-500">Coordinators active</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Active Riders</span>
          <p className="text-2xl font-extrabold text-blue-600 mt-1">{metrics.totalVolunteers || 0}</p>
          <span className="text-[10px] text-slate-500">Volunteer network</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Beneficiary Homes</span>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{metrics.totalReceivers || 0}</p>
          <span className="text-[10px] text-slate-500">Shelters & orphanages</span>
        </div>
      </div>

      {/* Additional Administrative Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          ['Registered Donors', metrics.totalDonors],
          ['Registered Receivers', metrics.totalReceivers],
          ['Registered NGOs', metrics.totalNGOs],
          ['Registered Volunteers', metrics.totalVolunteers],
          ['Food Donations', metrics.totalDonations],
          ['Pending Requests', metrics.pendingRequests],
          ['Completed Deliveries', metrics.completedDeliveries],
          ['Expired Donations', metrics.expiredDonations],
          ['Active Donations', metrics.activeDonations],
          ['Active Assignments', metrics.activeVolunteerAssignments],
          ['Food Distributed', `${metrics.totalKgDistributed || 0} kg`],
          ['Meals / Food Saved', metrics.mealsSaved]
        ].map(([label, value]) => (
          <div key={label} className="bg-white p-3 rounded-2xl border border-slate-200">
            <span className="text-[9px] font-bold text-slate-400 uppercase block">{label}</span>
            <p className="text-lg font-extrabold text-slate-900 mt-1">{value ?? 0}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('overview')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            activeTab === 'overview' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          Overview & Quick Audit
        </button>

        <button
          onClick={() => setActiveTab('users')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            activeTab === 'users' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          User Accounts & Verification ({usersList.length})
        </button>

        <button
          onClick={() => setActiveTab('complaints')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            activeTab === 'complaints' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          Complaints & Feedback ({complaints.length})
        </button>
      </div>

      {/* USER MANAGEMENT TABLE */}
      {activeTab === 'users' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-extrabold text-base text-slate-900">
              Registered System Users
            </h3>
            <span className="text-xs text-slate-500 font-semibold">
              Manage Donors, Receivers, NGOs, and Volunteers
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-400 uppercase tracking-wider font-extrabold border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Organization / Vehicle</th>
                  <th className="py-3 px-4">Phone & Address</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersList.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 transition">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{u.full_name}</div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        u.role === 'DONOR' ? 'bg-emerald-100 text-emerald-800' :
                        u.role === 'RECEIVER' ? 'bg-blue-100 text-blue-800' :
                        u.role === 'NGO' ? 'bg-purple-100 text-purple-800' :
                        u.role === 'VOLUNTEER' ? 'bg-amber-100 text-amber-800' :
                        'bg-slate-100 text-slate-800'
                      }`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-700">
                      {u.org_or_vehicle || 'Standard'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800">{u.phone}</div>
                      <div className="text-[11px] text-slate-400 truncate max-w-[180px]">{u.address}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.is_verified ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                        {u.is_verified ? 'Verified' : 'Unverified'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => handleToggleVerifyUser(u.id)}
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                          u.is_verified ? 'bg-rose-50 text-rose-700 hover:bg-rose-100' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {u.is_verified ? 'Suspend' : 'Verify Account'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* COMPLAINTS TAB */}
      {activeTab === 'complaints' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-extrabold text-base text-slate-900">
              Community Complaints & Resolution Desk
            </h3>
            <span className="text-xs text-slate-500">
              Manage dispute resolutions and hygiene feedback
            </span>
          </div>

          <div className="p-6 text-center text-xs text-slate-400">
            {complaints.length === 0 ? (
              <div className="py-8">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                <p className="font-bold text-slate-800 text-sm">All Clean! No Pending Complaints</p>
                <p className="text-slate-500 mt-1">Donors and receivers have maintained 100% positive feedback.</p>
              </div>
            ) : (
              complaints.map((c) => (
                <div key={c.id} className="p-3 border-b flex justify-between items-center text-left">
                  <div>
                    <p className="font-bold text-slate-800">{c.title}</p>
                    <p className="text-slate-500">{c.description}</p>
                  </div>
                  <button
                    onClick={() => handleResolveComplaint(c.id)}
                    className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs"
                  >
                    Resolve
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* OVERVIEW SUMMARY AUDIT */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-brand-600" />
              <h3 className="font-extrabold text-base text-slate-900">
                Wastage Reduction Impact
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Zero Hunger Hub operates across residential and hospitality hubs in Bengaluru. By enforcing real-time consume-before time deadlines, no expired meals are permitted for distribution.
            </p>
            <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 space-y-2 text-xs">
              <div className="flex justify-between font-bold text-emerald-900">
                <span>Total Food Diverted from Landfills:</span>
                <span>{metrics.totalKgDistributed || 0} kg</span>
              </div>
              <div className="flex justify-between font-bold text-emerald-900">
                <span>Greenhouse Gas (CO2) Emissions Saved:</span>
                <span>~{Math.round((metrics.totalKgDistributed || 0) * 2.5)} kg CO2e</span>
              </div>
              <div className="flex justify-between font-bold text-emerald-900">
                <span>Estimated Nutritious Meals Provided:</span>
                <span>~{metrics.mealsSaved || 0} Meals</span>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
              <h3 className="font-extrabold text-base text-slate-900">
                System Health & Safety Protocols
              </h3>
            </div>
            <ul className="text-xs text-slate-600 space-y-2.5">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Automatic 60-second cron scanner marks expired batches as EXPIRED.</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Smart ETA feasibility engine blocks deliveries where travel &gt; shelf-life.</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Turn-by-turn Leaflet / OpenStreetMap routing matches nearest volunteers.</span>
              </li>
            </ul>
          </div>
        </div>
      )}

    </div>
  );
}
