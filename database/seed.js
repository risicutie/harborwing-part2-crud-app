/**
 * ============================================================================
 * HARBORWING AIR - SYNTHETIC DATA GENERATOR (@faker-js/faker)
 * ============================================================================
 * Populates every table in `harborwing_db` with at least 50 rows (60+ rows for
 * most tables, 365 rows for calendar_dates) using a fixed deterministic seed
 * (`faker.seed(20261127)`) so generation is 100% repeatable.
 *
 * Also writes `database/03_seed_data.sql` so another developer can either:
 *   1. Run `npm run seed` (executes this Faker generator directly against MySQL), OR
 *   2. Import `database/01_schema.sql` and `database/03_seed_data.sql` in Workbench.
 */

const fs = require('fs');
const path = require('path');

// Allow running seed.js from either /database or project root using root node_modules
const appNodeModules = path.resolve(__dirname, '../node_modules');
if (fs.existsSync(appNodeModules) && !module.paths.includes(appNodeModules)) {
  module.paths.unshift(appNodeModules);
}

const mysql = require('mysql2/promise');
const { faker } = require('@faker-js/faker');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// Fixed seed for repeatable synthetic data generation
const FIXED_SEED = 20261127;
faker.seed(FIXED_SEED);

// Helper to escape SQL strings for the exported 03_seed_data.sql file
function sqlVal(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return String(val);
  return "'" + String(val).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
}

function generateDataset() {
  faker.seed(FIXED_SEED);

  // --------------------------------------------------------------------------
  // 1. BOOKING AGENTS (55 rows)
  // --------------------------------------------------------------------------
  const bookingAgents = [];
  const agencyPrefixes = ['HarborTravel', 'IslandHopper', 'CoastalWings', 'Archipelago', 'PacificBreeze', 'CoralReef', 'SeasideTours', 'MarinaBooking'];
  for (let i = 1; i <= 55; i++) {
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    const prefix = agencyPrefixes[(i - 1) % agencyPrefixes.length];
    bookingAgents.push({
      agent_id: i,
      agent_name: `${firstName} ${lastName} (${prefix} Agency #${i})`,
      agency_code: `AGT-${String(i).padStart(3, '0')}`,
      contact_email: `agent${i}.${firstName.toLowerCase()}@${prefix.toLowerCase()}.example.com`,
      phone_number: faker.phone.number({ style: 'international' }),
      additional_details: i <= 50
        ? `Certified HarborWing regional partner specializing in coastal & island itineraries. Tier ${(i % 3) + 1} commission.`
        : `[DEMONSTRATION DATA] Unreferenced reserve booking agent #${i} eligible for safe deletion testing.`
    });
  }

  // --------------------------------------------------------------------------
  // 2. PASSENGERS (60 rows)
  // --------------------------------------------------------------------------
  const passengers = [];
  for (let i = 1; i <= 60; i++) {
    const firstName = faker.person.firstName();
    const hasSecondName = i % 3 !== 0;
    const secondName = hasSecondName ? faker.person.firstName() : null;
    const lastName = faker.person.lastName();
    passengers.push({
      passenger_id: i,
      first_name: firstName,
      second_name: secondName,
      last_name: lastName,
      phone_number: faker.phone.number({ style: 'international' }),
      email_address: `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${i}@harborpassenger.example.com`,
      address_lines: `${faker.location.streetAddress()}, Suite ${100 + i}`,
      city: faker.location.city(),
      state_province_county: faker.location.state(),
      country: faker.location.country(),
      other_details: i <= 54
        ? (i % 4 === 0 ? 'Frequent Island Flyer Member; window seat preference' : 'Standard coastal traveler')
        : `[DEMONSTRATION DATA] Newly registered passenger #${i} with zero reservations (eligible for safe deletion).`
    });
  }

  // --------------------------------------------------------------------------
  // 3. AIRPORTS (55 rows: 20 realistic regional/coastal hubs + 35 labeled demo hubs)
  // --------------------------------------------------------------------------
  const baseAirports = [
    ['Hbw', 'HarborWing Central Seaport Terminal', 'Harbor City, Coastal Province', 'Primary HarborWing Air hub & maintenance base'],
    ['MNL', 'Ninoy Aquino Coastal Gateway', 'Metro Manila, NCR', 'Mainland connecting terminal'],
    ['CEB', 'Mactan-Cebu Island International', 'Lapu-Lapu City, Cebu', 'Central Visayas island hub'],
    ['CRK', 'Clark Regional Aviation Hub', 'Angeles, Pampanga', 'Northern mainland regional airport'],
    ['DVO', 'Francisco Bangoy Coastal Airport', 'Davao City, Davao del Sur', 'Southern coastal gateway'],
    ['ILO', 'Iloilo Strait Regional Airport', 'Cabatuan, Iloilo', 'Western Visayas coastal connection'],
    ['PPS', 'Puerto Princesa Palawan Airport', 'Puerto Princesa, Palawan', 'Western island ecotourism hub'],
    ['TAG', 'Bohol-Panglao Island Airport', 'Panglao, Bohol', 'Coral island resort terminal'],
    ['MPH', 'Godofredo P. Ramos Caticlan Airport', 'Malay, Aklan (Boracay)', 'Beach island shuttle terminal'],
    ['USU', 'Francisco B. Reyes Busuanga Airport', 'Coron, Palawan', 'Northern Palawan island hopper base'],
    ['IAO', 'Sayak Siargao Island Airport', 'Del Carmen, Surigao del Norte', 'Surf coast island airstrip'],
    ['GES', 'General Santos Tuna Coast Airport', 'General Santos, South Cotabato', 'Southern bay commercial airport'],
    ['ZAM', 'Zamboanga Peninsula Coastal Airport', 'Zamboanga City, Zamboanga del Sur', 'Mindanao strait hub'],
    ['TAC', 'Daniel Z. Romualdez Leyte Airport', 'Tacloban, Leyte', 'Eastern coastal bay terminal'],
    ['BCD', 'Bacolod-Silay Negros Airport', 'Silay, Negros Occidental', 'Sugar coast regional airport'],
    ['DGT', 'Sibulan Dumaguete Coastal Airport', 'Sibulan, Negros Oriental', 'Tanon Strait university town airport'],
    ['KLO', 'Kalibo Regional Coastal Airport', 'Kalibo, Aklan', 'Panay northern coast gateway'],
    ['LGP', 'Bicol Daraga Volcano Coast Airport', 'Daraga, Albay', 'Mayon coastal corridor hub'],
    ['CGY', 'Laguindingan Northern Bay Airport', 'Laguindingan, Misamis Oriental', 'Northern Mindanao coastal hub'],
    ['BSO', 'Basco Batanes Northern Island Airport', 'Basco, Batanes', 'Extreme northern island outpost']
  ];

  const airports = [];
  for (let i = 0; i < baseAirports.length; i++) {
    airports.push({
      airport_code: baseAirports[i][0].toUpperCase(),
      airport_name: baseAirports[i][1],
      location: baseAirports[i][2],
      other_details: baseAirports[i][3]
    });
  }

  for (let i = 21; i <= 55; i++) {
    const code = `HW${String(i).padStart(2, '0')}`;
    const city = faker.location.city();
    airports.push({
      airport_code: code,
      airport_name: `${city} Coastal Atoll Airstrip #${i}`,
      location: `${city}, Island District ${i}`,
      other_details: i <= 50
        ? `[DEMONSTRATION DATA] Regional island feeder airstrip #${i} created to meet 50-row synthetic minimum.`
        : `[DEMONSTRATION DATA] Unreferenced reserve airport #${i} eligible for safe deletion testing.`
    });
  }

  // --------------------------------------------------------------------------
  // 4. CALENDAR DATES (120 rows covering 2026-05-01 to 2026-08-28)
  // --------------------------------------------------------------------------
  const calendarDates = [];
  const startDate = new Date('2026-05-01T00:00:00Z');
  for (let i = 0; i < 120; i++) {
    const d = new Date(startDate.getTime() + i * 86400000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;
    const dayOfWeek = d.getUTCDay(); // 0=Sun, 6=Sat
    const isBusinessDay = dayOfWeek !== 0 && dayOfWeek !== 6 ? 1 : 0;
    calendarDates.push({
      calendar_date: dateStr,
      day_of_month: d.getUTCDate(),
      business_day_indicator: isBusinessDay
    });
  }

  // --------------------------------------------------------------------------
  // 5. FLIGHT SCHEDULES (55 rows)
  // Uses first 45 airports so airports #51..55 remain unreferenced for safe delete
  // --------------------------------------------------------------------------
  const airlineCodes = ['HW', 'HWA', 'HWI', 'HWC'];
  const aircraftTypes = ['ATR72', 'DHC8', 'C208B', 'A320N', 'E190', 'DHC6'];
  const flightSchedules = [];

  for (let i = 1; i <= 55; i++) {
    const flightNumber = `HW${100 + i}`;
    const originIdx = (i - 1) % 45;
    let destIdx = (i * 3) % 45;
    if (destIdx === originIdx) destIdx = (originIdx + 1) % 45;

    const dayOffset = (i - 1) % 90;
    const depHour = 6 + (i % 14);
    const depMin = (i % 4) * 15;
    const durationMinutes = 45 + ((i * 17) % 135); // 45m to 3h

    const depDate = new Date(startDate.getTime() + dayOffset * 86400000);
    depDate.setUTCHours(depHour, depMin, 0, 0);
    const arrDate = new Date(depDate.getTime() + durationMinutes * 60000);

    const fmtDT = (dt) => dt.toISOString().slice(0, 19).replace('T', ' ');

    flightSchedules.push({
      flight_number: flightNumber,
      airline_code: airlineCodes[i % airlineCodes.length],
      usual_aircraft_type_code: aircraftTypes[(i - 1) % aircraftTypes.length],
      origin_airport_code: airports[originIdx].airport_code,
      destination_airport_code: airports[destIdx].airport_code,
      scheduled_departure_datetime: fmtDT(depDate),
      scheduled_arrival_datetime: fmtDT(arrDate),
      _depDateObj: depDate,
      _arrDateObj: arrDate
    });
  }

  // --------------------------------------------------------------------------
  // 6. FLIGHT LEGS (60 rows)
  // Includes operated legs (with actual times) and upcoming legs (NULL actual times)
  // Leaves schedule HW155 unreferenced so a schedule can also be safely deleted
  // --------------------------------------------------------------------------
  const flightLegs = [];
  for (let i = 1; i <= 60; i++) {
    const schedIdx = (i - 1) % 52; // uses HW101..HW152
    const sched = flightSchedules[schedIdx];

    // 75% have actual departure/arrival times, 25% are future/unoperated (NULL)
    let actualDep = null;
    let actualArr = null;
    if (i % 4 !== 0) {
      const delayMinutes = ((i % 5) - 1) * 5; // -5, 0, +5, +10, +15 mins
      const actDepObj = new Date(sched._depDateObj.getTime() + delayMinutes * 60000);
      const actArrObj = new Date(sched._arrDateObj.getTime() + delayMinutes * 60000);
      const fmtDT = (dt) => dt.toISOString().slice(0, 19).replace('T', ' ');
      actualDep = fmtDT(actDepObj);
      actualArr = fmtDT(actArrObj);
    }

    flightLegs.push({
      leg_id: i,
      flight_number: sched.flight_number,
      origin_airport_code: sched.origin_airport_code,
      destination_airport_code: sched.destination_airport_code,
      actual_departure_datetime: actualDep,
      actual_arrival_datetime: actualArr
    });
  }

  // --------------------------------------------------------------------------
  // 7. FLIGHT COSTS (65 rows)
  // Composite key: (flight_number, aircraft_type_code, valid_from_date)
  // Includes multiple validity periods for the same flight & aircraft type
  // --------------------------------------------------------------------------
  const flightCosts = [];
  const usedCostKeys = new Set();

  // First 50 schedules get a standard Period 1 cost
  for (let i = 0; i < 50; i++) {
    const sched = flightSchedules[i];
    const fromIdx = (i % 30); // May dates
    const toIdx = fromIdx + 30 + (i % 20);
    const validFrom = calendarDates[fromIdx].calendar_date;
    const validTo = calendarDates[toIdx].calendar_date;
    const key = `${sched.flight_number}|${sched.usual_aircraft_type_code}|${validFrom}`;
    usedCostKeys.add(key);

    flightCosts.push({
      flight_number: sched.flight_number,
      aircraft_type_code: sched.usual_aircraft_type_code,
      valid_from_date: validFrom,
      valid_to_date: validTo,
      cost_amount: Number((1250 + (i * 85.5)).toFixed(2))
    });
  }

  // Add 15 additional seasonal/second validity periods for schedules HW101..HW115
  for (let i = 0; i < 15; i++) {
    const sched = flightSchedules[i];
    const fromIdx = 45 + i; // mid-June onward
    const toIdx = 90 + i;   // August
    const validFrom = calendarDates[fromIdx].calendar_date;
    const validTo = calendarDates[toIdx].calendar_date;
    const key = `${sched.flight_number}|${sched.usual_aircraft_type_code}|${validFrom}`;
    if (!usedCostKeys.has(key)) {
      usedCostKeys.add(key);
      flightCosts.push({
        flight_number: sched.flight_number,
        aircraft_type_code: sched.usual_aircraft_type_code,
        valid_from_date: validFrom,
        valid_to_date: validTo,
        cost_amount: Number((1490 + (i * 95.75)).toFixed(2))
      });
    }
  }

  // Ensure HW101 + ATR72 covers '2026-06-15' specifically for Example Query #4
  const hw101Key = 'HW101|ATR72|2026-06-01';
  if (!usedCostKeys.has(hw101Key)) {
    usedCostKeys.add(hw101Key);
    flightCosts.push({
      flight_number: 'HW101',
      aircraft_type_code: 'ATR72',
      valid_from_date: '2026-06-01',
      valid_to_date: '2026-07-31',
      cost_amount: 1850.00
    });
  }

  // --------------------------------------------------------------------------
  // 8. RESERVATIONS (60 rows)
  // Includes both direct bookings (agent_id = NULL) and agent-assisted bookings
  // Uses passengers 1..54 so passengers 55..60 remain unreferenced for safe deletion
  // Uses agents 1..48 so agents 49..55 remain unreferenced for safe deletion
  // --------------------------------------------------------------------------
  const statusCodes = ['CONFIRMED', 'CONFIRMED', 'CHECKED_IN', 'PENDING', 'COMPLETED', 'WAITLISTED', 'CANCELLED'];
  const ticketTypes = ['ROUND_TRIP', 'ONE_WAY', 'MULTI_CITY', 'ISLAND_HOPPER', 'OPEN_JAW'];
  const travelClasses = ['ECONOMY', 'ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'];
  const reservations = [];

  for (let i = 1; i <= 60; i++) {
    const passengerId = ((i - 1) % 54) + 1;
    // 30% direct bookings (NULL agent), 70% booking agent assisted
    const agentId = (i % 3 === 0) ? null : (((i - 1) % 48) + 1);
    const createdDate = new Date(startDate.getTime() + ((i - 1) % 60) * 86400000 + (i * 3600000));
    const fmtDT = (dt) => dt.toISOString().slice(0, 19).replace('T', ' ');

    reservations.push({
      reservation_id: i,
      passenger_id: passengerId,
      agent_id: agentId,
      reservation_status_code: statusCodes[(i - 1) % statusCodes.length],
      ticket_type_code: ticketTypes[(i - 1) % ticketTypes.length],
      travel_class_code: travelClasses[(i - 1) % travelClasses.length],
      creation_datetime: fmtDT(createdDate),
      number_in_party: ((i - 1) % 5) + 1 // 1 to 5 travelers in party (> 0)
    });
  }

  // --------------------------------------------------------------------------
  // 9. PAYMENTS (60 rows)
  // Positive payment amounts (> 0)
  // --------------------------------------------------------------------------
  const paymentStatuses = ['PAID', 'PAID', 'PAID', 'PARTIAL', 'AUTHORIZED', 'PENDING', 'REFUNDED'];
  const payments = [];
  for (let i = 1; i <= 60; i++) {
    const payDate = new Date(startDate.getTime() + ((i - 1) % 60) * 86400000 + (i * 5400000));
    const fmtDT = (dt) => dt.toISOString().slice(0, 19).replace('T', ' ');
    payments.push({
      payment_id: i,
      payment_status_code: paymentStatuses[(i - 1) % paymentStatuses.length],
      payment_date: fmtDT(payDate),
      payment_amount: Number((180 + (i * 42.5)).toFixed(2))
    });
  }

  // --------------------------------------------------------------------------
  // 10. RESERVATION-PAYMENT LINKS (75 rows)
  // - Includes reservations with several payments (e.g. Reservations 1..15)
  // - Includes payments shared by several reservations (e.g. Corporate/Group Payments 1..10)
  // - Prevents duplicate (reservation_id, payment_id) pairs
  // - Leaves payments 56..60 unlinked for safe deletion demonstration
  // --------------------------------------------------------------------------
  const reservationPayments = [];
  const usedResPay = new Set();

  function addResPay(resId, payId) {
    const key = `${resId}|${payId}`;
    if (!usedResPay.has(key)) {
      usedResPay.add(key);
      reservationPayments.push({ reservation_id: resId, payment_id: payId });
    }
  }

  // Base links for reservations 1..55 using payments 1..55
  for (let i = 1; i <= 55; i++) {
    addResPay(i, i);
  }
  // Reservations 1..12 each have a second payment (installment / add-on payment)
  for (let i = 1; i <= 12; i++) {
    addResPay(i, ((i + 15) % 55) + 1);
  }
  // Payments 1..8 are shared corporate/family payments covering multiple reservations
  for (let p = 1; p <= 8; p++) {
    addResPay(p + 20, p);
    addResPay(p + 30, p);
  }

  // --------------------------------------------------------------------------
  // 11. RESERVATION-LEG LINKS (80 rows)
  // - Includes reservations with several connecting flight legs (multi-leg journeys)
  // - Includes flight legs shared by many reservations
  // - Prevents duplicate (reservation_id, leg_id) pairs
  // - Leaves flight legs 56..60 unlinked for safe deletion demonstration
  // --------------------------------------------------------------------------
  const reservationFlightLegs = [];
  const usedResLeg = new Set();

  function addResLeg(resId, legId) {
    const key = `${resId}|${legId}`;
    if (!usedResLeg.has(key)) {
      usedResLeg.add(key);
      reservationFlightLegs.push({ reservation_id: resId, leg_id: legId });
    }
  }

  // Base leg for reservations 1..55
  for (let i = 1; i <= 55; i++) {
    addResLeg(i, ((i - 1) % 55) + 1);
  }
  // Connecting second leg for reservations 1..20
  for (let i = 1; i <= 20; i++) {
    addResLeg(i, ((i + 5) % 55) + 1);
  }
  // Connecting third leg (island hopper itinerary) for reservations 1..8
  for (let i = 1; i <= 8; i++) {
    addResLeg(i, ((i + 12) % 55) + 1);
  }

  return {
    bookingAgents,
    passengers,
    airports,
    calendarDates,
    flightSchedules,
    flightLegs,
    flightCosts,
    reservations,
    payments,
    reservationPayments,
    reservationFlightLegs
  };
}

function buildSqlSeedFile(data) {
  const lines = [];
  lines.push('-- ============================================================================');
  lines.push('-- HARBORWING AIR - DETERMINISTIC SYNTHETIC SEED DATA (Faker Seed: 20261127)');
  lines.push('-- Generated automatically by database/seed.js (@faker-js/faker)');
  lines.push('-- Every table contains >= 50 rows.');
  lines.push('-- ============================================================================');
  lines.push('USE harborwing_db;');
  lines.push('');
  lines.push('SET FOREIGN_KEY_CHECKS = 0;');
  lines.push('TRUNCATE TABLE reservation_flight_legs;');
  lines.push('TRUNCATE TABLE reservation_payments;');
  lines.push('TRUNCATE TABLE payments;');
  lines.push('TRUNCATE TABLE reservations;');
  lines.push('TRUNCATE TABLE flight_costs;');
  lines.push('TRUNCATE TABLE flight_legs;');
  lines.push('TRUNCATE TABLE flight_schedules;');
  lines.push('TRUNCATE TABLE calendar_dates;');
  lines.push('TRUNCATE TABLE airports;');
  lines.push('TRUNCATE TABLE passengers;');
  lines.push('TRUNCATE TABLE booking_agents;');
  lines.push('SET FOREIGN_KEY_CHECKS = 1;');
  lines.push('');

  // 1. booking_agents
  lines.push('-- 1. booking_agents');
  lines.push('INSERT INTO booking_agents (agent_id, agent_name, agency_code, contact_email, phone_number, additional_details) VALUES');
  lines.push(data.bookingAgents.map(a =>
    `  (${sqlVal(a.agent_id)}, ${sqlVal(a.agent_name)}, ${sqlVal(a.agency_code)}, ${sqlVal(a.contact_email)}, ${sqlVal(a.phone_number)}, ${sqlVal(a.additional_details)})`
  ).join(',\n') + ';');
  lines.push('');

  // 2. passengers
  lines.push('-- 2. passengers');
  lines.push('INSERT INTO passengers (passenger_id, first_name, second_name, last_name, phone_number, email_address, address_lines, city, state_province_county, country, other_details) VALUES');
  lines.push(data.passengers.map(p =>
    `  (${sqlVal(p.passenger_id)}, ${sqlVal(p.first_name)}, ${sqlVal(p.second_name)}, ${sqlVal(p.last_name)}, ${sqlVal(p.phone_number)}, ${sqlVal(p.email_address)}, ${sqlVal(p.address_lines)}, ${sqlVal(p.city)}, ${sqlVal(p.state_province_county)}, ${sqlVal(p.country)}, ${sqlVal(p.other_details)})`
  ).join(',\n') + ';');
  lines.push('');

  // 3. airports
  lines.push('-- 3. airports');
  lines.push('INSERT INTO airports (airport_code, airport_name, location, other_details) VALUES');
  lines.push(data.airports.map(a =>
    `  (${sqlVal(a.airport_code)}, ${sqlVal(a.airport_name)}, ${sqlVal(a.location)}, ${sqlVal(a.other_details)})`
  ).join(',\n') + ';');
  lines.push('');

  // 4. calendar_dates
  lines.push('-- 4. calendar_dates');
  lines.push('INSERT INTO calendar_dates (calendar_date, day_of_month, business_day_indicator) VALUES');
  lines.push(data.calendarDates.map(c =>
    `  (${sqlVal(c.calendar_date)}, ${sqlVal(c.day_of_month)}, ${sqlVal(c.business_day_indicator)})`
  ).join(',\n') + ';');
  lines.push('');

  // 5. flight_schedules
  lines.push('-- 5. flight_schedules');
  lines.push('INSERT INTO flight_schedules (flight_number, airline_code, usual_aircraft_type_code, origin_airport_code, destination_airport_code, scheduled_departure_datetime, scheduled_arrival_datetime) VALUES');
  lines.push(data.flightSchedules.map(s =>
    `  (${sqlVal(s.flight_number)}, ${sqlVal(s.airline_code)}, ${sqlVal(s.usual_aircraft_type_code)}, ${sqlVal(s.origin_airport_code)}, ${sqlVal(s.destination_airport_code)}, ${sqlVal(s.scheduled_departure_datetime)}, ${sqlVal(s.scheduled_arrival_datetime)})`
  ).join(',\n') + ';');
  lines.push('');

  // 6. flight_legs
  lines.push('-- 6. flight_legs');
  lines.push('INSERT INTO flight_legs (leg_id, flight_number, origin_airport_code, destination_airport_code, actual_departure_datetime, actual_arrival_datetime) VALUES');
  lines.push(data.flightLegs.map(l =>
    `  (${sqlVal(l.leg_id)}, ${sqlVal(l.flight_number)}, ${sqlVal(l.origin_airport_code)}, ${sqlVal(l.destination_airport_code)}, ${sqlVal(l.actual_departure_datetime)}, ${sqlVal(l.actual_arrival_datetime)})`
  ).join(',\n') + ';');
  lines.push('');

  // 7. flight_costs
  lines.push('-- 7. flight_costs');
  lines.push('INSERT INTO flight_costs (flight_number, aircraft_type_code, valid_from_date, valid_to_date, cost_amount) VALUES');
  lines.push(data.flightCosts.map(fc =>
    `  (${sqlVal(fc.flight_number)}, ${sqlVal(fc.aircraft_type_code)}, ${sqlVal(fc.valid_from_date)}, ${sqlVal(fc.valid_to_date)}, ${sqlVal(fc.cost_amount)})`
  ).join(',\n') + ';');
  lines.push('');

  // 8. reservations
  lines.push('-- 8. reservations');
  lines.push('INSERT INTO reservations (reservation_id, passenger_id, agent_id, reservation_status_code, ticket_type_code, travel_class_code, creation_datetime, number_in_party) VALUES');
  lines.push(data.reservations.map(r =>
    `  (${sqlVal(r.reservation_id)}, ${sqlVal(r.passenger_id)}, ${sqlVal(r.agent_id)}, ${sqlVal(r.reservation_status_code)}, ${sqlVal(r.ticket_type_code)}, ${sqlVal(r.travel_class_code)}, ${sqlVal(r.creation_datetime)}, ${sqlVal(r.number_in_party)})`
  ).join(',\n') + ';');
  lines.push('');

  // 9. payments
  lines.push('-- 9. payments');
  lines.push('INSERT INTO payments (payment_id, payment_status_code, payment_date, payment_amount) VALUES');
  lines.push(data.payments.map(p =>
    `  (${sqlVal(p.payment_id)}, ${sqlVal(p.payment_status_code)}, ${sqlVal(p.payment_date)}, ${sqlVal(p.payment_amount)})`
  ).join(',\n') + ';');
  lines.push('');

  // 10. reservation_payments
  lines.push('-- 10. reservation_payments');
  lines.push('INSERT INTO reservation_payments (reservation_id, payment_id) VALUES');
  lines.push(data.reservationPayments.map(rp =>
    `  (${sqlVal(rp.reservation_id)}, ${sqlVal(rp.payment_id)})`
  ).join(',\n') + ';');
  lines.push('');

  // 11. reservation_flight_legs
  lines.push('-- 11. reservation_flight_legs');
  lines.push('INSERT INTO reservation_flight_legs (reservation_id, leg_id) VALUES');
  lines.push(data.reservationFlightLegs.map(rl =>
    `  (${sqlVal(rl.reservation_id)}, ${sqlVal(rl.leg_id)})`
  ).join(',\n') + ';');
  lines.push('');

  return lines.join('\n');
}

async function seedDatabase(connectionConfig) {
  const data = generateDataset();
  const sqlContent = buildSqlSeedFile(data);
  const seedFilePath = path.resolve(__dirname, '03_seed_data.sql');
  fs.writeFileSync(seedFilePath, sqlContent, 'utf8');

  const schemaPath = path.resolve(__dirname, '01_schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  const conn = await mysql.createConnection({
    host: connectionConfig?.host || process.env.DB_HOST || 'localhost',
    port: Number(connectionConfig?.port || process.env.DB_PORT || 3306),
    user: connectionConfig?.user || process.env.DB_USER || 'root',
    password: connectionConfig?.password ?? process.env.DB_PASSWORD ?? '',
    multipleStatements: true
  });

  try {
    await conn.query(schemaSql);
    await conn.query(sqlContent);

    const [counts] = await conn.query(`
      SELECT 'booking_agents' AS table_name, COUNT(*) AS row_count FROM harborwing_db.booking_agents
      UNION ALL SELECT 'passengers', COUNT(*) FROM harborwing_db.passengers
      UNION ALL SELECT 'airports', COUNT(*) FROM harborwing_db.airports
      UNION ALL SELECT 'calendar_dates', COUNT(*) FROM harborwing_db.calendar_dates
      UNION ALL SELECT 'flight_schedules', COUNT(*) FROM harborwing_db.flight_schedules
      UNION ALL SELECT 'flight_legs', COUNT(*) FROM harborwing_db.flight_legs
      UNION ALL SELECT 'flight_costs', COUNT(*) FROM harborwing_db.flight_costs
      UNION ALL SELECT 'reservations', COUNT(*) FROM harborwing_db.reservations
      UNION ALL SELECT 'payments', COUNT(*) FROM harborwing_db.payments
      UNION ALL SELECT 'reservation_payments', COUNT(*) FROM harborwing_db.reservation_payments
      UNION ALL SELECT 'reservation_flight_legs', COUNT(*) FROM harborwing_db.reservation_flight_legs
    `);

    return { seedFilePath, counts };
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  seedDatabase()
    .then(({ seedFilePath, counts }) => {
      console.log(`Seed SQL written to: ${seedFilePath}`);
      console.table(counts);
    })
    .catch((err) => {
      console.error('Database seeding failed:', err.message);
      process.exit(1);
    });
}

module.exports = { generateDataset, buildSqlSeedFile, seedDatabase };
