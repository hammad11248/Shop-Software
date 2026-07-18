const { Pool, Client } = require('pg');
const path = require('path');
const runner = require('node-pg-migrate');

const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/opicc';
const systemConnectionString = process.env.DATABASE_URL_SYSTEM || 'postgres://postgres:postgres@localhost:5432/postgres';

const pool = new Pool({
  connectionString
});

async function ensureDatabaseExists() {
  const client = new Client({
    connectionString: systemConnectionString
  });
  
  try {
    await client.connect();
    // Query pg_database to check if opicc database exists
    const res = await client.query("SELECT 1 FROM pg_database WHERE datname = 'opicc'");
    if (res.rowCount === 0) {
      console.log("[DB] Database 'opicc' does not exist. Attempting to create...");
      await client.query("CREATE DATABASE opicc");
      console.log("[DB] Database 'opicc' successfully created.");
    } else {
      console.log("[DB] Database 'opicc' already exists.");
    }
  } catch (err) {
    console.error("[DB] Error checking/creating database:", err.message);
    console.error("[DB] Please verify that your configured Postgres user has CREATE DATABASE privileges or create the database manually.");
    throw err;
  } finally {
    try {
      await client.end();
    } catch (e) {
      // ignore
    }
  }
}

async function runMigrations() {
  console.log("[DB] Running database migrations...");
  try {
    await runner.default({
      databaseUrl: connectionString,
      dir: path.join(__dirname, 'migrations'),
      direction: 'up',
      migrationsTable: 'pgmigrations',
      verbose: true
    });
    console.log("[DB] Migrations completed successfully.");
  } catch (err) {
    console.error("[DB] Error running migrations:", err);
    throw err;
  }
}

async function initializeDatabase() {
  await ensureDatabaseExists();
  // Test connection to the actual database before migrations
  const testClient = new Client({ connectionString });
  await testClient.connect();
  await testClient.end();
  
  await runMigrations();
}

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  initializeDatabase
};
