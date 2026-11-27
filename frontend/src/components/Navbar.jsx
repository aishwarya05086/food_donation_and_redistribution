import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  Bell, 
  MapPin, 
  User, 
  LogOut, 
  CheckCheck, 
  ShieldCheck, 
  Sparkles,
  ChevronDown,
  Navigation
} from 'lucide-react';

export default function Navbar({ onOpenAuth, activeTab, setActiveTab }) {
  const { 
    user, 
    logout, 
    notifications, 
    unreadNotifCount, 
    markAllNotificationsRead,
    userLocation,
    requestLocation,
    login
  } = useAuth();

  const [showNotifications, setShowNotifications] = useState(false);
  const [showDemoMenu, setShowDemoMenu] = useState(false);

  const roleColors = {
    DONOR: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    RECEIVER: 'bg-blue-100 text-blue-800 border-blue-300',
    NGO: 'bg-purple-100 text-purple-800 border-purple-300',
    VOLUNTEER: 'bg-amber-100 text-amber-800 border-amber-300',
    ADMIN: 'bg-rose-100 text-rose-800 border-rose-300'
  };

  const demoAccounts = [
    { role: 'DONOR', email: 'donor@zerohunger.org', label: 'Donor (Marriage Hall)' },
    { role: 'RECEIVER', email: 'receiver@zerohunger.org', label: 'Receiver (Orphanage)' },
    { role: 'NGO', email: 'ngo@zerohunger.org', label: 'NGO (Coordinator)' },
    { role: 'VOLUNTEER', email: 'volunteer@zerohunger.org', label: 'Volunteer (Bike Delivery)' }
  ];

  const handleDemoSwitch = async (email, role) => {
    setShowDemoMenu(false);
    try {
      await login(email, 'password123', role);
    } catch (err) {
      alert('Demo switch error: ' + err.message);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          
          {/* Logo & Project Name */}
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => setActiveTab && setActiveTab('overview')}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-700 to-brand-500 flex items-center justify-center text-white shadow-md shadow-brand-500/20">
              <span className="text-xl">🍲</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg tracking-tight text-slate-900">
                  ZERO HUNGER <span className="text-brand-600">HUB</span>
                </span>
                <span className="hidden sm:inline-block text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">
                  Smart Redistribution
                </span>
              </div>
              <p className="hidden md:block text-xs text-slate-500 font-medium">
                Share Food, Spread Happiness, Save Lives.
              </p>
            </div>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-3">
            
            {/* GPS Location Pill */}
            <button 
              onClick={requestLocation}
              title="Click to refresh GPS coordinates"
              className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
            >
              <Navigation className="w-3.5 h-3.5 text-brand-600 animate-pulse" />
              <span>{userLocation?.lat?.toFixed(3)}, {userLocation?.lng?.toFixed(3)}</span>
            </button>

            {/* Quick Demo Switcher (Highly recommended for reviewers & professors) */}
            <div className="relative">
              <button
                onClick={() => setShowDemoMenu(!showDemoMenu)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-50 text-brand-800 border border-brand-200 hover:bg-brand-100 transition shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5 text-brand-600" />
                <span className="hidden sm:inline">Role Switcher</span>
                <ChevronDown className="w-3 h-3 text-brand-600" />
              </button>

              {showDemoMenu && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 animate-in fade-in zoom-in-95">
                  <div className="px-3 py-1.5 border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    Instant Demo Login (1-Click)
                  </div>
                  {demoAccounts.map((acc) => (
                    <button
                      key={acc.role}
                      onClick={() => handleDemoSwitch(acc.email, acc.role)}
                      className={`w-full text-left px-3 py-2 text-xs font-medium hover:bg-slate-50 flex items-center justify-between transition ${user?.role === acc.role ? 'bg-brand-50/70 font-bold text-brand-700' : 'text-slate-700'}`}
                    >
                      <span>{acc.label}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border ${roleColors[acc.role]}`}>
                        {acc.role}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {user ? (
              <>
                {/* Role Badge */}
                <div className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${roleColors[user.role] || 'bg-slate-100 text-slate-800'}`}>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {user.role}
                </div>

                {/* Notifications Bell */}
                <div className="relative">
                  <button
                    onClick={() => setShowNotifications(!showNotifications)}
                    className="relative p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition"
                    title="Real-time Notifications"
                  >
                    <Bell className="w-5 h-5" />
                    {unreadNotifCount > 0 && (
                      <span className="absolute top-1 right-1 w-4 h-4 bg-red-500 text-white text-[10px] font-extrabold rounded-full flex items-center justify-center animate-bounce">
                        {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                      </span>
                    )}
                  </button>

                  {/* Notification Dropdown */}
                  {showNotifications && (
                    <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 z-50">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <Bell className="w-4 h-4 text-brand-600" />
                          <span className="font-bold text-sm text-slate-800">Notifications</span>
                          <span className="text-xs bg-slate-100 px-2 py-0.5 rounded-full text-slate-600 font-medium">
                            {notifications.length}
                          </span>
                        </div>
                        {unreadNotifCount > 0 && (
                          <button
                            onClick={markAllNotificationsRead}
                            className="text-xs text-brand-600 hover:text-brand-700 font-semibold flex items-center gap-1"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            Mark read
                          </button>
                        )}
                      </div>

                      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 py-1">
                        {notifications.length === 0 ? (
                          <div className="py-8 text-center text-xs text-slate-400">
                            No notifications yet
                          </div>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.id}
                              className={`p-2.5 rounded-lg text-xs transition ${n.is_read ? 'opacity-70 bg-white' : 'bg-brand-50/50 font-medium'}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-bold text-slate-800">{n.title}</span>
                                <span className="text-[10px] text-slate-400 whitespace-nowrap">
                                  {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>
                              <p className="text-slate-600 mt-0.5 leading-relaxed">{n.message}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* User Menu / Logout */}
                <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs font-bold text-slate-800 truncate max-w-[120px]">
                      {user.full_name}
                    </p>
                    <p className="text-[11px] text-slate-500 capitalize">
                      {user.profile?.organization_name || user.role.toLowerCase()}
                    </p>
                  </div>
                  <button
                    onClick={logout}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
                    title="Logout"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <button
                onClick={() => onOpenAuth('login')}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-brand-600 hover:bg-brand-700 text-white shadow-sm shadow-brand-600/30 transition"
              >
                Sign In
              </button>
            )}

          </div>

        </div>
      </div>
    </header>
  );
}
