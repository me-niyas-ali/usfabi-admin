// shared/bootstrap.js
// Loads shared ES modules once per HTML page and exposes window.AppCore for React JSX scripts.

import * as firebaseConfig from "./firebase-config.js";
import * as formatters from "./utils/formatters.js";
import * as validators from "./utils/validators.js";
import * as whatsapp from "./utils/whatsapp.js";
import * as settingsService from "./services/settingsService.js";
import * as activityLogService from "./services/activityLogService.js";
import * as authService from "./services/authService.js";
import * as adminBadgeService from "./services/adminBadgeService.js";

window.AppCore = {
  ...firebaseConfig,
  utils: {
    ...formatters,
    ...validators,
    ...whatsapp
  },
  services: {
    settings: settingsService,
    activityLogs: activityLogService,
    auth: authService,
    adminBadges: adminBadgeService
  }
};

window.dispatchEvent(new CustomEvent("appcore:ready", { detail: window.AppCore }));
