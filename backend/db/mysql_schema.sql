-- ========================================================
-- ZERO HUNGER HUB: Database Schema for MySQL 8.0+
-- Smart Food Donation and Redistribution System
-- ========================================================

CREATE DATABASE IF NOT EXISTS zerohungerhub;
USE zerohungerhub;

-- 1. Users table (Central authentication & user base)
CREATE TABLE IF NOT EXISTS Users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(191) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    role ENUM('DONOR', 'RECEIVER', 'NGO', 'VOLUNTEER', 'ADMIN') NOT NULL,
    address TEXT,
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),
    is_verified BOOLEAN DEFAULT TRUE,
    avatar_url TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_user_role (role),
    INDEX idx_user_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Donors table
CREATE TABLE IF NOT EXISTS Donors (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    organization_name VARCHAR(255) NOT NULL,
    donor_type ENUM('Hotel', 'Restaurant', 'Marriage Hall', 'Event Organizer', 'Individual') NOT NULL,
    license_or_reg_number VARCHAR(100),
    contact_person VARCHAR(255),
    fssai_number VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE,
    INDEX idx_donor_type (donor_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Receivers table
CREATE TABLE IF NOT EXISTS Receivers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    organization_name VARCHAR(255) NOT NULL,
    receiver_type ENUM('Orphanage', 'Old Age Home', 'Charitable Organization', 'People in Need') NOT NULL,
    beneficiary_count INT DEFAULT 0,
    contact_person VARCHAR(255),
    verification_status ENUM('PENDING', 'VERIFIED', 'REJECTED') DEFAULT 'VERIFIED',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. NGOs table
CREATE TABLE IF NOT EXISTS NGOs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    ngo_name VARCHAR(255) NOT NULL,
    registration_number VARCHAR(100),
    darpan_id VARCHAR(100),
    mission_statement TEXT,
    operating_areas TEXT,
    verification_status ENUM('PENDING', 'VERIFIED', 'REJECTED') DEFAULT 'VERIFIED',
    contact_person VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Volunteers table
CREATE TABLE IF NOT EXISTS Volunteers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    vehicle_available BOOLEAN DEFAULT TRUE,
    vehicle_type ENUM('Bike', 'Scooter', 'Car', 'Van', 'None') DEFAULT 'Bike',
    service_radius_km DECIMAL(6, 2) DEFAULT 15.0,
    is_available BOOLEAN DEFAULT TRUE,
    current_lat DECIMAL(10, 8),
    current_lng DECIMAL(11, 8),
    total_deliveries INT DEFAULT 0,
    rating DECIMAL(3, 2) DEFAULT 5.0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE,
    INDEX idx_volunteer_avail (is_available)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Food Categories table
CREATE TABLE IF NOT EXISTS Food_Categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    recommended_shelf_life_hours DECIMAL(6, 2),
    default_storage_instructions TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Food Donations table
CREATE TABLE IF NOT EXISTS Food_Donations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    donation_code VARCHAR(50) NOT NULL UNIQUE,
    donor_id INT NOT NULL,
    food_name VARCHAR(255) NOT NULL,
    category_id INT,
    food_category ENUM('Veg', 'Non-Veg') NOT NULL,
    food_type VARCHAR(100) NOT NULL,
    initial_quantity DECIMAL(10, 2) NOT NULL,
    available_quantity DECIMAL(10, 2) NOT NULL,
    unit VARCHAR(20) DEFAULT 'kg',
    prep_date DATE NOT NULL,
    prep_time TIME NOT NULL,
    available_time TIME NOT NULL,
    consume_before_time TIME NOT NULL,
    people_served INT DEFAULT 0,
    description TEXT,
    image_url TEXT,
    pickup_address TEXT NOT NULL,
    pickup_lat DECIMAL(10, 8) NOT NULL,
    pickup_lng DECIMAL(11, 8) NOT NULL,
    donor_phone VARCHAR(50) NOT NULL,
    storage_instructions TEXT,
    safety_confirmed BOOLEAN DEFAULT TRUE,
    status ENUM('AVAILABLE', 'PENDING_PICKUP', 'PARTIALLY_CLAIMED', 'COMPLETED', 'EXPIRED', 'CANCELLED') DEFAULT 'AVAILABLE',
    verification_status ENUM('APPROVED', 'PENDING_VERIFICATION', 'REJECTED') DEFAULT 'APPROVED',
    verified_by_ngo_id INT,
    rejection_reason TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (donor_id) REFERENCES Donors(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES Food_Categories(id) ON DELETE SET NULL,
    FOREIGN KEY (verified_by_ngo_id) REFERENCES NGOs(id) ON DELETE SET NULL,
    INDEX idx_donation_status (status),
    INDEX idx_donation_coords (pickup_lat, pickup_lng)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Food Requests table
CREATE TABLE IF NOT EXISTS Food_Requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    request_code VARCHAR(50) NOT NULL UNIQUE,
    donation_id INT NOT NULL,
    receiver_id INT NOT NULL,
    requested_quantity DECIMAL(10, 2) NOT NULL,
    unit VARCHAR(20) DEFAULT 'kg',
    receiver_address TEXT NOT NULL,
    receiver_lat DECIMAL(10, 8) NOT NULL,
    receiver_lng DECIMAL(11, 8) NOT NULL,
    receiver_phone VARCHAR(50) NOT NULL,
    status ENUM('REQUESTED', 'APPROVED', 'VOLUNTEER_ASSIGNED', 'PICKED_UP', 'DELIVERED', 'REJECTED', 'CANCELLED') DEFAULT 'REQUESTED',
    remarks TEXT,
    ngo_id INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (donation_id) REFERENCES Food_Donations(id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES Receivers(id) ON DELETE CASCADE,
    FOREIGN KEY (ngo_id) REFERENCES NGOs(id) ON DELETE SET NULL,
    INDEX idx_req_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Volunteer Assignments table
CREATE TABLE IF NOT EXISTS Volunteer_Assignments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    assignment_code VARCHAR(50) NOT NULL UNIQUE,
    request_id INT NOT NULL,
    donation_id INT NOT NULL,
    volunteer_id INT NOT NULL,
    assigned_by_ngo_id INT,
    status ENUM('ASSIGNED', 'ACCEPTED', 'EN_ROUTE_PICKUP', 'PICKED_UP', 'EN_ROUTE_DELIVERY', 'DELIVERED', 'CANCELLED') DEFAULT 'ASSIGNED',
    assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    accepted_at TIMESTAMP NULL,
    picked_up_at TIMESTAMP NULL,
    delivered_at TIMESTAMP NULL,
    pickup_notes TEXT,
    delivery_notes TEXT,
    pickup_photo TEXT,
    delivery_photo TEXT,
    FOREIGN KEY (request_id) REFERENCES Food_Requests(id) ON DELETE CASCADE,
    FOREIGN KEY (donation_id) REFERENCES Food_Donations(id) ON DELETE CASCADE,
    FOREIGN KEY (volunteer_id) REFERENCES Volunteers(id) ON DELETE CASCADE,
    FOREIGN KEY (assigned_by_ngo_id) REFERENCES NGOs(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Location Tracking table
CREATE TABLE IF NOT EXISTS Location_Tracking (
    id INT AUTO_INCREMENT PRIMARY KEY,
    assignment_id INT NOT NULL,
    volunteer_id INT NOT NULL,
    current_lat DECIMAL(10, 8) NOT NULL,
    current_lng DECIMAL(11, 8) NOT NULL,
    speed_kmh DECIMAL(5, 2) DEFAULT 25.0,
    distance_remaining_km DECIMAL(6, 2),
    eta_minutes DECIMAL(6, 2),
    status_label VARCHAR(100),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (assignment_id) REFERENCES Volunteer_Assignments(id) ON DELETE CASCADE,
    FOREIGN KEY (volunteer_id) REFERENCES Volunteers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Delivery Confirmation table
CREATE TABLE IF NOT EXISTS Delivery_Confirmation (
    id INT AUTO_INCREMENT PRIMARY KEY,
    assignment_id INT NOT NULL,
    request_id INT NOT NULL,
    receiver_id INT NOT NULL,
    volunteer_id INT NOT NULL,
    confirmation_code VARCHAR(50),
    pickup_image_url TEXT,
    delivery_image_url TEXT,
    receiver_notes TEXT,
    confirmed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (assignment_id) REFERENCES Volunteer_Assignments(id) ON DELETE CASCADE,
    FOREIGN KEY (request_id) REFERENCES Food_Requests(id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES Receivers(id) ON DELETE CASCADE,
    FOREIGN KEY (volunteer_id) REFERENCES Volunteers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Notifications table
CREATE TABLE IF NOT EXISTS Notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    role VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    type ENUM('INFO', 'WARNING', 'SUCCESS', 'ALERT') DEFAULT 'INFO',
    related_entity_type VARCHAR(50),
    related_entity_id INT,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE,
    INDEX idx_user_notif (user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. Donation History table
CREATE TABLE IF NOT EXISTS Donation_History (
    id INT AUTO_INCREMENT PRIMARY KEY,
    donation_id INT NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    description TEXT NOT NULL,
    actor_name VARCHAR(255),
    actor_role VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (donation_id) REFERENCES Food_Donations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. NGO Verification table
CREATE TABLE IF NOT EXISTS NGO_Verification (
    id INT AUTO_INCREMENT PRIMARY KEY,
    ngo_id INT NOT NULL,
    verified_by_admin_id INT,
    status ENUM('PENDING', 'VERIFIED', 'REJECTED') DEFAULT 'VERIFIED',
    document_url TEXT,
    remarks TEXT,
    verified_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (ngo_id) REFERENCES NGOs(id) ON DELETE CASCADE,
    FOREIGN KEY (verified_by_admin_id) REFERENCES Users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. Complaints table
CREATE TABLE IF NOT EXISTS Complaints (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    priority ENUM('LOW', 'MEDIUM', 'HIGH', 'URGENT') DEFAULT 'MEDIUM',
    status ENUM('OPEN', 'INVESTIGATING', 'RESOLVED') DEFAULT 'OPEN',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
