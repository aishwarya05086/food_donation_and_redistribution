// End-to-end Automated Scenario Test for Section 18 of ZERO HUNGER HUB
const assert = require('assert');
const { app, server } = require('./server');

const BASE_URL = 'http://localhost:5000';

async function request(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${endpoint}: ${data.error || JSON.stringify(data)}`);
  }
  return data;
}

async function runScenarioTest() {
  console.log('===============================================================');
  console.log('🧪 RUNNING SECTION 18 END-TO-END 16-STEP SCENARIO VERIFICATION');
  console.log('===============================================================\n');

  try {
    // -------------------------------------------------------------------------
    // STEP 1: The donor logs into ZERO HUNGER HUB
    // -------------------------------------------------------------------------
    console.log('STEP 1: The donor logs into ZERO HUNGER HUB...');
    const donorLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'donor@zerohunger.org',
        password: 'password123',
        role: 'DONOR'
      })
    });
    assert(donorLogin.token, 'Donor login token received');
    assert.strictEqual(donorLogin.user.role, 'DONOR');
    console.log(`✅ STEP 1 PASSED: Donor logged in as "${donorLogin.user.full_name}"\n`);

    const donorToken = donorLogin.token;

    // -------------------------------------------------------------------------
    // STEP 2 & 3: Donor uploads 30 kg surplus wedding feast & system saves donation
    // -------------------------------------------------------------------------
    console.log('STEP 2 & 3: Donor uploads food details, 30 kg quantity, prep time, consume-before time, GPS location...');
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const currentHour = now.getHours();
    const currentMin = String(now.getMinutes()).padStart(2, '0');
    const prepTime = `${String(Math.max(0, currentHour - 1)).padStart(2, '0')}:${currentMin}`;
    const consumeTime = `${String((currentHour + 4) % 24).padStart(2, '0')}:${currentMin}`;

    const newDonation = await request('/api/donations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${donorToken}`
      },
      body: JSON.stringify({
        food_name: 'Grand Wedding Feast (Sambar, Rasam, Basmati Rice, Poriyal, Payasam)',
        food_category: 'Veg',
        food_type: 'Cooked Meals',
        available_quantity: 30.0,
        unit: 'kg',
        prep_date: today,
        prep_time: prepTime,
        available_time: prepTime,
        consume_before_time: consumeTime,
        people_served: 75,
        description: 'Surplus wedding lunch prepared in stainless steel containers.',
        pickup_address: 'Royal Grand Convention & Marriage Hall, Palace Cross Rd, Bengaluru',
        pickup_lat: 12.9780,
        pickup_lng: 77.5900,
        donor_phone: '+91 98765 11111',
        storage_instructions: 'Keep warm in covered containers.',
        safety_confirmed: true
      })
    });

    const donationId = newDonation.donation.id;
    const donationCode = newDonation.donation.donation_code;
    assert.strictEqual(newDonation.donation.available_quantity, 30.0);
    assert.strictEqual(newDonation.donation.status, 'AVAILABLE');
    console.log(`✅ STEP 2 & 3 PASSED: Donation saved with Code: ${donationCode}, Initial Qty: 30 kg, Status: AVAILABLE\n`);

    // -------------------------------------------------------------------------
    // STEP 4: Nearby NGOs and receivers can see the available food
    // -------------------------------------------------------------------------
    console.log('STEP 4: Nearby NGOs and receivers discover available food via GPS radar...');
    const nearbyDonations = await request(`/api/donations?lat=12.9650&lng=77.6100&radius=10&available_only=true`);
    const foundDonation = nearbyDonations.find(d => d.id === donationId);
    assert(foundDonation, 'Donation visible to nearby receiver within 10 km');
    assert(foundDonation.distanceKm > 0, 'Distance calculated');
    console.log(`✅ STEP 4 PASSED: Food discovered by receiver. Calculated Distance: ${foundDonation.distanceKm} km. Safe Time Status: ${foundDonation.freshness.status} (${foundDonation.freshness.label})\n`);

    // -------------------------------------------------------------------------
    // STEP 5: An orphanage located 4 km away requests 10 kg of food
    // -------------------------------------------------------------------------
    console.log('STEP 5: An orphanage logs in and requests 10 kg of food...');
    const receiverLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'receiver@zerohunger.org',
        password: 'password123',
        role: 'RECEIVER'
      })
    });
    const receiverToken = receiverLogin.token;

    const requestRes = await request('/api/requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${receiverToken}`
      },
      body: JSON.stringify({
        donation_id: donationId,
        requested_quantity: 10.0,
        receiver_address: 'Hope Haven Children Orphanage, Shanti Nagar, Bengaluru',
        receiver_lat: 12.9650,
        receiver_lng: 77.6100,
        receiver_phone: '+91 98765 22222',
        remarks: 'Midday meal request for 65 children.'
      })
    });

    const requestId = requestRes.request.id;
    const requestCode = requestRes.request.request_code;
    assert.strictEqual(requestRes.request.requested_quantity, 10.0);
    console.log(`✅ STEP 5 PASSED: Request created with Code: ${requestCode} for 10 kg. Feasibility Status: ${requestRes.request.feasibility.status}\n`);

    // -------------------------------------------------------------------------
    // STEP 6 & 7: NGO receives request, approves it, identifies nearby volunteer
    // -------------------------------------------------------------------------
    console.log('STEP 6 & 7: NGO coordinates and assigns an available volunteer nearby...');
    const ngoLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'ngo@zerohunger.org',
        password: 'password123',
        role: 'NGO'
      })
    });
    const ngoToken = ngoLogin.token;

    const assignRes = await request(`/api/ngo/requests/${requestId}/assign-volunteer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${ngoToken}`
      },
      body: JSON.stringify({}) // Auto-assigns nearest available volunteer
    });

    const assignmentId = assignRes.assignment.assignmentId;
    console.log(`✅ STEP 6 & 7 PASSED: NGO assigned volunteer: ${assignRes.assignment.volunteerName} (${assignRes.assignment.vehicleType})\n`);

    // -------------------------------------------------------------------------
    // STEP 8: The volunteer accepts the task
    // -------------------------------------------------------------------------
    console.log('STEP 8: The volunteer accepts the task...');
    const volLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'volunteer@zerohunger.org',
        password: 'password123',
        role: 'VOLUNTEER'
      })
    });
    const volToken = volLogin.token;

    const acceptRes = await request(`/api/volunteers/assignments/${assignmentId}/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${volToken}`
      }
    });
    console.log(`✅ STEP 8 PASSED: ${acceptRes.message}\n`);

    // -------------------------------------------------------------------------
    // STEP 9: Volunteer receives donor's location and navigates to the marriage hall
    // -------------------------------------------------------------------------
    console.log('STEP 9: Volunteer receives donor location & updates status to EN_ROUTE_PICKUP...');
    await request(`/api/volunteers/assignments/${assignmentId}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${volToken}`
      },
      body: JSON.stringify({
        status: 'EN_ROUTE_PICKUP',
        notes: 'Navigating to Royal Grand Convention Hall via Palace Cross Road',
        current_lat: 12.9750,
        current_lng: 77.5920
      })
    });
    console.log('✅ STEP 9 PASSED: Status updated to EN_ROUTE_PICKUP with donor navigation coordinates\n');

    // -------------------------------------------------------------------------
    // STEP 10: Volunteer collects 10 kg of food and updates status to PICKED UP
    // -------------------------------------------------------------------------
    console.log('STEP 10: Volunteer collects 10 kg of food and updates status to PICKED UP...');
    await request(`/api/volunteers/assignments/${assignmentId}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${volToken}`
      },
      body: JSON.stringify({
        status: 'PICKED_UP',
        notes: 'Inspected hot food containers; 10 kg safely packed and loaded onto bike.',
        current_lat: 12.9780,
        current_lng: 77.5900
      })
    });
    console.log('✅ STEP 10 PASSED: Status updated to PICKED_UP with food inspection notes\n');

    // -------------------------------------------------------------------------
    // STEP 11 & 12: Receiver and NGO track live location; system calculates ETA vs safe time
    // -------------------------------------------------------------------------
    console.log('STEP 11 & 12: Receiver tracks volunteer live location, ETA, and safe consumption window...');
    const liveTracking = await request(`/api/tracking/${assignmentId}`);
    assert.strictEqual(liveTracking.assignment_status, 'PICKED_UP');
    assert(liveTracking.calculatedEtaMinutes > 0, 'ETA calculated');
    console.log(`✅ STEP 11 & 12 PASSED:`);
    console.log(`   - Volunteer: ${liveTracking.volunteer_name} (${liveTracking.vehicle_type})`);
    console.log(`   - Distance Remaining: ${liveTracking.distToDestinationKm} km`);
    console.log(`   - Estimated Travel Time: ~${liveTracking.calculatedEtaMinutes} mins`);
    console.log(`   - Safe Consumption Deadline: ${liveTracking.consume_before_time} (${liveTracking.freshness.label})\n`);

    // -------------------------------------------------------------------------
    // STEP 13: Volunteer delivers the food to the orphanage
    // -------------------------------------------------------------------------
    console.log('STEP 13: Volunteer arrives at orphanage and marks DELIVERED...');
    await request(`/api/volunteers/assignments/${assignmentId}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${volToken}`
      },
      body: JSON.stringify({
        status: 'DELIVERED',
        notes: 'Delivered 10 kg hot feast to Hope Haven staff Sister Mary.',
        current_lat: 12.9650,
        current_lng: 77.6100
      })
    });
    console.log('✅ STEP 13 PASSED: Volunteer marked DELIVERED at destination\n');

    // -------------------------------------------------------------------------
    // STEP 14, 15, 16: Receiver confirms delivery, quantity updates 30 kg -> 20 kg, history & reports updated
    // -------------------------------------------------------------------------
    console.log('STEP 14, 15, 16: Receiver confirms delivery; system updates 30 kg -> 20 kg; reports updated...');
    const confirmRes = await request(`/api/requests/${requestId}/confirm-receipt`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${receiverToken}`
      },
      body: JSON.stringify({
        feedback: 'Food received piping hot and fresh. Children enjoyed the wedding feast!'
      })
    });

    assert.strictEqual(confirmRes.newAvailableQuantity, 20.0, 'Available quantity updated from 30 kg to 20 kg');
    assert.strictEqual(confirmRes.donationStatus, 'AVAILABLE', 'Remaining 20 kg stays AVAILABLE since safe time remains');

    console.log(`✅ STEP 14 PASSED: Receiver confirmed delivery receipt`);
    console.log(`✅ STEP 15 PASSED: Donation quantity updated: 30 kg - 10 kg = ${confirmRes.newAvailableQuantity} kg remaining`);

    // Verify donation record directly
    const updatedDonation = await request(`/api/donations/${donationId}`);
    assert.strictEqual(updatedDonation.available_quantity, 20.0);
    assert.strictEqual(updatedDonation.status, 'AVAILABLE');

    // Verify History Audit Trail
    const lastHistoryEvent = updatedDonation.history[0];
    assert(lastHistoryEvent.description.includes('Remaining quantity: 20'), 'Audit history captures 20 kg remaining');
    console.log(`✅ STEP 16 PASSED: Audit history logged: "${lastHistoryEvent.description}"`);

    // Verify Analytics Summary
    const analytics = await request('/api/reports/analytics');
    console.log(`   - Total Food Distributed: ${analytics.summary.totalDistributedKg} kg`);
    console.log(`   - Total Meals Served: ~${analytics.summary.mealsServed} meals`);
    console.log(`   - CO2 Emissions Avoided: ~${analytics.summary.co2SavedKg} kg CO2e`);

    console.log('\n===============================================================');
    console.log('🎉 ALL 16 STEPS OF SECTION 18 COMPLETED AND VERIFIED 100%!');
    console.log('===============================================================\n');

    process.exit(0);
  } catch (err) {
    console.error('❌ SCENARIO TEST FAILED:', err);
    process.exit(1);
  }
}

// Run test after server starts
setTimeout(runScenarioTest, 500);
