const { Router } = require("express");
const { pool } = require("../db");
const { ApiError, sendError, handleError } = require("../errors");
const { isId, isQuantity } = require("../validate");

const router = Router();

// Goods receipt: the receipt, the PO status and the stock change together or not at all.
router.post("/", async (req, res) => {
  const { po_id, received_quantity } = req.body || {};

  if (!isId(po_id) || !isQuantity(received_quantity)) {
    return sendError(
      res,
      new ApiError(400, "INVALID_GOODS_RECEIPT_INPUT", "po_id and received_quantity must be positive integers.")
    );
  }

  let client;
  let brokenConnection;

  try {
    client = await pool.connect();
    await client.query("BEGIN");

    const po = await client.query(
      `SELECT po.po_id, po.status, pr.material_id, pr.quantity
       FROM purchase_order po
       JOIN purchase_requisition pr ON po.pr_id = pr.pr_id
       WHERE po.po_id = $1
       FOR UPDATE`,
      [po_id]
    );

    if (po.rowCount === 0) {
      throw new ApiError(404, "PURCHASE_ORDER_NOT_FOUND", "The purchase order does not exist.");
    }

    const purchaseOrder = po.rows[0];
    if (purchaseOrder.status === "COMPLETED") {
      throw new ApiError(
        409,
        "PURCHASE_ORDER_ALREADY_COMPLETED",
        "The purchase order has already been completed."
      );
    }

    if (purchaseOrder.status !== "OPEN") {
      throw new ApiError(
        409,
        "PURCHASE_ORDER_INVALID_STATUS",
        "The purchase order is not open for goods receipt."
      );
    }

    if (received_quantity !== Number(purchaseOrder.quantity)) {
      throw new ApiError(
        400,
        "GOODS_RECEIPT_QUANTITY_MISMATCH",
        "received_quantity must match the purchase order quantity."
      );
    }

    const existingReceipt = await client.query(
      "SELECT gr_id FROM goods_receipt WHERE po_id = $1",
      [po_id]
    );
    if (existingReceipt.rowCount > 0) {
      throw new ApiError(
        409,
        "GOODS_RECEIPT_ALREADY_EXISTS",
        "A goods receipt already exists for this purchase order."
      );
    }

    await client.query(
      `INSERT INTO goods_receipt 
      (po_id, received_quantity, received_at)
       VALUES ($1, $2, NOW())`,
      [po_id, received_quantity]
    );

    const poUpdate = await client.query(
      "UPDATE purchase_order SET status = 'COMPLETED' WHERE po_id = $1 AND status = 'OPEN'",
      [po_id]
    );
    if (poUpdate.rowCount !== 1) {
      throw new ApiError(
        409,
        "PURCHASE_ORDER_INVALID_STATUS",
        "The purchase order is not open for goods receipt."
      );
    }

    const stockUpdate = await client.query(
      "UPDATE material SET current_stock = current_stock + $1 WHERE material_id = $2",
      [received_quantity, purchaseOrder.material_id]
    );
    if (stockUpdate.rowCount !== 1) {
      throw new ApiError(404, "MATERIAL_NOT_FOUND", "The material does not exist.");
    }

    await client.query("COMMIT");

    res.json({ message: "Goods Received + Stock Updated." });
  } catch (err) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Rollback goods receipt failed:", rollbackError.message);
        brokenConnection = rollbackError;
      }
    }

    if (err.code === "23505") {
      return sendError(
        res,
        new ApiError(
          409,
          "GOODS_RECEIPT_ALREADY_EXISTS",
          "A goods receipt already exists for this purchase order."
        )
      );
    }

    handleError(res, err, "process goods receipt");
  } finally {
    if (client) {
      client.release(brokenConnection); // a broken connection is discarded
    }
  }

});

module.exports = router;
