const jwt = require("jsonwebtoken");
const { createClient } = require("redis");
const config = require("./config");

const redisClient = createClient({ url: config.redisUrl });
let redisConnecting;

redisClient.on("error", (error) => {
  console.error("Redis client error:", error.message);
});

async function getRedisClient() {
  if (redisClient.isReady) {
    return redisClient;
  }

  if (!redisConnecting) {
    redisConnecting = redisClient.connect().finally(() => {
      redisConnecting = undefined;
    });
  }

  await redisConnecting;
  return redisClient;
}

async function closeRedis() {
  if (redisClient.isOpen) {
    await redisClient.quit();
  }
}

function unauthorized(res) {
  return res.status(401).json({ error: "UNAUTHORIZED", message: "Authentication is required." });
}

async function authenticate(req, res, next) {
  const match = (req.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return unauthorized(res);
  }

  const token = match[1];
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
  } catch (error) {
    return unauthorized(res);
  }

  if (!payload || typeof payload.username !== "string" || !payload.username) {
    return unauthorized(res);
  }

  try {
    const client = await getRedisClient();
    if ((await client.get(`session:${payload.username}`)) !== token) {
      return unauthorized(res);
    }
  } catch (error) {
    console.error("Authentication session check failed:", error.message);
    return res.status(503).json({
      error: "AUTH_SERVICE_UNAVAILABLE",
      message: "Authentication service is unavailable.",
    });
  }

  req.user = { username: payload.username };
  return next();
}

module.exports = { authenticate, redisClient, closeRedis };
