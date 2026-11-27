# HarborWing Air — Part 2: Employee CRUD Web Application

This repository is the **standalone submission for Part 2 (Build the CRUD Application)** of the HarborWing Air project. It provides a web application built with **Node.js, Express, `mysql2` prepared statements, and Vanilla HTML/CSS/JS** that allows HarborWing employees to manage all database records and reservation relationships without writing SQL themselves.

---

## 1. Database Dependency (Connection to Part 1 Midterm Drill)

- **Connected Database:** `harborwing_db` from **Part 1 — Midterm Drill**: [https://github.com/risicutie/harborwing-part1-database](https://github.com/risicutie/harborwing-part1-database) (`main` branch, commit `d52bb12`, version `1.0.0`).
- **Included Midterm Drill SQL Files:** For convenience so another developer can clone and run this repository immediately, the exact Midterm Drill schema (`database/01_schema.sql`), required queries (`database/02_queries.sql`), and deterministic Faker seed generator (`database/seed.js` & `database/03_seed_data.sql`) are included in [`database/`](file:///c:/Users/rasci/OneDrive/Documents/MISSING%20ACTIVITIES/part2-harborwing-crud-app/database).
- **Schema Changes Documented:**
  - All 11 core tables, relationships, and business rules from Part 1 are preserved unchanged.
  - Added read-only helper view `vw_reservation_overview` in [`database/01_schema.sql`](file:///c:/Users/rasci/OneDrive/Documents/MISSING%20ACTIVITIES/part2-harborwing-crud-app/database/01_schema.sql) to display reservation summaries with accurate leg counts and uninflated payment sums.

---

## 2. Developer Setup & Startup Instructions

### Step 1: Install Dependencies
```bash
cd part2-harborwing-crud-app
npm install
```

### Step 2: Set Up the Database from Midterm Drill Output
Configure your MySQL credentials first (Step 3 below), then run:
```bash
npm run seed
```
*(Or execute `database/01_schema.sql` and `database/03_seed_data.sql` in MySQL Workbench.)*

### Step 3: Configure Database Credentials (Outside Source Code)
Copy `.env.example` to `.env` (which is ignored by `.gitignore` so secrets are never committed):
```bash
cp .env.example .env
```
Update `.env` with your local MySQL settings:
```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password_here
DB_NAME=harborwing_db
PORT=3000
```

### Step 4: Start the Application
```bash
npm start
```
Open your browser at: **`http://localhost:3000`**

---

## 3. Features Implemented

- **Full Create, Read, Update, and Delete (CRUD) + Search/Filtering for all 8 required entities:**
  1. **Passengers** (`/api/passengers`)
  2. **Booking Agents** (`/api/booking-agents`)
  3. **Reservations** (`/api/reservations`)
  4. **Payments** (`/api/payments`)
  5. **Airports** (`/api/airports`)
  6. **Flight Schedules** (`/api/flight-schedules`)
  7. **Flight Legs** (`/api/flight-legs`)
  8. **Flight Costs** (`/api/flight-costs` — supports composite primary key `(flight_number, aircraft_type_code, valid_from_date)`)
- **Reservation Relationship Link Management:**
  - Add and remove payment links (`POST /api/reservations/:id/payments` & `DELETE /api/reservations/:id/payments/:paymentId`).
  - Add and remove flight-leg links (`POST /api/reservations/:id/legs` & `DELETE /api/reservations/:id/legs/:legId`).
  - **Crucial Rule Enforced:** Removing a link deletes only the row in `reservation_payments` or `reservation_flight_legs` and **never deletes the payment or flight leg itself**.
  - Duplicate relationship links are prevented with clear `409 Conflict` messages.
- **Complete Reservation View (`GET /api/reservations/:id`):**
  - Displays the reservation, main passenger details, optional booking agent, all linked flight legs, and all linked payments without Cartesian sum inflation.
- **Calendar & Supporting Reference Viewer (`GET /api/references`):**
  - Displays `calendar_dates` (with business-day filters) and all reference codes.
- **Interactive 9-Step Demonstration Workflow Tab:**
  - Dedicated UI tab (`🎬 9-Step Demo Workflow`) that executes all 9 required demonstration steps from Section 4 of the project specification.

---

## 4. How Application Actions Become Database Queries (Code-to-Database Walkthrough)

When an employee performs an action in the UI, it flows through 4 layers:

1. **Frontend UI Event ([`public/app.js`](file:///c:/Users/rasci/OneDrive/Documents/MISSING%20ACTIVITIES/part2-harborwing-crud-app/public/app.js)):**
   For example, when creating and linking a payment in the reservation modal, `app.js` sends a `POST /api/payments` JSON request with `{ payment_status_code: 'PAID', payment_amount: 645.50, reservation_id: 61 }`.
2. **Input Validation ([`server.js`](file:///c:/Users/rasci/OneDrive/Documents/MISSING%20ACTIVITIES/part2-harborwing-crud-app/server.js)):**
   The Express handler validates that `payment_amount > 0`. If invalid (e.g., `-50`), it rejects the request with HTTP `400` and displays a clear error message in the UI.
3. **Transaction & Parameterized Prepared Statements ([`db.js`](file:///c:/Users/rasci/OneDrive/Documents/MISSING%20ACTIVITIES/part2-harborwing-crud-app/db.js) & [`server.js`](file:///c:/Users/rasci/OneDrive/Documents/MISSING%20ACTIVITIES/part2-harborwing-crud-app/server.js)):**
   - Acquires a connection from the pool (`const conn = await pool.getConnection()`) and runs `await conn.beginTransaction()`.
   - Executes parameterized SQL (`conn.execute('INSERT INTO payments ... VALUES (?, ?, ?)', [...])`) followed by (`conn.execute('INSERT INTO reservation_payments (reservation_id, payment_id) VALUES (?, ?)', [resId, paymentId])`).
   - Calls `await conn.commit()` if both succeed, or `await conn.rollback()` if any step fails.
4. **Foreign-Key Integrity & Safe Deletion Policy:**
   - Before deleting a parent record (e.g., `DELETE /api/airports/MNL`), `server.js` checks `flight_schedules` and `flight_legs` for active references. If referenced, deletion is safely prevented (`HTTP 409`) with a message listing the referencing flights and legs.

---

## 5. Known Limitations

1. **Shared payments do not store per-reservation allocation amounts** (per Midterm Drill design rules for `reservation_payments`).
2. **Party size (`number_in_party`) stores traveler count rather than individual companion profiles.**
3. **Flight number (`flight_number`) is treated as a unique schedule identifier** per the Midterm Drill simplifying assumption.
