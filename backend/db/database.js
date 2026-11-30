const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');

const dbPath = path.join(__dirname, 'zerohungerhub.db');
const db = new DatabaseSync(dbPath);

// Enable foreign keys
db.exec('PRAGMA foreign_keys = ON;');

// Initialize schema
function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('DONOR', 'RECEIVER', 'NGO', 'VOLUNTEER', 'ADMIN')),
      address TEXT,
      latitude REAL,
      longitude REAL,
      is_verified INTEGER DEFAULT 1,
      avatar_url TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Donors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      organization_name TEXT NOT NULL,
      donor_type TEXT NOT NULL, -- Hotel, Restaurant, Marriage Hall, Event Organizer, Individual
      license_or_reg_number TEXT,
      contact_person TEXT,
      fssai_number TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Receivers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      organization_name TEXT NOT NULL,
      receiver_type TEXT NOT NULL, -- Orphanage, Old Age Home, Charitable Organization, People in Need
      beneficiary_count INTEGER DEFAULT 0,
      contact_person TEXT,
      verification_status TEXT DEFAULT 'VERIFIED',
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS NGOs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      ngo_name TEXT NOT NULL,
      registration_number TEXT,
      darpan_id TEXT,
      mission_statement TEXT,
      operating_areas TEXT,
      verification_status TEXT DEFAULT 'VERIFIED',
      contact_person TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Volunteers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      vehicle_available INTEGER DEFAULT 1,
      vehicle_type TEXT DEFAULT 'Bike', -- Bike, Scooter, Car, Van, None
      service_radius_km REAL DEFAULT 15.0,
      is_available INTEGER DEFAULT 1,
      current_lat REAL,
      current_lng REAL,
      total_deliveries INTEGER DEFAULT 0,
      rating REAL DEFAULT 5.0,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Food_Categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      description TEXT,
      recommended_shelf_life_hours REAL,
      default_storage_instructions TEXT
    );

    CREATE TABLE IF NOT EXISTS Food_Donations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      donation_code TEXT UNIQUE NOT NULL,
      donor_id INTEGER NOT NULL REFERENCES Donors(id) ON DELETE CASCADE,
      food_name TEXT NOT NULL,
      category_id INTEGER REFERENCES Food_Categories(id),
      food_category TEXT NOT NULL, -- Veg, Non-Veg
      food_type TEXT NOT NULL, -- Cooked Meals, Raw Groceries, Bakery / Bread, Packaged Food, Fruits & Vegetables
      initial_quantity REAL NOT NULL,
      available_quantity REAL NOT NULL,
      unit TEXT DEFAULT 'kg', -- kg or servings
      prep_date TEXT NOT NULL,
      prep_time TEXT NOT NULL,
      available_time TEXT NOT NULL,
      consume_before_time TEXT NOT NULL,
      people_served INTEGER DEFAULT 0,
      description TEXT,
      image_url TEXT,
      pickup_address TEXT NOT NULL,
      pickup_lat REAL NOT NULL,
      pickup_lng REAL NOT NULL,
      donor_phone TEXT NOT NULL,
      storage_instructions TEXT,
      safety_confirmed INTEGER DEFAULT 1,
      status TEXT DEFAULT 'AVAILABLE', -- AVAILABLE, PENDING_PICKUP, PARTIALLY_CLAIMED, COMPLETED, EXPIRED, CANCELLED
      verification_status TEXT DEFAULT 'APPROVED', -- APPROVED, PENDING_VERIFICATION, REJECTED
      verified_by_ngo_id INTEGER REFERENCES NGOs(id),
      rejection_reason TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Food_Requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_code TEXT UNIQUE NOT NULL,
      donation_id INTEGER NOT NULL REFERENCES Food_Donations(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES Receivers(id) ON DELETE CASCADE,
      requested_quantity REAL NOT NULL,
      unit TEXT DEFAULT 'kg',
      receiver_address TEXT NOT NULL,
      receiver_lat REAL NOT NULL,
      receiver_lng REAL NOT NULL,
      receiver_phone TEXT NOT NULL,
      status TEXT DEFAULT 'REQUESTED', -- REQUESTED, APPROVED, VOLUNTEER_ASSIGNED, PICKED_UP, DELIVERED, REJECTED, CANCELLED
      remarks TEXT,
      ngo_id INTEGER REFERENCES NGOs(id),
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Volunteer_Assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assignment_code TEXT UNIQUE NOT NULL,
      request_id INTEGER NOT NULL REFERENCES Food_Requests(id) ON DELETE CASCADE,
      donation_id INTEGER NOT NULL REFERENCES Food_Donations(id) ON DELETE CASCADE,
      volunteer_id INTEGER NOT NULL REFERENCES Volunteers(id) ON DELETE CASCADE,
      assigned_by_ngo_id INTEGER REFERENCES NGOs(id),
      status TEXT DEFAULT 'ASSIGNED', -- ASSIGNED, ACCEPTED, EN_ROUTE_PICKUP, PICKED_UP, EN_ROUTE_DELIVERY, DELIVERED, CANCELLED
      assigned_at TEXT DEFAULT (datetime('now', 'localtime')),
      accepted_at TEXT,
      picked_up_at TEXT,
      delivered_at TEXT,
      pickup_notes TEXT,
      delivery_notes TEXT,
      pickup_photo TEXT,
      delivery_photo TEXT,
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Location_Tracking (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assignment_id INTEGER NOT NULL REFERENCES Volunteer_Assignments(id) ON DELETE CASCADE,
      volunteer_id INTEGER NOT NULL REFERENCES Volunteers(id),
      current_lat REAL NOT NULL,
      current_lng REAL NOT NULL,
      speed_kmh REAL DEFAULT 25.0,
      distance_remaining_km REAL,
      eta_minutes REAL,
      status_label TEXT,
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Delivery_Confirmation (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assignment_id INTEGER NOT NULL REFERENCES Volunteer_Assignments(id) ON DELETE CASCADE,
      request_id INTEGER NOT NULL REFERENCES Food_Requests(id),
      receiver_id INTEGER NOT NULL REFERENCES Receivers(id),
      volunteer_id INTEGER NOT NULL REFERENCES Volunteers(id),
      confirmation_code TEXT,
      pickup_image_url TEXT,
      delivery_image_url TEXT,
      receiver_notes TEXT,
      confirmed_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'INFO', -- INFO, WARNING, SUCCESS, ALERT
      related_entity_type TEXT,
      related_entity_id INTEGER,
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Donation_History (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      donation_id INTEGER NOT NULL REFERENCES Food_Donations(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      description TEXT NOT NULL,
      actor_name TEXT,
      actor_role TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS NGO_Verification (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ngo_id INTEGER NOT NULL REFERENCES NGOs(id) ON DELETE CASCADE,
      verified_by_admin_id INTEGER REFERENCES Users(id),
      status TEXT DEFAULT 'VERIFIED',
      document_url TEXT,
      remarks TEXT,
      verified_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS Complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES Users(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      priority TEXT DEFAULT 'MEDIUM',
      status TEXT DEFAULT 'OPEN',
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS SmsNotifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES Users(id) ON DELETE SET NULL,
      phone TEXT NOT NULL,
      event_type TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      provider TEXT,
      provider_message_id TEXT,
      error_message TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_sms_event_dedup
      ON SmsNotifications(event_type, entity_type, entity_id, phone);
  `);

  // Ensure updated_at column exists in Volunteer_Assignments
  try {
    db.exec(`ALTER TABLE Volunteer_Assignments ADD COLUMN updated_at TEXT;`);
  } catch (e) {
    // Column already exists
  }

  // Add ETA and road-route fields for existing databases
  for (const [table, statements] of [
    ['Food_Requests', [
      'ALTER TABLE Food_Requests ADD COLUMN road_distance_km REAL',
      'ALTER TABLE Food_Requests ADD COLUMN route_duration_minutes REAL',
      'ALTER TABLE Food_Requests ADD COLUMN eta_minutes REAL',
      'ALTER TABLE Food_Requests ADD COLUMN eta_source TEXT',
      'ALTER TABLE Food_Requests ADD COLUMN eta_updated_at TEXT'
    ]],
    ['Volunteer_Assignments', [
      'ALTER TABLE Volunteer_Assignments ADD COLUMN pickup_eta_minutes REAL',
      'ALTER TABLE Volunteer_Assignments ADD COLUMN delivery_eta_minutes REAL',
      'ALTER TABLE Volunteer_Assignments ADD COLUMN route_source TEXT',
      'ALTER TABLE Volunteer_Assignments ADD COLUMN route_updated_at TEXT'
    ]]
  ]) {
    for (const sql of statements) {
      try { db.exec(sql); } catch (e) {}
    }
  }
}

// Seed initial data
function seedInitialData() {
  const userCount = db.prepare('SELECT COUNT(*) as count FROM Users').get().count;
  if (userCount > 0) return; // already seeded

  console.log('Seeding initial data for Zero Hunger Hub...');

  // Hash standard password for demo accounts
  const passwordHash = bcrypt.hashSync('password123', 10);

  // 1. Categories
  const categories = [
    { name: 'Cooked Meals', description: 'Freshly prepared rice, curries, roti, biryani, combo meals', shelf_life: 6.0, storage: 'Keep in warm insulated containers or refrigerate below 4°C' },
    { name: 'Raw Groceries & Grains', description: 'Uncooked rice, pulses, wheat flour, oil, spices', shelf_life: 720.0, storage: 'Store in cool, dry, pest-free area' },
    { name: 'Bakery & Bread', description: 'Bread, buns, rolls, pastries, sandwiches', shelf_life: 24.0, storage: 'Store in airtight containers at room temperature' },
    { name: 'Packaged / Canned Food', description: 'Sealed snacks, biscuits, milk tetra-packs, canned foods', shelf_life: 360.0, storage: 'Store in dry place away from direct sunlight' },
    { name: 'Fruits & Vegetables', description: 'Fresh produce, apples, bananas, potatoes, vegetables', shelf_life: 48.0, storage: 'Store in ventilated crates or crisper drawers' }
  ];

  const insertCategory = db.prepare('INSERT INTO Food_Categories (name, description, recommended_shelf_life_hours, default_storage_instructions) VALUES (?, ?, ?, ?)');
  for (const cat of categories) {
    insertCategory.run(cat.name, cat.description, cat.shelf_life, cat.storage);
  }

  // 2. Demo Users & Profiles
  // Coordinates are set around Bengaluru central tech & residential hubs (approx 12.9716, 77.5946)
  // Donor 1: Royal Grand Marriage Hall (12.9780, 77.5900)
  // Donor 2: Green Leaf Gourmet Restaurant (12.9820, 77.6050)
  // Receiver 1: Hope Haven Children Orphanage (12.9650, 77.6100) ~3.5 km away
  // Receiver 2: Sunrise Senior Care Old Age Home (12.9550, 77.5850) ~4.2 km away
  // NGO 1: Feeding Hands Relief Foundation (12.9740, 77.6000) Central hub
  // Volunteer 1: Rahul Sharma (Bike) (12.9730, 77.5950) Active
  // Volunteer 2: Priya Verma (Scooter) (12.9680, 77.6020) Active
  // Admin: Zero Hunger Hub Superadmin

  const insertUser = db.prepare(`
    INSERT INTO Users (email, password_hash, full_name, phone, role, address, latitude, longitude, is_verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  // Admin
  const adminEmail = process.env.ADMIN_USERNAME || 'admin@zerohunger.org';
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminPasswordHash = bcrypt.hashSync(
    adminPassword || crypto.randomBytes(32).toString('hex'),
    10
  );
  const adminRes = insertUser.run(adminEmail, adminPasswordHash, 'System Administrator', '+91 98765 00001', 'ADMIN', 'Zero Hunger Hub HQ, MG Road, Bengaluru', 12.9750, 77.6050);
  if (!adminPassword) {
    console.warn('ADMIN_PASSWORD is not configured. The initial admin account is not accessible until ADMIN_PASSWORD is set and the database is initialized.');
  }

  // Donor 1 (Marriage Hall)
  const donor1Res = insertUser.run('donor@zerohunger.org', passwordHash, 'Vikram Singhania', '+91 98765 11111', 'DONOR', 'Royal Grand Convention & Marriage Hall, Palace Cross Rd, Bengaluru', 12.9780, 77.5900);
  db.prepare(`
    INSERT INTO Donors (user_id, organization_name, donor_type, license_or_reg_number, contact_person, fssai_number)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(donor1Res.lastInsertRowid, 'Royal Grand Convention & Marriage Hall', 'Marriage Hall', 'REG-MH-2024-88', 'Vikram Singhania (Manager)', '11223344556677');

  // Donor 2 (Restaurant)
  const donor2Res = insertUser.run('bistro@zerohunger.org', passwordHash, 'Chef Amit Roy', '+91 98765 11122', 'DONOR', 'The Green Olive Fine Dining, Indiranagar, Bengaluru', 12.9820, 77.6250);
  db.prepare(`
    INSERT INTO Donors (user_id, organization_name, donor_type, license_or_reg_number, contact_person, fssai_number)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(donor2Res.lastInsertRowid, 'The Green Olive Fine Dining', 'Restaurant', 'REG-REST-2023-14', 'Amit Roy', '22334455667788');

  // Receiver 1 (Orphanage)
  const receiver1Res = insertUser.run('receiver@zerohunger.org', passwordHash, 'Sister Teresa / Mary Joseph', '+91 98765 22222', 'RECEIVER', 'Hope Haven Children Orphanage, Shanti Nagar, Bengaluru', 12.9650, 77.6100);
  db.prepare(`
    INSERT INTO Receivers (user_id, organization_name, receiver_type, beneficiary_count, contact_person, verification_status)
    VALUES (?, ?, ?, ?, ?, 'VERIFIED')
  `).run(receiver1Res.lastInsertRowid, 'Hope Haven Children Orphanage', 'Orphanage', 65, 'Mary Joseph (Warden)');

  // Receiver 2 (Old Age Home)
  const receiver2Res = insertUser.run('oldage@zerohunger.org', passwordHash, 'Dr. Ramesh K', '+91 98765 22233', 'RECEIVER', 'Sunrise Senior Citizens Home, Jayanagar, Bengaluru', 12.9550, 77.5850);
  db.prepare(`
    INSERT INTO Receivers (user_id, organization_name, receiver_type, beneficiary_count, contact_person, verification_status)
    VALUES (?, ?, ?, ?, ?, 'VERIFIED')
  `).run(receiver2Res.lastInsertRowid, 'Sunrise Senior Citizens Home', 'Old Age Home', 45, 'Dr. Ramesh K (Director)');

  // NGO 1
  const ngo1Res = insertUser.run('ngo@zerohunger.org', passwordHash, 'Feeding Hands Foundation', '+91 98765 33333', 'NGO', 'Feeding Hands NGO Center, Richmond Town, Bengaluru', 12.9740, 77.6000);
  db.prepare(`
    INSERT INTO NGOs (user_id, ngo_name, registration_number, darpan_id, mission_statement, operating_areas, verification_status, contact_person)
    VALUES (?, ?, ?, ?, ?, ?, 'VERIFIED', ?)
  `).run(ngo1Res.lastInsertRowid, 'Feeding Hands Foundation', 'NGO-BLR-4509', 'KA/2021/0291', 'Zero Hunger by 2030 through rapid surplus food rescue', 'Central Bengaluru, Indiranagar, Koramangala', 'Sunil Narang');

  // Volunteer 1 (Bike)
  const vol1Res = insertUser.run('volunteer@zerohunger.org', passwordHash, 'Rahul Sharma', '+91 98765 44441', 'VOLUNTEER', 'Brigade Road, Bengaluru', 12.9730, 77.5950);
  db.prepare(`
    INSERT INTO Volunteers (user_id, vehicle_available, vehicle_type, service_radius_km, is_available, current_lat, current_lng, total_deliveries, rating)
    VALUES (?, 1, 'Bike', 15.0, 1, 12.9730, 77.5950, 28, 4.9)
  `).run(vol1Res.lastInsertRowid);

  // Volunteer 2 (Scooter)
  const vol2Res = insertUser.run('priya@zerohunger.org', passwordHash, 'Priya Verma', '+91 98765 44442', 'VOLUNTEER', 'Koramangala 4th Block, Bengaluru', 12.9680, 77.6020);
  db.prepare(`
    INSERT INTO Volunteers (user_id, vehicle_available, vehicle_type, service_radius_km, is_available, current_lat, current_lng, total_deliveries, rating)
    VALUES (?, 1, 'Scooter', 10.0, 1, 12.9680, 77.6020, 16, 4.8)
  `).run(vol2Res.lastInsertRowid);

  // 3. Seed Initial Food Donations (including the exact 30 kg wedding feast from Section 18!)
  const today = new Date();
  const todayStr = today.toISOString().split('T')[0];

  // Helper for ISO time strings: 4 hours from now
  const prepDate = todayStr;
  const nowHour = today.getHours();
  const prepTime = `${String(Math.max(0, nowHour - 1)).padStart(2, '0')}:30`;
  const availTime = `${String(nowHour).padStart(2, '0')}:00`;
  const consumeHour = (nowHour + 4) % 24;
  const consumeTime = `${String(consumeHour).padStart(2, '0')}:00`;

  // Donation 1: 30 kg South Indian Wedding Feast from Royal Grand Marriage Hall
  const donation1Code = 'DON-' + Math.floor(100000 + Math.random() * 900000);
  const don1 = db.prepare(`
    INSERT INTO Food_Donations (
      donation_code, donor_id, food_name, category_id, food_category, food_type,
      initial_quantity, available_quantity, unit, prep_date, prep_time, available_time,
      consume_before_time, people_served, description, pickup_address, pickup_lat, pickup_lng,
      donor_phone, storage_instructions, safety_confirmed, status, verification_status
    ) VALUES (?, 1, ?, 1, 'Veg', 'Cooked Meals', ?, ?, 'kg', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'AVAILABLE', 'APPROVED')
  `).run(
    donation1Code,
    'Grand Wedding Feast (Sambar, Rasam, Basmati Rice, Poriyal, Payasam)',
    30.0,
    30.0,
    prepDate,
    prepTime,
    availTime,
    consumeTime,
    75,
    'Fresh surplus food from morning wedding reception. Packed hygienically in stainless steel containers.',
    'Royal Grand Convention & Marriage Hall, Palace Cross Rd, Bengaluru',
    12.9780,
    77.5900,
    '+91 98765 11111',
    'Keep warm in covered food-grade containers. Consume within 4 hours.'
  );

  // Donation 2: 15 kg Paneer Butter Masala & Rotis from Green Olive Restaurant
  const donation2Code = 'DON-' + Math.floor(100000 + Math.random() * 900000);
  db.prepare(`
    INSERT INTO Food_Donations (
      donation_code, donor_id, food_name, category_id, food_category, food_type,
      initial_quantity, available_quantity, unit, prep_date, prep_time, available_time,
      consume_before_time, people_served, description, pickup_address, pickup_lat, pickup_lng,
      donor_phone, storage_instructions, safety_confirmed, status, verification_status
    ) VALUES (?, 2, ?, 1, 'Veg', 'Cooked Meals', ?, ?, 'kg', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'AVAILABLE', 'APPROVED')
  `).run(
    donation2Code,
    'Paneer Butter Masala & Tandoori Roti Combo',
    15.0,
    15.0,
    prepDate,
    prepTime,
    availTime,
    consumeTime,
    35,
    'Excess dinner buffet preparations. Freshly made and safely packed.',
    'The Green Olive Fine Dining, Indiranagar, Bengaluru',
    12.9820,
    77.6250,
    '+91 98765 11122',
    'Store warm; can be reheated once before consumption.'
  );

  // Add initial history entry for Donation 1
  db.prepare(`
    INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
    VALUES (?, 'CREATED', 'Surplus food donation of 30 kg registered by Royal Grand Marriage Hall', 'Vikram Singhania', 'DONOR')
  `).run(don1.lastInsertRowid);

  // 4. Initial System Notifications
  const insertNotif = db.prepare(`
    INSERT INTO Notifications (user_id, role, title, message, type, related_entity_type, related_entity_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertNotif.run(ngo1Res.lastInsertRowid, 'NGO', 'New Surplus Donation Available', 'Royal Grand Marriage Hall listed 30 kg surplus wedding feast.', 'INFO', 'DONATION', don1.lastInsertRowid);
  insertNotif.run(receiver1Res.lastInsertRowid, 'RECEIVER', 'Nearby Food Available', '30 kg vegetarian cooked feast is available. Check the dashboard for its current location and calculated distance.', 'SUCCESS', 'DONATION', don1.lastInsertRowid);
  insertNotif.run(vol1Res.lastInsertRowid, 'VOLUNTEER', 'Welcome to Zero Hunger Hub', 'You are ready to accept nearby food rescue tasks.', 'INFO', null, null);

  console.log('Seeding complete! Ready for all 4 roles + admin.');
}

function configureInitialAdmin() {
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    console.warn('ADMIN_PASSWORD is not configured. Public registration of administrators is disabled.');
    return;
  }

  const adminEmail = (process.env.ADMIN_USERNAME || 'admin@zerohunger.org').toLowerCase().trim();
  let admin = db.prepare('SELECT id FROM Users WHERE role = ?').get('ADMIN');
  if (admin) {
    db.prepare(`
      UPDATE Users
      SET email = ?, password_hash = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(adminEmail, bcrypt.hashSync(adminPassword, 10), admin.id);
  } else {
    db.prepare(`
      INSERT INTO Users (email, password_hash, full_name, phone, role, address, latitude, longitude, is_verified)
      VALUES (?, ?, 'System Administrator', '+91 98765 00001', 'ADMIN', 'Zero Hunger Hub HQ', 12.9750, 77.6050, 1)
    `).run(adminEmail, bcrypt.hashSync(adminPassword, 10));
  }
  console.log(`Initial administrator configured for ${adminEmail}.`);
}

// Database wrapper utilities
function all(sql, params = []) {
  try {
    return db.prepare(sql).all(...params);
  } catch (err) {
    console.error('DB all error:', err.message, 'SQL:', sql);
    throw err;
  }
}

function get(sql, params = []) {
  try {
    return db.prepare(sql).get(...params);
  } catch (err) {
    console.error('DB get error:', err.message, 'SQL:', sql);
    throw err;
  }
}

function run(sql, params = []) {
  try {
    return db.prepare(sql).run(...params);
  } catch (err) {
    console.error('DB run error:', err.message, 'SQL:', sql);
    throw err;
  }
}

function exec(sql) {
  return db.exec(sql);
}

// Initialize on require
initSchema();
seedInitialData();
configureInitialAdmin();

module.exports = {
  db,
  all,
  get,
  run,
  exec
};
