# ZERO HUNGER HUB
### Smart Food Donation and Redistribution System

> **"Share Food, Spread Happiness, Save Lives."**

---

## 🌟 1. Project Overview

**ZERO HUNGER HUB** is a modern, responsive, full-stack web application designed to eliminate food wastage and combat hunger by connecting:
1. **Donors** (Hotels, Restaurants, Marriage Halls, Event Organizers, Caterers, and Individuals)
2. **Receivers** (Children Orphanages, Senior Citizen / Old Age Homes, Charitable Kitchens, and People in Need)
3. **NGOs** (Certified Food Rescue Organizations and Charities)
4. **Volunteers** (Compassionate delivery partners operating two-wheelers, scooters, and vans)
5. **Administrators** (Central regulatory, audit, and compliance oversight)

The application provides automated GPS proximity discovery, real-time Socket.IO live volunteer location tracking, a smart food freshness & expiry calculation engine, handling buffer vs shelf-life feasibility evaluations, and downloadable compliance reports in both Excel (CSV) and official PDF formats.

---

## 🚀 2. Key Features by Module

### 🏛️ First Page: User Role Selection
- 4 large, attractive role selection cards with animations, icons, descriptions, and "Get Started" buttons.
- Role-based registration with industry-specific fields (FSSAI license, Darpan NGO ID, beneficiary count, vehicle mode).
- 1-Click Instant Demo Access bar for evaluator convenience.

### 🍲 Donor Module
- 15-field Surplus Food Donation Form:
  1. Food Name / Title
  2. Food Category (Pure Veg / Non-Veg)
  3. Food Type (Cooked Meals, Raw Groceries, Bakery, Canned, Produce)
  4. Available Quantity (kg, servings, packets)
  5. Preparation Date
  6. Preparation Time
  7. Availability Time
  8. Expiry / Consume-Before Time
  9. People Served Estimation
  10. Food Description
  11. Photo Upload
  12. Pickup Address with current GPS, address geocoding, or draggable map marker
  14. Contact Phone Number
  15. Storage Instructions & Safety Confirmation Checkbox
- Donor Dashboard: Real-time statistics, food availability statuses, cancellation, modification, and complete audit history logs.

### 🏠 Receiver Module
- Optional Browser Geolocation with manual address search and interactive map selection.
- **"Available Surplus Food Near You"** GPS radar with interactive OpenStreetMap (Leaflet.js) and card view.
- Distance filters (Within 2 km, 5 km, 10 km, 20 km, 50 km).
- Dietary filters (Pure Veg, Non-Veg, Recently Prepared).
- Smart Food Feasibility preview: Compares estimated transit time + handling buffer against safe consumption deadlines.
- Partial and full food claims (e.g. 10 kg claimed out of 30 kg; remaining 20 kg remains available for other shelters).
- My Orders & Deliveries tracking with **"Confirm Delivery Receipt"** button.

### 🤝 NGO Management Module
- Centralized Food Redistribution Matrix: Identifies which food is available, where it is, who requested it, and which volunteer is assigned.
- Food batch inspection: Approve or Reject food donations with formal reason logging.
- Volunteer Dispatch: Auto-assigns nearest available volunteer based on distance, or manual assignment from roster.
- Registered Beneficiary and Donor directories.

### 🛵 Volunteer Module
- Online / Offline availability toggle.
- Available tasks radar with pickup distance and route distance.
- 4-Stage Delivery Workflow:
  1. `EN_ROUTE_PICKUP` (Navigating to donor)
  2. `PICKED_UP` (Food collected, inspected, and packed)
  3. `EN_ROUTE_DELIVERY` (In transit to orphanage)
  4. `DELIVERED` (Handed over at destination)
- Live GPS updates from `watchPosition()` only during an active assigned delivery; updates stop when the delivery ends.

### 📍 GPS Tracking & Leaflet Maps
- OpenStreetMap tiles with custom SVG map pins (🍲 Donor, 🏠 Receiver, 🛵 Live Volunteer, 📍 User).
- Current-location reverse geocoding and manual address lookup through a backend-proxied OpenStreetMap Nominatim service.
- Manual forward searches retain the exact typed address and let users choose among up to five matching locations.
- Click or drag the map marker to refine a selected location; typed addresses must be geocoded before submission.
- Real volunteer position streaming through authenticated Socket.IO tracking rooms; only associated delivery participants can join.
- Straight-line distances use the Haversine formula and are labeled separately from available road-routing distances.
- GPS works on HTTPS or localhost. If permission/device GPS is unavailable, users can search an address or choose a map point.

### ⏱️ Smart Food Expiry & Safety Engine
- Dynamic countdown calculation:
  - 🟢 **GREEN**: > 2.5 hours remaining (Safe window available)
  - 🟡 **YELLOW**: 45 mins to 2.5 hours remaining (Urgent safe priority)
  - 🔴 **RED**: < 45 mins remaining (Critical threshold)
  - ⛔ **EXPIRED**: Past deadline (Automatically removed from radar; distribution blocked)
- Automated 60-second periodic background scanner to auto-expire past donations and notify coordinators.

### 📊 Reports & Analytical Audits
- 8 Comprehensive Reports: Daily Trend, Monthly Trend, Food Distribution, Donor Contribution CSR Rankings, NGO Activity, Volunteer Performance, Expired Food, and Food Wastage / CO2 Reduction.
- Direct Export to **Excel (CSV)** and formatted **PDF Document** with jsPDF.

---

## 🛠️ 3. Technology Stack

- **Frontend**: React.js 18, Vite, Tailwind CSS, Lucide React Icons, Leaflet.js, React-Leaflet, Socket.IO Client, jsPDF, jspdf-autotable.
- **Backend**: Node.js v26+, Express.js, Socket.IO (WebSockets), Multer, Bcrypt.js, JSON Web Tokens (JWT).
- **Database**: Relational SQLite via Node.js native `DatabaseSync` (`node:sqlite`) with zero external service dependencies; complete MySQL DDL script provided in `backend/db/mysql_schema.sql`.
- **Maps & Geolocation**: Browser Geolocation API, OpenStreetMap, Leaflet.js, Haversine Distance Engine.

---

## 📋 4. Default Evaluation Demo Accounts

The non-administrator demo accounts use password: `password123`.

| Role | Email | Organization / Name | Details |
|------|-------|---------------------|---------|
| **DONOR** | `donor@zerohunger.org` | Royal Grand Convention & Marriage Hall | 30 kg Wedding Feast |
| **RECEIVER** | `receiver@zerohunger.org` | Hope Haven Children Orphanage | Needs food for 65 children |
| **NGO** | `ngo@zerohunger.org` | Feeding Hands Relief Foundation | Central coordinator |
| **VOLUNTEER** | `volunteer@zerohunger.org` | Rahul Sharma (Bike) | Active delivery rider |

Administrator credentials are not demo credentials; configure them with `ADMIN_USERNAME` and `ADMIN_PASSWORD` in the ignored root `.env` file.

---

## ⚡ 5. Quick Start Instructions

### Running the Application:
```powershell
notepad backend/.env
# Set ADMIN_PASSWORD to a unique password of at least 16 characters.
# Set JWT_SECRET to the output of:
node -p "require('node:crypto').randomBytes(48).toString('hex')"
# Then, from the project root:
npm start
```

- Frontend: http://localhost:5173 (or the free port printed at startup)
- Backend API: http://localhost:5000 (or the free port printed at startup)
- If an unrelated process occupies the preferred backend port, it is left untouched and the app uses another free port; the frontend API and Socket.IO proxy follow that port. A current Zero Hunger Hub backend is reused. If an older Zero Hunger Hub backend is detected, startup stops with instructions rather than launching a duplicate.

The existing `backend/.env` file is ignored by Git and is the configuration source for both the backend and root launcher; do not create another `.env` file. The configured `ADMIN_PASSWORD` is applied to the administrator account when the backend starts. Keep both secrets private and do not commit the env file. Changing `JWT_SECRET` causes users with existing login tokens to sign in again; it does not delete or change their accounts.

### Running the 16-Step End-to-End Scenario Verification Test:
```bash
npm run test:scenario
```

---

## 🧪 6. Section 18 End-to-End Verification Scenario

The project has passed automated testing of all 16 steps:
1. **Step 1**: Donor logs into Zero Hunger Hub.
2. **Step 2 & 3**: Donor uploads 30 kg surplus wedding feast, prep time, consume-before time, and GPS location. System saves donation with unique code `DON-XXXXXX`.
3. **Step 4**: Nearby orphanages and NGOs discover the 30 kg donation using the straight-line distance calculated from its saved coordinates.
4. **Step 5**: Orphanage requests 10 kg of food. System evaluates transit feasibility and creates request `REQ-XXXXXX`.
5. **Step 6 & 7**: NGO coordinates and dispatches volunteer Rahul Sharma (Bike).
6. **Step 8**: Volunteer accepts task.
7. **Step 9**: Volunteer navigates to marriage hall (`EN_ROUTE_PICKUP`).
8. **Step 10**: Volunteer inspects and collects 10 kg food, updating status to `PICKED_UP`.
9. **Step 11 & 12**: Receiver and NGO track the volunteer's live location, calculated remaining distance, and ETA when available.
10. **Step 13**: Volunteer delivers 10 kg to orphanage (`DELIVERED`).
11. **Step 14**: Receiver confirms delivery receipt with feedback.
12. **Step 15**: System automatically updates donation quantity: **30 kg - 10 kg = 20 kg remaining**!
13. **Step 16**: Remaining 20 kg stays available for other shelters. Complete audit history and analytics updated.
