import pg from "pg";

const {Pool, Client} = pg;

const connectionString = process.env.DATABASE_URL;
const host = process.env.DB_HOST || process.env.DB_URL;
const isLocalHost = host === "localhost" || host === "127.0.0.1";

if (!connectionString && (!host || !process.env.DB_USER || !process.env.DB_NAME)) {
  throw new Error(
    "PostgreSQL config is incomplete. Set DATABASE_URL or DB_HOST/DB_URL, DB_USER, DB_PASS, DB_PORT, and DB_NAME."
  );
}

const connectionConfig = connectionString
  ? {
      connectionString,
      connectionTimeoutMillis: 5000,
      ssl: connectionString.includes("localhost")
        ? false
        : {rejectUnauthorized: false},
    }
  : {
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      host,
      port: process.env.DB_PORT, // Changed from PORT which might conflict with Next.js
      database: process.env.DB_NAME,
      connectionTimeoutMillis: 5000,
      ssl: isLocalHost ? false : {rejectUnauthorized: false},
    };

// Cloudflare Workers forbid reusing a socket opened by one request in another,
// so a module-level pool breaks there. Open one connection per query instead.
const onCloudflareWorkers = globalThis.navigator?.userAgent === "Cloudflare-Workers";

// Workers can't open TLS straight to Supabase: its certificates come from
// Supabase's own CA, and Workers sockets only trust public CAs with no opt-out.
// The HYPERDRIVE binding (wrangler.jsonc) handles TLS to Supabase and pools
// connections, so each per-query connect is cheap. See docs/cloudflare.md.
async function workersConnectionConfig() {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const hyperdrive = getCloudflareContext().env.HYPERDRIVE;
  return hyperdrive
    ? {connectionString: hyperdrive.connectionString, connectionTimeoutMillis: 5000}
    : connectionConfig;
}

function createPerQueryClient() {
  return {
    async query(sql, params) {
      const client = new Client(await workersConnectionConfig());
      await client.connect();
      try {
        return await client.query(sql, params);
      } finally {
        client.end().catch(() => {});
      }
    },
    on() {},
    async end() {},
  };
}

function createPool() {
  const pool = new Pool({
    ...connectionConfig,
    max: process.env.NODE_ENV === "production" ? 10 : 20,
    idleTimeoutMillis: 30000,
  });

  if (process.env.NODE_ENV !== "production") {
    pool.on("connect", () => {
      console.log("🔍 DB TRACE: New client connected to Local/Supabase");
    });

    pool.on("acquire", () => {
      console.log(
        "🔍 DB TRACE: Client acquired from pool (Active: " +
          pool.totalCount +
          ", Idle: " +
          pool.idleCount +
          ", Waiting: " +
          pool.waitingCount +
          ")"
      );
    });

    pool.on("remove", () => {
      console.log("🔍 DB TRACE: Client removed from pool");
    });
  }

  // Add error handling
  pool.on("error", (err) => {
    console.error("Unexpected error on idle client", err);
  });

  return pool;
}

const pool = onCloudflareWorkers ? createPerQueryClient() : createPool();

// Export the pool directly
export default pool;
