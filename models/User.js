// MySQL Model for `users` table using mysql2/promise
const { getPool } = require("../config/mysql");

function toIso(val) {
  if (!val) return new Date().toISOString();
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function attachUserJsonSerializer(obj) {
  if (!obj) return null;
  Object.defineProperty(obj, "toJSON", {
    enumerable: false,
    value: function () {
      return {
        id: String(this.id),
        name: this.name,
        email: this.email,
        phone: this.phone || "",
        role: this.role || "customer",
        mustResetPassword: Boolean(this.mustResetPassword),
        createdAt: this.createdAt,
        updatedAt: this.updatedAt,
      };
    },
  });
  return obj;
}

function formatUserRow(row) {
  if (!row) return null;
  const userObj = {
    id: String(row.id),
    _id: String(row.id),
    mongoId: row.mongo_id || null,
    name: row.name,
    email: row.email,
    phone: row.phone || "",
    password: row.password,
    role: row.role || "customer",
    mustResetPassword: Boolean(row.must_reset_password),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
  return attachUserJsonSerializer(userObj);
}

// Helper to support both `await User.findOne(...)` and `await User.findOne(...).lean()`
function withLeanSupport(promise) {
  promise.lean = () => promise;
  return promise;
}

const User = {
  findOne(filter = {}) {
    const promise = (async () => {
      const pool = getPool();
      if (filter.email) {
        const [rows] = await pool.execute(
          "SELECT * FROM `users` WHERE `email` = ? LIMIT 1",
          [String(filter.email).trim().toLowerCase()]
        );
        return rows.length > 0 ? formatUserRow(rows[0]) : null;
      }
      if (filter.id || filter._id) {
        return User.findById(filter.id || filter._id);
      }
      if (filter.role) {
        const [rows] = await pool.execute(
          "SELECT * FROM `users` WHERE `role` = ? LIMIT 1",
          [String(filter.role)]
        );
        return rows.length > 0 ? formatUserRow(rows[0]) : null;
      }
      return null;
    })();
    return withLeanSupport(promise);
  },

  async findById(id) {
    if (!id) return null;
    const raw = String(id).trim();
    const pool = getPool();
    const isNum = /^\d+$/.test(raw);
    const [rows] = await pool.execute(
      isNum
        ? "SELECT * FROM `users` WHERE `id` = ? OR `mongo_id` = ? LIMIT 1"
        : "SELECT * FROM `users` WHERE `mongo_id` = ? LIMIT 1",
      isNum ? [Number(raw), raw] : [raw]
    );
    return rows.length > 0 ? formatUserRow(rows[0]) : null;
  },

  async create(data) {
    const pool = getPool();
    const name = String(data.name || "").trim();
    const email = String(data.email || "").trim().toLowerCase();
    const phone = String(data.phone || "").trim();
    const password = String(data.password || "");
    const role = data.role === "admin" ? "admin" : "customer";
    const mustReset = data.mustResetPassword ? 1 : 0;
    const mongoId = data.mongoId ? String(data.mongoId) : null;

    const [result] = await pool.execute(
      `INSERT INTO \`users\` (\`mongo_id\`, \`name\`, \`email\`, \`phone\`, \`password\`, \`role\`, \`must_reset_password\`)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [mongoId, name, email, phone, password, role, mustReset]
    );

    return User.findById(result.insertId);
  },

  async findAllSorted() {
    const pool = getPool();
    const [rows] = await pool.execute(
      "SELECT * FROM `users` ORDER BY `created_at` DESC, `id` DESC"
    );
    return rows.map((r) => formatUserRow(r).toJSON());
  },

  async findOneAndUpdate(filter, update, options = {}) {
    const pool = getPool();
    const email = String(filter.email || "").trim().toLowerCase();
    if (!email) return null;

    const payload = update.$set ? update.$set : update;
    const existing = await User.findOne({ email });

    if (!existing) {
      if (!options.upsert) return null;
      return User.create({
        name: payload.name || "Admin",
        email,
        phone: payload.phone || "",
        password: payload.password || "",
        role: payload.role || "customer",
        mustResetPassword: Boolean(payload.mustResetPassword),
      });
    }

    const nextName = payload.name !== undefined ? String(payload.name).trim() : existing.name;
    const nextPhone = payload.phone !== undefined ? String(payload.phone).trim() : existing.phone;
    const nextPassword = payload.password !== undefined ? String(payload.password) : existing.password;
    const nextRole = payload.role !== undefined ? payload.role : existing.role;
    const nextMustReset =
      payload.mustResetPassword !== undefined
        ? payload.mustResetPassword
          ? 1
          : 0
        : existing.mustResetPassword
        ? 1
        : 0;

    await pool.execute(
      `UPDATE \`users\`
       SET \`name\` = ?, \`phone\` = ?, \`password\` = ?, \`role\` = ?, \`must_reset_password\` = ?
       WHERE \`id\` = ?`,
      [nextName, nextPhone, nextPassword, nextRole, nextMustReset, Number(existing.id)]
    );

    return User.findById(existing.id);
  },

  async findByIdAndUpdate(id, update) {
    const pool = getPool();
    const existing = await User.findById(id);
    if (!existing) return null;

    const payload = update.$set ? update.$set : update;
    const nextName = payload.name !== undefined ? String(payload.name).trim() : existing.name;
    const nextPhone = payload.phone !== undefined ? String(payload.phone).trim() : existing.phone;
    const nextPassword = payload.password !== undefined ? String(payload.password) : existing.password;
    const nextRole = payload.role !== undefined ? payload.role : existing.role;
    const nextMustReset =
      payload.mustResetPassword !== undefined
        ? payload.mustResetPassword
          ? 1
          : 0
        : existing.mustResetPassword
        ? 1
        : 0;

    await pool.execute(
      `UPDATE \`users\`
       SET \`name\` = ?, \`phone\` = ?, \`password\` = ?, \`role\` = ?, \`must_reset_password\` = ?
       WHERE \`id\` = ?`,
      [nextName, nextPhone, nextPassword, nextRole, nextMustReset, Number(id)]
    );

    return User.findById(id);
  },

  // Deletes a customer account and all data stored about them across all tables inside a transaction.
  async deleteWithAllData(id) {
    const raw = String(id || "").trim();
    if (!/^\d+$/.test(raw)) return null;
    const userId = Number(raw);

    const pool = getPool();
    const conn = await pool.getConnection();
    const affectedProductIds = [];

    try {
      await conn.beginTransaction();

      const [userRows] = await conn.execute(
        "SELECT id, name, email, phone, role FROM `users` WHERE `id` = ? LIMIT 1 FOR UPDATE",
        [userId]
      );
      if (userRows.length === 0) {
        await conn.rollback();
        return null;
      }

      const user = userRows[0];
      if (user.role === "admin") {
        await conn.rollback();
        const err = new Error("Admin accounts cannot be deleted.");
        err.statusCode = 400;
        throw err;
      }

      const cleanEmail = String(user.email || "").trim().toLowerCase();
      const cleanPhone = String(user.phone || "").trim();

      // 1. Delete saved addresses and auth/reset tokens
      const [addrRes] = await conn.execute("DELETE FROM `user_addresses` WHERE `user_id` = ?", [userId]);
      await conn.execute("DELETE FROM `refresh_tokens` WHERE `user_id` = ?", [userId]);
      await conn.execute("DELETE FROM `password_reset_tokens` WHERE `user_id` = ?", [userId]);

      // 2. Delete product reviews by this user and collect affected products to re-sync ratings
      const reviewConds = ["`user_id` = ?"];
      const reviewParams = [userId];
      if (cleanEmail) {
        reviewConds.push("(`customer_email` <> '' AND LOWER(`customer_email`) = ?)");
        reviewParams.push(cleanEmail);
      }
      const reviewWhere = reviewConds.join(" OR ");
      const [revProds] = await conn.execute(
        `SELECT DISTINCT \`product_id\` FROM \`product_reviews\` WHERE ${reviewWhere}`,
        reviewParams
      );
      for (const r of revProds) {
        if (r.product_id) affectedProductIds.push(r.product_id);
      }
      const [revRes] = await conn.execute(
        `DELETE FROM \`product_reviews\` WHERE ${reviewWhere}`,
        reviewParams
      );

      // 3. Delete bulk quotes (quote_items cascade via FK)
      const quoteConds = ["`user_id` = ?"];
      const quoteParams = [userId];
      if (cleanEmail) {
        quoteConds.push("(`contact_email` <> '' AND LOWER(`contact_email`) = ?)");
        quoteParams.push(cleanEmail);
      }
      if (cleanPhone) {
        quoteConds.push("(`contact_phone` <> '' AND `contact_phone` = ?)");
        quoteParams.push(cleanPhone);
      }
      const [quoteRes] = await conn.execute(
        `DELETE FROM \`quotes\` WHERE ${quoteConds.join(" OR ")}`,
        quoteParams
      );

      // 4. Delete orders, order notifications, and coupon usages (order_items cascade via FK)
      let deletedOrders = 0;
      const orderConds = [];
      const orderParams = [];
      if (cleanEmail) {
        orderConds.push("(`customer_email` <> '' AND LOWER(`customer_email`) = ?)");
        orderParams.push(cleanEmail);
      }
      if (cleanPhone) {
        orderConds.push("(`customer_phone` <> '' AND `customer_phone` = ?)");
        orderParams.push(cleanPhone);
      }
      if (orderConds.length > 0) {
        const orderWhere = orderConds.join(" OR ");
        const [orderRows] = await conn.execute(
          `SELECT \`order_id\` FROM \`orders\` WHERE ${orderWhere}`,
          orderParams
        );
        if (orderRows.length > 0) {
          const orderIds = orderRows.map((o) => o.order_id).filter(Boolean);
          if (orderIds.length > 0) {
            const placeholders = orderIds.map(() => "?").join(", ");
            await conn.execute(
              `DELETE FROM \`order_notifications\` WHERE \`order_id\` IN (${placeholders})`,
              orderIds
            );
            await conn.execute(
              `DELETE FROM \`coupon_usages\` WHERE \`order_id\` IN (${placeholders})`,
              orderIds
            );
          }
          const [ordRes] = await conn.execute(
            `DELETE FROM \`orders\` WHERE ${orderWhere}`,
            orderParams
          );
          deletedOrders = ordRes.affectedRows;
        }
      }

      // 5. Delete any remaining coupon usages tied to this user's email or phone
      const usageConds = [];
      const usageParams = [];
      if (cleanEmail) {
        usageConds.push("(`customer_email` <> '' AND LOWER(`customer_email`) = ?)");
        usageParams.push(cleanEmail);
      }
      if (cleanPhone) {
        usageConds.push("(`customer_phone` <> '' AND `customer_phone` = ?)");
        usageParams.push(cleanPhone);
      }
      if (usageConds.length > 0) {
        await conn.execute(
          `DELETE FROM \`coupon_usages\` WHERE ${usageConds.join(" OR ")}`,
          usageParams
        );
      }

      // 6. Delete the user row
      await conn.execute("DELETE FROM `users` WHERE `id` = ?", [userId]);

      await conn.commit();

      return {
        deletedUserId: String(userId),
        email: cleanEmail,
        phone: cleanPhone,
        deletedAddresses: addrRes.affectedRows,
        deletedReviews: revRes.affectedRows,
        deletedQuotes: quoteRes.affectedRows,
        deletedOrders,
        affectedProductIds,
      };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  },
};

module.exports = User;
