const { Router } = require("express");
const { pool } = require("../db");
const { ApiError, handleError } = require("../errors");
const { isId, isQuantity, isUnitPrice, isDepartment } = require("../validate");

const router = Router();
const invalid = (message) => new ApiError(400, "INVALID_PURCHASE_REQUISITION_INPUT", message);

router.post("/", async (req, res) => {
  const { material_id, quantity, unit_price, department } = req.body || {};

  try {
    if (!isId(material_id) || !isQuantity(quantity)) {
      throw invalid("material_id and quantity must be positive integers (quantity up to 1,000,000).");
    }
    if (!isUnitPrice(unit_price)) {
      throw invalid("unit_price must be a number from 0.01 to 99,999,999.99.");
    }
    if (!isDepartment(department)) {
      throw invalid("department must be text of 50 characters or fewer.");
    }

    const material = await pool.query("SELECT material_id FROM material WHERE material_id = $1", [material_id]);
    if (material.rowCount === 0) {
      throw new ApiError(404, "MATERIAL_NOT_FOUND", "The material does not exist.");
    }

    const created = await pool.query(
      `INSERT INTO purchase_requisition
       (material_id, quantity, unit_price, department, status, created_at)
       VALUES ($1, $2, $3, $4, 'CREATED', NOW())
       RETURNING pr_id`,
      [material_id, quantity, unit_price, department]
    );

    res.json({ message: "PR created.", pr_id: created.rows[0].pr_id });
  } catch (error) {
    handleError(res, error, "create purchase requisition");
  }
});

router.get("/", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM purchase_requisition ORDER BY pr_id");
    res.json(result.rows);
  } catch (error) {
    handleError(res, error, "list purchase requisitions");
  }
});

module.exports = router;
