-- ============================================================================
-- HARBORWING AIR - PART 1 (MIDTERM DRILL) & PART 2 (CRUD APPLICATION)
-- Database Schema, Business Rules, Constraints, and Indexes
-- Target DBMS: MySQL 8.0+ / 9.x (InnoDB Engine)
-- ============================================================================

DROP DATABASE IF EXISTS harborwing_db;
CREATE DATABASE harborwing_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE harborwing_db;

-- ============================================================================
-- 1. BOOKING AGENTS
-- Required information: Agent ID, name, additional details
-- Deletion policy: ON DELETE SET NULL or RESTRICT on reservations (we use
-- RESTRICT in schema + safe deletion check in app so agent history is protected,
-- or allow unlinking reservations first).
-- ============================================================================
CREATE TABLE booking_agents (
    agent_id INT AUTO_INCREMENT PRIMARY KEY,
    agent_name VARCHAR(120) NOT NULL,
    agency_code VARCHAR(30) NULL,
    contact_email VARCHAR(150) NULL,
    phone_number VARCHAR(40) NULL,
    additional_details TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_agent_name (agent_name)
) ENGINE=InnoDB;

-- ============================================================================
-- 2. PASSENGERS
-- Required information: Passenger ID, first name, optional second name,
-- last name, phone number, email address, address lines, city,
-- state/province/county, country, other details
-- ============================================================================
CREATE TABLE passengers (
    passenger_id INT AUTO_INCREMENT PRIMARY KEY,
    first_name VARCHAR(80) NOT NULL,
    second_name VARCHAR(80) NULL,
    last_name VARCHAR(80) NOT NULL,
    phone_number VARCHAR(40) NOT NULL,
    email_address VARCHAR(150) NOT NULL,
    address_lines VARCHAR(255) NOT NULL,
    city VARCHAR(100) NOT NULL,
    state_province_county VARCHAR(100) NOT NULL,
    country VARCHAR(100) NOT NULL,
    other_details TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_passenger_email (email_address),
    INDEX idx_passenger_name (last_name, first_name),
    INDEX idx_passenger_city_country (city, country)
) ENGINE=InnoDB;

-- ============================================================================
-- 3. AIRPORTS
-- Required information: Airport code, name, location, other details
-- ============================================================================
CREATE TABLE airports (
    airport_code VARCHAR(10) PRIMARY KEY,
    airport_name VARCHAR(150) NOT NULL,
    location VARCHAR(150) NOT NULL,
    other_details TEXT NULL,
    INDEX idx_airport_name (airport_name),
    INDEX idx_airport_location (location)
) ENGINE=InnoDB;

-- ============================================================================
-- 4. CALENDAR DATES
-- Required information: Date, day of the month, business-day indicator
-- ============================================================================
CREATE TABLE calendar_dates (
    calendar_date DATE PRIMARY KEY,
    day_of_month TINYINT UNSIGNED NOT NULL,
    business_day_indicator TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 = Business Day (Mon-Fri), 0 = Weekend/Holiday',
    CONSTRAINT chk_calendar_day_of_month CHECK (day_of_month BETWEEN 1 AND 31),
    CONSTRAINT chk_calendar_business_day CHECK (business_day_indicator IN (0, 1)),
    INDEX idx_calendar_business_day (business_day_indicator)
) ENGINE=InnoDB;

-- ============================================================================
-- 5. FLIGHT SCHEDULES
-- Required information: Flight number, airline code, usual aircraft type code,
-- origin airport, destination airport, scheduled departure date/time,
-- scheduled arrival date/time
-- Business Rules:
--   - Simplifying assumption: Flight number is a unique schedule identifier.
--   - Every schedule has one origin airport and one destination airport.
--   - Origin and destination must be different.
--   - Scheduled arrival must be after scheduled departure.
-- ============================================================================
CREATE TABLE flight_schedules (
    flight_number VARCHAR(20) PRIMARY KEY,
    airline_code VARCHAR(10) NOT NULL,
    usual_aircraft_type_code VARCHAR(20) NOT NULL,
    origin_airport_code VARCHAR(10) NOT NULL,
    destination_airport_code VARCHAR(10) NOT NULL,
    scheduled_departure_datetime DATETIME NOT NULL,
    scheduled_arrival_datetime DATETIME NOT NULL,
    CONSTRAINT fk_schedule_origin_airport
        FOREIGN KEY (origin_airport_code) REFERENCES airports(airport_code)
        ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT fk_schedule_destination_airport
        FOREIGN KEY (destination_airport_code) REFERENCES airports(airport_code)
        ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT chk_schedule_diff_airports
        CHECK (origin_airport_code <> destination_airport_code),
    CONSTRAINT chk_schedule_valid_times
        CHECK (scheduled_arrival_datetime > scheduled_departure_datetime),
    INDEX idx_schedule_origin (origin_airport_code),
    INDEX idx_schedule_destination (destination_airport_code),
    INDEX idx_schedule_departure (scheduled_departure_datetime),
    INDEX idx_schedule_airline_aircraft (airline_code, usual_aircraft_type_code)
) ENGINE=InnoDB;

-- ============================================================================
-- 6. FLIGHT LEGS
-- Required information: Leg ID, scheduled flight, origin airport,
-- destination airport, actual departure date/time, actual arrival date/time
-- Business Rules:
--   - Every leg belongs to exactly one scheduled flight.
--   - A schedule can have zero or many legs.
--   - Every leg has one origin airport and one destination airport.
--   - Origin and destination must be different.
--   - Scheduled and actual times must be stored separately.
--   - Actual times may be unknown (NULL) before a flight operates.
-- ============================================================================
CREATE TABLE flight_legs (
    leg_id INT AUTO_INCREMENT PRIMARY KEY,
    flight_number VARCHAR(20) NOT NULL,
    origin_airport_code VARCHAR(10) NOT NULL,
    destination_airport_code VARCHAR(10) NOT NULL,
    actual_departure_datetime DATETIME NULL,
    actual_arrival_datetime DATETIME NULL,
    CONSTRAINT fk_leg_schedule
        FOREIGN KEY (flight_number) REFERENCES flight_schedules(flight_number)
        ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT fk_leg_origin_airport
        FOREIGN KEY (origin_airport_code) REFERENCES airports(airport_code)
        ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT fk_leg_destination_airport
        FOREIGN KEY (destination_airport_code) REFERENCES airports(airport_code)
        ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT chk_leg_diff_airports
        CHECK (origin_airport_code <> destination_airport_code),
    CONSTRAINT chk_leg_actual_times
        CHECK (
            actual_arrival_datetime IS NULL
            OR actual_departure_datetime IS NULL
            OR actual_arrival_datetime >= actual_departure_datetime
        ),
    INDEX idx_leg_flight_number (flight_number),
    INDEX idx_leg_origin (origin_airport_code),
    INDEX idx_leg_destination (destination_airport_code),
    INDEX idx_leg_actual_departure (actual_departure_datetime)
) ENGINE=InnoDB;

-- ============================================================================
-- 7. FLIGHT COSTS
-- Required information: Scheduled flight, aircraft type code, valid-from date,
-- valid-to date, cost amount
-- Business Rules:
--   - A schedule can have zero or many cost records.
--   - Every cost record identifies one schedule and one aircraft type.
--   - Flight number, aircraft type code, and valid-from date together identify
--     a cost record (Composite Primary Key).
--   - Both validity dates must reference the calendar table.
--   - The valid-to date must not precede the valid-from date.
--   - Costs must not be negative.
-- ============================================================================
CREATE TABLE flight_costs (
    flight_number VARCHAR(20) NOT NULL,
    aircraft_type_code VARCHAR(20) NOT NULL,
    valid_from_date DATE NOT NULL,
    valid_to_date DATE NOT NULL,
    cost_amount DECIMAL(10, 2) NOT NULL,
    PRIMARY KEY (flight_number, aircraft_type_code, valid_from_date),
    CONSTRAINT fk_cost_schedule
        FOREIGN KEY (flight_number) REFERENCES flight_schedules(flight_number)
        ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT fk_cost_valid_from
        FOREIGN KEY (valid_from_date) REFERENCES calendar_dates(calendar_date)
        ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT fk_cost_valid_to
        FOREIGN KEY (valid_to_date) REFERENCES calendar_dates(calendar_date)
        ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT chk_cost_valid_dates
        CHECK (valid_to_date >= valid_from_date),
    CONSTRAINT chk_cost_non_negative
        CHECK (cost_amount >= 0),
    INDEX idx_cost_valid_range (valid_from_date, valid_to_date),
    INDEX idx_cost_aircraft (aircraft_type_code)
) ENGINE=InnoDB;

-- ============================================================================
-- 8. RESERVATIONS
-- Required information: Reservation ID, main passenger, optional booking agent,
-- reservation status code, ticket type code, travel class code,
-- creation date/time, number in party
-- Business Rules:
--   - Every reservation belongs to exactly one main passenger.
--   - A passenger can have zero or many reservations.
--   - A reservation has zero or one booking agent.
--   - An agent can handle zero or many reservations.
--   - Store the main passenger and party size, not every party member.
--   - Party size must be greater than zero.
-- Reference codes (documented as externally managed / standard codes):
--   - reservation_status_code: CONFIRMED, PENDING, CANCELLED, CHECKED_IN, COMPLETED, WAITLISTED
--   - ticket_type_code: ONE_WAY, ROUND_TRIP, MULTI_CITY, OPEN_JAW, CHARTER
--   - travel_class_code: ECONOMY, PREMIUM_ECONOMY, BUSINESS, FIRST, ISLAND_HOPPER
-- ============================================================================
CREATE TABLE reservations (
    reservation_id INT AUTO_INCREMENT PRIMARY KEY,
    passenger_id INT NOT NULL,
    agent_id INT NULL,
    reservation_status_code VARCHAR(30) NOT NULL DEFAULT 'CONFIRMED',
    ticket_type_code VARCHAR(30) NOT NULL DEFAULT 'ROUND_TRIP',
    travel_class_code VARCHAR(30) NOT NULL DEFAULT 'ECONOMY',
    creation_datetime DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    number_in_party INT NOT NULL DEFAULT 1,
    CONSTRAINT fk_reservation_passenger
        FOREIGN KEY (passenger_id) REFERENCES passengers(passenger_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_reservation_agent
        FOREIGN KEY (agent_id) REFERENCES booking_agents(agent_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT chk_reservation_party_size
        CHECK (number_in_party > 0),
    INDEX idx_reservation_passenger (passenger_id),
    INDEX idx_reservation_agent (agent_id),
    INDEX idx_reservation_status (reservation_status_code),
    INDEX idx_reservation_created (creation_datetime)
) ENGINE=InnoDB;

-- ============================================================================
-- 9. PAYMENTS
-- Required information: Payment ID, payment status code, payment date,
-- payment amount
-- Business Rules:
--   - Payment amounts must be positive (> 0).
-- Reference codes:
--   - payment_status_code: PAID, PENDING, PARTIAL, REFUNDED, FAILED, AUTHORIZED
-- ============================================================================
CREATE TABLE payments (
    payment_id INT AUTO_INCREMENT PRIMARY KEY,
    payment_status_code VARCHAR(30) NOT NULL DEFAULT 'PAID',
    payment_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    payment_amount DECIMAL(10, 2) NOT NULL,
    CONSTRAINT chk_payment_positive_amount
        CHECK (payment_amount > 0),
    INDEX idx_payment_status (payment_status_code),
    INDEX idx_payment_date (payment_date)
) ENGINE=InnoDB;

-- ============================================================================
-- 10. RESERVATION-PAYMENT LINKS (Junction Table)
-- Required information: Reservation and payment being connected
-- Business Rules:
--   - A reservation can have zero or many payments.
--   - A payment can be linked to zero or many reservations.
--   - Duplicate reservation-payment pairs are not allowed.
--   - Do not store a payment-allocation amount in the linking table.
--   - Removing a link must not delete the payment itself.
-- ============================================================================
CREATE TABLE reservation_payments (
    reservation_id INT NOT NULL,
    payment_id INT NOT NULL,
    PRIMARY KEY (reservation_id, payment_id),
    CONSTRAINT fk_res_pay_reservation
        FOREIGN KEY (reservation_id) REFERENCES reservations(reservation_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_res_pay_payment
        FOREIGN KEY (payment_id) REFERENCES payments(payment_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    INDEX idx_res_pay_payment (payment_id)
) ENGINE=InnoDB;

-- ============================================================================
-- 11. RESERVATION-LEG LINKS (Junction Table)
-- Required information: Reservation and flight leg being connected
-- Business Rules:
--   - A reservation can include zero or many legs.
--   - A leg can be linked to zero or many reservations.
--   - Duplicate reservation-leg pairs are not allowed.
--   - Removing a link must not delete the flight leg itself.
-- ============================================================================
CREATE TABLE reservation_flight_legs (
    reservation_id INT NOT NULL,
    leg_id INT NOT NULL,
    PRIMARY KEY (reservation_id, leg_id),
    CONSTRAINT fk_res_leg_reservation
        FOREIGN KEY (reservation_id) REFERENCES reservations(reservation_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_res_leg_flight_leg
        FOREIGN KEY (leg_id) REFERENCES flight_legs(leg_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    INDEX idx_res_leg_leg (leg_id)
) ENGINE=InnoDB;

-- ============================================================================
-- SUPPORTING VIEW: Complete Reservation Summary View
-- Useful for reporting and quick inspection without inflating payment totals
-- when joining multiple payments and multiple legs.
-- ============================================================================
CREATE OR REPLACE VIEW vw_reservation_overview AS
SELECT
    r.reservation_id,
    r.creation_datetime,
    r.reservation_status_code,
    r.ticket_type_code,
    r.travel_class_code,
    r.number_in_party,
    p.passenger_id,
    CONCAT(p.first_name, COALESCE(CONCAT(' ', p.second_name), ''), ' ', p.last_name) AS passenger_full_name,
    p.email_address AS passenger_email,
    ba.agent_id,
    COALESCE(ba.agent_name, 'Direct Booking') AS booking_agent_name,
    (SELECT COUNT(*) FROM reservation_flight_legs rfl WHERE rfl.reservation_id = r.reservation_id) AS leg_count,
    (SELECT COUNT(*) FROM reservation_payments rp WHERE rp.reservation_id = r.reservation_id) AS payment_count,
    COALESCE((
        SELECT SUM(pay.payment_amount)
        FROM reservation_payments rp
        JOIN payments pay ON pay.payment_id = rp.payment_id
        WHERE rp.reservation_id = r.reservation_id
    ), 0.00) AS total_linked_payments
FROM reservations r
JOIN passengers p ON p.passenger_id = r.passenger_id
LEFT JOIN booking_agents ba ON ba.agent_id = r.agent_id;
