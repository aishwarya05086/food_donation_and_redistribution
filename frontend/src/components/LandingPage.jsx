import React from 'react';
import { 
  Building2, 
  HeartHandshake, 
  ShieldCheck, 
  Bike, 
  ArrowRight, 
  CheckCircle, 
  Sparkles,
  MapPin,
  Clock,
  ShieldAlert,
  Leaf
} from 'lucide-react';

export default function LandingPage({ onSelectRole, onQuickDemoLogin }) {
  const roles = [
    {
      role: 'DONOR',
      title: 'DONOR',
      tagline: 'Hotels, Restaurants, Marriage Halls & Caterers',
      description: 'Donate high-quality surplus meals before safe consumption deadlines pass. Reduce waste and receive digital contribution certificates.',
      icon: Building2,
      color: 'emerald',
      gradient: 'from-emerald-500 to-teal-700',
      bulletPoints: [
        'Hotels & Gourmet Restaurants',
        'Marriage Halls & Convention Centers',
        'Corporate Pantries & Caterers',
        'Individual Donors & Parties'
      ],
      demoEmail: 'donor@zerohunger.org',
      demoLabel: 'Try as Donor'
    },
    {
      role: 'RECEIVER',
      title: 'RECEIVER',
      tagline: 'Orphanages, Old Age Homes & Shelters',
      description: 'Discover verified, freshly prepared surplus food within your local radius. Place safe requests and track real-time delivery.',
      icon: HeartHandshake,
      color: 'blue',
      gradient: 'from-blue-500 to-indigo-700',
      bulletPoints: [
        'Children Orphanages & Shelters',
        'Senior Citizen / Old Age Homes',
        'Charitable Community Kitchens',
        'Vulnerable Communities in Need'
      ],
      demoEmail: 'receiver@zerohunger.org',
      demoLabel: 'Try as Receiver'
    },
    {
      role: 'NGO',
      title: 'NGO COORDINATOR',
      tagline: 'Certified Food Rescue Foundations',
      description: 'Verify donor authenticity, inspect safety guidelines, approve listings, and assign optimal delivery routes to local volunteers.',
      icon: ShieldCheck,
      color: 'purple',
      gradient: 'from-purple-500 to-violet-800',
      bulletPoints: [
        'Registered Food Rescue NGOs',
        'Darpan & Government Certified Orgs',
        'Centralized Food Redistribution Matrix',
        'Safety & Compliance Auditing'
      ],
      demoEmail: 'ngo@zerohunger.org',
      demoLabel: 'Try as NGO'
    },
    {
      role: 'VOLUNTEER',
      title: 'VOLUNTEER',
      tagline: 'Compassionate Riders & Delivery Partners',
      description: 'Accept local food rescue missions, collect hot meals from donors, and transport them safely using live GPS navigation.',
      icon: Bike,
      color: 'amber',
      gradient: 'from-amber-500 to-orange-700',
      bulletPoints: [
        'Two-Wheeler & Bicycle Delivery',
        'Turn-by-Turn GPS Pickup Navigation',
        'Delivery Confirmation Photo Upload',
        'Community Karma & Service Badges'
      ],
      demoEmail: 'volunteer@zerohunger.org',
      demoLabel: 'Try as Volunteer'
    }
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
      
      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 bg-gradient-to-b from-brand-50/70 via-white to-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
          
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-brand-100/80 border border-brand-300 text-brand-800 text-xs sm:text-sm font-bold shadow-sm mb-6 animate-pulse">
            <Sparkles className="w-4 h-4 text-brand-600" />
            <span>Smart Food Donation and Redistribution System</span>
          </div>

          {/* Heading */}
          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-slate-900 leading-tight">
            ZERO HUNGER <span className="text-brand-600">HUB</span>
          </h1>

          {/* Tagline */}
          <p className="mt-4 text-xl sm:text-2xl font-semibold text-brand-800 max-w-3xl mx-auto">
            "Share Food, Spread Happiness, Save Lives."
          </p>

          <p className="mt-4 text-base sm:text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
            A centralized digital platform connecting hotels, marriage halls, and restaurants with nearby orphanages and old-age homes through GPS-tracked volunteer delivery.
          </p>

          {/* Quick Demo Access Bar */}
          <div className="mt-8 p-3 bg-white/90 backdrop-blur rounded-2xl shadow-lg border border-brand-200 max-w-2xl mx-auto flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mr-1">
              🚀 1-Click Evaluation Login:
            </span>
            {roles.map((r) => (
              <button
                key={r.role}
                onClick={() => onQuickDemoLogin(r.demoEmail, r.role)}
                className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-brand-600 hover:text-white text-slate-700 transition border border-slate-200 shadow-sm"
              >
                {r.title}
              </button>
            ))}
            <button
              onClick={() => onSelectRole('ADMIN', 'login')}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-700 transition border border-rose-200 shadow-sm"
            >
              ADMIN SIGN IN
            </button>
          </div>
        </div>
      </section>

      {/* Role Selection Section (Section 2 - First Page Requirement) */}
      <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-12">
          <span className="text-xs font-extrabold tracking-wider text-brand-600 uppercase">
            Select Your Role to Continue
          </span>
          <h2 className="text-3xl font-extrabold text-slate-900 mt-1">
            How Would You Like to Participate?
          </h2>
          <p className="text-slate-500 text-sm mt-2">
            Each role provides a tailored dashboard, real-time alerts, and appropriate permissions.
          </p>
        </div>

        {/* 4 Large Attractive Role Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {roles.map((r) => {
            const Icon = r.icon;
            return (
              <div
                key={r.role}
                className="group relative bg-white rounded-3xl border border-slate-200 p-6 shadow-sm hover:shadow-2xl hover:border-brand-500 transition-all duration-300 flex flex-col justify-between"
              >
                <div>
                  {/* Icon Header */}
                  <div className={`w-14 h-14 rounded-2xl bg-gradient-to-tr ${r.gradient} flex items-center justify-center text-white shadow-lg shadow-brand-500/10 mb-5 group-hover:scale-110 transition-transform duration-300`}>
                    <Icon className="w-7 h-7" />
                  </div>

                  {/* Title & Tagline */}
                  <h3 className="text-xl font-extrabold text-slate-900 group-hover:text-brand-700 transition-colors">
                    {r.title}
                  </h3>
                  <p className="text-xs font-semibold text-brand-600 mt-1">
                    {r.tagline}
                  </p>

                  {/* Description */}
                  <p className="text-xs text-slate-600 mt-3 leading-relaxed">
                    {r.description}
                  </p>

                  {/* Bullet points */}
                  <div className="mt-5 space-y-2 pt-4 border-t border-slate-100">
                    {r.bulletPoints.map((pt, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs text-slate-600">
                        <CheckCircle className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                        <span className="truncate">{pt}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-8 space-y-2 pt-2">
                  <button
                    onClick={() => onSelectRole(r.role, 'register')}
                    className="w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold bg-brand-600 hover:bg-brand-700 text-white shadow-md shadow-brand-600/20 group-hover:shadow-brand-600/40 transition flex items-center justify-center gap-2"
                  >
                    <span>Get Started</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </button>

                  <button
                    onClick={() => onQuickDemoLogin(r.demoEmail, r.role)}
                    className="w-full py-1.5 px-3 rounded-lg text-xs font-medium text-slate-500 hover:text-brand-700 hover:bg-brand-50 transition"
                  >
                    ⚡ One-Click Demo
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works Section */}
      <section className="py-16 bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <span className="text-xs font-extrabold tracking-wider text-brand-600 uppercase">
              Seamless Workflow
            </span>
            <h2 className="text-3xl font-extrabold text-slate-900 mt-1">
              How Zero Hunger Hub Operates
            </h2>
            <p className="text-slate-500 text-sm mt-2 max-w-xl mx-auto">
              From surplus kitchen preparation to safe consumption at children's shelters in 4 simple steps.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 relative">
            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 relative text-center">
              <div className="w-12 h-12 rounded-full bg-brand-100 text-brand-700 font-extrabold text-lg flex items-center justify-center mx-auto mb-4 border border-brand-300">
                1
              </div>
              <h4 className="font-bold text-slate-900 text-base">Donor Posts Food</h4>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Hotels and marriage halls upload surplus food details, quantity, prep time, and safe consume-before deadline.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 relative text-center">
              <div className="w-12 h-12 rounded-full bg-purple-100 text-purple-700 font-extrabold text-lg flex items-center justify-center mx-auto mb-4 border border-purple-300">
                2
              </div>
              <h4 className="font-bold text-slate-900 text-base">NGO Verification</h4>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                NGO coordinators verify donor food safety guidelines, check expiry feasibility, and approve listings.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 relative text-center">
              <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-700 font-extrabold text-lg flex items-center justify-center mx-auto mb-4 border border-blue-300">
                3
              </div>
              <h4 className="font-bold text-slate-900 text-base">Receiver Requests</h4>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Nearby orphanages and shelters discover food via GPS radar and place claims for their meal requirements.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 relative text-center">
              <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 font-extrabold text-lg flex items-center justify-center mx-auto mb-4 border border-amber-300">
                4
              </div>
              <h4 className="font-bold text-slate-900 text-base">Volunteer GPS Delivery</h4>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Volunteers navigate to donor, collect food, and deliver safely to receiver with live location updates.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Food Safety & Technology Standards */}
      <section className="py-16 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 bg-white rounded-2xl border border-slate-200 shadow-sm flex items-start gap-4">
              <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">Smart Expiry Engine</h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Calculates remaining safe consumption hours automatically. Color-coded badges prevent distribution of expired food.
                </p>
              </div>
            </div>

            <div className="p-6 bg-white rounded-2xl border border-slate-200 shadow-sm flex items-start gap-4">
              <div className="p-3 rounded-xl bg-blue-50 text-blue-700">
                <MapPin className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">GPS Proximity Radar</h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Real-time Leaflet OpenStreetMap discovery matches donations within 2km to 20km for rapid pickup.
                </p>
              </div>
            </div>

            <div className="p-6 bg-white rounded-2xl border border-slate-200 shadow-sm flex items-start gap-4">
              <div className="p-3 rounded-xl bg-purple-50 text-purple-700">
                <Leaf className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">Zero Food Wastage</h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Every kilogram of food salvaged saves greenhouse gas emissions and feeds vulnerable citizens with dignity.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto bg-slate-900 text-slate-400 py-12 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center sm:text-left sm:flex sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center justify-center sm:justify-start gap-2">
              <span className="text-2xl">🍲</span>
              <span className="text-lg font-bold text-white tracking-tight">
                ZERO HUNGER HUB
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              "Share Food, Spread Happiness, Save Lives."
            </p>
          </div>
          <div className="mt-6 sm:mt-0 text-xs text-slate-500">
            &copy; 2026 ZERO HUNGER HUB – Smart Food Donation & Redistribution System. All rights reserved.
          </div>
        </div>
      </footer>

    </div>
  );
}
