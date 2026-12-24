const { Router } = require("express");
const { pool } = require("../db");
const { handleError } = require("../errors");

const router = Router();

router.get("/", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM material ORDER BY material_id");
    res.json(result.rows);
  } catch (error) {
    handleError(res, error, "list inventory");
  }
});

module.exports = router;
