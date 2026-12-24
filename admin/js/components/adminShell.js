// admin/js/components/adminShell.js
// Authenticated Admin Studio shell with strict role check, collapsible desktop sidebar,
// live badge counts (including Returns & Reviews), topbar actions slot, and clean logout teardown.

import {
  subscribeAuthState,
  verifyAdminRole,
  getUserProfile,
  logoutUser
} from "../../../shared/services/authService.js";
import { subscribeAdminBadges } from "../../../shared/services/adminBadgeService.js";
import {
  DEFAULT_STORE_SETTINGS,
  subscribeStoreSettings,
  applyBrandingToDocument
} from "../../../shared/services/settingsService.js";
import { esc, sanitizeUrl } from "../../../shared/utils/formatters.js";
import { confirmDialog, showToast } from "../../../shared/utils/dom.js";

const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      { key: "dashboard", label: "Dashboard", href: "./dashboard.html", icon: "bi-speedometer2" }
    ]
  },
  {
    label: "Catalogue",
    items: [
      { key: "products", label: "Products", href: "./products.html", icon: "bi-box-seam", badgeKey: "products" },
      { key: "inventory", label: "Inventory", href: "./inventory.html", icon: "bi-boxes" },
      { key: "categories", label: "Categories", href: "./categories.html", icon: "bi-grid" },
      { key: "brands", label: "Brands", href: "./brands.html", icon: "bi-award" }
    ]
  },
  {
    label: "Sales & CRM",
    items: [
      { key: "orders", label: "Orders", href: "./orders.html", icon: "bi-receipt", badgeKey: "pendingOrders", goldBadge: true },
      { key: "coupons", label: "Coupons", href: "./coupons.html", icon: "bi-ticket-perforated", badgeKey: "activeCoupons" },
      { key: "customers", label: "Customers", href: "./customers.html", icon: "bi-people", badgeKey: "customers" },
      { key: "returns", label: "Returns & Refunds", href: "./returns.html", icon: "bi-arrow-left-right", badgeKey: "pendingReturns", goldBadge: true },
      { key: "reviews", label: "Reviews", href: "./reviews.html", icon: "bi-star", badgeKey: "pendingReviews", goldBadge: true }
    ]
  },
  {
    label: "Storefront & Insights",
    items: [
      { key: "content", label: "Homepage / Content", href: "./content.html", icon: "bi-layout-text-window-reverse" },
      { key: "reports", label: "Reports", href: "./reports.html", icon: "bi-bar-chart-line" },
      { key: "notifications", label: "Notifications", href: "./notifications.html", icon: "bi-bell" },
      { key: "activity-logs", label: "Activity Logs", href: "./activity-logs.html", icon: "bi-clock-history" },
      { key: "settings", label: "Settings", href: "./settings.html", icon: "bi-gear" }
    ]
  }
];

export function initAdminShell({ pageKey = "", title = "Admin Studio", topbarActionsHtml = "", onAuthorized = null } = {}) {
  const unsubs = [];
  const cleanupRegistry = new Set();
  const state = {
    user: null,
    profile: null,
    storeSettings: { ...DEFAULT_STORE_SETTINGS },
    badges: { products: 0, pendingOrders: 0, activeCoupons: 0, customers: 0, pendingReturns: 0, pendingReviews: 0 }
  };

  // Loading gate
  document.body.className = "admin-body";
  document.body.innerHTML = `
    <div class="admin-auth-screen" id="admin-gate">
      <div class="spinner spinner-lg"></div>
      <h3 style="font-size:1.3rem;">Verifying Admin Session</h3>
      <p class="text-sm text-secondary">Checking administrator permissions…</p>
    </div>
  `;

  function buildShell() {
    const collapsed = localStorage.getItem("usfabi_admin_collapsed") === "1";
    document.body.innerHTML = `
      <div class="admin-shell ${collapsed ? "sidebar-collapsed" : ""}" id="admin-shell">
        <div class="admin-sidebar-backdrop" id="admin-sidebar-backdrop" hidden></div>
        <aside class="admin-sidebar" id="admin-sidebar" aria-label="Admin navigation">
          <div class="admin-sidebar-brand">
            <a href="./dashboard.html" class="admin-brand-link" id="admin-brand-wrap"></a>
            <button type="button" class="sidebar-collapse-btn" id="sidebar-collapse-btn" title="Toggle compact sidebar" aria-label="Toggle compact sidebar">
              <i class="bi ${collapsed ? "bi-chevron-right" : "bi-chevron-left"}"></i>
            </button>
          </div>
          <nav class="admin-nav-scroll" id="admin-nav"></nav>
          <div class="admin-sidebar-footer">
            <div class="admin-user-chip" id="admin-user-chip"></div>
            <button type="button" class="btn-sidebar-logout" id="admin-logout-btn">
              <i class="bi bi-box-arrow-right"></i>
              <span class="logout-label">Sign Out</span>
            </button>
          </div>
        </aside>

        <div class="admin-main">
          <header class="admin-topbar">
            <div class="admin-topbar-left">
              <button type="button" class="btn btn-outline btn-icon admin-mobile-toggle" id="admin-mobile-open" aria-label="Open menu">
                <i class="bi bi-list" style="font-size:1.2rem;"></i>
              </button>
              <h1 class="admin-topbar-title">${esc(title)}</h1>
            </div>
            <div class="admin-topbar-actions">
              <div id="topbar-actions-slot" style="display:flex;align-items:center;gap:0.5rem;">${topbarActionsHtml}</div>
              <a href="../store/index.html" target="_blank" rel="noopener" class="btn btn-outline btn-sm">
                <i class="bi bi-box-arrow-up-right"></i> View Store
              </a>
            </div>
          </header>
          <main class="admin-content" id="admin-content"></main>
        </div>
      </div>
    `;

    const shell = document.getElementById("admin-shell");
    const sidebar = document.getElementById("admin-sidebar");
    const backdrop = document.getElementById("admin-sidebar-backdrop");

    document.getElementById("sidebar-collapse-btn").addEventListener("click", () => {
      const next = !shell.classList.contains("sidebar-collapsed");
      shell.classList.toggle("sidebar-collapsed", next);
      localStorage.setItem("usfabi_admin_collapsed", next ? "1" : "0");
      document.querySelector("#sidebar-collapse-btn i").className = next ? "bi bi-chevron-right" : "bi bi-chevron-left";
    });
    document.getElementById("admin-mobile-open").addEventListener("click", () => {
      sidebar.classList.add("mobile-open");
      backdrop.hidden = false;
    });
    backdrop.addEventListener("click", () => {
      sidebar.classList.remove("mobile-open");
      backdrop.hidden = true;
    });
    document.getElementById("admin-logout-btn").addEventListener("click", async () => {
      const ok = await confirmDialog({
        title: "Sign Out",
        message: "Are you sure you want to sign out of Admin Studio?",
        confirmText: "Sign Out",
        variant: "crimson"
      });
      if (!ok) return;
      // Stop all Firestore listeners BEFORE signing out to avoid permission-denied errors
      unsubs.forEach((u) => { try { u(); } catch { /* noop */ } });
      cleanupRegistry.forEach((u) => { try { u(); } catch { /* noop */ } });
      await logoutUser();
      window.location.replace("./login.html");
    });

    renderBrand();
    renderNav();
    renderUser();
  }

  function renderBrand() {
    const wrap = document.getElementById("admin-brand-wrap");
    if (!wrap) return;
    const s = state.storeSettings;
    const name = s.storeName || "US.FABI";
    const logo = sanitizeUrl(s.logoUrl || "");
    wrap.innerHTML = `
      ${logo
        ? `<img src="${esc(logo)}" alt="${esc(name)}" class="admin-brand-logo" />`
        : `<span class="admin-brand-monogram">${esc(name.charAt(0).toUpperCase() || "U")}</span>`}
      <div class="admin-brand-text">
        <div class="admin-brand-name">${esc(name)}</div>
        <div class="admin-brand-sub">Admin Studio</div>
      </div>
    `;
    applyBrandingToDocument(s, `${title} · Admin`);
  }

  function renderNav() {
    const nav = document.getElementById("admin-nav");
    if (!nav) return;
    nav.innerHTML = NAV_GROUPS.map((grp) => `
      <div class="admin-nav-group">${esc(grp.label)}</div>
      ${grp.items.map((item) => {
        const count = item.badgeKey ? Number(state.badges[item.badgeKey]) || 0 : 0;
        const showBadge = item.badgeKey && (item.goldBadge ? count > 0 : count >= 0);
        return `
          <a href="${item.href}" class="admin-nav-link ${pageKey === item.key ? "active" : ""}" title="${esc(item.label)}">
            <span class="admin-nav-left">
              <i class="bi ${item.icon}"></i>
              <span class="admin-nav-label">${esc(item.label)}</span>
            </span>
            ${showBadge ? `<span class="admin-nav-badge ${item.goldBadge ? "gold" : ""}">${count}</span>` : ""}
          </a>
        `;
      }).join("")}
    `).join("");
  }

  function renderUser() {
    const chip = document.getElementById("admin-user-chip");
    if (!chip || !state.user) return;
    const name = state.profile?.name || state.user.displayName || "Administrator";
    chip.innerHTML = `
      <div class="admin-user-avatar">${esc(name.charAt(0).toUpperCase() || "A")}</div>
      <div class="admin-user-meta">
        <div class="admin-user-name">${esc(name)}</div>
        <div class="admin-user-email">${esc(state.user.email || "")}</div>
      </div>
    `;
  }

  const settingsListeners = new Set();
  const authUnsub = subscribeAuthState(async (user) => {
    authUnsub();
    if (!user) {
      const current = window.location.pathname.split("/").pop() + window.location.search;
      window.location.replace(`./login.html?redirect=${encodeURIComponent(current)}`);
      return;
    }
    try {
      const isAdmin = await verifyAdminRole(user.uid);
      if (!isAdmin) {
        sessionStorage.setItem("admin_auth_notice", "Access denied. Only administrator accounts can enter Admin Studio.");
        await logoutUser();
        window.location.replace("./login.html?error=unauthorized");
        return;
      }
      state.user = user;
      state.profile = await getUserProfile(user.uid);
      buildShell();

      unsubs.push(subscribeStoreSettings((s) => {
        state.storeSettings = s;
        renderBrand();
        settingsListeners.forEach((cb) => cb(s));
      }));
      unsubs.push(subscribeAdminBadges((b) => {
        state.badges = b;
        renderNav();
      }));

      const contentEl = document.getElementById("admin-content");
      if (typeof onAuthorized === "function") {
        onAuthorized({
          contentEl,
          state,
          registerCleanup: (fn) => { if (typeof fn === "function") cleanupRegistry.add(fn); },
          onSettingsChange: (cb) => { settingsListeners.add(cb); return () => settingsListeners.delete(cb); },
          setTopbarActions: (html) => {
            const slot = document.getElementById("topbar-actions-slot");
            if (slot) slot.innerHTML = html;
          },
          showToast
        });
      }
    } catch (err) {
      console.error("Admin auth check failed:", err);
      window.location.replace("./login.html");
    }
  });
}
