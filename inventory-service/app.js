const express = require("express");
const { pool } = require("./src/db");
const { authenticate, redisClient, closeRedis } = require("./src/auth");
const { ApiError, sendError, handleError } = require("./src/errors");

const app = express();

app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "inventory-service" });
});

app.use(authenticate);
app.use(express.json());

app.use("/pr", require("./src/routes/pr"));
app.use("/po", require("./src/routes/po"));
app.use("/gr", require("./src/routes/gr"));
app.use("/inventory", require("./src/routes/inventory"));

// Errors raised before a route runs, such as broken JSON. Never send stack traces.
app.use((error, req, res, next) => {
  if (error.status >= 400 && error.status < 500) {
    return sendError(res, new ApiError(error.status, "INVALID_REQUEST", "The request body could not be read."));
  }
  return handleError(res, error, "handle the request");
});

if (require.main === module) {
  const port = Number(process.env.PORT || 4000);
  app.listen(port, () => {
    console.log(`Inventory Service running on port ${port}`);
  });
}

module.exports = { app, pool, redisClient, closeRedis };
