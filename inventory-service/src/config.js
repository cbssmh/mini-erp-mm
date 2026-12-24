function requiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

module.exports = {
  db: {
    host: process.env.DB_HOST || "db",
    user: requiredEnv("DB_USER"),
    password: requiredEnv("DB_PASSWORD"),
    database: requiredEnv("DB_NAME"),
    port: Number(process.env.DB_PORT || 5432),
  },
  jwtSecret: requiredEnv("JWT_SECRET"),
  redisUrl: `redis://${process.env.REDIS_HOST || "redis"}:${Number(process.env.REDIS_PORT || 6379)}`,
};
