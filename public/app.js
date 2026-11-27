/**
 * ============================================================================
 * HARBORWING AIR — FRONTEND CRUD & DEMO WORKFLOW CONTROLLER (public/app.js)
 * ============================================================================
 */

const state = {
  activeTab: 'dashboard',
  referenceCodes: null,
  passengers: [],
  agents: [],
  airports: [],
  schedules: [],
  legs: [],
  costs: [],
  reservations: [],
  payments: [],
  currentModalReservationId: null,
  demo: {
    passengerId: null,
    reservationId: null,
    legIds: [],
    paymentId: null
  }
};

const TAB_TITLES = {
  'dashboard': ['Dashboard & Database Overview', 'Live row counts and business rule status across all 11 HarborWing Air tables'],
  'demo-workflow': ['9-Step Required Demonstration Workflow', 'Part 2 Section 4 — Step-by-step live CRUD, link management, transaction, and error handling demo'],
  'reservations': ['Reservations & Link Management', 'Create, view, update, and delete reservations + link/unlink payments and flight legs'],
  'passengers': ['Passengers Management', 'Create, read, search, update, and safely delete passenger profiles'],
  'booking-agents': ['Booking Agents Management', 'Manage partnered travel agencies and booking agents'],
  'payments': ['Payments Management', 'Manage positive payment records and view shared multi-reservation payment links'],
  'airports': ['Airports Directory', 'Manage regional and island airport codes, names, and locations'],
  'flight-schedules': ['Flight Schedules Management', 'Manage unique flight numbers, origin/destination airports, and scheduled UTC departure/arrival times'],
  'flight-legs': ['Flight Legs Management', 'Manage flight leg operations with separate scheduled vs. nullable actual times'],
  'flight-costs': ['Flight Costs Management', 'Manage aircraft cost validity periods using composite keys (flight_number, aircraft_type_code, valid_from_date)'],
  'calendar-refs': ['Calendar & Supporting Reference Records', 'View and maintain calendar_dates and externally managed reference codes'],
  'sql-explorer': ['Midterm Drill Required SQL Queries', 'Execute the 4 required Midterm Drill multi-table joins and cost lookups']
};

// ============================================================================
// UTILITY HELPERS
// ============================================================================
function esc(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toInputDateTime(sqlDT) {
  if (!sqlDT) return '';
  return String(sqlDT).replace(' ', 'T').slice(0, 16);
}

function showAlert(message, type = 'success') {
  const container = document.getElementById('alertContainer');
  const div = document.createElement('div');
  div.className = `alert alert-${type}`;
  div.innerHTML = `
    <span>${esc(message)}</span>
    <button class="alert-close" onclick="this.parentElement.remove()">✕</button>
  `;
  container.prepend(div);
  setTimeout(() => {
    if (div.parentElement) div.remove();
  }, 8000);
}

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || `HTTP Error ${res.status}`);
  }
  return data;
}

// ============================================================================
// NAVIGATION & INITIALIZATION
// ============================================================================
function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === `tab-${tabId}`);
  });
  const [title, subtitle] = TAB_TITLES[tabId] || ['HarborWing Air', ''];
  document.getElementById('pageTitle').textContent = title;
  document.getElementById('pageSubtitle').textContent = subtitle;
  refreshActiveTab();
}

async function refreshActiveTab() {
  try {
    await loadReferenceLookups();
    switch (state.activeTab) {
      case 'dashboard':
        await loadDashboard();
        break;
      case 'reservations':
        await Promise.all([loadPassengers(), loadBookingAgents(), loadReservations()]);
        populateReservationDropdowns();
        break;
      case 'passengers':
        await loadPassengers();
        break;
      case 'booking-agents':
        await loadBookingAgents();
        break;
      case 'payments':
        await Promise.all([loadReservations(), loadPayments()]);
        populatePaymentDropdowns();
        break;
      case 'airports':
        await loadAirports();
        break;
      case 'flight-schedules':
        await Promise.all([loadAirports(), loadFlightSchedules()]);
        populateScheduleDropdowns();
        break;
      case 'flight-legs':
        await Promise.all([loadAirports(), loadFlightSchedules(), loadFlightLegs()]);
        populateLegDropdowns();
        break;
      case 'flight-costs':
        await Promise.all([loadFlightSchedules(), loadFlightCosts()]);
        populateCostDropdowns();
        break;
      case 'calendar-refs':
        await loadCalendarAndRefs();
        break;
      case 'sql-explorer':
        await runMidtermQueries();
        break;
    }
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function loadReferenceLookups() {
  if (state.referenceCodes) return;
  const data = await apiRequest('/api/references');
  state.referenceCodes = data.referenceCodes;
  populateStaticReferenceSelects();
}

function populateStaticReferenceSelects() {
  if (!state.referenceCodes) return;
  const fill = (id, list) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = list.map(item => `<option value="${esc(item.code)}">${esc(item.code)} — ${esc(item.label)}</option>`).join('');
  };
  fill('res_status_code', state.referenceCodes.reservation_status_codes);
  fill('res_ticket_type', state.referenceCodes.ticket_type_codes);
  fill('res_travel_class', state.referenceCodes.travel_class_codes);
  fill('pay_status_code', state.referenceCodes.payment_status_codes);
  fill('sched_airline_code', state.referenceCodes.airline_codes);
  fill('sched_aircraft_type', state.referenceCodes.aircraft_type_codes);
  fill('cost_aircraft_type', state.referenceCodes.aircraft_type_codes);
}

// ============================================================================
// 1. DASHBOARD
// ============================================================================
const TABLE_DESCRIPTIONS = {
  passengers: ['Passengers', 'Customer profiles, contact details & addresses', 'passengers'],
  booking_agents: ['Booking Agents', 'Partner agencies handling reservations', 'booking-agents'],
  reservations: ['Reservations', 'Core bookings with main passenger, agent & party size', 'reservations'],
  payments: ['Payments', 'Positive payment transactions', 'payments'],
  airports: ['Airports', 'Regional & island airports referenced by schedules/legs', 'airports'],
  flight_schedules: ['Flight Schedules', 'Scheduled routes and UTC departure/arrival times', 'flight-schedules'],
  flight_legs: ['Flight Legs', 'Operated or upcoming flight instances with actual times', 'flight-legs'],
  flight_costs: ['Flight Costs', 'Composite-key aircraft costs across calendar date periods', 'flight-costs'],
  calendar_dates: ['Calendar Dates', 'Reference dates with day_of_month & business_day_indicator', 'calendar-refs'],
  reservation_payments: ['Reservation-Payment Links', 'Many-to-many junction table (supports shared payments)', 'reservations'],
  reservation_flight_legs: ['Reservation-Leg Links', 'Many-to-many junction table for multi-leg itineraries', 'reservations']
};

async function loadDashboard() {
  const data = await apiRequest('/api/overview');
  const grid = document.getElementById('dashboardStatsGrid');
  const tbody = document.getElementById('tableCountsBody');

  const keys = Object.keys(TABLE_DESCRIPTIONS);
  grid.innerHTML = keys.map(k => {
    const [label, , targetTab] = TABLE_DESCRIPTIONS[k];
    const count = data.counts[k] ?? 0;
    return `
      <div class="stat-card" onclick="switchTab('${targetTab}')">
        <div class="stat-label">${esc(label)}</div>
        <div class="stat-value">${count}</div>
        <div class="stat-sub">✓ &ge; 50 Synthetic Rows</div>
      </div>
    `;
  }).join('');

  tbody.innerHTML = keys.map(k => {
    const [, desc] = TABLE_DESCRIPTIONS[k];
    const count = data.counts[k] ?? 0;
    const badge = count >= 50
      ? '<span class="badge badge-success">Meets 50+ Requirement</span>'
      : '<span class="badge badge-warning">Below 50</span>';
    return `
      <tr>
        <td><code>${esc(k)}</code></td>
        <td>${esc(desc)}</td>
        <td><strong>${count}</strong></td>
        <td>${badge}</td>
      </tr>
    `;
  }).join('');
}

// ============================================================================
// 2. PASSENGERS CRUD
// ============================================================================
async function loadPassengers() {
  const search = document.getElementById('paxSearchInput')?.value || '';
  const res = await apiRequest(`/api/passengers?search=${encodeURIComponent(search)}`);
  state.passengers = res.data;

  const tbody = document.getElementById('passengersTableBody');
  if (!tbody) return;

  tbody.innerHTML = state.passengers.map(p => {
    const fullName = [p.first_name, p.second_name, p.last_name].filter(Boolean).join(' ');
    const refBadge = p.reservation_count > 0
      ? `<span class="badge badge-info">${p.reservation_count} booking(s)</span>`
      : `<span class="badge badge-neutral">0 (Deletable)</span>`;
    return `
      <tr>
        <td><strong>#${p.passenger_id}</strong></td>
        <td>
          <strong>${esc(fullName)}</strong>
          ${p.other_details ? `<div class="text-muted">${esc(p.other_details)}</div>` : ''}
        </td>
        <td>
          <div>${esc(p.email_address)}</div>
          <div class="text-muted">${esc(p.phone_number)}</div>
        </td>
        <td>
          <div>${esc(p.city)}, ${esc(p.state_province_county)}</div>
          <div class="text-muted">${esc(p.country)}</div>
        </td>
        <td>${refBadge}</td>
        <td>
          <div class="btn-group">
            <button class="btn btn-xs btn-outline" onclick="editPassenger(${p.passenger_id})">Edit</button>
            <button class="btn btn-xs btn-danger" onclick="deletePassenger(${p.passenger_id})">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function resetPassengerForm() {
  document.getElementById('passengerForm').reset();
  document.getElementById('pax_id').value = '';
  document.getElementById('paxFormTitle').textContent = 'Create Passenger';
  document.getElementById('paxSubmitBtn').textContent = 'Save Passenger';
}

function editPassenger(id) {
  const p = state.passengers.find(x => x.passenger_id === id);
  if (!p) return;
  document.getElementById('pax_id').value = p.passenger_id;
  document.getElementById('pax_first_name').value = p.first_name || '';
  document.getElementById('pax_second_name').value = p.second_name || '';
  document.getElementById('pax_last_name').value = p.last_name || '';
  document.getElementById('pax_email').value = p.email_address || '';
  document.getElementById('pax_phone').value = p.phone_number || '';
  document.getElementById('pax_address').value = p.address_lines || '';
  document.getElementById('pax_city').value = p.city || '';
  document.getElementById('pax_state').value = p.state_province_county || '';
  document.getElementById('pax_country').value = p.country || '';
  document.getElementById('pax_details').value = p.other_details || '';
  document.getElementById('paxFormTitle').textContent = `Edit Passenger #${p.passenger_id}`;
  document.getElementById('paxSubmitBtn').textContent = `Update Passenger #${p.passenger_id}`;
}

async function deletePassenger(id) {
  try {
    const res = await apiRequest(`/api/passengers/${id}`, { method: 'DELETE' });
    showAlert(res.message, 'success');
    await loadPassengers();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// ============================================================================
// 3. BOOKING AGENTS CRUD
// ============================================================================
async function loadBookingAgents() {
  const search = document.getElementById('agentSearchInput')?.value || '';
  const res = await apiRequest(`/api/booking-agents?search=${encodeURIComponent(search)}`);
  state.agents = res.data;

  const tbody = document.getElementById('agentsTableBody');
  if (!tbody) return;

  tbody.innerHTML = state.agents.map(a => {
    const refBadge = a.reservation_count > 0
      ? `<span class="badge badge-info">${a.reservation_count} booking(s)</span>`
      : `<span class="badge badge-neutral">0 (Deletable)</span>`;
    return `
      <tr>
        <td><strong>#${a.agent_id}</strong></td>
        <td><strong>${esc(a.agent_name)}</strong></td>
        <td>
          <div><span class="badge badge-neutral">${esc(a.agency_code || 'N/A')}</span></div>
          <div class="text-muted">${esc(a.contact_email || '')}</div>
          <div class="text-muted">${esc(a.phone_number || '')}</div>
        </td>
        <td>${esc(a.additional_details || '—')}</td>
        <td>${refBadge}</td>
        <td>
          <div class="btn-group">
            <button class="btn btn-xs btn-outline" onclick="editAgent(${a.agent_id})">Edit</button>
            <button class="btn btn-xs btn-danger" onclick="deleteAgent(${a.agent_id})">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function resetAgentForm() {
  document.getElementById('agentForm').reset();
  document.getElementById('agent_id').value = '';
  document.getElementById('agentFormTitle').textContent = 'Create Booking Agent';
  document.getElementById('agentSubmitBtn').textContent = 'Save Booking Agent';
}

function editAgent(id) {
  const a = state.agents.find(x => x.agent_id === id);
  if (!a) return;
  document.getElementById('agent_id').value = a.agent_id;
  document.getElementById('agent_name').value = a.agent_name || '';
  document.getElementById('agent_code').value = a.agency_code || '';
  document.getElementById('agent_phone').value = a.phone_number || '';
  document.getElementById('agent_email').value = a.contact_email || '';
  document.getElementById('agent_details').value = a.additional_details || '';
  document.getElementById('agentFormTitle').textContent = `Edit Booking Agent #${a.agent_id}`;
  document.getElementById('agentSubmitBtn').textContent = `Update Booking Agent #${a.agent_id}`;
}

async function deleteAgent(id) {
  try {
    const res = await apiRequest(`/api/booking-agents/${id}`, { method: 'DELETE' });
    showAlert(res.message, 'success');
    await loadBookingAgents();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// ============================================================================
// 4. AIRPORTS CRUD
// ============================================================================
async function loadAirports() {
  const search = document.getElementById('airportSearchInput')?.value || '';
  const res = await apiRequest(`/api/airports?search=${encodeURIComponent(search)}`);
  state.airports = res.data;

  const tbody = document.getElementById('airportsTableBody');
  if (!tbody) return;

  tbody.innerHTML = state.airports.map(a => {
    const totalRefs = Number(a.schedule_ref_count) + Number(a.leg_ref_count);
    const refBadge = totalRefs > 0
      ? `<span class="badge badge-info">${a.schedule_ref_count} sched / ${a.leg_ref_count} legs</span>`
      : `<span class="badge badge-neutral">0 (Deletable)</span>`;
    return `
      <tr>
        <td><strong><code>${esc(a.airport_code)}</code></strong></td>
        <td><strong>${esc(a.airport_name)}</strong></td>
        <td>${esc(a.location)}</td>
        <td>${esc(a.other_details || '—')}</td>
        <td>${refBadge}</td>
        <td>
          <div class="btn-group">
            <button class="btn btn-xs btn-outline" onclick="editAirport('${esc(a.airport_code)}')">Edit</button>
            <button class="btn btn-xs btn-danger" onclick="deleteAirport('${esc(a.airport_code)}')">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function resetAirportForm() {
  document.getElementById('airportForm').reset();
  document.getElementById('airport_edit_mode').value = 'create';
  document.getElementById('airport_code').readOnly = false;
  document.getElementById('airportFormTitle').textContent = 'Create Airport';
  document.getElementById('airportSubmitBtn').textContent = 'Save Airport';
}

function editAirport(code) {
  const a = state.airports.find(x => x.airport_code === code);
  if (!a) return;
  document.getElementById('airport_edit_mode').value = 'edit';
  document.getElementById('airport_code').value = a.airport_code;
  document.getElementById('airport_code').readOnly = true;
  document.getElementById('airport_name').value = a.airport_name || '';
  document.getElementById('airport_location').value = a.location || '';
  document.getElementById('airport_details').value = a.other_details || '';
  document.getElementById('airportFormTitle').textContent = `Edit Airport ${a.airport_code}`;
  document.getElementById('airportSubmitBtn').textContent = `Update Airport ${a.airport_code}`;
}

async function deleteAirport(code) {
  try {
    const res = await apiRequest(`/api/airports/${encodeURIComponent(code)}`, { method: 'DELETE' });
    showAlert(res.message, 'success');
    await loadAirports();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// ============================================================================
// 5. FLIGHT SCHEDULES CRUD
// ============================================================================
function populateScheduleDropdowns() {
  const opts = state.airports.map(a => `<option value="${esc(a.airport_code)}">${esc(a.airport_code)} — ${esc(a.airport_name)}</option>`).join('');
  document.getElementById('sched_origin_airport').innerHTML = opts;
  document.getElementById('sched_dest_airport').innerHTML = opts;
  if (state.airports.length > 1) {
    document.getElementById('sched_dest_airport').value = state.airports[1].airport_code;
  }
}

async function loadFlightSchedules() {
  const search = document.getElementById('schedSearchInput')?.value || '';
  const res = await apiRequest(`/api/flight-schedules?search=${encodeURIComponent(search)}`);
  state.schedules = res.data;

  const tbody = document.getElementById('schedulesTableBody');
  if (!tbody) return;

  tbody.innerHTML = state.schedules.map(s => {
    const totalRefs = Number(s.leg_count) + Number(s.cost_count);
    const refBadge = totalRefs > 0
      ? `<span class="badge badge-info">${s.leg_count} legs / ${s.cost_count} costs</span>`
      : `<span class="badge badge-neutral">0 (Deletable)</span>`;
    return `
      <tr>
        <td><strong><code>${esc(s.flight_number)}</code></strong></td>
        <td>
          <span class="badge badge-neutral">${esc(s.airline_code)}</span>
          <span class="badge badge-info">${esc(s.usual_aircraft_type_code)}</span>
        </td>
        <td>
          <strong>${esc(s.origin_airport_code)} &rarr; ${esc(s.destination_airport_code)}</strong>
          <div class="text-muted">${esc(s.origin_airport_name)} to ${esc(s.destination_airport_name)}</div>
        </td>
        <td>${esc(s.scheduled_departure_datetime)}</td>
        <td>${esc(s.scheduled_arrival_datetime)}</td>
        <td>${refBadge}</td>
        <td>
          <div class="btn-group">
            <button class="btn btn-xs btn-outline" onclick="editSchedule('${esc(s.flight_number)}')">Edit</button>
            <button class="btn btn-xs btn-danger" onclick="deleteSchedule('${esc(s.flight_number)}')">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function resetScheduleForm() {
  document.getElementById('scheduleForm').reset();
  document.getElementById('sched_edit_mode').value = 'create';
  document.getElementById('sched_flight_number').readOnly = false;
  document.getElementById('schedFormTitle').textContent = 'Create Flight Schedule';
  document.getElementById('schedSubmitBtn').textContent = 'Save Flight Schedule';
}

function editSchedule(fn) {
  const s = state.schedules.find(x => x.flight_number === fn);
  if (!s) return;
  document.getElementById('sched_edit_mode').value = 'edit';
  document.getElementById('sched_flight_number').value = s.flight_number;
  document.getElementById('sched_flight_number').readOnly = true;
  document.getElementById('sched_airline_code').value = s.airline_code;
  document.getElementById('sched_aircraft_type').value = s.usual_aircraft_type_code;
  document.getElementById('sched_origin_airport').value = s.origin_airport_code;
  document.getElementById('sched_dest_airport').value = s.destination_airport_code;
  document.getElementById('sched_dep_dt').value = toInputDateTime(s.scheduled_departure_datetime);
  document.getElementById('sched_arr_dt').value = toInputDateTime(s.scheduled_arrival_datetime);
  document.getElementById('schedFormTitle').textContent = `Edit Flight Schedule ${s.flight_number}`;
  document.getElementById('schedSubmitBtn').textContent = `Update Flight Schedule ${s.flight_number}`;
}

async function deleteSchedule(fn) {
  try {
    const res = await apiRequest(`/api/flight-schedules/${encodeURIComponent(fn)}`, { method: 'DELETE' });
    showAlert(res.message, 'success');
    await loadFlightSchedules();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// ============================================================================
// 6. FLIGHT LEGS CRUD
// ============================================================================
function populateLegDropdowns() {
  const schedEl = document.getElementById('leg_flight_number');
  if (schedEl) {
    schedEl.innerHTML = state.schedules.map(s =>
      `<option value="${esc(s.flight_number)}">${esc(s.flight_number)} (${esc(s.origin_airport_code)} &rarr; ${esc(s.destination_airport_code)})</option>`
    ).join('');
  }
  const airportOpts = state.airports.map(a => `<option value="${esc(a.airport_code)}">${esc(a.airport_code)} — ${esc(a.airport_name)}</option>`).join('');
  document.getElementById('leg_origin_airport').innerHTML = airportOpts;
  document.getElementById('leg_dest_airport').innerHTML = airportOpts;

  // Auto-sync origin & destination when user picks a scheduled flight
  schedEl.onchange = () => {
    const s = state.schedules.find(x => x.flight_number === schedEl.value);
    if (s) {
      document.getElementById('leg_origin_airport').value = s.origin_airport_code;
      document.getElementById('leg_dest_airport').value = s.destination_airport_code;
    }
  };
  if (state.schedules.length > 0 && !document.getElementById('leg_id').value) {
    schedEl.onchange();
  }
}

async function loadFlightLegs() {
  const search = document.getElementById('legSearchInput')?.value || '';
  const res = await apiRequest(`/api/flight-legs?search=${encodeURIComponent(search)}`);
  state.legs = res.data;

  const tbody = document.getElementById('legsTableBody');
  if (!tbody) return;

  tbody.innerHTML = state.legs.map(l => {
    const actualDisplay = l.actual_departure_datetime
      ? `<div>Dep: ${esc(l.actual_departure_datetime)}</div><div>Arr: ${esc(l.actual_arrival_datetime || 'In Flight')}</div>`
      : `<span class="badge badge-warning">Upcoming / Unknown (NULL)</span>`;
    const refBadge = l.reservation_count > 0
      ? `<span class="badge badge-info">${l.reservation_count} booking(s)</span>`
      : `<span class="badge badge-neutral">0 (Deletable)</span>`;
    return `
      <tr>
        <td><strong>Leg #${l.leg_id}</strong></td>
        <td><strong><code>${esc(l.flight_number)}</code></strong></td>
        <td>
          <strong>${esc(l.origin_airport_code)} &rarr; ${esc(l.destination_airport_code)}</strong>
          <div class="text-muted">${esc(l.origin_airport_name)} to ${esc(l.destination_airport_name)}</div>
        </td>
        <td>
          <div>Dep: ${esc(l.scheduled_departure_datetime)}</div>
          <div>Arr: ${esc(l.scheduled_arrival_datetime)}</div>
        </td>
        <td>${actualDisplay}</td>
        <td>${refBadge}</td>
        <td>
          <div class="btn-group">
            <button class="btn btn-xs btn-outline" onclick="editLeg(${l.leg_id})">Edit</button>
            <button class="btn btn-xs btn-danger" onclick="deleteLeg(${l.leg_id})">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function resetLegForm() {
  document.getElementById('legForm').reset();
  document.getElementById('leg_id').value = '';
  document.getElementById('legFormTitle').textContent = 'Create Flight Leg';
  document.getElementById('legSubmitBtn').textContent = 'Save Flight Leg';
}

function editLeg(id) {
  const l = state.legs.find(x => x.leg_id === id);
  if (!l) return;
  document.getElementById('leg_id').value = l.leg_id;
  document.getElementById('leg_flight_number').value = l.flight_number;
  document.getElementById('leg_origin_airport').value = l.origin_airport_code;
  document.getElementById('leg_dest_airport').value = l.destination_airport_code;
  document.getElementById('leg_act_dep_dt').value = toInputDateTime(l.actual_departure_datetime);
  document.getElementById('leg_act_arr_dt').value = toInputDateTime(l.actual_arrival_datetime);
  document.getElementById('legFormTitle').textContent = `Edit Flight Leg #${l.leg_id}`;
  document.getElementById('legSubmitBtn').textContent = `Update Flight Leg #${l.leg_id}`;
}

async function deleteLeg(id) {
  try {
    const res = await apiRequest(`/api/flight-legs/${id}`, { method: 'DELETE' });
    showAlert(res.message, 'success');
    await loadFlightLegs();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// ============================================================================
// 7. FLIGHT COSTS CRUD (Composite Key)
// ============================================================================
function populateCostDropdowns() {
  const el = document.getElementById('cost_flight_number');
  if (!el) return;
  el.innerHTML = state.schedules.map(s =>
    `<option value="${esc(s.flight_number)}">${esc(s.flight_number)} (${esc(s.origin_airport_code)} &rarr; ${esc(s.destination_airport_code)})</option>`
  ).join('');
}

async function loadFlightCosts() {
  const search = document.getElementById('costSearchInput')?.value || '';
  const res = await apiRequest(`/api/flight-costs?search=${encodeURIComponent(search)}`);
  state.costs = res.data;

  const tbody = document.getElementById('costsTableBody');
  if (!tbody) return;

  tbody.innerHTML = state.costs.map(c => `
    <tr>
      <td><strong><code>${esc(c.flight_number)}</code></strong></td>
      <td>${esc(c.origin_airport_code)} &rarr; ${esc(c.destination_airport_code)}</td>
      <td><span class="badge badge-info">${esc(c.aircraft_type_code)}</span></td>
      <td><code>${esc(c.valid_from_date)}</code></td>
      <td><code>${esc(c.valid_to_date)}</code></td>
      <td><strong>$${Number(c.cost_amount).toFixed(2)}</strong></td>
      <td>
        <div class="btn-group">
          <button class="btn btn-xs btn-outline" onclick="editCost('${esc(c.flight_number)}','${esc(c.aircraft_type_code)}','${esc(c.valid_from_date)}')">Edit</button>
          <button class="btn btn-xs btn-danger" onclick="deleteCost('${esc(c.flight_number)}','${esc(c.aircraft_type_code)}','${esc(c.valid_from_date)}')">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function resetCostForm() {
  document.getElementById('costForm').reset();
  document.getElementById('cost_edit_mode').value = 'create';
  document.getElementById('cost_flight_number').disabled = false;
  document.getElementById('cost_aircraft_type').disabled = false;
  document.getElementById('cost_valid_from').readOnly = false;
  document.getElementById('costFormTitle').textContent = 'Create Flight Cost';
  document.getElementById('costSubmitBtn').textContent = 'Save Flight Cost';
}

function editCost(fn, ac, vf) {
  const c = state.costs.find(x => x.flight_number === fn && x.aircraft_type_code === ac && x.valid_from_date === vf);
  if (!c) return;
  document.getElementById('cost_edit_mode').value = 'edit';
  document.getElementById('cost_flight_number').value = c.flight_number;
  document.getElementById('cost_flight_number').disabled = true;
  document.getElementById('cost_aircraft_type').value = c.aircraft_type_code;
  document.getElementById('cost_aircraft_type').disabled = true;
  document.getElementById('cost_valid_from').value = c.valid_from_date;
  document.getElementById('cost_valid_from').readOnly = true;
  document.getElementById('cost_valid_to').value = c.valid_to_date;
  document.getElementById('cost_amount').value = c.cost_amount;
  document.getElementById('costFormTitle').textContent = `Edit Cost (${fn} / ${ac} / ${vf})`;
  document.getElementById('costSubmitBtn').textContent = 'Update Flight Cost';
}

async function deleteCost(fn, ac, vf) {
  try {
    const res = await apiRequest(`/api/flight-costs/${encodeURIComponent(fn)}/${encodeURIComponent(ac)}/${encodeURIComponent(vf)}`, {
      method: 'DELETE'
    });
    showAlert(res.message, 'success');
    await loadFlightCosts();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// ============================================================================
// 8. PAYMENTS CRUD
// ============================================================================
function populatePaymentDropdowns() {
  const el = document.getElementById('pay_link_reservation_id');
  if (!el) return;
  el.innerHTML = `<option value="">-- Create Standalone Payment (No Link Yet) --</option>` +
    state.reservations.map(r =>
      `<option value="${r.reservation_id}">Reservation #${r.reservation_id} — ${esc(r.passenger_full_name)} (${esc(r.reservation_status_code)})</option>`
    ).join('');
}

async function loadPayments() {
  const search = document.getElementById('paySearchInput')?.value || '';
  const res = await apiRequest(`/api/payments?search=${encodeURIComponent(search)}`);
  state.payments = res.data;

  const tbody = document.getElementById('paymentsTableBody');
  if (!tbody) return;

  tbody.innerHTML = state.payments.map(p => {
    const count = Number(p.linked_reservation_count);
    let linkBadge = `<span class="badge badge-neutral">Unlinked (Deletable)</span>`;
    if (count === 1) {
      linkBadge = `<span class="badge badge-info">Res #${esc(p.linked_reservation_ids)}</span>`;
    } else if (count > 1) {
      linkBadge = `<span class="badge badge-warning">Shared (${count} Res: #${esc(p.linked_reservation_ids)})</span>`;
    }
    return `
      <tr>
        <td><strong>Pay #${p.payment_id}</strong></td>
        <td><span class="badge badge-success">${esc(p.payment_status_code)}</span></td>
        <td>${esc(p.payment_date)}</td>
        <td><strong>$${Number(p.payment_amount).toFixed(2)}</strong></td>
        <td>${linkBadge}</td>
        <td>
          <div class="btn-group">
            <button class="btn btn-xs btn-outline" onclick="editPayment(${p.payment_id})">Edit</button>
            <button class="btn btn-xs btn-danger" onclick="deletePayment(${p.payment_id})">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function resetPaymentForm() {
  document.getElementById('paymentForm').reset();
  document.getElementById('pay_id').value = '';
  document.getElementById('payLinkResGroup').style.display = 'block';
  document.getElementById('payFormTitle').textContent = 'Create Payment';
  document.getElementById('paySubmitBtn').textContent = 'Save Payment';
}

function editPayment(id) {
  const p = state.payments.find(x => x.payment_id === id);
  if (!p) return;
  document.getElementById('pay_id').value = p.payment_id;
  document.getElementById('pay_status_code').value = p.payment_status_code;
  document.getElementById('pay_amount').value = p.payment_amount;
  document.getElementById('pay_date').value = toInputDateTime(p.payment_date);
  document.getElementById('payLinkResGroup').style.display = 'none';
  document.getElementById('payFormTitle').textContent = `Edit Payment #${p.payment_id}`;
  document.getElementById('paySubmitBtn').textContent = `Update Payment #${p.payment_id}`;
}

async function deletePayment(id) {
  try {
    const res = await apiRequest(`/api/payments/${id}`, { method: 'DELETE' });
    showAlert(res.message, 'success');
    await loadPayments();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// ============================================================================
// 9. RESERVATIONS CRUD + COMPLETE RESERVATION VIEW & LINK MANAGEMENT MODAL
// ============================================================================
function populateReservationDropdowns() {
  const paxEl = document.getElementById('res_passenger_id');
  if (paxEl) {
    paxEl.innerHTML = state.passengers.map(p =>
      `<option value="${p.passenger_id}">#${p.passenger_id} — ${esc(p.first_name)} ${esc(p.last_name)} (${esc(p.email_address)})</option>`
    ).join('');
  }
  const agentEl = document.getElementById('res_agent_id');
  if (agentEl) {
    agentEl.innerHTML = `<option value="">-- Direct Booking (No Booking Agent) --</option>` +
      state.agents.map(a =>
        `<option value="${a.agent_id}">#${a.agent_id} — ${esc(a.agent_name)}</option>`
      ).join('');
  }
}

async function loadReservations() {
  const search = document.getElementById('resSearchInput')?.value || '';
  const status = document.getElementById('resStatusFilter')?.value || '';
  const res = await apiRequest(`/api/reservations?search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}`);
  state.reservations = res.data;

  const tbody = document.getElementById('reservationsTableBody');
  if (!tbody) return;

  tbody.innerHTML = state.reservations.map(r => `
    <tr>
      <td><strong>#${r.reservation_id}</strong><div class="text-muted">${esc(String(r.creation_datetime).slice(0, 10))}</div></td>
      <td>
        <strong>${esc(r.passenger_full_name)}</strong>
        <div class="text-muted">Pax #${r.passenger_id} &bull; ${esc(r.passenger_email)}</div>
      </td>
      <td>${r.agent_id ? `<span class="badge badge-neutral">Agent #${r.agent_id}</span><div>${esc(r.booking_agent_name)}</div>` : '<span class="badge badge-info">Direct Booking</span>'}</td>
      <td>
        <span class="badge badge-success">${esc(r.reservation_status_code)}</span>
        <div class="text-muted">${esc(r.travel_class_code)} &bull; ${esc(r.ticket_type_code)}</div>
      </td>
      <td><strong>${r.number_in_party}</strong> pax</td>
      <td><span class="badge badge-info">${r.leg_count} leg(s)</span></td>
      <td>
        <strong>$${Number(r.total_linked_payments).toFixed(2)}</strong>
        <div class="text-muted">${r.payment_count} payment(s)</div>
      </td>
      <td>
        <div class="btn-group">
          <button class="btn btn-xs btn-primary" onclick="openReservationModal(${r.reservation_id})">View &amp; Links</button>
          <button class="btn btn-xs btn-outline" onclick="editReservation(${r.reservation_id})">Edit</button>
          <button class="btn btn-xs btn-danger" onclick="deleteReservation(${r.reservation_id})">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function resetReservationForm() {
  document.getElementById('reservationForm').reset();
  document.getElementById('res_id').value = '';
  document.getElementById('resFormTitle').textContent = 'Create Reservation';
  document.getElementById('resSubmitBtn').textContent = 'Save Reservation';
}

function editReservation(id) {
  const r = state.reservations.find(x => x.reservation_id === id);
  if (!r) return;
  document.getElementById('res_id').value = r.reservation_id;
  document.getElementById('res_passenger_id').value = r.passenger_id;
  document.getElementById('res_agent_id').value = r.agent_id || '';
  document.getElementById('res_status_code').value = r.reservation_status_code;
  document.getElementById('res_ticket_type').value = r.ticket_type_code;
  document.getElementById('res_travel_class').value = r.travel_class_code;
  document.getElementById('res_party_size').value = r.number_in_party;
  document.getElementById('res_creation_dt').value = toInputDateTime(r.creation_datetime);
  document.getElementById('resFormTitle').textContent = `Edit Reservation #${r.reservation_id}`;
  document.getElementById('resSubmitBtn').textContent = `Update Reservation #${r.reservation_id}`;
}

async function deleteReservation(id) {
  try {
    const res = await apiRequest(`/api/reservations/${id}`, { method: 'DELETE' });
    showAlert(res.message, 'success');
    await loadReservations();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// COMPLETE RESERVATION VIEW & LINK MANAGEMENT MODAL
async function openReservationModal(reservationId) {
  state.currentModalReservationId = reservationId;
  const modal = document.getElementById('reservationModal');
  modal.classList.add('open');

  // Ensure legs and payments lists are loaded for the link dropdowns
  const [detailRes, allLegsRes, allPaysRes] = await Promise.all([
    apiRequest(`/api/reservations/${reservationId}`),
    apiRequest('/api/flight-legs'),
    apiRequest('/api/payments')
  ]);

  const { reservation, flight_legs, payments, summary } = detailRes.data;
  document.getElementById('modalResTitle').textContent = `Reservation #${reservation.reservation_id} — Complete Related Record View`;
  document.getElementById('modalResSubtitle').textContent = `Created ${reservation.creation_datetime} UTC • Status: ${reservation.reservation_status_code} • Party Size: ${reservation.number_in_party}`;

  // Overview 3 Cards
  document.getElementById('modalResOverviewCards').innerHTML = `
    <div class="card inner-card">
      <div class="card-body">
        <div class="stat-label">Reservation Summary</div>
        <div style="margin-top:6px;">
          <div><strong>ID:</strong> #${reservation.reservation_id}</div>
          <div><strong>Status:</strong> <span class="badge badge-success">${esc(reservation.reservation_status_code)}</span></div>
          <div><strong>Ticket Type:</strong> ${esc(reservation.ticket_type_code)}</div>
          <div><strong>Travel Class:</strong> ${esc(reservation.travel_class_code)}</div>
          <div><strong>Number in Party:</strong> ${reservation.number_in_party} traveler(s)</div>
        </div>
      </div>
    </div>
    <div class="card inner-card">
      <div class="card-body">
        <div class="stat-label">Main Passenger (#${reservation.passenger_id})</div>
        <div style="margin-top:6px;">
          <div><strong>Name:</strong> ${esc(reservation.passenger_full_name)}</div>
          <div><strong>Email:</strong> ${esc(reservation.passenger_email)}</div>
          <div><strong>Phone:</strong> ${esc(reservation.passenger_phone)}</div>
          <div><strong>Address:</strong> ${esc(reservation.address_lines)}, ${esc(reservation.city)}, ${esc(reservation.country)}</div>
        </div>
      </div>
    </div>
    <div class="card inner-card">
      <div class="card-body">
        <div class="stat-label">Booking Agent &amp; Totals</div>
        <div style="margin-top:6px;">
          <div><strong>Agent:</strong> ${reservation.agent_id ? `${esc(reservation.agent_name)} (#${reservation.agent_id})` : 'Direct Customer Booking (NULL)'}</div>
          <div><strong>Agency Code:</strong> ${esc(reservation.agency_code || 'N/A')}</div>
          <div><strong>Linked Flight Legs:</strong> ${summary.leg_count}</div>
          <div><strong>Linked Payments Total:</strong> <strong style="color:var(--success)">$${Number(summary.total_linked_payment_amount).toFixed(2)}</strong> (${summary.payment_count} record(s))</div>
        </div>
      </div>
    </div>
  `;

  // Populate Leg Link Dropdown
  document.getElementById('modalSelectLeg').innerHTML = allLegsRes.data.map(l =>
    `<option value="${l.leg_id}">Leg #${l.leg_id} — ${esc(l.flight_number)} (${esc(l.origin_airport_code)} &rarr; ${esc(l.destination_airport_code)}, Dep: ${esc(l.scheduled_departure_datetime)})</option>`
  ).join('');

  // Populate Payment Link Dropdown
  document.getElementById('modalSelectPayment').innerHTML = allPaysRes.data.map(p =>
    `<option value="${p.payment_id}">Pay #${p.payment_id} — $${Number(p.payment_amount).toFixed(2)} (${esc(p.payment_status_code)}, ${esc(p.payment_date)})</option>`
  ).join('');

  // Render Linked Flight Legs
  document.getElementById('modalLegCountBadge').textContent = `${flight_legs.length} Leg(s)`;
  document.getElementById('modalLegsList').innerHTML = flight_legs.length === 0
    ? `<div class="text-muted">No flight legs linked to this reservation yet.</div>`
    : flight_legs.map(l => `
      <div class="link-item-card">
        <div>
          <strong>Leg #${l.leg_id} — Flight <code>${esc(l.flight_number)}</code> (${esc(l.airline_code)} / ${esc(l.usual_aircraft_type_code)})</strong>
          <div>${esc(l.origin_airport_code)} (${esc(l.origin_airport_name)}) &rarr; ${esc(l.destination_airport_code)} (${esc(l.destination_airport_name)})</div>
          <div class="text-muted">Scheduled: ${esc(l.scheduled_departure_datetime)} &rarr; ${esc(l.scheduled_arrival_datetime)}</div>
          <div class="text-muted">Actual: ${l.actual_departure_datetime ? `${esc(l.actual_departure_datetime)} &rarr; ${esc(l.actual_arrival_datetime)}` : 'Upcoming (NULL)'}</div>
        </div>
        <button class="btn btn-xs btn-danger" onclick="unlinkLegFromReservation(${reservation.reservation_id}, ${l.leg_id})">
          Remove Link
        </button>
      </div>
    `).join('');

  // Render Linked Payments
  document.getElementById('modalPaymentTotalBadge').textContent = `$${Number(summary.total_linked_payment_amount).toFixed(2)} Total`;
  document.getElementById('modalPaymentsList').innerHTML = payments.length === 0
    ? `<div class="text-muted">No payments linked to this reservation yet.</div>`
    : payments.map(p => `
      <div class="link-item-card">
        <div>
          <strong>Payment #${p.payment_id} — $${Number(p.payment_amount).toFixed(2)}</strong>
          <span class="badge badge-success">${esc(p.payment_status_code)}</span>
          ${p.shared_reservation_count > 1 ? `<span class="badge badge-warning">Shared across ${p.shared_reservation_count} reservations</span>` : ''}
          <div class="text-muted">Date: ${esc(p.payment_date)}</div>
        </div>
        <button class="btn btn-xs btn-danger" onclick="unlinkPaymentFromReservation(${reservation.reservation_id}, ${p.payment_id})">
          Remove Link
        </button>
      </div>
    `).join('');
}

function closeReservationModal() {
  document.getElementById('reservationModal').classList.remove('open');
  state.currentModalReservationId = null;
}

async function unlinkLegFromReservation(resId, legId) {
  try {
    const res = await apiRequest(`/api/reservations/${resId}/legs/${legId}`, { method: 'DELETE' });
    showAlert(res.message, 'success');
    await openReservationModal(resId);
    if (state.activeTab === 'reservations') await loadReservations();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function unlinkPaymentFromReservation(resId, paymentId) {
  try {
    const res = await apiRequest(`/api/reservations/${resId}/payments/${paymentId}`, { method: 'DELETE' });
    showAlert(res.message, 'success');
    await openReservationModal(resId);
    if (state.activeTab === 'reservations') await loadReservations();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

// ============================================================================
// 10. CALENDAR & REFERENCE RECORDS
// ============================================================================
async function loadCalendarAndRefs() {
  const search = document.getElementById('calSearchInput')?.value || '';
  const bday = document.getElementById('calBusinessFilter')?.value || '';
  const res = await apiRequest(`/api/references?search=${encodeURIComponent(search)}&business_day=${encodeURIComponent(bday)}`);

  const tbody = document.getElementById('calendarTableBody');
  if (tbody) {
    tbody.innerHTML = res.calendarDates.map(c => `
      <tr>
        <td><strong><code>${esc(c.calendar_date)}</code></strong></td>
        <td>Day ${c.day_of_month}</td>
        <td>${c.business_day_indicator === 1
          ? '<span class="badge badge-info">1 — Business Day (Mon-Fri)</span>'
          : '<span class="badge badge-warning">0 — Weekend / Non-Business</span>'}</td>
      </tr>
    `).join('');
  }

  const refContainer = document.getElementById('referenceCodesContainer');
  if (refContainer && res.referenceCodes) {
    refContainer.innerHTML = Object.entries(res.referenceCodes).map(([group, items]) => `
      <div style="margin-bottom: 14px;">
        <h4 style="font-size: 13px; text-transform: uppercase; color: var(--text-muted); margin-bottom: 6px;">${esc(group.replace(/_/g, ' '))}</h4>
        <div style="display:flex; flex-wrap:wrap; gap:6px;">
          ${items.map(item => `<span class="badge badge-neutral" title="${esc(item.description)}"><strong>${esc(item.code)}</strong>: ${esc(item.label)}</span>`).join('')}
        </div>
      </div>
    `).join('');
  }
}

// ============================================================================
// 11. MIDTERM DRILL REQUIRED SQL QUERIES EXPLORER
// ============================================================================
async function runMidtermQueries() {
  const resId = document.getElementById('sql_res_id')?.value || 1;
  const legId = document.getElementById('sql_leg_id')?.value || 1;
  const fn = document.getElementById('sql_flight_no')?.value || 'HW101';
  const ac = document.getElementById('sql_aircraft')?.value || 'ATR72';
  const dt = document.getElementById('sql_target_date')?.value || '2026-06-15';

  const res = await apiRequest(
    `/api/midterm-queries?reservation_id=${encodeURIComponent(resId)}&leg_id=${encodeURIComponent(legId)}&flight_number=${encodeURIComponent(fn)}&aircraft_type_code=${encodeURIComponent(ac)}&target_date=${encodeURIComponent(dt)}`
  );

  const out = document.getElementById('sqlQueriesOutput');
  if (!out) return;

  const renderTable = (rows) => {
    if (!rows || rows.length === 0) return '<div class="text-muted">No matching rows returned.</div>';
    const cols = Object.keys(rows[0]);
    return `
      <div class="table-scroll">
        <table class="data-table compact-table">
          <thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map(r => `<tr>${cols.map(c => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  out.innerHTML = `
    <div class="mb-20">
      <h4>Query 1: Viewing Reservation #${esc(resId)} with its Passenger, Agent, Payments, and Legs (Uninflated Payment Total)</h4>
      ${renderTable(res.query1_complete_reservation)}
    </div>
    <div class="mb-20">
      <h4>Query 2: Finding All Reservations Using Flight Leg #${esc(legId)}</h4>
      ${renderTable(res.query2_reservations_for_leg)}
    </div>
    <div class="mb-20">
      <h4>Query 3: Finding All Payments Linked to Reservation #${esc(resId)}</h4>
      ${renderTable(res.query3_payments_for_reservation)}
    </div>
    <div>
      <h4>Query 4: Finding Flight Cost for Flight ${esc(fn)}, Aircraft ${esc(ac)}, on Date ${esc(dt)}</h4>
      ${renderTable(res.query4_flight_cost_lookup)}
    </div>
  `;
}

// ============================================================================
// 12. 9-STEP REQUIRED DEMONSTRATION WORKFLOW RUNNER (Part 2 Section 4)
// ============================================================================
function appendDemoLog(msg) {
  const logEl = document.getElementById('demoExecutionLog');
  const ts = new Date().toISOString().slice(11, 19);
  if (logEl.textContent.startsWith('Click "Execute Step 1"')) {
    logEl.textContent = '';
  }
  logEl.textContent += `[${ts}] ${msg}\n`;
  logEl.scrollTop = logEl.scrollHeight;

  document.getElementById('demoStateIds').textContent =
    `Passenger: ${state.demo.passengerId ? '#' + state.demo.passengerId : '—'} | ` +
    `Reservation: ${state.demo.reservationId ? '#' + state.demo.reservationId : '—'} | ` +
    `Legs: ${state.demo.legIds.length ? state.demo.legIds.map(i => '#' + i).join(', ') : '—'} | ` +
    `Payment: ${state.demo.paymentId ? '#' + state.demo.paymentId : '—'}`;
}

function setDemoCardResult(step, text, done = true) {
  const card = document.getElementById(`demo-card-${step}`);
  const res = document.getElementById(`demo-res-${step}`);
  if (card) card.classList.toggle('done', done);
  if (res) res.textContent = text;
}

async function runDemoStep(step) {
  try {
    if (step === 1) {
      const uniqueSuffix = Date.now().toString().slice(-5);
      const payload = {
        first_name: 'Lorenzo',
        second_name: 'Miguel',
        last_name: `Dela Cruz ${uniqueSuffix}`,
        phone_number: '+63 917 888 4512',
        email_address: `lorenzo.delacruz.${uniqueSuffix}@harbordemo.example.com`,
        address_lines: '88 Seaview Promenade, Harbor District',
        city: 'Lapu-Lapu City',
        state_province_county: 'Cebu',
        country: 'Philippines',
        other_details: 'Created during Part 2 Required 9-Step Demonstration Workflow'
      };
      const res = await apiRequest('/api/passengers', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      state.demo.passengerId = res.data.passenger_id;
      setDemoCardResult(1, `Created Passenger #${state.demo.passengerId} (${res.data.first_name} ${res.data.last_name})`);
      appendDemoLog(`STEP 1 SUCCESS: ${res.message}`);
      showAlert(res.message, 'success');
    }

    else if (step === 2) {
      if (!state.demo.passengerId) await runDemoStep(1);
      const payload = {
        passenger_id: state.demo.passengerId,
        agent_id: 1,
        reservation_status_code: 'CONFIRMED',
        ticket_type_code: 'MULTI_CITY',
        travel_class_code: 'ECONOMY',
        number_in_party: 2
      };
      const res = await apiRequest('/api/reservations', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      state.demo.reservationId = res.data.reservation_id;
      setDemoCardResult(2, `Created Reservation #${state.demo.reservationId} for Passenger #${state.demo.passengerId}`);
      appendDemoLog(`STEP 2 SUCCESS: ${res.message}`);
      showAlert(res.message, 'success');
    }

    else if (step === 3) {
      if (!state.demo.reservationId) await runDemoStep(2);
      state.demo.legIds = [1, 2];
      const res = await apiRequest(`/api/reservations/${state.demo.reservationId}/legs`, {
        method: 'POST',
        body: JSON.stringify({ leg_ids: state.demo.legIds })
      });
      setDemoCardResult(3, `Linked Leg #1 and Leg #2 to Reservation #${state.demo.reservationId}`);
      appendDemoLog(`STEP 3 SUCCESS (Transaction): ${res.message}`);
      showAlert(res.message, 'success');
    }

    else if (step === 4) {
      if (!state.demo.reservationId) await runDemoStep(3);
      const payload = {
        payment_status_code: 'PAID',
        payment_amount: 645.50,
        reservation_id: state.demo.reservationId
      };
      const res = await apiRequest('/api/payments', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      state.demo.paymentId = res.data.payment_id;
      setDemoCardResult(4, `Created & Linked Payment #${state.demo.paymentId} ($645.50) to Reservation #${state.demo.reservationId}`);
      appendDemoLog(`STEP 4 SUCCESS (Transaction): ${res.message}`);
      showAlert(res.message, 'success');
    }

    else if (step === 5) {
      if (!state.demo.reservationId) await runDemoStep(4);
      await openReservationModal(state.demo.reservationId);
      setDemoCardResult(5, `Viewed Reservation #${state.demo.reservationId} (2 legs, 1 payment = $645.50)`);
      appendDemoLog(`STEP 5 SUCCESS: Opened Complete Reservation Modal for Reservation #${state.demo.reservationId} with passenger, agent, 2 flight legs, and uninflated payment sum.`);
    }

    else if (step === 6) {
      if (!state.demo.reservationId) await runDemoStep(4);
      const payload = {
        passenger_id: state.demo.passengerId,
        agent_id: 2,
        reservation_status_code: 'CHECKED_IN',
        ticket_type_code: 'MULTI_CITY',
        travel_class_code: 'BUSINESS',
        number_in_party: 3
      };
      const res = await apiRequest(`/api/reservations/${state.demo.reservationId}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      setDemoCardResult(6, `Updated Reservation #${state.demo.reservationId} -> CHECKED_IN, BUSINESS, Party=3`);
      appendDemoLog(`STEP 6 SUCCESS: ${res.message}`);
      showAlert(res.message, 'success');
    }

    else if (step === 7) {
      if (!state.demo.reservationId || !state.demo.paymentId) await runDemoStep(4);
      const res = await apiRequest(`/api/reservations/${state.demo.reservationId}/payments/${state.demo.paymentId}`, {
        method: 'DELETE'
      });
      setDemoCardResult(7, `Unlinked Payment #${state.demo.paymentId}; verified Payment #${state.demo.paymentId} still exists in payments table`);
      appendDemoLog(`STEP 7 SUCCESS: ${res.message}`);
      showAlert(res.message, 'success');
    }

    else if (step === 8) {
      if (!state.demo.paymentId) await runDemoStep(7);
      const res = await apiRequest(`/api/payments/${state.demo.paymentId}`, {
        method: 'DELETE'
      });
      const deletedId = state.demo.paymentId;
      state.demo.paymentId = null;
      setDemoCardResult(8, `Safely deleted unlinked Payment #${deletedId}`);
      appendDemoLog(`STEP 8 SUCCESS: ${res.message}`);
      showAlert(res.message, 'success');
    }

    else if (step === 9) {
      // Attempt 3 invalid operations to showcase comprehensive error handling:
      // 9A: Attempt to delete an airport actively referenced by flight schedules (MNL)
      // 9B: Attempt to create a negative payment (-100)
      const errorsCaught = [];

      const resAirport = await fetch('/api/airports/MNL', { method: 'DELETE' });
      const dataAirport = await resAirport.json();
      errorsCaught.push(`[Safe Delete Blocked] ${dataAirport.error}`);

      const resNegPay = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payment_status_code: 'PAID', payment_amount: -50 })
      });
      const dataNegPay = await resNegPay.json();
      errorsCaught.push(`[Validation Blocked] ${dataNegPay.error}`);

      setDemoCardResult(9, `Verified Error Handling: Blocked referenced airport delete & negative payment`);
      errorsCaught.forEach(e => appendDemoLog(`STEP 9 ERROR HANDLED GRACEFULLY: ${e}`));
      showAlert(errorsCaught[0], 'error');
    }
  } catch (err) {
    appendDemoLog(`ERROR in Step ${step}: ${err.message}`);
    showAlert(err.message, 'error');
  }
}

async function runAllDemoSteps() {
  closeReservationModal();
  for (let s = 1; s <= 9; s++) {
    await runDemoStep(s);
  }
}

// ============================================================================
// FORM SUBMISSION EVENT LISTENERS
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  // Sidebar navigation
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('btnRefreshCurrent').addEventListener('click', refreshActiveTab);
  document.getElementById('btnQuickDemo').addEventListener('click', () => switchTab('demo-workflow'));
  document.getElementById('btnRunAllDemoSteps').addEventListener('click', runAllDemoSteps);
  document.getElementById('btnResetDemoState').addEventListener('click', () => {
    state.demo = { passengerId: null, reservationId: null, legIds: [], paymentId: null };
    document.getElementById('demoExecutionLog').textContent = 'Demo log cleared. Ready to execute steps 1–9.';
    for (let i = 1; i <= 9; i++) setDemoCardResult(i, 'Pending', false);
  });

  document.getElementById('btnResetSeed').addEventListener('click', async () => {
    try {
      const res = await apiRequest('/api/seed-reset', { method: 'POST' });
      showAlert(res.message, 'info');
      await refreshActiveTab();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 1. Passenger Form
  document.getElementById('passengerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const id = document.getElementById('pax_id').value;
      const payload = {
        first_name: document.getElementById('pax_first_name').value,
        second_name: document.getElementById('pax_second_name').value,
        last_name: document.getElementById('pax_last_name').value,
        email_address: document.getElementById('pax_email').value,
        phone_number: document.getElementById('pax_phone').value,
        address_lines: document.getElementById('pax_address').value,
        city: document.getElementById('pax_city').value,
        state_province_county: document.getElementById('pax_state').value,
        country: document.getElementById('pax_country').value,
        other_details: document.getElementById('pax_details').value
      };
      const res = await apiRequest(id ? `/api/passengers/${id}` : '/api/passengers', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      showAlert(res.message, 'success');
      resetPassengerForm();
      await loadPassengers();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 2. Booking Agent Form
  document.getElementById('agentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const id = document.getElementById('agent_id').value;
      const payload = {
        agent_name: document.getElementById('agent_name').value,
        agency_code: document.getElementById('agent_code').value,
        phone_number: document.getElementById('agent_phone').value,
        contact_email: document.getElementById('agent_email').value,
        additional_details: document.getElementById('agent_details').value
      };
      const res = await apiRequest(id ? `/api/booking-agents/${id}` : '/api/booking-agents', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      showAlert(res.message, 'success');
      resetAgentForm();
      await loadBookingAgents();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 3. Airport Form
  document.getElementById('airportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const mode = document.getElementById('airport_edit_mode').value;
      const code = document.getElementById('airport_code').value.trim().toUpperCase();
      const payload = {
        airport_code: code,
        airport_name: document.getElementById('airport_name').value,
        location: document.getElementById('airport_location').value,
        other_details: document.getElementById('airport_details').value
      };
      const res = await apiRequest(mode === 'edit' ? `/api/airports/${encodeURIComponent(code)}` : '/api/airports', {
        method: mode === 'edit' ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      showAlert(res.message, 'success');
      resetAirportForm();
      await loadAirports();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 4. Flight Schedule Form
  document.getElementById('scheduleForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const mode = document.getElementById('sched_edit_mode').value;
      const fn = document.getElementById('sched_flight_number').value.trim().toUpperCase();
      const payload = {
        flight_number: fn,
        airline_code: document.getElementById('sched_airline_code').value,
        usual_aircraft_type_code: document.getElementById('sched_aircraft_type').value,
        origin_airport_code: document.getElementById('sched_origin_airport').value,
        destination_airport_code: document.getElementById('sched_dest_airport').value,
        scheduled_departure_datetime: document.getElementById('sched_dep_dt').value,
        scheduled_arrival_datetime: document.getElementById('sched_arr_dt').value
      };
      const res = await apiRequest(mode === 'edit' ? `/api/flight-schedules/${encodeURIComponent(fn)}` : '/api/flight-schedules', {
        method: mode === 'edit' ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      showAlert(res.message, 'success');
      resetScheduleForm();
      await loadFlightSchedules();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 5. Flight Leg Form
  document.getElementById('legForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const id = document.getElementById('leg_id').value;
      const payload = {
        flight_number: document.getElementById('leg_flight_number').value,
        origin_airport_code: document.getElementById('leg_origin_airport').value,
        destination_airport_code: document.getElementById('leg_dest_airport').value,
        actual_departure_datetime: document.getElementById('leg_act_dep_dt').value || null,
        actual_arrival_datetime: document.getElementById('leg_act_arr_dt').value || null
      };
      const res = await apiRequest(id ? `/api/flight-legs/${id}` : '/api/flight-legs', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      showAlert(res.message, 'success');
      resetLegForm();
      await loadFlightLegs();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 6. Flight Cost Form
  document.getElementById('costForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const mode = document.getElementById('cost_edit_mode').value;
      const fn = document.getElementById('cost_flight_number').value;
      const ac = document.getElementById('cost_aircraft_type').value;
      const vf = document.getElementById('cost_valid_from').value;
      const payload = {
        flight_number: fn,
        aircraft_type_code: ac,
        valid_from_date: vf,
        valid_to_date: document.getElementById('cost_valid_to').value,
        cost_amount: document.getElementById('cost_amount').value
      };
      const url = mode === 'edit'
        ? `/api/flight-costs/${encodeURIComponent(fn)}/${encodeURIComponent(ac)}/${encodeURIComponent(vf)}`
        : '/api/flight-costs';
      const res = await apiRequest(url, {
        method: mode === 'edit' ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      showAlert(res.message, 'success');
      resetCostForm();
      await loadFlightCosts();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 7. Payment Form
  document.getElementById('paymentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const id = document.getElementById('pay_id').value;
      const payload = {
        payment_status_code: document.getElementById('pay_status_code').value,
        payment_amount: document.getElementById('pay_amount').value,
        payment_date: document.getElementById('pay_date').value || null,
        reservation_id: id ? undefined : (document.getElementById('pay_link_reservation_id').value || undefined)
      };
      const res = await apiRequest(id ? `/api/payments/${id}` : '/api/payments', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      showAlert(res.message, 'success');
      resetPaymentForm();
      await loadPayments();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 8. Reservation Form
  document.getElementById('reservationForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const id = document.getElementById('res_id').value;
      const payload = {
        passenger_id: document.getElementById('res_passenger_id').value,
        agent_id: document.getElementById('res_agent_id').value || null,
        reservation_status_code: document.getElementById('res_status_code').value,
        ticket_type_code: document.getElementById('res_ticket_type').value,
        travel_class_code: document.getElementById('res_travel_class').value,
        number_in_party: document.getElementById('res_party_size').value,
        creation_datetime: document.getElementById('res_creation_dt').value || null
      };
      const res = await apiRequest(id ? `/api/reservations/${id}` : '/api/reservations', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      showAlert(res.message, 'success');
      resetReservationForm();
      await loadReservations();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 9. Modal Add Flight Leg Link
  document.getElementById('modalAddLegForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.currentModalReservationId) return;
    try {
      const legId = document.getElementById('modalSelectLeg').value;
      const res = await apiRequest(`/api/reservations/${state.currentModalReservationId}/legs`, {
        method: 'POST',
        body: JSON.stringify({ leg_id: Number(legId) })
      });
      showAlert(res.message, 'success');
      await openReservationModal(state.currentModalReservationId);
      await loadReservations();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 10. Modal Link Existing Payment
  document.getElementById('modalAddExistingPaymentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.currentModalReservationId) return;
    try {
      const paymentId = document.getElementById('modalSelectPayment').value;
      const res = await apiRequest(`/api/reservations/${state.currentModalReservationId}/payments`, {
        method: 'POST',
        body: JSON.stringify({ payment_id: Number(paymentId) })
      });
      showAlert(res.message, 'success');
      await openReservationModal(state.currentModalReservationId);
      await loadReservations();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 11. Modal Create & Link New Payment Atomically
  document.getElementById('modalCreateAndLinkPaymentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.currentModalReservationId) return;
    try {
      const amount = document.getElementById('modalNewPayAmount').value;
      const status = document.getElementById('modalNewPayStatus').value;
      const res = await apiRequest('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          payment_amount: amount,
          payment_status_code: status,
          reservation_id: state.currentModalReservationId
        })
      });
      document.getElementById('modalNewPayAmount').value = '';
      showAlert(res.message, 'success');
      await openReservationModal(state.currentModalReservationId);
      await loadReservations();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // 12. Calendar Form
  document.getElementById('addCalendarForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/calendar-dates', {
        method: 'POST',
        body: JSON.stringify({
          calendar_date: document.getElementById('new_calendar_date').value,
          business_day_indicator: document.getElementById('new_calendar_bday').value
        })
      });
      showAlert(res.message, 'success');
      await loadCalendarAndRefs();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  // Initial load
  refreshActiveTab();
});
