const Coupon = require("../models/Coupon");

// POST /api/coupons/apply -> Customer validates and gets discount calculation
async function applyCoupon(req, res) {
  try {
    const { code, subtotal, email, phone } = req.body || {};
    if (!code) {
      return res.status(400).json({ error: "Please enter a coupon code." });
    }

    const result = await Coupon.validateForCart(code, {
      subtotal: Number(subtotal) || 0,
      email,
      phone,
    });

    if (!result.valid) {
      return res.status(400).json({ error: result.error });
    }

    const message =
      result.coupon.freeShipping && result.coupon.discountAmount === 0
        ? `Coupon "${result.coupon.code}" applied! Free delivery unlocked.`
        : result.coupon.freeShipping
          ? `Coupon "${result.coupon.code}" applied! You saved ₹${result.coupon.discountAmount} + Free delivery.`
          : `Coupon "${result.coupon.code}" applied successfully! You saved ₹${result.coupon.discountAmount}.`;

    return res.json({
      valid: true,
      coupon: result.coupon,
      message,
    });
  } catch (err) {
    console.error("applyCoupon error:", err);
    res.status(500).json({ error: "Failed to validate coupon." });
  }
}

// GET /api/coupons/active -> Public list of available active promo coupons for suggestions
async function getActiveCoupons(req, res) {
  try {
    const rawCoupons = await Coupon.findActive();
    const coupons = rawCoupons.map((c) => ({
      id: c.id,
      code: c.code,
      description: c.description || "",
      discountType: c.discount_type || "percentage",
      discountValue: Number(c.discount_value || 0),
      minOrderValue: Number(c.min_order_value || 0),
      maxDiscountAmount: c.max_discount ? Number(c.max_discount) : undefined,
      freeShipping: Boolean(c.free_shipping),
      expiresAt: c.expires_at,
    }));
    return res.json({ coupons });
  } catch (err) {
    console.error("getActiveCoupons error:", err);
    res.status(500).json({ error: "Failed to fetch coupons." });
  }
}

// GET /api/admin/coupons -> Admin list all coupons
async function adminGetCoupons(req, res) {
  try {
    const rawCoupons = await Coupon.findAll();
    const coupons = rawCoupons.map((c) => ({
      id: c.id,
      code: c.code,
      description: c.description || "",
      discountType: c.discount_type || "percentage",
      discountValue: Number(c.discount_value || 0),
      minOrderValue: Number(c.min_order_value || 0),
      maxDiscountAmount: c.max_discount ? Number(c.max_discount) : undefined,
      freeShipping: Boolean(c.free_shipping),
      usageLimit: c.usage_limit ? Number(c.usage_limit) : undefined,
      perUserLimit: Number(c.per_user_limit || 1),
      timesUsed: Number(c.used_count || 0),
      expiresAt: c.expires_at,
      isActive: Boolean(c.is_active),
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    }));
    return res.json({ coupons });
  } catch (err) {
    console.error("adminGetCoupons error:", err);
    res.status(500).json({ error: "Failed to fetch coupons." });
  }
}

// POST /api/admin/coupons -> Admin creates a coupon
async function adminCreateCoupon(req, res) {
  try {
    const { code, discountValue } = req.body || {};
    if (!code || !discountValue) {
      return res.status(400).json({ error: "Coupon code and discount value are required." });
    }

    const existing = await Coupon.findByCode(code);
    if (existing) {
      return res.status(400).json({ error: `Coupon code "${code.toUpperCase()}" already exists.` });
    }

    const id = await Coupon.create(req.body);
    const created = await Coupon.findByCode(code);
    return res.status(201).json({ coupon: created, message: "Coupon created successfully." });
  } catch (err) {
    console.error("adminCreateCoupon error:", err);
    res.status(500).json({ error: "Failed to create coupon." });
  }
}

// PUT/PATCH /api/admin/coupons/:id -> Admin updates coupon
async function adminUpdateCoupon(req, res) {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: "Coupon ID is required." });
    }
    const updated = await Coupon.update(id, req.body || {});
    return res.json({ message: "Coupon updated successfully.", coupon: updated });
  } catch (err) {
    console.error("adminUpdateCoupon error:", err);
    const status = err.statusCode || 500;
    res.status(status).json({ error: err.message || "Failed to update coupon." });
  }
}

// DELETE /api/admin/coupons/:id -> Admin deletes coupon
async function adminDeleteCoupon(req, res) {
  try {
    const { id } = req.params;
    await Coupon.delete(id);
    return res.json({ message: "Coupon deleted successfully." });
  } catch (err) {
    console.error("adminDeleteCoupon error:", err);
    res.status(500).json({ error: "Failed to delete coupon." });
  }
}

module.exports = {
  applyCoupon,
  getActiveCoupons,
  adminGetCoupons,
  adminCreateCoupon,
  adminUpdateCoupon,
  adminDeleteCoupon,
};

