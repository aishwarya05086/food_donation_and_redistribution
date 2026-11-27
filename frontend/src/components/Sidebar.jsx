import React from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  LayoutDashboard, 
  PlusCircle, 
  UtensilsCrossed, 
  Compass, 
  ShoppingBag, 
  Truck, 
  CheckCircle2, 
  FileText, 
  Users, 
  AlertCircle,
  Clock,
  HeartHandshake,
  Layers
} from 'lucide-react';

export default function Sidebar({ activeTab, setActiveTab }) {
  const { user } = useAuth();
  if (!user) return null;

  const role = user.role;

  const navItems = {
    DONOR: [
      { id: 'overview', label: 'Donor Dashboard', icon: LayoutDashboard },
      { id: 'donate', label: 'Donate Surplus Food', icon: PlusCircle },
      { id: 'my_donations', label: 'My Food Donations', icon: UtensilsCrossed },
      { id: 'reports', label: 'Wastage Reports', icon: FileText }
    ],
    RECEIVER: [
      { id: 'overview', label: 'Nearby Surplus Food', icon: Compass },
      { id: 'map_discovery', label: 'Map Discovery', icon: Layers },
      { id: 'my_requests', label: 'My Requests & Orders', icon: ShoppingBag },
      { id: 'reports', label: 'Nutrition & Impact', icon: FileText }
    ],
    NGO: [
      { id: 'overview', label: 'NGO Dashboard', icon: LayoutDashboard },
      { id: 'pending_donations', label: 'Verify Donations', icon: CheckCircle2 },
      { id: 'central_redistribution', label: 'Central Redistribution', icon: Layers },
      { id: 'assign_volunteers', label: 'Assign Volunteers', icon: Truck },
      { id: 'receivers', label: 'Beneficiary Directory', icon: HeartHandshake },
      { id: 'reports', label: 'Redistribution Reports', icon: FileText }
    ],
    VOLUNTEER: [
      { id: 'overview', label: 'Available Tasks', icon: Compass },
      { id: 'my_deliveries', label: 'Active Delivery Tasks', icon: Truck },
      { id: 'history', label: 'Delivery History', icon: CheckCircle2 },
      { id: 'reports', label: 'My Performance', icon: FileText }
    ],
    ADMIN: [
      { id: 'overview', label: 'Global Dashboard', icon: LayoutDashboard },
      { id: 'users', label: 'User Management', icon: Users },
      { id: 'central_redistribution', label: 'Audit Redistribution', icon: Layers },
      { id: 'complaints', label: 'Complaints Desk', icon: AlertCircle },
      { id: 'reports', label: 'System Analytics', icon: FileText }
    ]
  };

  const currentNav = navItems[role] || navItems.DONOR;

  return (
    <aside className="w-64 bg-slate-900 text-white min-h-[calc(100vh-4rem)] flex flex-col justify-between p-4 shadow-xl select-none">
      <div className="space-y-6">
        
        {/* User Role Card */}
        <div className="p-3.5 bg-slate-800/80 border border-slate-700/60 rounded-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-600/30 border border-brand-500/40 flex items-center justify-center text-brand-400 font-bold text-lg">
              {user.full_name?.charAt(0) || 'U'}
            </div>
            <div className="overflow-hidden">
              <p className="font-bold text-sm text-slate-100 truncate">{user.full_name}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  {user.role}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-1.5">
          <div className="px-3 pb-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            Menu Navigation
          </div>
          {currentNav.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium text-xs sm:text-sm transition-all duration-200 ${
                  isActive
                    ? 'bg-brand-600 text-white font-bold shadow-lg shadow-brand-600/30'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Food Safety & Zero Waste Badge */}
      <div className="mt-6 pt-4 border-t border-slate-800 text-center">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-950/80 border border-brand-800/50 text-brand-400 text-[11px] font-semibold">
          <span>🌱</span>
          <span>Zero Hunger Mission</span>
        </div>
        <p className="text-[11px] text-slate-500 mt-2 font-medium">
          Bengaluru Urban Food Network
        </p>
      </div>
    </aside>
  );
}
