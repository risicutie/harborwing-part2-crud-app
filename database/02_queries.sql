-- ============================================================================
-- HARBORWING AIR - PART 1 & PART 2 REQUIRED QUERIES & ROW COUNT VERIFICATION
-- ============================================================================
USE harborwing_db;

-- ============================================================================
-- 0. ROW-COUNT VERIFICATION FOR ALL 11 CORE TABLES (Minimum 50 rows each)
-- ============================================================================
SELECT 'booking_agents' AS table_name, COUNT(*) AS row_count FROM booking_agents
UNION ALL
SELECT 'passengers', COUNT(*) FROM passengers
UNION ALL
SELECT 'airports', COUNT(*) FROM airports
UNION ALL
SELECT 'calendar_dates', COUNT(*) FROM calendar_dates
UNION ALL
SELECT 'flight_schedules', COUNT(*) FROM flight_schedules
UNION ALL
SELECT 'flight_legs', COUNT(*) FROM flight_legs
UNION ALL
SELECT 'flight_costs', COUNT(*) FROM flight_costs
UNION ALL
SELECT 'reservations', COUNT(*) FROM reservations
UNION ALL
SELECT 'payments', COUNT(*) FROM payments
UNION ALL
SELECT 'reservation_payments', COUNT(*) FROM reservation_payments
UNION ALL
SELECT 'reservation_flight_legs', COUNT(*) FROM reservation_flight_legs;

-- ============================================================================
-- 1. VIEWING A RESERVATION WITH ITS PASSENGER, AGENT, PAYMENTS, AND LEGS
-- Note: Avoids inflating payment totals when joining multiple payments and
-- multiple legs by aggregating payments and legs in independent subqueries
-- (or separate queries in the CRUD application).
-- ============================================================================
SELECT
    r.reservation_id,
    r.reservation_status_code,
    r.ticket_type_code,
    r.travel_class_code,
    r.creation_datetime,
    r.number_in_party,
    p.passenger_id,
    CONCAT(p.first_name, COALESCE(CONCAT(' ', p.second_name), ''), ' ', p.last_name) AS passenger_name,
    p.email_address,
    p.phone_number,
    COALESCE(ba.agent_name, 'Direct Booking (No Agent)') AS booking_agent,
    COALESCE(leg_summary.itinerary_legs, 'No flight legs linked') AS linked_flight_legs,
    COALESCE(leg_summary.leg_count, 0) AS total_legs,
    COALESCE(pay_summary.payment_details, 'No payments linked') AS linked_payments,
    COALESCE(pay_summary.payment_count, 0) AS total_payment_records,
    COALESCE(pay_summary.total_paid_amount, 0.00) AS accurate_total_payment_amount
FROM reservations r
JOIN passengers p
    ON p.passenger_id = r.passenger_id
LEFT JOIN booking_agents ba
    ON ba.agent_id = r.agent_id
LEFT JOIN (
    SELECT
        rfl.reservation_id,
        COUNT(*) AS leg_count,
        GROUP_CONCAT(
            CONCAT(
                'Leg #', fl.leg_id, ' (', fl.flight_number, ': ',
                fl.origin_airport_code, ' -> ', fl.destination_airport_code, ')'
            )
            ORDER BY fl.leg_id SEPARATOR ' | '
        ) AS itinerary_legs
    FROM reservation_flight_legs rfl
    JOIN flight_legs fl ON fl.leg_id = rfl.leg_id
    GROUP BY rfl.reservation_id
) AS leg_summary
    ON leg_summary.reservation_id = r.reservation_id
LEFT JOIN (
    SELECT
        rp.reservation_id,
        COUNT(*) AS payment_count,
        SUM(pay.payment_amount) AS total_paid_amount,
        GROUP_CONCAT(
            CONCAT(
                'Pay #', pay.payment_id, ' ($', pay.payment_amount,
                ', ', pay.payment_status_code, ')'
            )
            ORDER BY pay.payment_id SEPARATOR ' | '
        ) AS payment_details
    FROM reservation_payments rp
    JOIN payments pay ON pay.payment_id = rp.payment_id
    GROUP BY rp.reservation_id
) AS pay_summary
    ON pay_summary.reservation_id = r.reservation_id
WHERE r.reservation_id = 1;

-- ============================================================================
-- 2. FINDING RESERVATIONS USING A PARTICULAR LEG (e.g., leg_id = 1)
-- ============================================================================
SELECT
    fl.leg_id,
    fl.flight_number,
    fl.origin_airport_code,
    fl.destination_airport_code,
    fl.actual_departure_datetime,
    fl.actual_arrival_datetime,
    r.reservation_id,
    r.reservation_status_code,
    r.travel_class_code,
    r.number_in_party,
    CONCAT(p.first_name, ' ', p.last_name) AS main_passenger_name,
    p.email_address AS main_passenger_email,
    COALESCE(ba.agent_name, 'Direct Booking') AS booking_agent
FROM reservation_flight_legs rfl
JOIN flight_legs fl
    ON fl.leg_id = rfl.leg_id
JOIN reservations r
    ON r.reservation_id = rfl.reservation_id
JOIN passengers p
    ON p.passenger_id = r.passenger_id
LEFT JOIN booking_agents ba
    ON ba.agent_id = r.agent_id
WHERE rfl.leg_id = 1
ORDER BY r.reservation_id;

-- ============================================================================
-- 3. FINDING PAYMENTS LINKED TO A RESERVATION (e.g., reservation_id = 1)
-- Also shows how many total reservations share each payment.
-- ============================================================================
SELECT
    rp.reservation_id,
    pay.payment_id,
    pay.payment_status_code,
    pay.payment_date,
    pay.payment_amount,
    (
        SELECT COUNT(*)
        FROM reservation_payments rp2
        WHERE rp2.payment_id = pay.payment_id
    ) AS shared_across_reservations_count
FROM reservation_payments rp
JOIN payments pay
    ON pay.payment_id = rp.payment_id
WHERE rp.reservation_id = 1
ORDER BY pay.payment_date DESC, pay.payment_id ASC;

-- ============================================================================
-- 4. FINDING A FLIGHT COST FOR A FLIGHT, AIRCRAFT TYPE, AND DATE
-- Policy for overlapping periods: ORDER BY valid_from_date DESC LIMIT 1 selects
-- the most recently effective rate whose validity window covers the target date.
-- ============================================================================
SELECT
    fc.flight_number,
    fs.origin_airport_code,
    fs.destination_airport_code,
    fc.aircraft_type_code,
    fc.valid_from_date,
    fc.valid_to_date,
    fc.cost_amount,
    cd.business_day_indicator AS query_date_is_business_day
FROM flight_costs fc
JOIN flight_schedules fs
    ON fs.flight_number = fc.flight_number
JOIN calendar_dates cd
    ON cd.calendar_date = '2026-06-15'
WHERE fc.flight_number = 'HW101'
  AND fc.aircraft_type_code = 'ATR72'
  AND '2026-06-15' BETWEEN fc.valid_from_date AND fc.valid_to_date
ORDER BY fc.valid_from_date DESC
LIMIT 1;

-- ============================================================================
-- 5. ADDITIONAL ANALYTICAL QUERIES (GROUP BY / HAVING & SUBQUERY)
-- 5A. Find reservations with multiple legs AND multiple payments
-- ============================================================================
SELECT
    r.reservation_id,
    CONCAT(p.first_name, ' ', p.last_name) AS passenger_name,
    r.reservation_status_code,
    COUNT(DISTINCT rfl.leg_id) AS leg_count,
    COUNT(DISTINCT rp.payment_id) AS payment_count
FROM reservations r
JOIN passengers p ON p.passenger_id = r.passenger_id
JOIN reservation_flight_legs rfl ON rfl.reservation_id = r.reservation_id
JOIN reservation_payments rp ON rp.reservation_id = r.reservation_id
GROUP BY r.reservation_id, p.first_name, p.last_name, r.reservation_status_code
HAVING COUNT(DISTINCT rfl.leg_id) >= 2
   AND COUNT(DISTINCT rp.payment_id) >= 2
ORDER BY leg_count DESC, payment_count DESC;

-- 5B. Find shared payments (payments linked to 2 or more reservations)
SELECT
    pay.payment_id,
    pay.payment_status_code,
    pay.payment_amount,
    pay.payment_date,
    COUNT(rp.reservation_id) AS linked_reservation_count,
    GROUP_CONCAT(rp.reservation_id ORDER BY rp.reservation_id SEPARATOR ', ') AS reservation_ids
FROM payments pay
JOIN reservation_payments rp ON rp.payment_id = pay.payment_id
GROUP BY pay.payment_id, pay.payment_status_code, pay.payment_amount, pay.payment_date
HAVING COUNT(rp.reservation_id) >= 2
ORDER BY linked_reservation_count DESC, pay.payment_id ASC;
