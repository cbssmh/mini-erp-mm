const { Pool } = require("pg");
const config = require("./config");

const pool = new Pool({ ...config.db, connectionTimeoutMillis: 5000 });

// A lost database connection emits "error". Without a listener Node exits,
// so log it and let the pool open a new connection on the next request.
function logConnectionError(error) {
  console.error("PostgreSQL connection error:", error.message);
}

pool.on("error", logConnectionError);
pool.on("connect", (client) => client.on("error", logConnectionError));

module.exports = { pool };
