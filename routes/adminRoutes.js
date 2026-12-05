const couponController = require("../controllers/couponController");
const reviewController = require("../controllers/reviewController");
const bannerController = require("../controllers/bannerController");
const bulkProductController = require("../controllers/bulkProductController");

const express = require("express");
const { requireLogin, requireAdmin } = require("../middleware/auth");
const { getQuotes, updateQuoteStatus, getUsers, deleteUser } = require("../controllers/adminController");
const {
  getAdminProducts,
  createProduct,
  updateProduct,
  patchProduct,
  deleteProduct,
} = require("../controllers/productController");
const {
  getAdminOrders,
  updateOrder,
  deleteOrder,
} = require("../controllers/orderController");

const router = express.Router();

// Every route below needs: logged in AND admin
router.use(requireLogin, requireAdmin);

// Sales Analytics & Inventory
const {
  getAnalytics,
  getLowStockAlerts,
  restockItem,
  exportOrdersCSV,
} = require("../controllers/adminController");

router.get("/analytics", getAnalytics);
router.get("/inventory/low-stock", getLowStockAlerts);
router.post("/inventory/restock", restockItem);
router.get("/export/orders.csv", exportOrdersCSV);

router.get("/quotes", getQuotes);
router.patch("/quotes", updateQuoteStatus);
router.get("/users", getUsers);
router.delete("/users/:id", deleteUser);

// Product & Inventory management
router.get("/products", getAdminProducts);
router.post("/products", createProduct);
router.put("/products/:id", updateProduct);
router.patch("/products/:id", patchProduct);
router.delete("/products/:id", deleteProduct);

// Orders management
router.get("/orders", getAdminOrders);
router.patch("/orders/:id", updateOrder);
router.delete("/orders/:id", deleteOrder);

// Coupon management
router.get("/coupons", couponController.adminGetCoupons);
router.post("/coupons", couponController.adminCreateCoupon);
router.put("/coupons/:id", couponController.adminUpdateCoupon);
router.patch("/coupons/:id", couponController.adminUpdateCoupon);
router.delete("/coupons/:id", couponController.adminDeleteCoupon);

// Review management
router.get("/reviews", reviewController.adminGetReviews);
router.patch("/reviews/:id/approval", reviewController.adminUpdateReviewApproval);
router.delete("/reviews/:id", reviewController.adminDeleteReview);

// Banner management
router.get("/banners", bannerController.getAllBanners);
router.post("/banners", bannerController.createBanner);
router.put("/banners/:id", bannerController.updateBanner);
router.delete("/banners/:id", bannerController.deleteBanner);

const { adminChargesRouter, adminSettingsRouter } = require("./deliveryRoutes");

// Hero banner management (homepage slideshow)
router.use("/hero-banners", require("./heroBannerRoutes").adminRouter);

// Delivery charges & free-delivery settings management
router.use("/delivery-charges", adminChargesRouter);
router.use("/delivery-settings", adminSettingsRouter);

// Bulk quotation catalog management
router.get("/bulk-products", bulkProductController.getAdminBulkProducts);
router.post("/bulk-products", bulkProductController.createBulkProduct);
router.put("/bulk-products/:id", bulkProductController.updateBulkProduct);
router.delete("/bulk-products/:id", bulkProductController.deleteBulkProduct);

module.exports = router;
