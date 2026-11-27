/**
 * ============================================================================
 * HARBORWING AIR - PART 2 CRUD APPLICATION SERVER (application/server.js)
 * ============================================================================
 * Implements:
 *  - Full CRUD for all 8 required entities:
 *      1. Passengers
 *      2. Booking agents
 *      3. Reservations
 *      4. Payments
 *      5. Airports
 *      6. Flight schedules
 *      7. Flight legs
 *      8. Flight costs
 *  - Read/Filter support for Calendar dates & Reference codes
 *  - Adding and removing payment links from reservations (without deleting the payment)
 *  - Adding and removing flight-leg links from reservations (without deleting the leg)
 *  - Viewing a complete reservation and all its related information (without inflating payment totals)
 *  - Parameterized queries / prepared statements on all SQL calls
 *  - Multi-table SQL Transactions (BEGIN / COMMIT / ROLLBACK)
 *  - Pre-flight reference checks & safe deletion handling with clear user messages
 */

const path = require('path');
const express = require('express');
const cors = require('cors');
const { pool, dbConfig } = require('./db');
const { seedDatabase } = require('./database/seed');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ============================================================================
// SUPPORTING REFERENCE CODES (Documented & Exposed to UI)
// ============================================================================
const REFERENCE_CODES = {
  reservation_status_codes: [
    { code: 'CONFIRMED', label: 'Confirmed', description: 'Reservation is active and confirmed' },
    { code: 'PENDING', label: 'Pending', description: 'Awaiting payment or agent confirmation' },
    { code: 'CHECKED_IN', label: 'Checked In', description: 'Passenger has checked in for flight legs' },
    { code: 'COMPLETED', label: 'Completed', description: 'All flight legs in itinerary have operated' },
    { code: 'WAITLISTED', label: 'Waitlisted', description: 'On standby for regional island capacity' },
    { code: 'CANCELLED', label: 'Cancelled', description: 'Reservation cancelled by passenger or agent' }
  ],
  ticket_type_codes: [
    { code: 'ROUND_TRIP', label: 'Round Trip', description: 'Outbound and return journey' },
    { code: 'ONE_WAY', label: 'One Way', description: 'Single direction point-to-point ticket' },
    { code: 'MULTI_CITY', label: 'Multi-City', description: 'Multiple connecting coastal/island cities' },
    { code: 'ISLAND_HOPPER', label: 'Island Hopper Pass', description: 'Flexible multi-island regional pass' },
    { code: 'OPEN_JAW', label: 'Open Jaw', description: 'Arrive in one coastal city, depart from another' }
  ],
  travel_class_codes: [
    { code: 'ECONOMY', label: 'Economy', description: 'Standard regional cabin' },
    { code: 'PREMIUM_ECONOMY', label: 'Premium Economy', description: 'Extra legroom & priority boarding' },
    { code: 'BUSINESS', label: 'Business Class', description: 'Business lounge & flexible rebooking' },
    { code: 'FIRST', label: 'First Class', description: 'VIP coastal charter cabin service' }
  ],
  payment_status_codes: [
    { code: 'PAID', label: 'Paid', description: 'Payment settled in full' },
    { code: 'PARTIAL', label: 'Partial', description: 'Installment or deposit received' },
    { code: 'AUTHORIZED', label: 'Authorized', description: 'Payment hold authorized' },
    { code: 'PENDING', label: 'Pending', description: 'Awaiting bank settlement' },
    { code: 'REFUNDED', label: 'Refunded', description: 'Payment returned to customer' },
    { code: 'FAILED', label: 'Failed', description: 'Transaction declined' }
  ],
  airline_codes: [
    { code: 'HW', label: 'HarborWing Air (Mainline)', description: 'Primary coastal and island operator' },
    { code: 'HWA', label: 'HarborWing Atoll Express', description: 'Short-field island turboprop division' },
    { code: 'HWI', label: 'HarborWing Island Charter', description: 'Resort and inter-island shuttle' },
    { code: 'HWC', label: 'HarborWing Cargo & Passenger', description: 'Mixed coastal combi service' }
  ],
  aircraft_type_codes: [
    { code: 'ATR72', label: 'ATR 72-600 Regional Turboprop', description: '72-seat coastal regional workhorse' },
    { code: 'DHC8', label: 'De Havilland Dash 8-400', description: 'High-speed regional island turboprop' },
    { code: 'C208B', label: 'Cessna 208B Grand Caravan EX', description: '14-seat short-airstrip island hopper' },
    { code: 'DHC6', label: 'DHC-6 Twin Otter Series 400', description: 'STOL island & coastal runway aircraft' },
    { code: 'A320N', label: 'Airbus A320neo', description: 'Trunk route mainland-to-hub jet' },
    { code: 'E190', label: 'Embraer E190-E2', description: 'Regional crossover jet' }
  ]
};

// ============================================================================
// HELPER: Convert MySQL Errors into Clear, User-Understandable Messages
// ============================================================================
function formatDatabaseError(err, contextMessage = 'Database operation failed') {
  if (!err) return { status: 500, message: contextMessage };

  // Duplicate primary key or unique constraint
  if (err.code === 'ER_DUP_ENTRY') {
    return {
      status: 409,
      code: err.code,
      message: `${contextMessage}: A record or relationship link with these key values already exists (${err.sqlMessage}). Duplicate entries are not allowed.`
    };
  }

  // Foreign key constraint fails (either missing parent on insert/update or child references on delete)
  if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED') {
    return {
      status: 409,
      code: err.code,
      message: `${contextMessage}: Cannot delete or modify this record because it is actively referenced by other records in the database (${err.sqlMessage}).`
    };
  }

  if (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_NO_REFERENCED_ROW') {
    return {
      status: 400,
      code: err.code,
      message: `${contextMessage}: One of the referenced IDs/codes (such as passenger, booking agent, airport, flight schedule, or calendar date) does not exist in the database.`
    };
  }

  // MySQL 8/9 CHECK constraint violation
  if (err.code === 'ER_CHECK_CONSTRAINT_VIOLATED' || err.errno === 3819) {
    return {
      status: 400,
      code: 'ER_CHECK_CONSTRAINT_VIOLATED',
      message: `${contextMessage}: Input violated a database business rule constraint (${err.sqlMessage}).`
    };
  }

  return {
    status: 500,
    code: err.code || 'DB_ERROR',
    message: `${contextMessage}: ${err.message || 'Unexpected database error'}`
  };
}

function normalizeDateTime(val) {
  if (!val || String(val).trim() === '') return null;
  const s = String(val).trim().replace('T', ' ');
  return s.length === 16 ? `${s}:00` : s;
}

// ============================================================================
// 0. OVERVIEW / DASHBOARD STATS / REFERENCE DATA / SEED RESET
// ============================================================================
app.get('/api/overview', async (req, res) => {
  try {
    const [counts] = await pool.query(`
      SELECT 'passengers' AS entity, COUNT(*) AS count FROM passengers
      UNION ALL SELECT 'booking_agents', COUNT(*) FROM booking_agents
      UNION ALL SELECT 'reservations', COUNT(*) FROM reservations
      UNION ALL SELECT 'payments', COUNT(*) FROM payments
      UNION ALL SELECT 'airports', COUNT(*) FROM airports
      UNION ALL SELECT 'flight_schedules', COUNT(*) FROM flight_schedules
      UNION ALL SELECT 'flight_legs', COUNT(*) FROM flight_legs
      UNION ALL SELECT 'flight_costs', COUNT(*) FROM flight_costs
      UNION ALL SELECT 'calendar_dates', COUNT(*) FROM calendar_dates
      UNION ALL SELECT 'reservation_payments', COUNT(*) FROM reservation_payments
      UNION ALL SELECT 'reservation_flight_legs', COUNT(*) FROM reservation_flight_legs
    `);

    const countMap = {};
    counts.forEach(r => { countMap[r.entity] = Number(r.count); });

    res.json({
      success: true,
      database: dbConfig.database,
      host: dbConfig.host,
      counts: countMap,
      tableRows: counts
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load database overview');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.get('/api/references', async (req, res) => {
  try {
    const { search = '', business_day = '' } = req.query;
    let sql = 'SELECT calendar_date, day_of_month, business_day_indicator FROM calendar_dates WHERE 1=1';
    const params = [];

    if (search) {
      sql += ' AND calendar_date LIKE ?';
      params.push(`%${search}%`);
    }
    if (business_day === '1' || business_day === '0') {
      sql += ' AND business_day_indicator = ?';
      params.push(Number(business_day));
    }
    sql += ' ORDER BY calendar_date ASC LIMIT 200';

    const [calendarDates] = await pool.execute(sql, params);
    res.json({
      success: true,
      referenceCodes: REFERENCE_CODES,
      calendarDates
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to fetch calendar & reference records');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// Add a calendar date if user wants a custom date for flight costs
app.post('/api/calendar-dates', async (req, res) => {
  try {
    const { calendar_date, business_day_indicator } = req.body;
    if (!calendar_date || !/^\d{4}-\d{2}-\d{2}$/.test(calendar_date)) {
      return res.status(400).json({ success: false, error: 'Valid calendar_date (YYYY-MM-DD) is required.' });
    }
    const d = new Date(`${calendar_date}T00:00:00Z`);
    if (isNaN(d.getTime())) {
      return res.status(400).json({ success: false, error: 'Invalid calendar date value.' });
    }
    const dayOfMonth = d.getUTCDate();
    const bDay = business_day_indicator !== undefined
      ? (Number(business_day_indicator) ? 1 : 0)
      : ([0, 6].includes(d.getUTCDay()) ? 0 : 1);

    await pool.execute(
      'INSERT INTO calendar_dates (calendar_date, day_of_month, business_day_indicator) VALUES (?, ?, ?)',
      [calendar_date, dayOfMonth, bDay]
    );
    res.status(201).json({
      success: true,
      message: `Calendar date ${calendar_date} added successfully.`,
      data: { calendar_date, day_of_month: dayOfMonth, business_day_indicator: bDay }
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Could not add calendar date');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// Reset database to deterministic Midterm Drill synthetic seed
app.post('/api/seed-reset', async (req, res) => {
  try {
    const result = await seedDatabase(dbConfig);
    res.json({
      success: true,
      message: 'Database reset to Midterm Drill deterministic synthetic dataset (55+ rows per table).',
      counts: result.counts
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to reset database seed');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// ============================================================================
// 1. PASSENGERS CRUD
// ============================================================================
app.get('/api/passengers', async (req, res) => {
  try {
    const { search = '' } = req.query;
    let sql = `
      SELECT
        p.*,
        (SELECT COUNT(*) FROM reservations r WHERE r.passenger_id = p.passenger_id) AS reservation_count
      FROM passengers p
    `;
    const params = [];
    if (search.trim()) {
      sql += `
        WHERE p.first_name LIKE ?
           OR p.second_name LIKE ?
           OR p.last_name LIKE ?
           OR p.email_address LIKE ?
           OR p.city LIKE ?
           OR p.country LIKE ?
           OR CAST(p.passenger_id AS CHAR) LIKE ?
      `;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term, term, term, term);
    }
    sql += ' ORDER BY p.passenger_id DESC';
    const [rows] = await pool.execute(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load passengers');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.get('/api/passengers/:id', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM passengers WHERE passenger_id = ?', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: `Passenger #${req.params.id} was not found.` });
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load passenger');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.post('/api/passengers', async (req, res) => {
  try {
    const {
      first_name, second_name, last_name, phone_number, email_address,
      address_lines, city, state_province_county, country, other_details
    } = req.body;

    if (!first_name?.trim() || !last_name?.trim() || !phone_number?.trim() || !email_address?.trim() ||
        !address_lines?.trim() || !city?.trim() || !state_province_county?.trim() || !country?.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: First name, last name, phone, email, address lines, city, state/province, and country are all required.'
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email_address.trim())) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Please provide a valid email address.'
      });
    }

    const [result] = await pool.execute(
      `INSERT INTO passengers
        (first_name, second_name, last_name, phone_number, email_address, address_lines, city, state_province_county, country, other_details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        first_name.trim(),
        second_name?.trim() || null,
        last_name.trim(),
        phone_number.trim(),
        email_address.trim(),
        address_lines.trim(),
        city.trim(),
        state_province_county.trim(),
        country.trim(),
        other_details?.trim() || null
      ]
    );

    const [created] = await pool.execute('SELECT * FROM passengers WHERE passenger_id = ?', [result.insertId]);
    res.status(201).json({
      success: true,
      message: `Passenger "${first_name.trim()} ${last_name.trim()}" (ID #${result.insertId}) created successfully.`,
      data: created[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to create passenger');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.put('/api/passengers/:id', async (req, res) => {
  try {
    const passengerId = Number(req.params.id);
    const [existing] = await pool.execute('SELECT passenger_id FROM passengers WHERE passenger_id = ?', [passengerId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Passenger #${passengerId} does not exist.` });
    }

    const {
      first_name, second_name, last_name, phone_number, email_address,
      address_lines, city, state_province_county, country, other_details
    } = req.body;

    if (!first_name?.trim() || !last_name?.trim() || !phone_number?.trim() || !email_address?.trim() ||
        !address_lines?.trim() || !city?.trim() || !state_province_county?.trim() || !country?.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: First name, last name, phone, email, address lines, city, state/province, and country are all required.'
      });
    }

    await pool.execute(
      `UPDATE passengers
       SET first_name = ?, second_name = ?, last_name = ?, phone_number = ?, email_address = ?,
           address_lines = ?, city = ?, state_province_county = ?, country = ?, other_details = ?
       WHERE passenger_id = ?`,
      [
        first_name.trim(),
        second_name?.trim() || null,
        last_name.trim(),
        phone_number.trim(),
        email_address.trim(),
        address_lines.trim(),
        city.trim(),
        state_province_county.trim(),
        country.trim(),
        other_details?.trim() || null,
        passengerId
      ]
    );

    const [updated] = await pool.execute('SELECT * FROM passengers WHERE passenger_id = ?', [passengerId]);
    res.json({
      success: true,
      message: `Passenger #${passengerId} updated successfully.`,
      data: updated[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to update passenger');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.delete('/api/passengers/:id', async (req, res) => {
  try {
    const passengerId = Number(req.params.id);
    const [existing] = await pool.execute('SELECT * FROM passengers WHERE passenger_id = ?', [passengerId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Passenger #${passengerId} was not found.` });
    }

    // Safe deletion check: check if referenced by any reservations
    const [refs] = await pool.execute(
      'SELECT reservation_id FROM reservations WHERE passenger_id = ? LIMIT 10',
      [passengerId]
    );
    if (refs.length > 0) {
      const ids = refs.map(r => `#${r.reservation_id}`).join(', ');
      return res.status(409).json({
        success: false,
        error: `Safe Deletion Policy: Cannot delete Passenger #${passengerId} (${existing[0].first_name} ${existing[0].last_name}) because they are the main passenger on ${refs.length} reservation(s) (${ids}). Reassign or delete those reservations first.`
      });
    }

    await pool.execute('DELETE FROM passengers WHERE passenger_id = ?', [passengerId]);
    res.json({
      success: true,
      message: `Passenger #${passengerId} (${existing[0].first_name} ${existing[0].last_name}) deleted safely.`
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to delete passenger');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// ============================================================================
// 2. BOOKING AGENTS CRUD
// ============================================================================
app.get('/api/booking-agents', async (req, res) => {
  try {
    const { search = '' } = req.query;
    let sql = `
      SELECT
        ba.*,
        (SELECT COUNT(*) FROM reservations r WHERE r.agent_id = ba.agent_id) AS reservation_count
      FROM booking_agents ba
    `;
    const params = [];
    if (search.trim()) {
      sql += `
        WHERE ba.agent_name LIKE ?
           OR ba.agency_code LIKE ?
           OR ba.contact_email LIKE ?
           OR ba.additional_details LIKE ?
           OR CAST(ba.agent_id AS CHAR) LIKE ?
      `;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term, term);
    }
    sql += ' ORDER BY ba.agent_id DESC';
    const [rows] = await pool.execute(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load booking agents');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.post('/api/booking-agents', async (req, res) => {
  try {
    const { agent_name, agency_code, contact_email, phone_number, additional_details } = req.body;
    if (!agent_name?.trim()) {
      return res.status(400).json({ success: false, error: 'Validation error: Agent name is required.' });
    }

    const [result] = await pool.execute(
      `INSERT INTO booking_agents (agent_name, agency_code, contact_email, phone_number, additional_details)
       VALUES (?, ?, ?, ?, ?)`,
      [
        agent_name.trim(),
        agency_code?.trim() || null,
        contact_email?.trim() || null,
        phone_number?.trim() || null,
        additional_details?.trim() || null
      ]
    );

    const [created] = await pool.execute('SELECT * FROM booking_agents WHERE agent_id = ?', [result.insertId]);
    res.status(201).json({
      success: true,
      message: `Booking Agent "${agent_name.trim()}" (ID #${result.insertId}) created successfully.`,
      data: created[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to create booking agent');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.put('/api/booking-agents/:id', async (req, res) => {
  try {
    const agentId = Number(req.params.id);
    const [existing] = await pool.execute('SELECT * FROM booking_agents WHERE agent_id = ?', [agentId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Booking Agent #${agentId} was not found.` });
    }

    const { agent_name, agency_code, contact_email, phone_number, additional_details } = req.body;
    if (!agent_name?.trim()) {
      return res.status(400).json({ success: false, error: 'Validation error: Agent name is required.' });
    }

    await pool.execute(
      `UPDATE booking_agents
       SET agent_name = ?, agency_code = ?, contact_email = ?, phone_number = ?, additional_details = ?
       WHERE agent_id = ?`,
      [
        agent_name.trim(),
        agency_code?.trim() || null,
        contact_email?.trim() || null,
        phone_number?.trim() || null,
        additional_details?.trim() || null,
        agentId
      ]
    );

    const [updated] = await pool.execute('SELECT * FROM booking_agents WHERE agent_id = ?', [agentId]);
    res.json({
      success: true,
      message: `Booking Agent #${agentId} updated successfully.`,
      data: updated[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to update booking agent');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.delete('/api/booking-agents/:id', async (req, res) => {
  try {
    const agentId = Number(req.params.id);
    const [existing] = await pool.execute('SELECT * FROM booking_agents WHERE agent_id = ?', [agentId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Booking Agent #${agentId} was not found.` });
    }

    const [refs] = await pool.execute(
      'SELECT reservation_id FROM reservations WHERE agent_id = ? LIMIT 10',
      [agentId]
    );
    if (refs.length > 0) {
      const ids = refs.map(r => `#${r.reservation_id}`).join(', ');
      return res.status(409).json({
        success: false,
        error: `Safe Deletion Policy: Cannot delete Booking Agent #${agentId} (${existing[0].agent_name}) because they are assigned to ${refs.length} reservation(s) (${ids}). Update those reservations to Direct Booking or another agent before deleting.`
      });
    }

    await pool.execute('DELETE FROM booking_agents WHERE agent_id = ?', [agentId]);
    res.json({
      success: true,
      message: `Booking Agent #${agentId} (${existing[0].agent_name}) deleted safely.`
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to delete booking agent');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// ============================================================================
// 3. AIRPORTS CRUD
// ============================================================================
app.get('/api/airports', async (req, res) => {
  try {
    const { search = '' } = req.query;
    let sql = `
      SELECT
        a.*,
        (SELECT COUNT(*) FROM flight_schedules fs WHERE fs.origin_airport_code = a.airport_code OR fs.destination_airport_code = a.airport_code) AS schedule_ref_count,
        (SELECT COUNT(*) FROM flight_legs fl WHERE fl.origin_airport_code = a.airport_code OR fl.destination_airport_code = a.airport_code) AS leg_ref_count
      FROM airports a
    `;
    const params = [];
    if (search.trim()) {
      sql += `
        WHERE a.airport_code LIKE ?
           OR a.airport_name LIKE ?
           OR a.location LIKE ?
           OR a.other_details LIKE ?
      `;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term);
    }
    sql += ' ORDER BY a.airport_code ASC';
    const [rows] = await pool.execute(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load airports');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.post('/api/airports', async (req, res) => {
  try {
    const { airport_code, airport_name, location, other_details } = req.body;
    if (!airport_code?.trim() || !airport_name?.trim() || !location?.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Airport code, airport name, and location are required.'
      });
    }

    const code = airport_code.trim().toUpperCase();
    if (code.length < 3 || code.length > 10) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Airport code must be between 3 and 10 characters.'
      });
    }

    await pool.execute(
      'INSERT INTO airports (airport_code, airport_name, location, other_details) VALUES (?, ?, ?, ?)',
      [code, airport_name.trim(), location.trim(), other_details?.trim() || null]
    );

    const [created] = await pool.execute('SELECT * FROM airports WHERE airport_code = ?', [code]);
    res.status(201).json({
      success: true,
      message: `Airport "${code} - ${airport_name.trim()}" created successfully.`,
      data: created[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to create airport');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.put('/api/airports/:code', async (req, res) => {
  try {
    const code = req.params.code.trim().toUpperCase();
    const [existing] = await pool.execute('SELECT * FROM airports WHERE airport_code = ?', [code]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Airport "${code}" was not found.` });
    }

    const { airport_name, location, other_details } = req.body;
    if (!airport_name?.trim() || !location?.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Airport name and location are required.'
      });
    }

    await pool.execute(
      'UPDATE airports SET airport_name = ?, location = ?, other_details = ? WHERE airport_code = ?',
      [airport_name.trim(), location.trim(), other_details?.trim() || null, code]
    );

    const [updated] = await pool.execute('SELECT * FROM airports WHERE airport_code = ?', [code]);
    res.json({
      success: true,
      message: `Airport "${code}" updated successfully.`,
      data: updated[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to update airport');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.delete('/api/airports/:code', async (req, res) => {
  try {
    const code = req.params.code.trim().toUpperCase();
    const [existing] = await pool.execute('SELECT * FROM airports WHERE airport_code = ?', [code]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Airport "${code}" was not found.` });
    }

    const [schedRefs] = await pool.execute(
      'SELECT flight_number FROM flight_schedules WHERE origin_airport_code = ? OR destination_airport_code = ? LIMIT 10',
      [code, code]
    );
    const [legRefs] = await pool.execute(
      'SELECT leg_id FROM flight_legs WHERE origin_airport_code = ? OR destination_airport_code = ? LIMIT 10',
      [code, code]
    );

    if (schedRefs.length > 0 || legRefs.length > 0) {
      const schedList = schedRefs.map(s => s.flight_number).join(', ');
      const legList = legRefs.map(l => `Leg #${l.leg_id}`).join(', ');
      return res.status(409).json({
        success: false,
        error: `Safe Deletion Policy: Cannot delete Airport "${code}" (${existing[0].airport_name}) because it is referenced by ${schedRefs.length} flight schedule(s) [${schedList || 'none'}] and ${legRefs.length} flight leg(s) [${legList || 'none'}].`
      });
    }

    await pool.execute('DELETE FROM airports WHERE airport_code = ?', [code]);
    res.json({
      success: true,
      message: `Airport "${code}" (${existing[0].airport_name}) deleted safely.`
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to delete airport');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// ============================================================================
// 4. FLIGHT SCHEDULES CRUD
// ============================================================================
app.get('/api/flight-schedules', async (req, res) => {
  try {
    const { search = '' } = req.query;
    let sql = `
      SELECT
        fs.*,
        orig.airport_name AS origin_airport_name,
        dest.airport_name AS destination_airport_name,
        (SELECT COUNT(*) FROM flight_legs fl WHERE fl.flight_number = fs.flight_number) AS leg_count,
        (SELECT COUNT(*) FROM flight_costs fc WHERE fc.flight_number = fs.flight_number) AS cost_count
      FROM flight_schedules fs
      JOIN airports orig ON orig.airport_code = fs.origin_airport_code
      JOIN airports dest ON dest.airport_code = fs.destination_airport_code
    `;
    const params = [];
    if (search.trim()) {
      sql += `
        WHERE fs.flight_number LIKE ?
           OR fs.airline_code LIKE ?
           OR fs.usual_aircraft_type_code LIKE ?
           OR fs.origin_airport_code LIKE ?
           OR fs.destination_airport_code LIKE ?
           OR orig.airport_name LIKE ?
           OR dest.airport_name LIKE ?
      `;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term, term, term, term);
    }
    sql += ' ORDER BY fs.flight_number ASC';
    const [rows] = await pool.execute(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load flight schedules');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.post('/api/flight-schedules', async (req, res) => {
  try {
    const {
      flight_number, airline_code, usual_aircraft_type_code,
      origin_airport_code, destination_airport_code,
      scheduled_departure_datetime, scheduled_arrival_datetime
    } = req.body;

    if (!flight_number?.trim() || !airline_code?.trim() || !usual_aircraft_type_code?.trim() ||
        !origin_airport_code?.trim() || !destination_airport_code?.trim() ||
        !scheduled_departure_datetime || !scheduled_arrival_datetime) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Flight number, airline code, aircraft type, origin airport, destination airport, and scheduled departure/arrival times are required.'
      });
    }

    const origin = origin_airport_code.trim().toUpperCase();
    const dest = destination_airport_code.trim().toUpperCase();
    if (origin === dest) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Origin airport and destination airport must be different.'
      });
    }

    const depDT = normalizeDateTime(scheduled_departure_datetime);
    const arrDT = normalizeDateTime(scheduled_arrival_datetime);
    if (new Date(arrDT) <= new Date(depDT)) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Scheduled arrival date/time must be after scheduled departure date/time.'
      });
    }

    const fn = flight_number.trim().toUpperCase();
    await pool.execute(
      `INSERT INTO flight_schedules
        (flight_number, airline_code, usual_aircraft_type_code, origin_airport_code, destination_airport_code, scheduled_departure_datetime, scheduled_arrival_datetime)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [fn, airline_code.trim().toUpperCase(), usual_aircraft_type_code.trim().toUpperCase(), origin, dest, depDT, arrDT]
    );

    const [created] = await pool.execute('SELECT * FROM flight_schedules WHERE flight_number = ?', [fn]);
    res.status(201).json({
      success: true,
      message: `Flight Schedule "${fn}" (${origin} -> ${dest}) created successfully.`,
      data: created[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to create flight schedule');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.put('/api/flight-schedules/:flightNumber', async (req, res) => {
  try {
    const fn = req.params.flightNumber.trim().toUpperCase();
    const [existing] = await pool.execute('SELECT * FROM flight_schedules WHERE flight_number = ?', [fn]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Flight Schedule "${fn}" was not found.` });
    }

    const {
      airline_code, usual_aircraft_type_code,
      origin_airport_code, destination_airport_code,
      scheduled_departure_datetime, scheduled_arrival_datetime
    } = req.body;

    const origin = (origin_airport_code || '').trim().toUpperCase();
    const dest = (destination_airport_code || '').trim().toUpperCase();
    if (!origin || !dest || origin === dest) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Origin and destination airports are required and must be different.'
      });
    }

    const depDT = normalizeDateTime(scheduled_departure_datetime);
    const arrDT = normalizeDateTime(scheduled_arrival_datetime);
    if (!depDT || !arrDT || new Date(arrDT) <= new Date(depDT)) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Scheduled arrival date/time must be after scheduled departure date/time.'
      });
    }

    await pool.execute(
      `UPDATE flight_schedules
       SET airline_code = ?, usual_aircraft_type_code = ?, origin_airport_code = ?, destination_airport_code = ?,
           scheduled_departure_datetime = ?, scheduled_arrival_datetime = ?
       WHERE flight_number = ?`,
      [airline_code.trim().toUpperCase(), usual_aircraft_type_code.trim().toUpperCase(), origin, dest, depDT, arrDT, fn]
    );

    const [updated] = await pool.execute('SELECT * FROM flight_schedules WHERE flight_number = ?', [fn]);
    res.json({
      success: true,
      message: `Flight Schedule "${fn}" updated successfully.`,
      data: updated[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to update flight schedule');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.delete('/api/flight-schedules/:flightNumber', async (req, res) => {
  try {
    const fn = req.params.flightNumber.trim().toUpperCase();
    const [existing] = await pool.execute('SELECT * FROM flight_schedules WHERE flight_number = ?', [fn]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Flight Schedule "${fn}" was not found.` });
    }

    const [legRefs] = await pool.execute('SELECT leg_id FROM flight_legs WHERE flight_number = ? LIMIT 10', [fn]);
    const [costRefs] = await pool.execute('SELECT aircraft_type_code, valid_from_date FROM flight_costs WHERE flight_number = ? LIMIT 10', [fn]);

    if (legRefs.length > 0 || costRefs.length > 0) {
      return res.status(409).json({
        success: false,
        error: `Safe Deletion Policy: Cannot delete Flight Schedule "${fn}" because it is referenced by ${legRefs.length} flight leg(s) and ${costRefs.length} flight cost record(s). Delete those dependent records first.`
      });
    }

    await pool.execute('DELETE FROM flight_schedules WHERE flight_number = ?', [fn]);
    res.json({
      success: true,
      message: `Flight Schedule "${fn}" deleted safely.`
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to delete flight schedule');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// ============================================================================
// 5. FLIGHT LEGS CRUD
// ============================================================================
app.get('/api/flight-legs', async (req, res) => {
  try {
    const { search = '' } = req.query;
    let sql = `
      SELECT
        fl.*,
        fs.airline_code,
        fs.usual_aircraft_type_code,
        fs.scheduled_departure_datetime,
        fs.scheduled_arrival_datetime,
        orig.airport_name AS origin_airport_name,
        dest.airport_name AS destination_airport_name,
        (SELECT COUNT(*) FROM reservation_flight_legs rfl WHERE rfl.leg_id = fl.leg_id) AS reservation_count
      FROM flight_legs fl
      JOIN flight_schedules fs ON fs.flight_number = fl.flight_number
      JOIN airports orig ON orig.airport_code = fl.origin_airport_code
      JOIN airports dest ON dest.airport_code = fl.destination_airport_code
    `;
    const params = [];
    if (search.trim()) {
      sql += `
        WHERE fl.flight_number LIKE ?
           OR fl.origin_airport_code LIKE ?
           OR fl.destination_airport_code LIKE ?
           OR orig.airport_name LIKE ?
           OR dest.airport_name LIKE ?
           OR CAST(fl.leg_id AS CHAR) LIKE ?
      `;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term, term, term);
    }
    sql += ' ORDER BY fl.leg_id DESC';
    const [rows] = await pool.execute(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load flight legs');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.post('/api/flight-legs', async (req, res) => {
  try {
    const {
      flight_number, origin_airport_code, destination_airport_code,
      actual_departure_datetime, actual_arrival_datetime
    } = req.body;

    if (!flight_number?.trim() || !origin_airport_code?.trim() || !destination_airport_code?.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Scheduled flight number, origin airport, and destination airport are required.'
      });
    }

    const origin = origin_airport_code.trim().toUpperCase();
    const dest = destination_airport_code.trim().toUpperCase();
    if (origin === dest) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Origin airport and destination airport must be different.'
      });
    }

    const actDep = normalizeDateTime(actual_departure_datetime);
    const actArr = normalizeDateTime(actual_arrival_datetime);
    if (actDep && actArr && new Date(actArr) < new Date(actDep)) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Actual arrival date/time cannot precede actual departure date/time.'
      });
    }

    const [result] = await pool.execute(
      `INSERT INTO flight_legs
        (flight_number, origin_airport_code, destination_airport_code, actual_departure_datetime, actual_arrival_datetime)
       VALUES (?, ?, ?, ?, ?)`,
      [flight_number.trim().toUpperCase(), origin, dest, actDep, actArr]
    );

    const [created] = await pool.execute('SELECT * FROM flight_legs WHERE leg_id = ?', [result.insertId]);
    res.status(201).json({
      success: true,
      message: `Flight Leg #${result.insertId} (${flight_number.trim().toUpperCase()}: ${origin} -> ${dest}) created successfully.`,
      data: created[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to create flight leg');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.put('/api/flight-legs/:id', async (req, res) => {
  try {
    const legId = Number(req.params.id);
    const [existing] = await pool.execute('SELECT * FROM flight_legs WHERE leg_id = ?', [legId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Flight Leg #${legId} was not found.` });
    }

    const {
      flight_number, origin_airport_code, destination_airport_code,
      actual_departure_datetime, actual_arrival_datetime
    } = req.body;

    const origin = (origin_airport_code || '').trim().toUpperCase();
    const dest = (destination_airport_code || '').trim().toUpperCase();
    if (!flight_number?.trim() || !origin || !dest) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Flight number, origin airport, and destination airport are required.'
      });
    }
    if (origin === dest) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Origin airport and destination airport must be different.'
      });
    }

    const actDep = normalizeDateTime(actual_departure_datetime);
    const actArr = normalizeDateTime(actual_arrival_datetime);
    if (actDep && actArr && new Date(actArr) < new Date(actDep)) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Actual arrival date/time cannot precede actual departure date/time.'
      });
    }

    await pool.execute(
      `UPDATE flight_legs
       SET flight_number = ?, origin_airport_code = ?, destination_airport_code = ?,
           actual_departure_datetime = ?, actual_arrival_datetime = ?
       WHERE leg_id = ?`,
      [flight_number.trim().toUpperCase(), origin, dest, actDep, actArr, legId]
    );

    const [updated] = await pool.execute('SELECT * FROM flight_legs WHERE leg_id = ?', [legId]);
    res.json({
      success: true,
      message: `Flight Leg #${legId} updated successfully.`,
      data: updated[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to update flight leg');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.delete('/api/flight-legs/:id', async (req, res) => {
  try {
    const legId = Number(req.params.id);
    const [existing] = await pool.execute('SELECT * FROM flight_legs WHERE leg_id = ?', [legId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Flight Leg #${legId} was not found.` });
    }

    const [refs] = await pool.execute(
      'SELECT reservation_id FROM reservation_flight_legs WHERE leg_id = ? LIMIT 10',
      [legId]
    );
    if (refs.length > 0) {
      const ids = refs.map(r => `#${r.reservation_id}`).join(', ');
      return res.status(409).json({
        success: false,
        error: `Safe Deletion Policy: Cannot delete Flight Leg #${legId} (${existing[0].flight_number}) because it is linked to ${refs.length} reservation(s) (${ids}). Remove the reservation-leg link(s) first.`
      });
    }

    await pool.execute('DELETE FROM flight_legs WHERE leg_id = ?', [legId]);
    res.json({
      success: true,
      message: `Flight Leg #${legId} deleted safely.`
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to delete flight leg');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// ============================================================================
// 6. FLIGHT COSTS CRUD (Composite Key: flight_number, aircraft_type_code, valid_from_date)
// ============================================================================
app.get('/api/flight-costs', async (req, res) => {
  try {
    const { search = '' } = req.query;
    let sql = `
      SELECT
        fc.*,
        fs.origin_airport_code,
        fs.destination_airport_code,
        fs.airline_code,
        cd_from.business_day_indicator AS valid_from_is_business_day,
        cd_to.business_day_indicator AS valid_to_is_business_day
      FROM flight_costs fc
      JOIN flight_schedules fs ON fs.flight_number = fc.flight_number
      JOIN calendar_dates cd_from ON cd_from.calendar_date = fc.valid_from_date
      JOIN calendar_dates cd_to ON cd_to.calendar_date = fc.valid_to_date
    `;
    const params = [];
    if (search.trim()) {
      sql += `
        WHERE fc.flight_number LIKE ?
           OR fc.aircraft_type_code LIKE ?
           OR fc.valid_from_date LIKE ?
           OR fc.valid_to_date LIKE ?
           OR fs.origin_airport_code LIKE ?
           OR fs.destination_airport_code LIKE ?
      `;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term, term, term);
    }
    sql += ' ORDER BY fc.flight_number ASC, fc.valid_from_date DESC';
    const [rows] = await pool.execute(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load flight costs');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// Helper to ensure calendar dates exist in calendar_dates when creating/updating flight costs
async function ensureCalendarDateExists(connOrPool, dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
  const [rows] = await connOrPool.execute('SELECT calendar_date FROM calendar_dates WHERE calendar_date = ?', [dateStr]);
  if (rows.length === 0) {
    const d = new Date(`${dateStr}T00:00:00Z`);
    if (!isNaN(d.getTime())) {
      const dayOfMonth = d.getUTCDate();
      const isBusiness = [0, 6].includes(d.getUTCDay()) ? 0 : 1;
      await connOrPool.execute(
        'INSERT INTO calendar_dates (calendar_date, day_of_month, business_day_indicator) VALUES (?, ?, ?)',
        [dateStr, dayOfMonth, isBusiness]
      );
    }
  }
}

app.post('/api/flight-costs', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { flight_number, aircraft_type_code, valid_from_date, valid_to_date, cost_amount } = req.body;
    if (!flight_number?.trim() || !aircraft_type_code?.trim() || !valid_from_date || !valid_to_date || cost_amount === undefined) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Flight number, aircraft type code, valid-from date, valid-to date, and cost amount are required.'
      });
    }

    const amount = Number(cost_amount);
    if (isNaN(amount) || amount < 0) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Flight cost amount must not be negative (>= 0).'
      });
    }

    if (valid_to_date < valid_from_date) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: The valid-to date must not precede the valid-from date.'
      });
    }

    await conn.beginTransaction();
    // Ensure both dates exist in calendar_dates (or verify them) inside transaction
    await ensureCalendarDateExists(conn, valid_from_date);
    await ensureCalendarDateExists(conn, valid_to_date);

    const fn = flight_number.trim().toUpperCase();
    const ac = aircraft_type_code.trim().toUpperCase();

    await conn.execute(
      `INSERT INTO flight_costs (flight_number, aircraft_type_code, valid_from_date, valid_to_date, cost_amount)
       VALUES (?, ?, ?, ?, ?)`,
      [fn, ac, valid_from_date, valid_to_date, amount.toFixed(2)]
    );

    await conn.commit();
    res.status(201).json({
      success: true,
      message: `Flight Cost for (${fn}, ${ac}, from ${valid_from_date}) created successfully.`,
      data: { flight_number: fn, aircraft_type_code: ac, valid_from_date, valid_to_date, cost_amount: amount.toFixed(2) }
    });
  } catch (err) {
    await conn.rollback();
    const formatted = formatDatabaseError(err, 'Failed to create flight cost');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  } finally {
    conn.release();
  }
});

app.put('/api/flight-costs/:flightNumber/:aircraftType/:validFrom', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const fn = req.params.flightNumber.trim().toUpperCase();
    const ac = req.params.aircraftType.trim().toUpperCase();
    const vf = req.params.validFrom.trim();

    const [existing] = await conn.execute(
      'SELECT * FROM flight_costs WHERE flight_number = ? AND aircraft_type_code = ? AND valid_from_date = ?',
      [fn, ac, vf]
    );
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        error: `Flight Cost record (${fn}, ${ac}, ${vf}) was not found.`
      });
    }

    const { valid_to_date, cost_amount } = req.body;
    const amount = Number(cost_amount);
    if (isNaN(amount) || amount < 0) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Flight cost amount must not be negative (>= 0).'
      });
    }
    if (!valid_to_date || valid_to_date < vf) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: The valid-to date must not precede the valid-from date.'
      });
    }

    await conn.beginTransaction();
    await ensureCalendarDateExists(conn, valid_to_date);

    await conn.execute(
      `UPDATE flight_costs
       SET valid_to_date = ?, cost_amount = ?
       WHERE flight_number = ? AND aircraft_type_code = ? AND valid_from_date = ?`,
      [valid_to_date, amount.toFixed(2), fn, ac, vf]
    );

    await conn.commit();
    res.json({
      success: true,
      message: `Flight Cost (${fn}, ${ac}, ${vf}) updated successfully.`,
      data: { flight_number: fn, aircraft_type_code: ac, valid_from_date: vf, valid_to_date, cost_amount: amount.toFixed(2) }
    });
  } catch (err) {
    await conn.rollback();
    const formatted = formatDatabaseError(err, 'Failed to update flight cost');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  } finally {
    conn.release();
  }
});

app.delete('/api/flight-costs/:flightNumber/:aircraftType/:validFrom', async (req, res) => {
  try {
    const fn = req.params.flightNumber.trim().toUpperCase();
    const ac = req.params.aircraftType.trim().toUpperCase();
    const vf = req.params.validFrom.trim();

    const [existing] = await pool.execute(
      'SELECT * FROM flight_costs WHERE flight_number = ? AND aircraft_type_code = ? AND valid_from_date = ?',
      [fn, ac, vf]
    );
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        error: `Flight Cost record (${fn}, ${ac}, ${vf}) was not found.`
      });
    }

    await pool.execute(
      'DELETE FROM flight_costs WHERE flight_number = ? AND aircraft_type_code = ? AND valid_from_date = ?',
      [fn, ac, vf]
    );

    res.json({
      success: true,
      message: `Flight Cost (${fn}, ${ac}, ${vf}) deleted safely.`
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to delete flight cost');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// ============================================================================
// 7. PAYMENTS CRUD
// ============================================================================
app.get('/api/payments', async (req, res) => {
  try {
    const { search = '' } = req.query;
    let sql = `
      SELECT
        pay.*,
        (SELECT COUNT(*) FROM reservation_payments rp WHERE rp.payment_id = pay.payment_id) AS linked_reservation_count,
        (SELECT GROUP_CONCAT(rp.reservation_id ORDER BY rp.reservation_id SEPARATOR ', ')
         FROM reservation_payments rp WHERE rp.payment_id = pay.payment_id) AS linked_reservation_ids
      FROM payments pay
    `;
    const params = [];
    if (search.trim()) {
      sql += `
        WHERE pay.payment_status_code LIKE ?
           OR CAST(pay.payment_id AS CHAR) LIKE ?
           OR CAST(pay.payment_amount AS CHAR) LIKE ?
           OR pay.payment_date LIKE ?
      `;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term);
    }
    sql += ' ORDER BY pay.payment_id DESC';
    const [rows] = await pool.execute(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load payments');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// Supports creating a standalone payment OR creating & linking to a reservation in one atomic transaction!
app.post('/api/payments', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { payment_status_code = 'PAID', payment_date, payment_amount, reservation_id } = req.body;
    const amount = Number(payment_amount);
    if (isNaN(amount) || amount <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Payment amount must be strictly positive (> 0).'
      });
    }

    const payDT = normalizeDateTime(payment_date) || new Date().toISOString().slice(0, 19).replace('T', ' ');

    await conn.beginTransaction();

    const [result] = await conn.execute(
      'INSERT INTO payments (payment_status_code, payment_date, payment_amount) VALUES (?, ?, ?)',
      [payment_status_code.trim().toUpperCase(), payDT, amount.toFixed(2)]
    );
    const paymentId = result.insertId;

    // If a reservation_id was provided, link it atomically inside the same transaction
    if (reservation_id) {
      const resId = Number(reservation_id);
      const [resCheck] = await conn.execute('SELECT reservation_id FROM reservations WHERE reservation_id = ?', [resId]);
      if (resCheck.length === 0) {
        await conn.rollback();
        return res.status(404).json({
          success: false,
          error: `Transaction Rolled Back: Reservation #${resId} does not exist, so Payment was not created.`
        });
      }
      await conn.execute(
        'INSERT INTO reservation_payments (reservation_id, payment_id) VALUES (?, ?)',
        [resId, paymentId]
      );
    }

    await conn.commit();

    const [created] = await pool.execute('SELECT * FROM payments WHERE payment_id = ?', [paymentId]);
    res.status(201).json({
      success: true,
      message: reservation_id
        ? `Payment #${paymentId} ($${amount.toFixed(2)}) created and linked to Reservation #${reservation_id} in a single transaction.`
        : `Payment #${paymentId} ($${amount.toFixed(2)}) created successfully.`,
      data: created[0]
    });
  } catch (err) {
    await conn.rollback();
    const formatted = formatDatabaseError(err, 'Failed to create payment');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  } finally {
    conn.release();
  }
});

app.put('/api/payments/:id', async (req, res) => {
  try {
    const paymentId = Number(req.params.id);
    const [existing] = await pool.execute('SELECT * FROM payments WHERE payment_id = ?', [paymentId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Payment #${paymentId} was not found.` });
    }

    const { payment_status_code, payment_date, payment_amount } = req.body;
    const amount = Number(payment_amount);
    if (isNaN(amount) || amount <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Payment amount must be strictly positive (> 0).'
      });
    }

    const payDT = normalizeDateTime(payment_date) || existing[0].payment_date;
    await pool.execute(
      'UPDATE payments SET payment_status_code = ?, payment_date = ?, payment_amount = ? WHERE payment_id = ?',
      [(payment_status_code || 'PAID').trim().toUpperCase(), payDT, amount.toFixed(2), paymentId]
    );

    const [updated] = await pool.execute('SELECT * FROM payments WHERE payment_id = ?', [paymentId]);
    res.json({
      success: true,
      message: `Payment #${paymentId} updated successfully.`,
      data: updated[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to update payment');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.delete('/api/payments/:id', async (req, res) => {
  try {
    const paymentId = Number(req.params.id);
    const [existing] = await pool.execute('SELECT * FROM payments WHERE payment_id = ?', [paymentId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Payment #${paymentId} was not found.` });
    }

    const [refs] = await pool.execute(
      'SELECT reservation_id FROM reservation_payments WHERE payment_id = ? LIMIT 10',
      [paymentId]
    );
    if (refs.length > 0) {
      const ids = refs.map(r => `#${r.reservation_id}`).join(', ');
      return res.status(409).json({
        success: false,
        error: `Safe Deletion Policy: Cannot delete Payment #${paymentId} ($${existing[0].payment_amount}) because it is currently linked to ${refs.length} reservation(s) (${ids}). Unlink the payment from those reservations first.`
      });
    }

    await pool.execute('DELETE FROM payments WHERE payment_id = ?', [paymentId]);
    res.json({
      success: true,
      message: `Payment #${paymentId} ($${existing[0].payment_amount}) deleted safely.`
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to delete payment');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// ============================================================================
// 8. RESERVATIONS CRUD + LINKING & COMPLETE RESERVATION VIEW
// ============================================================================
app.get('/api/reservations', async (req, res) => {
  try {
    const { search = '', status = '' } = req.query;
    let sql = `
      SELECT *
      FROM vw_reservation_overview
      WHERE 1=1
    `;
    const params = [];
    if (status.trim()) {
      sql += ' AND reservation_status_code = ?';
      params.push(status.trim().toUpperCase());
    }
    if (search.trim()) {
      sql += `
        AND (
          CAST(reservation_id AS CHAR) LIKE ?
          OR passenger_full_name LIKE ?
          OR passenger_email LIKE ?
          OR booking_agent_name LIKE ?
          OR reservation_status_code LIKE ?
          OR ticket_type_code LIKE ?
          OR travel_class_code LIKE ?
        )
      `;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term, term, term, term);
    }
    sql += ' ORDER BY reservation_id DESC';
    const [rows] = await pool.execute(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load reservations');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// View a complete reservation and all its related information (Passenger, Agent, Legs, Payments)
// Uses separate parameterized queries for legs and payments so totals are NEVER inflated by Cartesian join!
app.get('/api/reservations/:id', async (req, res) => {
  try {
    const resId = Number(req.params.id);
    const [reservations] = await pool.execute(
      `SELECT
         r.*,
         p.first_name, p.second_name, p.last_name,
         CONCAT(p.first_name, COALESCE(CONCAT(' ', p.second_name), ''), ' ', p.last_name) AS passenger_full_name,
         p.email_address AS passenger_email,
         p.phone_number AS passenger_phone,
         p.address_lines, p.city, p.state_province_county, p.country,
         ba.agent_name, ba.agency_code, ba.contact_email AS agent_email, ba.phone_number AS agent_phone
       FROM reservations r
       JOIN passengers p ON p.passenger_id = r.passenger_id
       LEFT JOIN booking_agents ba ON ba.agent_id = r.agent_id
       WHERE r.reservation_id = ?`,
      [resId]
    );

    if (reservations.length === 0) {
      return res.status(404).json({
        success: false,
        error: `Reservation #${resId} was not found.`
      });
    }

    // Fetch all linked flight legs with schedule and airport details
    const [legs] = await pool.execute(
      `SELECT
         fl.leg_id,
         fl.flight_number,
         fl.origin_airport_code,
         orig.airport_name AS origin_airport_name,
         orig.location AS origin_location,
         fl.destination_airport_code,
         dest.airport_name AS destination_airport_name,
         dest.location AS destination_location,
         fs.airline_code,
         fs.usual_aircraft_type_code,
         fs.scheduled_departure_datetime,
         fs.scheduled_arrival_datetime,
         fl.actual_departure_datetime,
         fl.actual_arrival_datetime
       FROM reservation_flight_legs rfl
       JOIN flight_legs fl ON fl.leg_id = rfl.leg_id
       JOIN flight_schedules fs ON fs.flight_number = fl.flight_number
       JOIN airports orig ON orig.airport_code = fl.origin_airport_code
       JOIN airports dest ON dest.airport_code = fl.destination_airport_code
       WHERE rfl.reservation_id = ?
       ORDER BY fs.scheduled_departure_datetime ASC, fl.leg_id ASC`,
      [resId]
    );

    // Fetch all linked payments (including how many reservations share each payment)
    const [payments] = await pool.execute(
      `SELECT
         pay.payment_id,
         pay.payment_status_code,
         pay.payment_date,
         pay.payment_amount,
         (SELECT COUNT(*) FROM reservation_payments rp2 WHERE rp2.payment_id = pay.payment_id) AS shared_reservation_count
       FROM reservation_payments rp
       JOIN payments pay ON pay.payment_id = rp.payment_id
       WHERE rp.reservation_id = ?
       ORDER BY pay.payment_date DESC, pay.payment_id ASC`,
      [resId]
    );

    const totalLinkedPaymentAmount = payments.reduce((sum, p) => sum + Number(p.payment_amount), 0);

    res.json({
      success: true,
      data: {
        reservation: reservations[0],
        flight_legs: legs,
        payments,
        summary: {
          leg_count: legs.length,
          payment_count: payments.length,
          total_linked_payment_amount: Number(totalLinkedPaymentAmount.toFixed(2))
        }
      }
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to load complete reservation details');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// Create a reservation (supports atomic transaction linking initial leg_ids and payment_ids if supplied)
app.post('/api/reservations', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const {
      passenger_id,
      agent_id,
      reservation_status_code = 'CONFIRMED',
      ticket_type_code = 'ROUND_TRIP',
      travel_class_code = 'ECONOMY',
      creation_datetime,
      number_in_party = 1,
      leg_ids = [],
      payment_ids = []
    } = req.body;

    if (!passenger_id) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Main passenger (passenger_id) is required for every reservation.'
      });
    }

    const partySize = Number(number_in_party);
    if (!Number.isInteger(partySize) || partySize <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Party size (number_in_party) must be an integer greater than zero (> 0).'
      });
    }

    const createdDT = normalizeDateTime(creation_datetime) || new Date().toISOString().slice(0, 19).replace('T', ' ');
    const normalizedAgentId = (agent_id === '' || agent_id === null || agent_id === undefined) ? null : Number(agent_id);

    await conn.beginTransaction();

    const [result] = await conn.execute(
      `INSERT INTO reservations
        (passenger_id, agent_id, reservation_status_code, ticket_type_code, travel_class_code, creation_datetime, number_in_party)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(passenger_id),
        normalizedAgentId,
        reservation_status_code.trim().toUpperCase(),
        ticket_type_code.trim().toUpperCase(),
        travel_class_code.trim().toUpperCase(),
        createdDT,
        partySize
      ]
    );

    const reservationId = result.insertId;

    // Optional atomic linking of initial flight legs
    const uniqueLegIds = [...new Set((Array.isArray(leg_ids) ? leg_ids : []).map(Number).filter(Boolean))];
    for (const legId of uniqueLegIds) {
      await conn.execute(
        'INSERT INTO reservation_flight_legs (reservation_id, leg_id) VALUES (?, ?)',
        [reservationId, legId]
      );
    }

    // Optional atomic linking of initial payments
    const uniquePaymentIds = [...new Set((Array.isArray(payment_ids) ? payment_ids : []).map(Number).filter(Boolean))];
    for (const payId of uniquePaymentIds) {
      await conn.execute(
        'INSERT INTO reservation_payments (reservation_id, payment_id) VALUES (?, ?)',
        [reservationId, payId]
      );
    }

    await conn.commit();

    const [created] = await pool.execute('SELECT * FROM vw_reservation_overview WHERE reservation_id = ?', [reservationId]);
    res.status(201).json({
      success: true,
      message: `Reservation #${reservationId} created successfully.`,
      data: created[0]
    });
  } catch (err) {
    await conn.rollback();
    const formatted = formatDatabaseError(err, 'Failed to create reservation');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  } finally {
    conn.release();
  }
});

app.put('/api/reservations/:id', async (req, res) => {
  try {
    const resId = Number(req.params.id);
    const [existing] = await pool.execute('SELECT * FROM reservations WHERE reservation_id = ?', [resId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Reservation #${resId} was not found.` });
    }

    const {
      passenger_id,
      agent_id,
      reservation_status_code,
      ticket_type_code,
      travel_class_code,
      creation_datetime,
      number_in_party
    } = req.body;

    if (!passenger_id) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Main passenger (passenger_id) is required.'
      });
    }

    const partySize = Number(number_in_party);
    if (!Number.isInteger(partySize) || partySize <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Business Rule Violation: Party size (number_in_party) must be greater than zero (> 0).'
      });
    }

    const normalizedAgentId = (agent_id === '' || agent_id === null || agent_id === undefined) ? null : Number(agent_id);
    const createdDT = normalizeDateTime(creation_datetime) || existing[0].creation_datetime;

    await pool.execute(
      `UPDATE reservations
       SET passenger_id = ?, agent_id = ?, reservation_status_code = ?,
           ticket_type_code = ?, travel_class_code = ?, creation_datetime = ?, number_in_party = ?
       WHERE reservation_id = ?`,
      [
        Number(passenger_id),
        normalizedAgentId,
        (reservation_status_code || existing[0].reservation_status_code).trim().toUpperCase(),
        (ticket_type_code || existing[0].ticket_type_code).trim().toUpperCase(),
        (travel_class_code || existing[0].travel_class_code).trim().toUpperCase(),
        createdDT,
        partySize,
        resId
      ]
    );

    const [updated] = await pool.execute('SELECT * FROM vw_reservation_overview WHERE reservation_id = ?', [resId]);
    res.json({
      success: true,
      message: `Reservation #${resId} updated successfully.`,
      data: updated[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to update reservation');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// Deleting a reservation removes its junction links inside a transaction without deleting any payments or flight legs
app.delete('/api/reservations/:id', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const resId = Number(req.params.id);
    const [existing] = await conn.execute('SELECT * FROM reservations WHERE reservation_id = ?', [resId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: `Reservation #${resId} was not found.` });
    }

    await conn.beginTransaction();
    await conn.execute('DELETE FROM reservation_payments WHERE reservation_id = ?', [resId]);
    await conn.execute('DELETE FROM reservation_flight_legs WHERE reservation_id = ?', [resId]);
    await conn.execute('DELETE FROM reservations WHERE reservation_id = ?', [resId]);
    await conn.commit();

    res.json({
      success: true,
      message: `Reservation #${resId} and its junction links were deleted in a transaction (linked payments and flight legs were preserved).`
    });
  } catch (err) {
    await conn.rollback();
    const formatted = formatDatabaseError(err, 'Failed to delete reservation');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  } finally {
    conn.release();
  }
});

// ============================================================================
// 9. RESERVATION LINK MANAGEMENT (Flight Legs & Payments)
// Crucial Business Rule:
//   - Prevent duplicate relationship links
//   - Removing a link MUST NOT delete the payment or flight leg itself!
// ============================================================================

// Link one or more flight legs to a reservation (uses transaction when linking multiple legs)
app.post('/api/reservations/:id/legs', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const resId = Number(req.params.id);
    const { leg_id, leg_ids } = req.body;
    const idsToLink = Array.isArray(leg_ids)
      ? leg_ids.map(Number).filter(Boolean)
      : (leg_id ? [Number(leg_id)] : []);

    if (idsToLink.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: Please select at least one Flight Leg ID to link.'
      });
    }

    const [resExists] = await conn.execute('SELECT reservation_id FROM reservations WHERE reservation_id = ?', [resId]);
    if (resExists.length === 0) {
      return res.status(404).json({ success: false, error: `Reservation #${resId} does not exist.` });
    }

    await conn.beginTransaction();

    for (const lId of idsToLink) {
      const [legExists] = await conn.execute('SELECT leg_id, flight_number FROM flight_legs WHERE leg_id = ?', [lId]);
      if (legExists.length === 0) {
        await conn.rollback();
        return res.status(404).json({
          success: false,
          error: `Flight Leg #${lId} does not exist. Transaction rolled back.`
        });
      }

      const [dup] = await conn.execute(
        'SELECT 1 FROM reservation_flight_legs WHERE reservation_id = ? AND leg_id = ?',
        [resId, lId]
      );
      if (dup.length > 0) {
        await conn.rollback();
        return res.status(409).json({
          success: false,
          error: `Duplicate Link Prevented: Flight Leg #${lId} is already linked to Reservation #${resId}.`
        });
      }

      await conn.execute(
        'INSERT INTO reservation_flight_legs (reservation_id, leg_id) VALUES (?, ?)',
        [resId, lId]
      );
    }

    await conn.commit();
    res.status(201).json({
      success: true,
      message: `Linked Flight Leg(s) [${idsToLink.map(id => `#${id}`).join(', ')}] to Reservation #${resId}.`
    });
  } catch (err) {
    await conn.rollback();
    const formatted = formatDatabaseError(err, 'Failed to link flight leg to reservation');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  } finally {
    conn.release();
  }
});

// Remove a flight-leg link from a reservation WITHOUT deleting the flight leg itself
app.delete('/api/reservations/:id/legs/:legId', async (req, res) => {
  try {
    const resId = Number(req.params.id);
    const legId = Number(req.params.legId);

    const [existingLink] = await pool.execute(
      'SELECT * FROM reservation_flight_legs WHERE reservation_id = ? AND leg_id = ?',
      [resId, legId]
    );
    if (existingLink.length === 0) {
      return res.status(404).json({
        success: false,
        error: `Link between Reservation #${resId} and Flight Leg #${legId} does not exist.`
      });
    }

    await pool.execute(
      'DELETE FROM reservation_flight_legs WHERE reservation_id = ? AND leg_id = ?',
      [resId, legId]
    );

    // Verify that the underlying flight leg record still exists intact
    const [legStillThere] = await pool.execute(
      'SELECT leg_id, flight_number, origin_airport_code, destination_airport_code FROM flight_legs WHERE leg_id = ?',
      [legId]
    );

    res.json({
      success: true,
      message: `Removed link between Reservation #${resId} and Flight Leg #${legId}. Flight Leg #${legId} (${legStillThere[0]?.flight_number}) remains intact in flight_legs.`,
      preservedRecord: legStillThere[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to remove flight leg link');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// Link an existing payment to a reservation
app.post('/api/reservations/:id/payments', async (req, res) => {
  try {
    const resId = Number(req.params.id);
    const paymentId = Number(req.body.payment_id);

    if (!paymentId) {
      return res.status(400).json({
        success: false,
        error: 'Validation error: payment_id is required to link a payment.'
      });
    }

    const [resExists] = await pool.execute('SELECT reservation_id FROM reservations WHERE reservation_id = ?', [resId]);
    if (resExists.length === 0) {
      return res.status(404).json({ success: false, error: `Reservation #${resId} does not exist.` });
    }

    const [payExists] = await pool.execute('SELECT * FROM payments WHERE payment_id = ?', [paymentId]);
    if (payExists.length === 0) {
      return res.status(404).json({ success: false, error: `Payment #${paymentId} does not exist.` });
    }

    const [dup] = await pool.execute(
      'SELECT 1 FROM reservation_payments WHERE reservation_id = ? AND payment_id = ?',
      [resId, paymentId]
    );
    if (dup.length > 0) {
      return res.status(409).json({
        success: false,
        error: `Duplicate Link Prevented: Payment #${paymentId} is already linked to Reservation #${resId}.`
      });
    }

    await pool.execute(
      'INSERT INTO reservation_payments (reservation_id, payment_id) VALUES (?, ?)',
      [resId, paymentId]
    );

    res.status(201).json({
      success: true,
      message: `Linked Payment #${paymentId} ($${payExists[0].payment_amount}) to Reservation #${resId}.`
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to link payment to reservation');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// Remove a payment link from a reservation WITHOUT deleting the payment itself
app.delete('/api/reservations/:id/payments/:paymentId', async (req, res) => {
  try {
    const resId = Number(req.params.id);
    const paymentId = Number(req.params.paymentId);

    const [existingLink] = await pool.execute(
      'SELECT * FROM reservation_payments WHERE reservation_id = ? AND payment_id = ?',
      [resId, paymentId]
    );
    if (existingLink.length === 0) {
      return res.status(404).json({
        success: false,
        error: `Link between Reservation #${resId} and Payment #${paymentId} does not exist.`
      });
    }

    await pool.execute(
      'DELETE FROM reservation_payments WHERE reservation_id = ? AND payment_id = ?',
      [resId, paymentId]
    );

    // Verify the payment itself still exists in payments table
    const [paymentStillThere] = await pool.execute(
      'SELECT payment_id, payment_status_code, payment_amount, payment_date FROM payments WHERE payment_id = ?',
      [paymentId]
    );

    res.json({
      success: true,
      message: `Removed link between Reservation #${resId} and Payment #${paymentId}. Payment #${paymentId} ($${paymentStillThere[0]?.payment_amount}) remains intact in the payments table.`,
      preservedRecord: paymentStillThere[0]
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to remove payment link');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// ============================================================================
// 10. MIDTERM DRILL REQUIRED QUERIES LIVE RUNNER ENDPOINT
// Allows running the 4 required Midterm Drill SQL queries directly from the UI
// ============================================================================
app.get('/api/midterm-queries', async (req, res) => {
  try {
    const resId = Number(req.query.reservation_id || 1);
    const legId = Number(req.query.leg_id || 1);
    const flightNumber = (req.query.flight_number || 'HW101').trim().toUpperCase();
    const aircraftType = (req.query.aircraft_type_code || 'ATR72').trim().toUpperCase();
    const targetDate = (req.query.target_date || '2026-06-15').trim();

    // Query 1: Viewing a reservation with its passenger, agent, payments, and legs (no inflated totals)
    const [q1] = await pool.execute(
      `SELECT
          r.reservation_id,
          r.reservation_status_code,
          r.ticket_type_code,
          r.travel_class_code,
          r.number_in_party,
          CONCAT(p.first_name, ' ', p.last_name) AS passenger_name,
          COALESCE(ba.agent_name, 'Direct Booking') AS booking_agent,
          COALESCE(leg_summary.itinerary_legs, 'None') AS linked_legs,
          COALESCE(pay_summary.payment_details, 'None') AS linked_payments,
          COALESCE(pay_summary.total_paid_amount, 0.00) AS accurate_total_paid
       FROM reservations r
       JOIN passengers p ON p.passenger_id = r.passenger_id
       LEFT JOIN booking_agents ba ON ba.agent_id = r.agent_id
       LEFT JOIN (
           SELECT rfl.reservation_id,
                  GROUP_CONCAT(CONCAT('Leg #', fl.leg_id, ' (', fl.flight_number, ' ', fl.origin_airport_code, '->', fl.destination_airport_code, ')') ORDER BY fl.leg_id SEPARATOR ' | ') AS itinerary_legs
           FROM reservation_flight_legs rfl
           JOIN flight_legs fl ON fl.leg_id = rfl.leg_id
           GROUP BY rfl.reservation_id
       ) AS leg_summary ON leg_summary.reservation_id = r.reservation_id
       LEFT JOIN (
           SELECT rp.reservation_id,
                  SUM(pay.payment_amount) AS total_paid_amount,
                  GROUP_CONCAT(CONCAT('Pay #', pay.payment_id, ' ($', pay.payment_amount, ' ', pay.payment_status_code, ')') ORDER BY pay.payment_id SEPARATOR ' | ') AS payment_details
           FROM reservation_payments rp
           JOIN payments pay ON pay.payment_id = rp.payment_id
           GROUP BY rp.reservation_id
       ) AS pay_summary ON pay_summary.reservation_id = r.reservation_id
       WHERE r.reservation_id = ?`,
      [resId]
    );

    // Query 2: Finding reservations using a particular leg
    const [q2] = await pool.execute(
      `SELECT
          fl.leg_id,
          fl.flight_number,
          fl.origin_airport_code,
          fl.destination_airport_code,
          r.reservation_id,
          r.reservation_status_code,
          r.number_in_party,
          CONCAT(p.first_name, ' ', p.last_name) AS passenger_name,
          COALESCE(ba.agent_name, 'Direct Booking') AS booking_agent
       FROM reservation_flight_legs rfl
       JOIN flight_legs fl ON fl.leg_id = rfl.leg_id
       JOIN reservations r ON r.reservation_id = rfl.reservation_id
       JOIN passengers p ON p.passenger_id = r.passenger_id
       LEFT JOIN booking_agents ba ON ba.agent_id = r.agent_id
       WHERE rfl.leg_id = ?
       ORDER BY r.reservation_id`,
      [legId]
    );

    // Query 3: Finding payments linked to a reservation
    const [q3] = await pool.execute(
      `SELECT
          rp.reservation_id,
          pay.payment_id,
          pay.payment_status_code,
          pay.payment_date,
          pay.payment_amount,
          (SELECT COUNT(*) FROM reservation_payments rp2 WHERE rp2.payment_id = pay.payment_id) AS shared_by_reservations
       FROM reservation_payments rp
       JOIN payments pay ON pay.payment_id = rp.payment_id
       WHERE rp.reservation_id = ?`,
      [resId]
    );

    // Query 4: Finding a flight cost for a flight, aircraft type, and date
    const [q4] = await pool.execute(
      `SELECT
          fc.flight_number,
          fc.aircraft_type_code,
          fc.valid_from_date,
          fc.valid_to_date,
          fc.cost_amount
       FROM flight_costs fc
       WHERE fc.flight_number = ?
         AND fc.aircraft_type_code = ?
         AND ? BETWEEN fc.valid_from_date AND fc.valid_to_date
       ORDER BY fc.valid_from_date DESC
       LIMIT 1`,
      [flightNumber, aircraftType, targetDate]
    );

    res.json({
      success: true,
      query1_complete_reservation: q1,
      query2_reservations_for_leg: q2,
      query3_payments_for_reservation: q3,
      query4_flight_cost_lookup: q4
    });
  } catch (err) {
    const formatted = formatDatabaseError(err, 'Failed to run Midterm Drill queries');
    res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// Fallback to index.html for SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`====================================================================`);
    console.log(`HarborWing Air CRUD Application running at http://localhost:${PORT}`);
    console.log(`Connected to MySQL database: ${dbConfig.database} @ ${dbConfig.host}:${dbConfig.port}`);
    console.log(`====================================================================`);
  });
}

module.exports = app;
