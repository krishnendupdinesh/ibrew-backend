// All database queries and server-side delivery charge calculation using TiDB (mysql2/promise).
const { getTidbPool } = require("../config/tidb");
const { DEFAULT_DELIVERY_CHARGE } = require("../config/deliveryConfig");

// Formats a delivery_charges row into clean numbers for API responses.
function formatRule(row) {
  if (!row) return null;
  return {
    id: row.id,
    label: row.label,
    min_order_amount: Number(row.min_order_amount),
    max_order_amount: row.max_order_amount === null ? null : Number(row.max_order_amount),
    charge: Number(row.charge),
    is_active: Number(row.is_active),
    created_at: row.created_at,
  };
}

// Returns all delivery charge rules ordered by minimum amount ascending.
async function getAllRules() {
  const [rows] = await getTidbPool().query(
    "SELECT * FROM delivery_charges ORDER BY min_order_amount ASC, id ASC"
  );
  return rows.map(formatRule);
}

// Returns one delivery charge rule by id, or null if not found.
async function getRuleById(id) {
  const [rows] = await getTidbPool().query(
    "SELECT * FROM delivery_charges WHERE id = ? LIMIT 1",
    [id]
  );
  return formatRule(rows[0]);
}

// Inserts a new delivery charge rule and returns the saved row.
async function createRule(data) {
  const [result] = await getTidbPool().query(
    `INSERT INTO delivery_charges (label, min_order_amount, max_order_amount, charge, is_active)
     VALUES (?, ?, ?, ?, ?)`,
    [data.label, data.min_order_amount, data.max_order_amount, data.charge, data.is_active]
  );
  return getRuleById(result.insertId);
}

// Updates an existing delivery charge rule and returns the updated row.
async function updateRule(id, data) {
  await getTidbPool().query(
    `UPDATE delivery_charges
     SET label = ?, min_order_amount = ?, max_order_amount = ?, charge = ?, is_active = ?
     WHERE id = ?`,
    [data.label, data.min_order_amount, data.max_order_amount, data.charge, data.is_active, id]
  );
  return getRuleById(id);
}

// Deletes a delivery charge rule by id. Returns true if a row was deleted.
async function deleteRule(id) {
  const [result] = await getTidbPool().query(
    "DELETE FROM delivery_charges WHERE id = ?",
    [id]
  );
  return result.affectedRows > 0;
}

// Ensures the single settings row (id = 1) exists and returns it.
async function getSettings() {
  const pool = getTidbPool();
  await pool.query(
    "INSERT IGNORE INTO delivery_settings (id, free_delivery_above) VALUES (1, NULL)"
  );
  const [rows] = await pool.query(
    "SELECT id, free_delivery_above, updated_at FROM delivery_settings WHERE id = 1 LIMIT 1"
  );
  const row = rows[0] || { id: 1, free_delivery_above: null, updated_at: null };
  return {
    free_delivery_above:
      row.free_delivery_above === null || row.free_delivery_above === undefined
        ? null
        : Number(row.free_delivery_above),
    updated_at: row.updated_at || null,
  };
}

// Saves the free_delivery_above threshold (or null to turn it off).
async function updateSettings(freeDeliveryAbove) {
  const pool = getTidbPool();
  await pool.query(
    `INSERT INTO delivery_settings (id, free_delivery_above) VALUES (1, ?)
     ON DUPLICATE KEY UPDATE free_delivery_above = VALUES(free_delivery_above)`,
    [freeDeliveryAbove]
  );
  return getSettings();
}

// Finds the best matching active rule for the given order subtotal, or null if none match.
async function findMatchingRule(subtotal) {
  const [rows] = await getTidbPool().query(
    `SELECT * FROM delivery_charges
     WHERE is_active = 1
       AND min_order_amount <= ?
       AND (max_order_amount IS NULL OR ? <= max_order_amount)
     ORDER BY min_order_amount DESC, (max_order_amount IS NULL) ASC, max_order_amount ASC, id ASC
     LIMIT 1`,
    [subtotal, subtotal]
  );
  return formatRule(rows[0]);
}

// Recomputes the cart subtotal strictly on the server from the products and product_sizes tables.
async function calculateCartSubtotalFromDb(items) {
  if (!Array.isArray(items) || items.length === 0) return 0;

  const pool = getTidbPool();
  let subtotal = 0;

  for (const item of items) {
    const qty = Math.max(1, Math.floor(Number(item.quantity || 1)));
    const productKey = String(item.productId || item.id || "").trim();
    if (!productKey) continue;

    const isNum = /^\d+$/.test(productKey);
    const [pRows] = await pool.query(
      isNum
        ? "SELECT id FROM products WHERE id = ? OR slug = ? LIMIT 1"
        : "SELECT id FROM products WHERE slug = ? LIMIT 1",
      isNum ? [Number(productKey), productKey] : [productKey]
    );
    if (pRows.length === 0) continue;

    const [sizeRows] = await pool.query(
      "SELECT label, price FROM product_sizes WHERE product_id = ? ORDER BY sort_order ASC, id ASC",
      [pRows[0].id]
    );
    if (sizeRows.length === 0) continue;

    const sizeLabel = String(item.size || "").trim().toLowerCase();
    let sizeRow = null;
    if (sizeLabel) {
      sizeRow =
        sizeRows.find((s) => String(s.label || "").trim().toLowerCase() === sizeLabel) ||
        sizeRows.find(
          (s) =>
            String(s.label || "").trim().toLowerCase().replace(/\s+/g, "") ===
            sizeLabel.replace(/\s+/g, "")
        );
    }
    if (!sizeRow) sizeRow = sizeRows[0];

    subtotal += Number(sizeRow.price || 0) * qty;
  }

  return Number(subtotal.toFixed(2));
}

// Calculates delivery charge for a verified subtotal:
// 1. Empty cart (subtotal <= 0) => 0 charge.
// 2. Free delivery if free_delivery_above is set and subtotal >= limit.
// 3. Matching active rule from delivery_charges.
// 4. Fallback to DEFAULT_DELIVERY_CHARGE if no rule matches.
async function calculateDeliveryForSubtotal(rawSubtotal) {
  const subtotal = Math.max(0, Number(rawSubtotal || 0));
  const settings = await getSettings();
  const freeDeliveryAbove = settings.free_delivery_above;

  if (subtotal <= 0) {
    return {
      subtotal: 0,
      deliveryCharge: 0,
      isFreeDelivery: false,
      freeDeliveryAbove,
      amountForFreeDelivery: freeDeliveryAbove !== null ? freeDeliveryAbove : 0,
      matchedRuleLabel: null,
      usedDefault: false,
    };
  }

  if (freeDeliveryAbove !== null && subtotal >= freeDeliveryAbove) {
    return {
      subtotal,
      deliveryCharge: 0,
      isFreeDelivery: true,
      freeDeliveryAbove,
      amountForFreeDelivery: 0,
      matchedRuleLabel: "Free Delivery",
      usedDefault: false,
    };
  }

  const amountForFreeDelivery =
    freeDeliveryAbove !== null ? Number(Math.max(0, freeDeliveryAbove - subtotal).toFixed(2)) : 0;

  const matchedRule = await findMatchingRule(subtotal);
  if (matchedRule) {
    return {
      subtotal,
      deliveryCharge: matchedRule.charge,
      isFreeDelivery: matchedRule.charge === 0,
      freeDeliveryAbove,
      amountForFreeDelivery,
      matchedRuleLabel: matchedRule.label,
      usedDefault: false,
    };
  }

  return {
    subtotal,
    deliveryCharge: DEFAULT_DELIVERY_CHARGE,
    isFreeDelivery: DEFAULT_DELIVERY_CHARGE === 0,
    freeDeliveryAbove,
    amountForFreeDelivery,
    matchedRuleLabel: null,
    usedDefault: true,
  };
}

// Recomputes item prices from DB and returns the full delivery quote for cart/checkout display.
async function calculateQuoteForItems(items) {
  const subtotal = await calculateCartSubtotalFromDb(items);
  const delivery = await calculateDeliveryForSubtotal(subtotal);
  return {
    ...delivery,
    total: Number((delivery.subtotal + delivery.deliveryCharge).toFixed(2)),
  };
}

module.exports = {
  getAllRules,
  getRuleById,
  createRule,
  updateRule,
  deleteRule,
  getSettings,
  updateSettings,
  calculateCartSubtotalFromDb,
  calculateDeliveryForSubtotal,
  calculateQuoteForItems,
};
