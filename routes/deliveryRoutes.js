// Routes for Delivery Charges & Settings.
// Public router: /api/delivery
// Admin router: mounted in adminRoutes.js (already protected by requireLogin + requireAdmin)
const express = require("express");
const controller = require("../controllers/deliveryController");

const publicRouter = express.Router();
publicRouter.get("/calculate", controller.calculateDeliveryQuote);
publicRouter.post("/calculate", controller.calculateDeliveryQuote);

const adminChargesRouter = express.Router();
adminChargesRouter.get("/", controller.listRules);
adminChargesRouter.post("/", controller.createRule);
adminChargesRouter.put("/:id", controller.updateRule);
adminChargesRouter.delete("/:id", controller.deleteRule);

const adminSettingsRouter = express.Router();
adminSettingsRouter.get("/", controller.getSettings);
adminSettingsRouter.put("/", controller.updateSettings);

module.exports = {
  publicRouter,
  adminChargesRouter,
  adminSettingsRouter,
};
