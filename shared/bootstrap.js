// shared/bootstrap.js
// Optional single-entry module attaching window.AppCore for debugging or external scripts.

import * as firebaseConfig from "./firebase-config.js";
import * as formatters from "./utils/formatters.js";
import * as validators from "./utils/validators.js";
import * as whatsapp from "./utils/whatsapp.js";
import * as dom from "./utils/dom.js";
import * as settingsService from "./services/settingsService.js";
import * as activityLogService from "./services/activityLogService.js";
import * as authService from "./services/authService.js";
import * as adminBadgeService from "./services/adminBadgeService.js";
import * as dashboardService from "./services/dashboardService.js";
import * as productService from "./services/productService.js";
import * as inventoryService from "./services/inventoryService.js";
import * as categoryService from "./services/categoryService.js";
import * as brandService from "./services/brandService.js";
import * as orderService from "./services/orderService.js";
import * as couponService from "./services/couponService.js";
import * as customerService from "./services/customerService.js";
import * as storefrontService from "./services/storefrontService.js";
import * as returnService from "./services/returnService.js";
import * as reviewService from "./services/reviewService.js";
import * as notificationService from "./services/notificationService.js";

window.AppCore = {
  ...firebaseConfig,
  utils: { ...formatters, ...validators, ...whatsapp, ...dom },
  services: {
    settings: settingsService,
    activityLogs: activityLogService,
    auth: authService,
    adminBadges: adminBadgeService,
    dashboard: dashboardService,
    products: productService,
    inventory: inventoryService,
    categories: categoryService,
    brands: brandService,
    orders: orderService,
    coupons: couponService,
    customers: customerService,
    storefront: storefrontService,
    returns: returnService,
    reviews: reviewService,
    notifications: notificationService
  }
};

window.dispatchEvent(new CustomEvent("appcore:ready", { detail: window.AppCore }));
