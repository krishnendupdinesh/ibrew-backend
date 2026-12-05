-- Delivery charges and free-delivery settings tables for TiDB (MySQL compatible).
-- Run with: npm run migrate:delivery

CREATE TABLE IF NOT EXISTS delivery_charges (
  id INT AUTO_INCREMENT PRIMARY KEY,
  label VARCHAR(150) NOT NULL,
  min_order_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  max_order_amount DECIMAL(12,2) NULL DEFAULT NULL,
  charge DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery_settings (
  id INT PRIMARY KEY,
  free_delivery_above DECIMAL(12,2) NULL DEFAULT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Ensure the single settings row (id = 1) exists (NULL disables free delivery limit)
INSERT IGNORE INTO delivery_settings (id, free_delivery_above) VALUES (1, NULL);
