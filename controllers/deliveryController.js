// Handles delivery charge rule and free-delivery settings requests.
const service = require("../services/deliveryService");
const Coupon = require("../models/Coupon");

// Parses a positive numeric ID from :id, returning 0 when invalid.
function readId(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

// Parses a number from input; returns NaN if blank or not finite.
function parseNumber(value) {
  if (value === "" || value === null || value === undefined) return NaN;
  const num = Number(value);
  return Number.isFinite(num) ? num : NaN;
}

// Turns common truthy values into 1 and others into 0.
function toActiveFlag(value, fallback = 1) {
  if (value === undefined) return fallback;
  return [true, 1, "1", "true", "on"].includes(value) ? 1 : 0;
}

// Validates a delivery charge rule payload. Returns { error } or { data }.
function validateRuleInput(body, existing = null) {
  const label =
    body.label !== undefined ? String(body.label).trim() : existing ? existing.label : "";
  if (!label) return { error: "Label is required." };
  if (label.length > 150) return { error: "Label must be 150 characters or fewer." };

  const minRaw =
    body.min_order_amount !== undefined
      ? body.min_order_amount
      : existing
        ? existing.min_order_amount
        : undefined;
  const minAmount = parseNumber(minRaw);
  if (Number.isNaN(minAmount)) return { error: "Minimum order amount is required." };
  if (minAmount < 0) return { error: "Minimum order amount cannot be negative." };

  const maxRaw =
    body.max_order_amount !== undefined
      ? body.max_order_amount
      : existing
        ? existing.max_order_amount
        : null;
  let maxAmount = null;
  if (maxRaw !== null && maxRaw !== undefined && String(maxRaw).trim() !== "") {
    maxAmount = parseNumber(maxRaw);
    if (Number.isNaN(maxAmount)) return { error: "Maximum order amount must be a valid number." };
    if (maxAmount < 0) return { error: "Maximum order amount cannot be negative." };
    if (minAmount >= maxAmount) {
      return { error: "Minimum order amount must be less than maximum order amount." };
    }
  }

  const chargeRaw =
    body.charge !== undefined ? body.charge : existing ? existing.charge : undefined;
  const charge = parseNumber(chargeRaw);
  if (Number.isNaN(charge)) return { error: "Delivery charge is required." };
  if (charge < 0) return { error: "Delivery charge cannot be negative." };

  return {
    data: {
      label,
      min_order_amount: Number(minAmount.toFixed(2)),
      max_order_amount: maxAmount === null ? null : Number(maxAmount.toFixed(2)),
      charge: Number(charge.toFixed(2)),
      is_active: toActiveFlag(body.is_active, existing ? existing.is_active : 1),
    },
  };
}

// Admin: GET all delivery charge rules.
async function listRules(req, res) {
  try {
    const rules = await service.getAllRules();
    res.json({ success: true, rules });
  } catch (error) {
    console.error("listRules error:", error.message);
    res.status(500).json({ error: "Failed to load delivery charge rules." });
  }
}

// Admin: POST create a new delivery charge rule.
async function createRule(req, res) {
  try {
    const { error, data } = validateRuleInput(req.body || {});
    if (error) return res.status(400).json({ error });

    const rule = await service.createRule(data);
    res.status(201).json({ success: true, rule });
  } catch (error) {
    console.error("createRule error:", error.message);
    res.status(500).json({ error: "Failed to create delivery charge rule." });
  }
}

// Admin: PUT update an existing delivery charge rule.
async function updateRule(req, res) {
  try {
    const id = readId(req);
    const existing = id ? await service.getRuleById(id) : null;
    if (!existing) return res.status(404).json({ error: "Delivery rule not found." });

    const { error, data } = validateRuleInput(req.body || {}, existing);
    if (error) return res.status(400).json({ error });

    const rule = await service.updateRule(id, data);
    res.json({ success: true, rule });
  } catch (error) {
    console.error("updateRule error:", error.message);
    res.status(500).json({ error: "Failed to update delivery charge rule." });
  }
}

// Admin: DELETE a delivery charge rule.
async function deleteRule(req, res) {
  try {
    const id = readId(req);
    const deleted = id ? await service.deleteRule(id) : false;
    if (!deleted) return res.status(404).json({ error: "Delivery rule not found." });

    res.json({ success: true, message: "Delivery rule deleted." });
  } catch (error) {
    console.error("deleteRule error:", error.message);
    res.status(500).json({ error: "Failed to delete delivery charge rule." });
  }
}

// Admin: GET free-delivery threshold setting.
async function getSettings(req, res) {
  try {
    const settings = await service.getSettings();
    res.json({ success: true, settings });
  } catch (error) {
    console.error("getSettings error:", error.message);
    res.status(500).json({ error: "Failed to load delivery settings." });
  }
}

// Admin: PUT update (or turn off) the free-delivery threshold.
async function updateSettings(req, res) {
  try {
    const raw = (req.body || {}).free_delivery_above;
    let freeDeliveryAbove = null;

    if (raw !== null && raw !== undefined && String(raw).trim() !== "") {
      const parsed = parseNumber(raw);
      if (Number.isNaN(parsed)) {
        return res.status(400).json({ error: "Free delivery limit must be a valid number." });
      }
      if (parsed < 0) {
        return res.status(400).json({ error: "Free delivery limit cannot be negative." });
      }
      freeDeliveryAbove = Number(parsed.toFixed(2));
    }

    const settings = await service.updateSettings(freeDeliveryAbove);
    res.json({ success: true, settings });
  } catch (error) {
    console.error("updateSettings error:", error.message);
    res.status(500).json({ error: "Failed to update delivery settings." });
  }
}

// Public: calculates server-side delivery charge from cart items (recomputing prices from DB).
async function calculateDeliveryQuote(req, res) {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const couponCode = req.body?.couponCode ? String(req.body.couponCode).trim() : "";
    const email = req.body?.email ? String(req.body.email).trim() : "";
    const phone = req.body?.phone ? String(req.body.phone).trim() : "";

    const quote = await service.calculateQuoteForItems(items);

    // If a valid free-shipping coupon is applied, delivery becomes FREE (₹0).
    if (couponCode && quote.subtotal > 0) {
      const couponCheck = await Coupon.validateForCart(couponCode, {
        subtotal: quote.subtotal,
        email,
        phone,
      });
      if (couponCheck.valid && couponCheck.coupon.freeShipping) {
        return res.json({
          success: true,
          ...quote,
          deliveryCharge: 0,
          isFreeDelivery: true,
          amountForFreeDelivery: 0,
          freeShippingByCoupon: true,
          matchedRuleLabel: `Coupon (${couponCheck.coupon.code})`,
          total: quote.subtotal,
        });
      }
    }

    res.json({ success: true, ...quote, freeShippingByCoupon: false });
  } catch (error) {
    console.error("calculateDeliveryQuote error:", error.message);
    res.status(500).json({ error: "Failed to calculate delivery charge." });
  }
}

module.exports = {
  listRules,
  createRule,
  updateRule,
  deleteRule,
  getSettings,
  updateSettings,
  calculateDeliveryQuote,
};
