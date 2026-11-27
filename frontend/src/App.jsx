import React, { useState } from 'react';
import { useAuth } from './context/AuthContext';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import LandingPage from './components/LandingPage';
import AuthModal from './components/AuthModal';
import DonorDashboard from './components/donor/DonorDashboard';
import ReceiverDashboard from './components/receiver/ReceiverDashboard';
import NgoDashboard from './components/ngo/NgoDashboard';
import VolunteerDashboard from './components/volunteer/VolunteerDashboard';
import AdminDashboard from './components/admin/AdminDashboard';
import ReportsView from './components/reports/ReportsView';
import LiveTrackingModal from './components/tracking/LiveTrackingModal';

export default function App() {
  const { user, loading, login } = useAuth();
  
  // Navigation & Modal State
  const [activeTab, setActiveTab] = useState('overview');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialRole, setAuthInitialRole] = useState('DONOR');
  const [authInitialMode, setAuthInitialMode] = useState('login');
  const [trackingAssignmentId, setTrackingAssignmentId] = useState(null);

  const handleOpenAuth = (role = 'DONOR', mode = 'login') => {
    setAuthInitialRole(role);
    setAuthInitialMode(mode);
    setAuthModalOpen(true);
  };

  const handleQuickDemoLogin = async (email, role) => {
    try {
      await login(email, 'password123', role);
      setActiveTab('overview');
    } catch (err) {
      alert('Demo Login Error: ' + err.message);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 rounded-2xl bg-brand-600 flex items-center justify-center text-white text-2xl shadow-xl shadow-brand-600/30 animate-bounce mb-3">
          🍲
        </div>
        <p className="font-extrabold text-slate-800 text-sm tracking-tight">ZERO HUNGER HUB</p>
        <p className="text-xs text-slate-400 mt-1">Starting smart redistribution engine...</p>
      </div>
    );
  }

  // Not logged in: Show the complete First Page / Landing Page with 4 Role Selection Cards
  if (!user) {
    return (
      <>
        <Navbar onOpenAuth={() => handleOpenAuth('DONOR', 'login')} />
        <LandingPage
          onSelectRole={(selectedRole, mode) => handleOpenAuth(selectedRole, mode)}
          onQuickDemoLogin={handleQuickDemoLogin}
        />
        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          initialRole={authInitialRole}
          initialMode={authInitialMode}
        />
      </>
    );
  }

  // Logged in: Render role-based Dashboard with Navbar & Sidebar
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar 
        onOpenAuth={() => handleOpenAuth(user.role, 'login')} 
        activeTab={activeTab}
        setActiveTab={setActiveTab}
      />

      <div className="flex-1 flex overflow-hidden">
        {/* Dark Green Sidebar */}
        <div className="hidden md:block">
          <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
        </div>

        {/* Main Content Viewport */}
        <main className="flex-1 overflow-y-auto pb-16 md:pb-8">
          {activeTab === 'reports' ? (
            <ReportsView />
          ) : user.role === 'DONOR' ? (
            <DonorDashboard initialTab={activeTab} onTrackDelivery={(id) => setTrackingAssignmentId(id)} />
          ) : user.role === 'RECEIVER' ? (
            <ReceiverDashboard initialTab={activeTab} onTrackDelivery={(id) => setTrackingAssignmentId(id)} />
          ) : user.role === 'NGO' ? (
            <NgoDashboard initialTab={activeTab} onTrackDelivery={(id) => setTrackingAssignmentId(id)} />
          ) : user.role === 'VOLUNTEER' ? (
            <VolunteerDashboard initialTab={activeTab} onTrackDelivery={(id) => setTrackingAssignmentId(id)} />
          ) : (
            <AdminDashboard onTrackDelivery={(id) => setTrackingAssignmentId(id)} />
          )}
        </main>
      </div>

      {/* Live GPS Tracking Modal Overlay */}
      {trackingAssignmentId && (
        <LiveTrackingModal
          assignmentId={trackingAssignmentId}
          onClose={() => setTrackingAssignmentId(null)}
        />
      )}

      {/* Auth Modal for Quick Switching / Profile updates */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialRole={authInitialRole}
        initialMode={authInitialMode}
      />
    </div>
  );
}
