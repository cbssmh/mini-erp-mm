const { Router } = require("express");
const { pool } = require("../db");
const { ApiError, handleError } = require("../errors");
const { isId, isDate } = require("../validate");

const router = Router();
const invalid = (message) => new ApiError(400, "INVALID_PURCHASE_ORDER_INPUT", message);
const alreadyExists = () =>
  new ApiError(409, "PURCHASE_ORDER_ALREADY_EXISTS", "A purchase order already exists for this purchase requisition.");

router.post("/", async (req, res) => {
  const { pr_id, vendor_id, expected_date } = req.body || {};

  try {
    if (!isId(pr_id) || !isId(vendor_id)) {
      throw invalid("pr_id and vendor_id must be positive integers.");
    }
    // The date is optional: an empty value is stored as NULL.
    const date = expected_date === "" || expected_date === undefined ? null : expected_date;
    if (date !== null && !isDate(date)) {
      throw invalid("expected_date must be a real date written as YYYY-MM-DD.");
    }

    const pr = await pool.query("SELECT pr_id FROM purchase_requisition WHERE pr_id = $1", [pr_id]);
    if (pr.rowCount === 0) {
      throw new ApiError(404, "PURCHASE_REQUISITION_NOT_FOUND", "The purchase requisition does not exist.");
    }

    const vendor = await pool.query("SELECT vendor_id FROM vendor WHERE vendor_id = $1", [vendor_id]);
    if (vendor.rowCount === 0) {
      throw new ApiError(404, "VENDOR_NOT_FOUND", "The vendor does not exist.");
    }

    const existing = await pool.query("SELECT po_id FROM purchase_order WHERE pr_id = $1", [pr_id]);
    if (existing.rowCount > 0) {
      throw alreadyExists();
    }

    const created = await pool.query(
      `INSERT INTO purchase_order (pr_id, vendor_id, expected_date, status)
       VALUES ($1, $2, $3, 'OPEN')
       RETURNING po_id`,
      [pr_id, vendor_id, date]
    );

    res.json({ message: "PO created.", po_id: created.rows[0].po_id });
  } catch (error) {
    // 23505: another request inserted the same PR first.
    handleError(res, error.code === "23505" ? alreadyExists() : error, "create purchase order");
  }
});

module.exports = router;
