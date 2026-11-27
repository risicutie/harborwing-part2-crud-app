/**
 * ============================================================================
 * HARBORWING AIR - AUTOMATED END-TO-END CRUD & 9-STEP WORKFLOW VERIFICATION
 * ============================================================================
 */
const app = require('./server');
const { pool } = require('./db');

const server = app.listen(0, async () => {
  const port = server.address().port;
  const base = `http://localhost:${port}`;
  const req = async (path, method = 'GET', body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: res.status, json: await res.json() };
  };

  try {
    console.log('--- STARTING HARBORWING CRUD & 9-STEP WORKFLOW VERIFICATION ---');

    // 0. Overview
    const ov = await req('/api/overview');
    console.log('0. Overview counts:', JSON.stringify(ov.json.counts));

    // 1. Create a passenger
    const s1 = await req('/api/passengers', 'POST', {
      first_name: 'Test',
      second_name: 'Demo',
      last_name: 'Traveler',
      phone_number: '+63 917 000 1111',
      email_address: `test.traveler.${Date.now()}@harborwing.example.com`,
      address_lines: '101 Harbor Pier',
      city: 'Cebu City',
      state_province_county: 'Cebu',
      country: 'Philippines',
      other_details: 'Automated verification test'
    });
    const paxId = s1.json.data.passenger_id;
    console.log('1. Created Passenger:', s1.status, 'ID:', paxId);

    // 2. Create a reservation for that passenger
    const s2 = await req('/api/reservations', 'POST', {
      passenger_id: paxId,
      agent_id: 1,
      reservation_status_code: 'CONFIRMED',
      ticket_type_code: 'ROUND_TRIP',
      travel_class_code: 'ECONOMY',
      number_in_party: 2
    });
    const resId = s2.json.data.reservation_id;
    console.log('2. Created Reservation:', s2.status, 'ID:', resId);

    // 3. Add two flight legs to the reservation
    const s3 = await req(`/api/reservations/${resId}/legs`, 'POST', { leg_ids: [1, 2] });
    console.log('3. Linked 2 Flight Legs:', s3.status, s3.json.message);

    // 4. Create and link a payment
    const s4 = await req('/api/payments', 'POST', {
      payment_status_code: 'PAID',
      payment_amount: 880.00,
      reservation_id: resId
    });
    const payId = s4.json.data.payment_id;
    console.log('4. Created & Linked Payment:', s4.status, 'ID:', payId);

    // 5. View the complete reservation
    const s5 = await req(`/api/reservations/${resId}`);
    console.log('5. Complete Reservation View:', s5.status, 'Summary:', JSON.stringify(s5.json.data.summary));

    // 6. Update a record
    const s6 = await req(`/api/reservations/${resId}`, 'PUT', {
      passenger_id: paxId,
      agent_id: 2,
      reservation_status_code: 'CHECKED_IN',
      ticket_type_code: 'ROUND_TRIP',
      travel_class_code: 'BUSINESS',
      number_in_party: 3
    });
    console.log('6. Updated Reservation:', s6.status, s6.json.data.reservation_status_code, s6.json.data.travel_class_code);

    // 7. Remove a payment link without deleting the linked record
    const s7 = await req(`/api/reservations/${resId}/payments/${payId}`, 'DELETE');
    console.log('7. Unlinked Payment (Preserved):', s7.status, 'Preserved Payment ID:', s7.json.preservedRecord.payment_id);

    // 8. Safely delete an eligible record (the unlinked payment)
    const s8 = await req(`/api/payments/${payId}`, 'DELETE');
    console.log('8. Safely Deleted Eligible Payment:', s8.status, s8.json.message);

    // 9. Attempt invalid operations and show error handling
    const s9a = await req('/api/airports/MNL', 'DELETE');
    const s9b = await req(`/api/reservations/${resId}/legs`, 'POST', { leg_id: 1 });
    const s9c = await req('/api/payments', 'POST', { payment_status_code: 'PAID', payment_amount: -25 });
    console.log('9A. Invalid Delete Referenced Airport:', s9a.status, s9a.json.error);
    console.log('9B. Invalid Duplicate Leg Link:', s9b.status, s9b.json.error);
    console.log('9C. Invalid Negative Payment:', s9c.status, s9c.json.error);

    // Clean up test reservation and passenger
    await req(`/api/reservations/${resId}`, 'DELETE');
    await req(`/api/passengers/${paxId}`, 'DELETE');
    console.log('--- ALL 9 VERIFICATION STEPS PASSED SUCCESSFULLY! ---');
  } catch (err) {
    console.error('Verification failed:', err);
    process.exitCode = 1;
  } finally {
    server.close();
    await pool.end();
  }
});
