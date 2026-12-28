const { Pool } = require("pg");

let pool = null;
let ready = false;

function isDatabaseConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

function getPool() {
  if (!isDatabaseConfigured()) return null;
  if (!pool) {
    const sslEnabled = process.env.DATABASE_SSL === "true";
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: sslEnabled ? { rejectUnauthorized: false } : undefined,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    });
    pool.on("error", (error) => {
      ready = false;
      console.error("PostgreSQL pool error:", error.message);
    });
  }
  return pool;
}

async function initDatabase() {
  const db = getPool();
  if (!db) {
    console.warn("DATABASE_URL is not set. Pet game is disabled; /ping remains available.");
    ready = false;
    return false;
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS pet_players (
      discord_id VARCHAR(32) PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS pet_creatures (
      id BIGSERIAL PRIMARY KEY,
      owner_id VARCHAR(32) NOT NULL REFERENCES pet_players(discord_id) ON DELETE CASCADE,
      species_key VARCHAR(32) NOT NULL,
      nickname VARCHAR(60) NOT NULL,
      level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
      exp INTEGER NOT NULL DEFAULT 0 CHECK (exp >= 0),
      hp INTEGER NOT NULL,
      atk INTEGER NOT NULL,
      defense INTEGER NOT NULL,
      bond INTEGER NOT NULL DEFAULT 10 CHECK (bond BETWEEN 0 AND 100),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      last_trained_at TIMESTAMPTZ,
      last_fed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS pet_one_active_per_player
      ON pet_creatures(owner_id) WHERE is_active = TRUE;

    CREATE TABLE IF NOT EXISTS pet_battles (
      id BIGSERIAL PRIMARY KEY,
      owner_id VARCHAR(32) NOT NULL REFERENCES pet_players(discord_id) ON DELETE CASCADE,
      pet_id BIGINT NOT NULL REFERENCES pet_creatures(id) ON DELETE CASCADE,
      enemy_key VARCHAR(32) NOT NULL,
      enemy_name VARCHAR(60) NOT NULL,
      enemy_hp INTEGER NOT NULL,
      enemy_max_hp INTEGER NOT NULL,
      enemy_atk INTEGER NOT NULL,
      enemy_def INTEGER NOT NULL,
      pet_hp INTEGER NOT NULL,
      pet_max_hp INTEGER NOT NULL,
      turn INTEGER NOT NULL DEFAULT 1,
      status VARCHAR(16) NOT NULL DEFAULT 'active',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      finished_at TIMESTAMPTZ
    );

    CREATE UNIQUE INDEX IF NOT EXISTS pet_one_active_battle_per_player
      ON pet_battles(owner_id) WHERE status = 'active';

    CREATE INDEX IF NOT EXISTS pet_ranking_idx
      ON pet_creatures(level DESC, exp DESC) WHERE is_active = TRUE;
  `);

  await db.query("SELECT 1");
  ready = true;
  console.log("PostgreSQL connected; pet game schema is ready.");
  return true;
}

function isDatabaseReady() {
  return ready;
}

function query(text, params) {
  const db = getPool();
  if (!ready || !db) throw new Error("PET_DATABASE_UNAVAILABLE");
  return db.query(text, params);
}

async function transaction(callback) {
  const db = getPool();
  if (!ready || !db) throw new Error("PET_DATABASE_UNAVAILABLE");
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function closeDatabase() {
  if (pool) await pool.end();
  pool = null;
  ready = false;
}

module.exports = {
  initDatabase,
  isDatabaseConfigured,
  isDatabaseReady,
  query,
  transaction,
  closeDatabase
};
