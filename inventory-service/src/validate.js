const MAX_ID = 2147483647; // PostgreSQL INTEGER
const MAX_QUANTITY = 1000000;
const MAX_UNIT_PRICE = 99999999.99; // NUMERIC(10,2)

const isId = (value) => Number.isInteger(value) && value > 0 && value <= MAX_ID;
const isQuantity = (value) => Number.isInteger(value) && value > 0 && value <= MAX_QUANTITY;
const isUnitPrice = (value) => Number.isFinite(value) && value >= 0.01 && value <= MAX_UNIT_PRICE;
const isDepartment = (value) => value === undefined || value === null || (typeof value === "string" && value.length <= 50);

// A real calendar date written as YYYY-MM-DD.
function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) && !value.startsWith("0000");
}

module.exports = { isId, isQuantity, isUnitPrice, isDepartment, isDate };
