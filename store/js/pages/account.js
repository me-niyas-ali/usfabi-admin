// store/js/pages/account.js
// Desktop 2-column Customer Account dashboard: Orders + 4-stage Tracker + Return/Exchange Modal
// (fixes exchangeSize reset/default & duplicate request guard), Profile, Address, Wishlist, Settings.

import { createStoreApp } from "../components/storeShell.js";
import { mountProductGrid } from "../components/productCard.js";
import { renderOrderTrackerHtml } from "../components/orderTracker.js";
import { subscribeCustomerOrders } from "../../../shared/services/orderService.js";
import { subscribeCustomerReturns, submitReturnRequest } from "../../../shared/services/returnService.js";
import { updateCustomerProfile, requestPasswordReset } from "../../../shared/services/authService.js";
import {
  esc,
  formatCurrency,
  formatDateTime,
  formatOrderStatusClass,
  getQueryParam,
  getSizeEntries,
  getFirstAvailableSize,
  INDIAN_STATES,
  sanitizeUrl
} from "../../../shared/utils/formatters.js";
import { isValidIndianPhone, isValidPinCode } from "../../../shared/utils/validators.js";
import { buildWhatsAppUrl } from "../../../shared/utils/whatsapp.js";
import { showToast, createModal, installBootErrorCatcher } from "../../../shared/utils/dom.js";

const root = document.getElementById("page-content");
installBootErrorCatcher(root);

const VALID_TABS = ["orders", "profile", "address", "wishlist", "settings"];
let activeTab = VALID_TABS.includes(getQueryParam("tab")) ? getQueryParam("tab") : "orders";
let orders = [];
let returns = [];
let ordersLoading = true;
let ordersError = "";
let subscribedUid = null;
let unsubOrders = null;
let unsubReturns = null;

const returnModal = createModal({ title: "Request Return or Exchange", size: "md" });

const app = createStoreApp({ pageTitle: "My Account" });
root.dataset.mounted = "true";

function setTab(tab) {
  activeTab = VALID_TABS.includes(tab) ? tab : "orders";
  const url = `${window.location.pathname}?tab=${encodeURIComponent(activeTab)}`;
  window.history.replaceState({}, "", url);
  render();
}

function ensureUserListeners(uid) {
  if (subscribedUid === uid) return;
  if (unsubOrders) { unsubOrders(); unsubOrders = null; }
  if (unsubReturns) { unsubReturns(); unsubReturns = null; }
  subscribedUid = uid;
  orders = [];
  returns = [];
  ordersError = "";
  if (!uid) { ordersLoading = false; return; }
  ordersLoading = true;
  unsubOrders = subscribeCustomerOrders(
    uid,
    (list) => { orders = list; ordersLoading = false; ordersError = ""; render(); },
    (err) => {
      ordersLoading = false;
      console.error("Account orders error:", err);
      ordersError = "Unable to load your orders right now. Please refresh in a moment or contact support.";
      render();
    }
  );
  unsubReturns = subscribeCustomerReturns(
    uid,
    (list) => { returns = list; render(); },
    (err) => console.warn("Returns listener error:", err)
  );
}

function openReturnModal(order) {
  const items = Array.isArray(order.items) ? order.items : [];
  if (items.length === 0) return;

  // Prevent duplicates: mark items already having an active/requested return
  const existingForOrder = returns.filter((r) => r.orderId === order.orderId && r.status !== "Rejected");
  const isItemRequested = (item) => existingForOrder.some(
    (r) => r.item?.productId === item.productId && r.item?.size === item.size
  );

  let selectedItemIdx = items.findIndex((i) => !isItemRequested(i));
  if (selectedItemIdx < 0) {
    showToast("A return or exchange request already exists for all items in this order.", "info");
    return;
  }
  let requestType = "Exchange";
  let selectedExchangePid = items[selectedItemIdx].productId;
  let selectedExchangeSize = "";
  const reasons = [
    "Size too small",
    "Size too large",
    "Colour slightly different",
    "Received defective item",
    "Wrong item received",
    "Changed mind"
  ];

  const getSiblingOptions = (item) => {
    const pMap = app.getActiveProductMap();
    const orig = pMap.get(item.productId);
    const code = String(orig?.styleCode || "").toUpperCase();
    if (!code) return orig ? [orig] : [];
    const sibs = app.state.activeProducts.filter((p) => String(p.styleCode || "").toUpperCase() === code);
    return sibs.length > 0 ? sibs : (orig ? [orig] : []);
  };

  const renderBody = () => {
    const item = items[selectedItemIdx];
    const sibs = getSiblingOptions(item);
    if (!sibs.some((s) => s.id === selectedExchangePid)) {
      selectedExchangePid = sibs[0]?.id || item.productId;
    }
    const targetProd = sibs.find((s) => s.id === selectedExchangePid) || app.getActiveProductMap().get(item.productId);
    const sizeEntries = targetProd ? getSizeEntries(targetProd.sizes) : [];

    // Ensure selectedExchangeSize is actually in stock & belongs to current colourway
    if (!selectedExchangeSize || !sizeEntries.some(([sz, qty]) => sz === selectedExchangeSize && qty > 0)) {
      selectedExchangeSize = targetProd ? getFirstAvailableSize(targetProd.sizes) : "";
    }

    returnModal.setBody(`
      <form id="ret-form" style="display:flex;flex-direction:column;gap:0.95rem;">
        <div class="text-xs text-secondary">Order <strong class="mono">${esc(order.orderId)}</strong></div>
        <div class="field">
          <label class="field-label">Select Item</label>
          <select id="ret-item" class="select">
            ${items.map((i, idx) => `
              <option value="${idx}" ${idx === selectedItemIdx ? "selected" : ""} ${isItemRequested(i) ? "disabled" : ""}>
                ${esc(i.title)} (${esc(i.color || "")} | Size ${esc(i.size)})${isItemRequested(i) ? " — Already Requested" : ""}
              </option>
            `).join("")}
          </select>
        </div>

        <div class="form-grid-2">
          <label class="pay-option ${requestType === "Exchange" ? "selected" : ""}" style="padding:0.75rem;">
            <input type="radio" name="retType" value="Exchange" ${requestType === "Exchange" ? "checked" : ""} />
            <span class="fw-600 text-sm">Size / Color Exchange</span>
          </label>
          <label class="pay-option ${requestType === "Refund" ? "selected" : ""}" style="padding:0.75rem;">
            <input type="radio" name="retType" value="Refund" ${requestType === "Refund" ? "checked" : ""} />
            <span class="fw-600 text-sm">Request Refund</span>
          </label>
        </div>

        ${requestType === "Exchange" ? `
          <div class="form-grid-2">
            <div class="field">
              <label class="field-label">Preferred Colourway</label>
              <select id="ret-color" class="select">
                ${sibs.length > 0 ? sibs.map((s) => `<option value="${esc(s.id)}" ${s.id === selectedExchangePid ? "selected" : ""}>${esc(s.color || s.title)}</option>`).join("") : `<option value="${esc(item.productId)}">${esc(item.color || "Original")}</option>`}
              </select>
            </div>
            <div class="field">
              <label class="field-label">Preferred Size</label>
              <select id="ret-size" class="select">
                ${sizeEntries.length > 0 ? sizeEntries.map(([sz, qty]) => `<option value="${esc(sz)}" ${sz === selectedExchangeSize ? "selected" : ""} ${qty <= 0 ? "disabled" : ""}>${esc(sz)}${qty <= 0 ? " (Out of stock)" : ` (${qty} left)`}</option>`).join("") : `<option value="">Unavailable</option>`}
              </select>
            </div>
          </div>
        ` : ""}

        <div class="field">
          <label class="field-label">Reason<span class="req">*</span></label>
          <select id="ret-reason" class="select">${reasons.map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join("")}</select>
        </div>

        <div class="field">
          <label class="field-label">Additional Notes (optional)</label>
          <textarea id="ret-notes" class="textarea" style="min-height:74px;" placeholder="Share any fit details or issue description…"></textarea>
        </div>
      </form>
    `);

    returnModal.setFooter(`
      <button type="button" class="btn btn-outline btn-sm" id="ret-cancel">Cancel</button>
      <button type="button" class="btn btn-dark btn-sm" id="ret-submit">Submit Request</button>
    `);

    document.getElementById("ret-cancel").addEventListener("click", () => returnModal.close());
    document.getElementById("ret-item").addEventListener("change", (e) => {
      selectedItemIdx = Number(e.target.value);
      selectedExchangePid = items[selectedItemIdx].productId;
      selectedExchangeSize = "";
      renderBody();
    });
    returnModal.bodyEl.querySelectorAll('input[name="retType"]').forEach((r) => {
      r.addEventListener("change", () => { requestType = r.value; renderBody(); });
    });
    const colSel = document.getElementById("ret-color");
    if (colSel) {
      colSel.addEventListener("change", () => {
        selectedExchangePid = colSel.value;
        selectedExchangeSize = ""; // Reset size when colourway changes
        renderBody();
      });
    }
    const szSel = document.getElementById("ret-size");
    if (szSel) szSel.addEventListener("change", () => { selectedExchangeSize = szSel.value; });

    document.getElementById("ret-submit").addEventListener("click", async () => {
      const btn = document.getElementById("ret-submit");
      if (requestType === "Exchange" && !selectedExchangeSize) {
        showToast("Please choose an in-stock exchange size or request a refund.", "warning");
        return;
      }
      const chosenProd = sibs.find((s) => s.id === selectedExchangePid);
      btn.disabled = true;
      btn.textContent = "Submitting…";
      try {
        await submitReturnRequest({
          orderId: order.orderId,
          customerName: order.customerName || app.state.userProfile?.name || "",
          phone: order.phone || app.state.userProfile?.phone || "",
          requestType,
          item,
          reason: document.getElementById("ret-reason").value,
          notes: document.getElementById("ret-notes").value.trim(),
          exchangeSize: requestType === "Exchange" ? selectedExchangeSize : "",
          exchangeProductId: requestType === "Exchange" ? selectedExchangePid : "",
          exchangeColor: requestType === "Exchange" ? (chosenProd?.color || item.color || "") : ""
        });
        showToast("Return / exchange request submitted!", "success");
        returnModal.close();
      } catch (err) {
        showToast(err.message || "Could not submit request.", "error");
        btn.disabled = false;
        btn.textContent = "Submit Request";
      }
    });
  };

  renderBody();
  returnModal.open();
}

function render() {
  if (!app.state.authReady) {
    root.innerHTML = `<div class="container-store-md" style="padding:5rem 2rem;text-align:center;"><div class="spinner spinner-lg"></div></div>`;
    return;
  }

  const { user, userProfile, storeSettings } = app.state;
  ensureUserListeners(user?.uid || null);

  if (!user) {
    root.innerHTML = `
      <div class="container-store-md" style="padding:5rem 2rem;">
        <div class="card empty-state">
          <div class="empty-state-icon"><i class="bi bi-person-lock"></i></div>
          <h3>Sign in to your account</h3>
          <p>View live order tracking, manage saved addresses, request exchanges, and sync your wishlist.</p>
          <div style="display:flex;gap:0.75rem;flex-wrap:wrap;justify-content:center;">
            <button type="button" class="btn btn-dark" id="acc-signin">Sign In</button>
            <button type="button" class="btn btn-outline" id="acc-register">Create Account</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById("acc-signin").addEventListener("click", () => app.openAuthModal("login"));
    document.getElementById("acc-register").addEventListener("click", () => app.openAuthModal("register"));
    return;
  }

  const displayName = userProfile?.name || user.displayName || "Customer";
  const initial = displayName.trim().charAt(0).toUpperCase() || "C";
  const wishActiveCount = app.getActiveWishlistIds().length;
  const sym = storeSettings.currencySymbol || "₹";

  root.innerHTML = `
    <section class="shop-header-band">
      <div class="container-store">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:1.25rem;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:1rem;">
            <div style="width:52px;height:52px;border-radius:50%;background:var(--bg-obsidian);color:var(--accent-gold);font-family:var(--font-heading);font-size:1.35rem;font-weight:700;display:flex;align-items:center;justify-content:center;">${esc(initial)}</div>
            <div>
              <h1 style="font-size:1.75rem;">${esc(displayName)}</h1>
              <div class="text-sm text-secondary">${esc(user.email || "")}</div>
            </div>
          </div>
          <div style="display:flex;gap:0.65rem;flex-wrap:wrap;">
            <a href="./shop.html" class="btn btn-outline btn-sm">Continue Shopping</a>
            <button type="button" class="btn btn-outline-crimson btn-sm" id="acc-logout"><i class="bi bi-box-arrow-right"></i> Sign Out</button>
          </div>
        </div>
      </div>
    </section>

    <div class="container-store">
      <div class="account-layout">
        <nav class="card account-nav" aria-label="Account sections">
          <button type="button" class="account-tab-btn ${activeTab === "orders" ? "active" : ""}" data-tab="orders">
            <span><i class="bi bi-box-seam" style="margin-right:0.55rem;"></i>Orders</span>
            <span class="badge ${activeTab === "orders" ? "badge-gold-solid" : "badge-neutral"}">${orders.length}</span>
          </button>
          <button type="button" class="account-tab-btn ${activeTab === "profile" ? "active" : ""}" data-tab="profile">
            <span><i class="bi bi-person" style="margin-right:0.55rem;"></i>Profile</span>
          </button>
          <button type="button" class="account-tab-btn ${activeTab === "address" ? "active" : ""}" data-tab="address">
            <span><i class="bi bi-geo-alt" style="margin-right:0.55rem;"></i>Saved Address</span>
          </button>
          <button type="button" class="account-tab-btn ${activeTab === "wishlist" ? "active" : ""}" data-tab="wishlist">
            <span><i class="bi bi-heart" style="margin-right:0.55rem;"></i>Wishlist</span>
            <span class="badge ${activeTab === "wishlist" ? "badge-gold-solid" : "badge-neutral"}">${wishActiveCount}</span>
          </button>
          <button type="button" class="account-tab-btn ${activeTab === "settings" ? "active" : ""}" data-tab="settings">
            <span><i class="bi bi-gear" style="margin-right:0.55rem;"></i>Security</span>
          </button>
        </nav>

        <section id="account-tab-panel" style="min-width:0;"></section>
      </div>
    </div>
  `;

  document.getElementById("acc-logout").addEventListener("click", async () => {
    await app.logout();
    window.location.replace("./index.html");
  });
  root.querySelectorAll("[data-tab]").forEach((btn) => btn.addEventListener("click", () => setTab(btn.dataset.tab)));

  const panel = document.getElementById("account-tab-panel");

  if (activeTab === "orders") {
    if (ordersError) {
      panel.innerHTML = `<div class="alert alert-error"><i class="bi bi-exclamation-octagon-fill"></i><span>${esc(ordersError)}</span></div>`;
      return;
    }
    if (ordersLoading) {
      panel.innerHTML = `<div class="card card-pad" style="text-align:center;padding:3rem;"><div class="spinner spinner-lg"></div></div>`;
      return;
    }
    if (orders.length === 0) {
      panel.innerHTML = `
        <div class="card empty-state">
          <div class="empty-state-icon"><i class="bi bi-box-seam"></i></div>
          <h3>No orders yet</h3>
          <p>When you place an order while signed in, real-time tracking updates will appear here.</p>
          <a href="./shop.html" class="btn btn-dark">Shop Now</a>
        </div>
      `;
      return;
    }

    panel.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1rem;">
        <h2 style="font-size:1.5rem;">Your Orders</h2>
        <span class="badge badge-emerald"><i class="bi bi-broadcast"></i> Live updates</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:1.25rem;">
        ${orders.map((ord) => {
          const ordReturns = returns.filter((r) => r.orderId === ord.orderId);
          const waSupport = storeSettings.whatsappNumber
            ? buildWhatsAppUrl(storeSettings.whatsappNumber, `Hi ${storeSettings.storeName || "US.FABI"}, I need help with Order ${ord.orderId}.`)
            : "";
          return `
            <article class="card card-pad" style="display:flex;flex-direction:column;gap:1.1rem;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;border-bottom:1px solid var(--border-color);padding-bottom:0.85rem;">
                <div>
                  <div class="mono fw-700" style="font-size:0.95rem;">${esc(ord.orderId)}</div>
                  <div class="text-xs text-muted">${esc(formatDateTime(ord.createdAt))} · ${esc(ord.paymentMethod || "COD")}${ord.paymentMethod === "UPI" ? (ord.paymentVerified ? " (Verified)" : " (Pending Verification)") : ""}</div>
                </div>
                <div style="display:flex;align-items:center;gap:0.65rem;">
                  <span class="status-pill ${formatOrderStatusClass(ord.status)}">${esc(ord.status)}</span>
                  <strong class="tnum">${esc(formatCurrency(ord.total || 0, sym))}</strong>
                </div>
              </div>

              ${renderOrderTrackerHtml(ord)}

              <div style="display:flex;flex-direction:column;gap:0.65rem;">
                ${(Array.isArray(ord.items) ? ord.items : []).map((i) => `
                  <div style="display:grid;grid-template-columns:52px minmax(0,1fr) auto;gap:0.75rem;align-items:center;">
                    <a href="./product.html?id=${encodeURIComponent(i.productId || "")}" style="width:52px;aspect-ratio:4/5;border-radius:4px;overflow:hidden;background:var(--bg-subtle);">
                      ${i.imageUrl ? `<img src="${esc(sanitizeUrl(i.imageUrl))}" alt="${esc(i.title)}" style="width:100%;height:100%;object-fit:cover;" />` : ""}
                    </a>
                    <div>
                      <a href="./product.html?id=${encodeURIComponent(i.productId || "")}" class="fw-600 text-sm">${esc(i.title)}</a>
                      <div class="text-xs text-secondary">${esc(i.color || "")} · Size ${esc(i.size)} · Qty ${i.quantity}</div>
                    </div>
                    <div class="text-sm fw-600 tnum">${esc(formatCurrency((Number(i.price) || 0) * (Number(i.quantity) || 1), sym))}</div>
                  </div>
                `).join("")}
              </div>

              ${ordReturns.length > 0 ? `
                <div style="display:flex;flex-direction:column;gap:0.4rem;">
                  ${ordReturns.map((r) => `
                    <div class="alert alert-neutral text-xs" style="padding:0.55rem 0.75rem;align-items:center;justify-content:space-between;flex-wrap:wrap;">
                      <span><i class="bi bi-arrow-left-right"></i> <strong>${esc(r.requestType)}</strong> for ${esc(r.item?.title || "Item")} (${esc(r.item?.size || "")})${r.exchangeSize ? ` → ${esc(r.exchangeColor || "")} ${esc(r.exchangeSize)}` : ""}</span>
                      <span class="status-pill ${formatOrderStatusClass(r.status)}">${esc(r.status)}</span>
                    </div>
                  `).join("")}
                </div>
              ` : ""}

              <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;border-top:1px solid var(--border-color);padding-top:0.85rem;">
                <div class="text-xs text-secondary">
                  Subtotal ${esc(formatCurrency(ord.subtotal || 0, sym))}
                  ${Number(ord.discountAmount) > 0 ? ` · Discount −${esc(formatCurrency(ord.discountAmount, sym))}` : ""}
                  · Shipping ${Number(ord.shippingFee) > 0 ? esc(formatCurrency(ord.shippingFee, sym)) : "FREE"}
                </div>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                  ${ord.status === "Delivered" ? `<button type="button" class="btn btn-outline btn-xs" data-ret-order="${esc(ord.orderId)}"><i class="bi bi-arrow-left-right"></i> Return / Exchange</button>` : ""}
                  ${waSupport ? `<a href="${esc(waSupport)}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-xs"><i class="bi bi-whatsapp"></i> Support</a>` : ""}
                </div>
              </div>
            </article>
          `;
        }).join("")}
      </div>
    `;
    panel.querySelectorAll("[data-ret-order]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ord = orders.find((o) => o.orderId === btn.dataset.retOrder);
        if (ord) openReturnModal(ord);
      });
    });
    return;
  }

  if (activeTab === "profile") {
    panel.innerHTML = `
      <div class="card card-pad" style="max-width:580px;">
        <h2 style="font-size:1.5rem;margin-bottom:1.15rem;">Personal Details</h2>
        <form id="prof-form" style="display:flex;flex-direction:column;gap:0.95rem;">
          <div class="field">
            <label class="field-label">Full Name<span class="req">*</span></label>
            <input type="text" id="prof-name" class="input" required value="${esc(userProfile?.name || user.displayName || "")}" />
          </div>
          <div class="field">
            <label class="field-label">Email Address</label>
            <input type="email" class="input" disabled value="${esc(user.email || "")}" />
          </div>
          <div class="field">
            <label class="field-label">Mobile Number</label>
            <div class="input-group">
              <span class="input-group-prefix">+91</span>
              <input type="tel" id="prof-phone" class="input" maxlength="10" value="${esc(String(userProfile?.phone || "").replace(/^\+91/, "").replace(/\D/g, "").slice(-10))}" placeholder="9876543210" />
            </div>
          </div>
          <button type="submit" class="btn btn-dark" style="align-self:flex-start;" id="prof-save">Save Profile</button>
        </form>
      </div>
    `;
    document.getElementById("prof-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("prof-name").value.trim();
      const phone = document.getElementById("prof-phone").value.trim();
      if (name.length < 2) { showToast("Enter your full name.", "warning"); return; }
      if (phone && !isValidIndianPhone(phone)) { showToast("Enter a valid 10-digit mobile number.", "warning"); return; }
      const btn = document.getElementById("prof-save");
      btn.disabled = true;
      try {
        await updateCustomerProfile(user.uid, { name, phone });
        await app.refreshUserProfile();
        showToast("Profile updated.", "success");
      } catch (err) {
        showToast(err.message || "Update failed.", "error");
      } finally { btn.disabled = false; }
    });
    return;
  }

  if (activeTab === "address") {
    const a = userProfile?.address || {};
    panel.innerHTML = `
      <div class="card card-pad" style="max-width:680px;">
        <h2 style="font-size:1.5rem;margin-bottom:1.15rem;">Default Delivery Address</h2>
        <form id="addr-form" style="display:flex;flex-direction:column;gap:0.95rem;">
          <div class="field">
            <label class="field-label">Street / House & Area</label>
            <input type="text" id="addr-street" class="input" value="${esc(a.street || "")}" />
          </div>
          <div class="field">
            <label class="field-label">Landmark</label>
            <input type="text" id="addr-landmark" class="input" value="${esc(a.landmark || "")}" />
          </div>
          <div class="form-grid-3">
            <div class="field"><label class="field-label">City</label><input type="text" id="addr-city" class="input" value="${esc(a.city || "")}" /></div>
            <div class="field">
              <label class="field-label">State</label>
              <input type="text" id="addr-state" class="input" list="acc-states" value="${esc(a.state || "")}" />
              <datalist id="acc-states">${INDIAN_STATES.map((st) => `<option value="${esc(st)}"></option>`).join("")}</datalist>
            </div>
            <div class="field"><label class="field-label">PIN Code</label><input type="text" id="addr-pin" class="input" maxlength="6" value="${esc(a.pinCode || "")}" /></div>
          </div>
          <button type="submit" class="btn btn-dark" style="align-self:flex-start;" id="addr-save">Save Address</button>
        </form>
      </div>
    `;
    document.getElementById("addr-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const pinCode = document.getElementById("addr-pin").value.replace(/\D/g, "");
      if (pinCode && !isValidPinCode(pinCode)) { showToast("PIN code must be 6 digits.", "warning"); return; }
      const btn = document.getElementById("addr-save");
      btn.disabled = true;
      try {
        await updateCustomerProfile(user.uid, {
          address: {
            street: document.getElementById("addr-street").value.trim(),
            landmark: document.getElementById("addr-landmark").value.trim(),
            city: document.getElementById("addr-city").value.trim(),
            state: document.getElementById("addr-state").value.trim(),
            pinCode
          }
        });
        await app.refreshUserProfile();
        showToast("Address saved.", "success");
      } catch (err) {
        showToast(err.message || "Update failed.", "error");
      } finally { btn.disabled = false; }
    });
    return;
  }

  if (activeTab === "wishlist") {
    const pMap = app.getActiveProductMap();
    const items = app.state.wishlistIds.map((id) => pMap.get(id)).filter(Boolean);
    panel.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.1rem;flex-wrap:wrap;gap:0.75rem;">
        <h2 style="font-size:1.5rem;">Saved Wishlist (${items.length})</h2>
        <div style="display:flex;gap:0.5rem;">
          <a href="./wishlist.html" class="btn btn-outline btn-sm">Open Full Page</a>
          ${items.length > 0 ? `<button type="button" class="btn btn-outline-crimson btn-sm" id="acc-wish-clear">Clear All</button>` : ""}
        </div>
      </div>
      <div id="acc-wish-grid"></div>
    `;
    if (items.length === 0) {
      document.getElementById("acc-wish-grid").innerHTML = `<div class="card empty-state"><div class="empty-state-icon"><i class="bi bi-heart"></i></div><h3>No saved items</h3><a href="./shop.html" class="btn btn-dark btn-sm">Browse Collection</a></div>`;
    } else {
      mountProductGrid(document.getElementById("acc-wish-grid"), items, app, "cols-3");
      document.getElementById("acc-wish-clear")?.addEventListener("click", () => app.clearWishlist());
    }
    return;
  }

  if (activeTab === "settings") {
    panel.innerHTML = `
      <div class="card card-pad" style="max-width:540px;display:flex;flex-direction:column;gap:1.1rem;">
        <h2 style="font-size:1.5rem;">Security & Access</h2>
        <div class="text-sm text-secondary">Signed in as <strong>${esc(user.email || "")}</strong>.</div>
        <div style="display:flex;gap:0.75rem;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline" id="sec-reset-pw"><i class="bi bi-envelope"></i> Send Password Reset Link</button>
          <button type="button" class="btn btn-outline-crimson" id="sec-logout"><i class="bi bi-box-arrow-right"></i> Sign Out</button>
        </div>
      </div>
    `;
    document.getElementById("sec-reset-pw").addEventListener("click", async () => {
      try {
        await requestPasswordReset(user.email);
        showToast("Password reset link sent to your email.", "success");
      } catch (err) {
        showToast(err.message || "Could not send reset email.", "error");
      }
    });
    document.getElementById("sec-logout").addEventListener("click", async () => {
      await app.logout();
      window.location.replace("./index.html");
    });
  }
}

render();
app.onChange(() => {
  // Keep typed values untouched inside profile/address forms
  if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") return;
  render();
});
