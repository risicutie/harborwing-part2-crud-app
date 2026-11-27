/**
 * ============================================================================
 * HARBORWING AIR - MYSQL CONNECTION POOL (application/db.js)
 * ============================================================================
 * Connects to MySQL using configurable environment settings from `.env`.
 * Uses mysql2/promise connection pooling with parameterized queries /
 * prepared statements to prevent SQL injection.
 */

const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'harborwing_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true // Return DATE and DATETIME as formatted strings (YYYY-MM-DD / YYYY-MM-DD HH:mm:ss)
};

const pool = mysql.createPool(dbConfig);

module.exports = {
  pool,
  dbConfig
};
