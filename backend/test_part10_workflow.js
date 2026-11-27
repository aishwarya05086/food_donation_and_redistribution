// Part 10: End-to-End 17-Step Complete Workflow Verification Test
// Tests the full lifecycle across Donor, Receiver, NGO, Volunteer with central DB and Socket.IO real-time synchronization.

const assert = require('assert');
const { app, server } = require('./server');
const io = require('../frontend/node_modules/socket.io-client');
const { db } = require('./db/database');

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

function createSocketClient(name) {
  return new Promise((resolve) => {
    const socket = io(BASE_URL, {
      transports: ['websocket'],
      reconnection: false
    });
    socket.on('connect', () => {
      resolve(socket);
    });
  });
}

function waitForEvent(socket, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout waiting for Socket.IO event "${eventName}"`));
    }, timeoutMs);

    socket.once(eventName, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

async function runPart10Verification() {
  console.log('=================================================================================');
  console.log('🧪 ZERO HUNGER HUB: PART 10 END-TO-END 17-STEP COMPLETE WORKFLOW VERIFICATION');
  console.log('=================================================================================\n');

  db.prepare("UPDATE Volunteer_Assignments SET status = 'DELIVERED' WHERE status NOT IN ('DELIVERED', 'CANCELLED')").run();
  db.prepare('UPDATE Volunteers SET is_available = 1').run();

  let donorSocket, receiverSocket, ngoSocket, volunteerSocket;

  try {
    // ---------------------------------------------------------------------------
    // Connect Real-Time Socket.IO Clients for All 4 Roles
    // ---------------------------------------------------------------------------
    console.log('Initializing Socket.IO clients for Donor, Receiver, NGO, and Volunteer...');
    donorSocket = await createSocketClient('Donor');
    receiverSocket = await createSocketClient('Receiver');
    ngoSocket = await createSocketClient('NGO');
    volunteerSocket = await createSocketClient('Volunteer');
    console.log('✅ Real-time Socket.IO clients connected.\n');

    // ===========================================================================
    // STEP 1: Donor logs in
    // ===========================================================================
    console.log('STEP 1: Donor logs into ZERO HUNGER HUB...');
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
    const donorToken = donorLogin.token;
    console.log(`✅ STEP 1 PASSED: Donor logged in as "${donorLogin.user.full_name}"\n`);

    // ===========================================================================
    // STEP 2 & 3: Donor registers a new food item and saves in database
    // - Food Name: Vegetable Rice
    // - Quantity: 25 KG
    // - Preparation Time: Current time
    // - Expiry Time: 3 hours from now
    // - GPS Location: Current location (13.0827, 80.2707)
    // ===========================================================================
    console.log('STEP 2 & 3: Donor registers "Vegetable Rice" (25 KG, current prep, +3h expiry) at GPS location...');
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const currentHour = now.getHours();
    const currentMin = String(now.getMinutes()).padStart(2, '0');
    const prepTime = `${String(currentHour).padStart(2, '0')}:${currentMin}`;
    const consumeHour = (currentHour + 3) % 24;
    const consumeTime = `${String(consumeHour).padStart(2, '0')}:${currentMin}`;

    const newDonationWaitPromise = waitForEvent(receiverSocket, 'donation:created');

    const donationRes = await request('/api/donations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${donorToken}`
      },
      body: JSON.stringify({
        food_name: 'Vegetable Rice',
        food_category: 'Veg',
        food_type: 'Cooked Meals',
        available_quantity: 25.0,
        unit: 'kg',
        prep_date: today,
        prep_time: prepTime,
        available_time: prepTime,
        consume_before_time: consumeTime,
        people_served: 60,
        description: 'Fresh hot vegetable rice cooked in brass vessels.',
        pickup_address: 'Grand Residency Palace, Anna Salai, Chennai',
        pickup_lat: 13.0827,
        pickup_lng: 80.2707,
        donor_phone: '+91 98401 11222',
        storage_instructions: 'Keep warm in covered containers.',
        safety_confirmed: true
      })
    });

    const donationId = donationRes.donation.id;
    const donationCode = donationRes.donation.donation_code;
    assert.strictEqual(donationRes.donation.food_name, 'Vegetable Rice');
    assert.strictEqual(donationRes.donation.available_quantity, 25.0);
    assert.strictEqual(donationRes.donation.status, 'AVAILABLE');

    // Verify database row exists
    const dbDonation = db.prepare('SELECT * FROM Food_Donations WHERE id = ?').get(donationId);
    assert(dbDonation, 'Donation record exists in central database');
    assert.strictEqual(dbDonation.available_quantity, 25.0);

    // Verify Receiver received real-time broadcast of donation creation
    const receivedDonationCreated = await newDonationWaitPromise;
    assert.strictEqual(receivedDonationCreated.id, donationId);
    console.log(`✅ STEP 2 & 3 PASSED: Food saved with Code ${donationCode}. Available: 25 KG. Broadcast to Receiver in real-time.\n`);

    // ===========================================================================
    // STEP 4: Receiver logs in
    // ===========================================================================
    console.log('STEP 4: Receiver logs into ZERO HUNGER HUB...');
    const receiverLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'receiver@zerohunger.org',
        password: 'password123',
        role: 'RECEIVER'
      })
    });
    assert(receiverLogin.token, 'Receiver login token received');
    assert.strictEqual(receiverLogin.user.role, 'RECEIVER');
    const receiverToken = receiverLogin.token;
    console.log(`✅ STEP 4 PASSED: Receiver logged in as "${receiverLogin.user.full_name}"\n`);

    // ===========================================================================
    // STEP 5: Receiver views nearby food items:
    // - Verify Vegetable Rice is visible
    // - Verify distance calculation
    // - Verify safe consumption time display
    // ===========================================================================
    console.log('STEP 5: Receiver views nearby food items within radius...');
    // Receiver is nearby at 13.0750, 80.2600 (~1.4 km away)
    const nearbyDonations = await request(`/api/donations?lat=13.0750&lng=80.2600&radius=5&available_only=true`, {
      headers: { 'Authorization': `Bearer ${receiverToken}` }
    });
    const foundDonation = nearbyDonations.find(d => d.id === donationId);
    assert(foundDonation, 'Vegetable Rice is visible to nearby receiver');
    assert(foundDonation.distanceKm > 0 && foundDonation.distanceKm <= 5, 'Distance calculated properly');
    assert(foundDonation.freshness, 'Safe consumption freshness calculated');
    assert.strictEqual(foundDonation.freshness.isExpired, false);
    console.log(`✅ STEP 5 PASSED: Vegetable Rice is visible! Calculated distance: ${foundDonation.distanceKm} km. Safe freshness: ${foundDonation.freshness.label}\n`);

    // ===========================================================================
    // STEP 6: Donor updates food quantity from 25 KG to 20 KG
    // ===========================================================================
    console.log('STEP 6: Donor updates food quantity from 25 KG to 20 KG...');
    const donUpdatedPromise = waitForEvent(receiverSocket, 'donation:updated');

    const updateRes = await request(`/api/donations/${donationId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${donorToken}`
      },
      body: JSON.stringify({
        available_quantity: 20.0
      })
    });
    assert.strictEqual(updateRes.donation.available_quantity, 20.0);
    console.log(`✅ STEP 6 PASSED: Food quantity updated to 20 KG in database.\n`);

    // ===========================================================================
    // STEP 7: Verify Receiver Dashboard receives 20 KG in real time without refresh
    // ===========================================================================
    console.log('STEP 7: Verifying Receiver receives real-time Socket.IO update with 20 KG...');
    const receiverEvent = await donUpdatedPromise;
    assert.strictEqual(receiverEvent.id, donationId);
    assert.strictEqual(receiverEvent.available_quantity, 20.0);
    console.log(`✅ STEP 7 PASSED: Receiver received real-time event "donation:updated" with available_quantity = 20 KG.\n`);

    // ===========================================================================
    // STEP 8: Receiver requests 5 KG of food
    // ===========================================================================
    console.log('STEP 8: Receiver requests 5 KG of food...');
    const ngoReqPromise = waitForEvent(ngoSocket, 'request:created');
    const donorUpdateAfterReqPromise = waitForEvent(donorSocket, 'donation:updated');
    const receiverUpdateAfterReqPromise = waitForEvent(receiverSocket, 'donation:updated');

    const requestRes = await request('/api/requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${receiverToken}`
      },
      body: JSON.stringify({
        donation_id: donationId,
        requested_quantity: 5.0,
        receiver_address: 'Hope Haven Shelter, Chennai',
        receiver_lat: 13.0750,
        receiver_lng: 80.2600,
        receiver_phone: '+91 98765 22222',
        purpose: 'Dinner meal distribution for 15 children',
        notes: 'Please dispatch urgently.'
      })
    });
    const requestId = requestRes.request.id;
    const requestCode = requestRes.request.request_code;
    assert.strictEqual(requestRes.request.requested_quantity, 5.0);
    console.log(`✅ STEP 8 PASSED: Request created with Code: ${requestCode} for 5 KG.\n`);

    // ===========================================================================
    // STEP 9: Verify:
    // - Database updates available quantity to 15 KG
    // - Receiver Dashboard receives 15 KG
    // - Donor Dashboard receives 15 KG
    // - NGO Dashboard receives the new food request
    // ===========================================================================
    console.log('STEP 9: Verifying database atomic deduction and real-time broadcasts across dashboards...');
    const updatedDbDonation = db.prepare('SELECT available_quantity FROM Food_Donations WHERE id = ?').get(donationId);
    assert.strictEqual(updatedDbDonation.available_quantity, 15.0, 'Database available quantity must be 15.0 KG');

    const donorUpdate = await donorUpdateAfterReqPromise;
    assert.strictEqual(donorUpdate.available_quantity, 15.0, 'Donor dashboard updated to 15 KG');

    const receiverUpdate = await receiverUpdateAfterReqPromise;
    assert.strictEqual(receiverUpdate.available_quantity, 15.0, 'Receiver dashboard updated to 15 KG');

    const ngoReqEvent = await ngoReqPromise;
    assert.strictEqual(ngoReqEvent.id, requestId, 'NGO received new food request in real-time');
    console.log(`✅ STEP 9 PASSED: Database = 15 KG. Donor, Receiver, and NGO received real-time synchronization!\n`);

    // ===========================================================================
    // STEP 10: NGO assigns a volunteer to the request
    // - Search nearby volunteers within 5 KM
    // - Assign the closest volunteer
    // ===========================================================================
    console.log('STEP 10: NGO searches nearby volunteers within 5 KM and assigns closest volunteer...');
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

    const volunteerLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'volunteer@zerohunger.org',
        password: 'password123',
        role: 'VOLUNTEER'
      })
    });
    const volToken = volunteerLogin.token;
    await request('/api/auth/update-location', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${volToken}`
      },
      body: JSON.stringify({
        latitude: 13.0810,
        longitude: 80.2685,
        address: 'Volunteer starting location near pickup'
      })
    });

    // Search nearby volunteers within 5 KM from pickup location
    const nearbyVolunteers = await request(`/api/ngo/volunteers/nearby?pickup_lat=13.0827&pickup_lng=80.2707&radius=5`, {
      headers: { 'Authorization': `Bearer ${ngoToken}` }
    });
    assert(nearbyVolunteers.length > 0, 'Available volunteers found within 5 KM');
    const selectedVolunteer = nearbyVolunteers[0];
    console.log(`Found ${nearbyVolunteers.length} available volunteers within 5 KM. Closest: "${selectedVolunteer.full_name}" (${selectedVolunteer.distanceToPickupKm} km away)`);

    const volTaskPromise = waitForEvent(volunteerSocket, 'assignment:created');

    const assignRes = await request(`/api/ngo/requests/${requestId}/assign-volunteer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${ngoToken}`
      },
      body: JSON.stringify({
        volunteer_id: selectedVolunteer.id
      })
    });
    const assignmentId = assignRes.assignment.assignmentId;
    receiverSocket.emit('join:tracking', assignmentId);
    ngoSocket.emit('join:tracking', assignmentId);
    volunteerSocket.emit('join:tracking', assignmentId);
    console.log(`✅ STEP 10 PASSED: Assignment created (ID: ${assignmentId}). Assigned to ${selectedVolunteer.full_name}.\n`);

    // ===========================================================================
    // STEP 11: Volunteer receives the task notification in real time
    // ===========================================================================
    console.log('STEP 11: Volunteer receives the task notification in real time...');
    const volunteerEvent = await volTaskPromise;
    assert.strictEqual(volunteerEvent.assignmentId, assignmentId);
    assert.strictEqual(volunteerEvent.food_name, 'Vegetable Rice');
    console.log(`✅ STEP 11 PASSED: Volunteer received "assignment:created" Socket.IO event in real-time.\n`);

    // ===========================================================================
    // STEP 12: Volunteer accepts the task
    // ===========================================================================
    console.log('STEP 12: Volunteer accepts the task...');
    const acceptRes = await request(`/api/volunteers/assignments/${assignmentId}/accept`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${volToken}` }
    });
    assert.strictEqual(acceptRes.message, 'Task accepted successfully! Live GPS tracking is now active.');
    console.log(`✅ STEP 12 PASSED: Volunteer accepted task.\n`);

    // ===========================================================================
    // STEP 13: Volunteer starts pickup:
    // - Update status to 'Heading to Donor' (EN_ROUTE_PICKUP)
    // - Live GPS tracking begins
    // - Receiver and NGO see volunteer moving on map
    // ===========================================================================
    console.log('STEP 13: Volunteer sets status to EN_ROUTE_PICKUP and transmits live GPS coordinates...');
    const trackingPromiseReceiver = waitForEvent(receiverSocket, 'tracking:live');
    const trackingPromiseNgo = waitForEvent(ngoSocket, 'tracking:live');

    const enRouteFormData = new FormData();
    enRouteFormData.append('status', 'EN_ROUTE_PICKUP');
    enRouteFormData.append('current_lat', 13.0800);
    enRouteFormData.append('current_lng', 80.2680);
    enRouteFormData.append('notes', 'Heading to donor location on bike.');

    const enRouteRes = await fetch(`${BASE_URL}/api/volunteers/assignments/${assignmentId}/status`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${volToken}` },
      body: enRouteFormData
    });
    assert(enRouteRes.ok, 'Status update to EN_ROUTE_PICKUP succeeded');

    // Transmit live GPS tracking coordinate
    const gpsRes = await request('/api/volunteers/location', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${volToken}`
      },
      body: JSON.stringify({
        assignment_id: assignmentId,
        latitude: 13.0815,
        longitude: 80.2695,
        speed: 28
      })
    });
    assert(gpsRes.assignmentId === assignmentId);

    const receiverLiveGps = await trackingPromiseReceiver;
    const ngoLiveGps = await trackingPromiseNgo;
    assert.strictEqual(receiverLiveGps.assignmentId, assignmentId);
    assert.strictEqual(receiverLiveGps.lat, 13.0815);
    assert.strictEqual(ngoLiveGps.assignmentId, assignmentId);
    assert.strictEqual(ngoLiveGps.lng, 80.2695);
    console.log(`✅ STEP 13 PASSED: Status EN_ROUTE_PICKUP active. Live GPS (13.0815, 80.2695) received by Receiver and NGO!\n`);

    // ===========================================================================
    // STEP 14: Volunteer reaches donor:
    // - Update status to 'Food Picked Up' (PICKED_UP)
    // - Donor sees food picked up
    // ===========================================================================
    console.log('STEP 14: Volunteer marks status PICKED_UP...');
    const donorPickedUpPromise = waitForEvent(donorSocket, 'assignment:status_change');

    const pickupFormData = new FormData();
    pickupFormData.append('status', 'PICKED_UP');
    pickupFormData.append('notes', 'Food collected in stainless steel warm containers.');
    pickupFormData.append('current_lat', 13.0827);
    pickupFormData.append('current_lng', 80.2707);

    const pickupRes = await fetch(`${BASE_URL}/api/volunteers/assignments/${assignmentId}/status`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${volToken}` },
      body: pickupFormData
    });
    assert(pickupRes.ok, 'Status update to PICKED_UP succeeded');

    const donorStatusEvent = await donorPickedUpPromise;
    assert.strictEqual(donorStatusEvent.status, 'PICKED_UP');
    console.log(`✅ STEP 14 PASSED: Status PICKED_UP updated. Donor notified in real-time.\n`);

    // ===========================================================================
    // STEP 15: Volunteer reaches receiver:
    // - Update status to 'Delivered' (DELIVERED)
    // ===========================================================================
    console.log('STEP 15: Volunteer marks status DELIVERED...');
    const receiverDeliveredPromise = waitForEvent(receiverSocket, 'assignment:status_change');

    const delivFormData = new FormData();
    delivFormData.append('status', 'DELIVERED');
    delivFormData.append('notes', 'Food handed over in warm hygienic condition.');
    delivFormData.append('current_lat', 13.0750);
    delivFormData.append('current_lng', 80.2600);

    const delivRes = await fetch(`${BASE_URL}/api/volunteers/assignments/${assignmentId}/status`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${volToken}` },
      body: delivFormData
    });
    assert(delivRes.ok, 'Status update to DELIVERED succeeded');

    const receiverStatusEvent = await receiverDeliveredPromise;
    assert.strictEqual(receiverStatusEvent.status, 'DELIVERED');
    console.log(`✅ STEP 15 PASSED: Status DELIVERED updated. Receiver notified.\n`);

    // ===========================================================================
    // STEP 16: Receiver confirms delivery
    // ===========================================================================
    console.log('STEP 16: Receiver confirms delivery...');
    const delivConfirmPromiseNgo = waitForEvent(ngoSocket, 'delivery:completed');
    const delivConfirmPromiseVol = waitForEvent(volunteerSocket, 'delivery:completed');

    const confirmRes = await request(`/api/requests/${requestId}/confirm-receipt`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${receiverToken}`
      },
      body: JSON.stringify({
        delivery_rating: 5,
        feedback: 'Delicious hot meal arrived on time. Fed 15 children!',
        beneficiaries_served: 15
      })
    });
    assert(confirmRes.message.includes('confirmed'));
    console.log(`✅ STEP 16 PASSED: Receiver confirmed delivery with 5-star rating.\n`);

    // ===========================================================================
    // STEP 17: Verify:
    // - Status updates across all four dashboards
    // - Database records final completed transaction
    // - Remaining food quantity remains accurate (15 KG)
    // ===========================================================================
    console.log('STEP 17: Verifying complete final state across database and dashboards...');
    const ngoConfirmEvent = await delivConfirmPromiseNgo;
    const volConfirmEvent = await delivConfirmPromiseVol;
    assert.equal(ngoConfirmEvent.requestId, requestId);
    assert.equal(volConfirmEvent.requestId, requestId);

    // Final database checks
    const finalReq = db.prepare('SELECT * FROM Food_Requests WHERE id = ?').get(requestId);
    assert.strictEqual(finalReq.status, 'DELIVERED');

    const finalAssignment = db.prepare('SELECT * FROM Volunteer_Assignments WHERE id = ?').get(assignmentId);
    assert.strictEqual(finalAssignment.status, 'DELIVERED');

    const finalDonation = db.prepare('SELECT * FROM Food_Donations WHERE id = ?').get(donationId);
    assert.equal(Number(finalDonation.available_quantity), 15.0, 'Remaining food quantity remains accurate at 15 KG');
    assert.strictEqual(finalDonation.status, 'PARTIALLY_CLAIMED');

    console.log('=================================================================================');
    console.log('🎉 ALL 17 STEPS OF PART 10 COMPLETED AND VERIFIED 100% SUCCESSFULLY!');
    console.log('=================================================================================');

  } finally {
    if (donorSocket) donorSocket.disconnect();
    if (receiverSocket) receiverSocket.disconnect();
    if (ngoSocket) ngoSocket.disconnect();
    if (volunteerSocket) volunteerSocket.disconnect();
  }
}

// Run test
runPart10Verification().then(() => {
  process.exit(0);
}).catch((err) => {
  console.error('\n❌ TEST RUN FAILED:', err);
  process.exit(1);
});
