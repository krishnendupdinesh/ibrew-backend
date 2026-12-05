// Creates delivery_charges, delivery_settings, and orders.delivery_charge column. Safe to run repeatedly.
const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const { getTidbPool } = require("../config/tidb");

// Runs config/delivery.sql and ensures orders.delivery_charge column exists.
async function run() {
  const pool = getTidbPool();
  const sql = fs.readFileSync(path.join(__dirname, "..", "config", "delivery.sql"), "utf8");

  // Split statements cleanly so mysql2 runs each statement in order without needing multipleStatements.
  const statements = sql
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const stmt of statements) {
    await pool.query(stmt);
  }

  // Ensure orders.delivery_charge exists to store server-computed delivery charges per order.
  const [cols] = await pool.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'delivery_charge'`
  );
  if (cols.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN delivery_charge DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER shipping"
    );
    await pool.query("UPDATE orders SET delivery_charge = shipping WHERE delivery_charge = 0 AND shipping > 0");
    console.log("+ Added orders.delivery_charge column.");
  }

  console.log("delivery_charges and delivery_settings tables are ready.");
  await pool.end();
}

run().catch((error) => {
  console.error("Delivery migration failed:", error.message);
  process.exit(1);
});
