// admin/js/pages/notifications.js
// Order alerts, Back-in-Stock & Price-Drop subscribers (WhatsApp + mailto, without auto-marking sent on link click),
// and Promotional Broadcasts (now displayed live in the storefront Offers & Updates drawer!).

import { initAdminShell } from "../components/adminShell.js";
import {
  subscribeAllNotifications, createPromotionalNotification, updateNotificationStatus, deleteNotification
} from "../../../shared/services/notificationService.js";
import { subscribeAllOrders } from "../../../shared/services/orderService.js";
import { esc, formatCurrency, formatDateTime } from "../../../shared/utils/formatters.js";
import { isValidEmail, isValidIndianPhone } from "../../../shared/utils/validators.js";
import { buildWhatsAppUrl } from "../../../shared/utils/whatsapp.js";
import { confirmDialog } from "../../../shared/utils/dom.js";

initAdminShell({
  pageKey: "notifications",
  title: "Notifications",
  onAuthorized: ({ contentEl, state, registerCleanup, showToast }) => {
    let items = [];
    let orders = [];
    let tab = "orders";

    registerCleanup(subscribeAllNotifications((l) => { items = l; render(); }));
    registerCleanup(subscribeAllOrders((l) => { orders = l; render(); }));

    function render() {
      const s = state.storeSettings;
      const sym = s.currencySymbol || "₹";
      const pendingOrders = orders.filter((o) => o.status === "Pending");
      const stockSubs = items.filter((n) => n.type === "back_in_stock");
      const priceSubs = items.filter((n) => n.type === "price_drop");
      const promos = items.filter((n) => n.type === "promotional");

      let bodyHtml = "";
      if (tab === "orders") {
        bodyHtml = `<div class="card"><div class="data-table-wrap">${pendingOrders.length === 0 ? `<div class="empty-state"><h3>All caught up!</h3><p>No pending orders awaiting confirmation.</p></div>` : `
          <table class="data-table">
            <thead><tr><th>Order</th><th>Customer</th><th>Payment</th><th style="text-align:right;">Total</th><th style="text-align:right;">Action</th></tr></thead>
            <tbody>${pendingOrders.map((o) => `<tr><td class="mono fw-600 text-xs">${esc(o.orderId || o.id)}<div class="text-muted">${esc(formatDateTime(o.createdAt))}</div></td><td><strong>${esc(o.customerName)}</strong><div class="text-xs text-muted">${esc(o.phone)}</div></td><td>${esc(o.paymentMethod || "COD")}</td><td style="text-align:right;" class="tnum fw-700">${esc(formatCurrency(o.total || 0, sym))}</td><td style="text-align:right;"><a href="./orders.html?search=${encodeURIComponent(o.orderId || o.id)}" class="btn btn-dark btn-xs">Open Order</a></td></tr>`).join("")}</tbody>
          </table>`}</div></div>`;
      } else if (tab === "back_in_stock" || tab === "price_drop") {
        const list = tab === "back_in_stock" ? stockSubs : priceSubs;
        bodyHtml = `<div class="card"><div class="data-table-wrap">${list.length === 0 ? `<div class="empty-state"><h3>No subscribers yet</h3></div>` : `
          <table class="data-table">
            <thead><tr><th>Product</th><th>Size / Color</th><th>Contact</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead>
            <tbody>${list.map((n) => {
              const isPhone = isValidIndianPhone(n.contact);
              const isMail = isValidEmail(n.contact);
              const msg = tab === "back_in_stock"
                ? `Hi! ${n.productTitle || "Your requested item"} (${n.color || ""}, Size ${n.size || ""}) is back in stock at ${s.storeName || "US.FABI"}!`
                : `Hi! Price drop alert for ${n.productTitle || "your watched item"} at ${s.storeName || "US.FABI"}!`;
              return `
                <tr>
                  <td><strong>${esc(n.productTitle || n.productId)}</strong><div class="text-xs text-muted">${esc(formatDateTime(n.createdAt, false))}</div></td>
                  <td class="text-xs">${esc(n.color || "—")} · Size ${esc(n.size || "Any")}</td>
                  <td class="text-sm">${esc(n.contact)}</td>
                  <td><span class="badge ${n.status === "sent" ? "badge-emerald" : "badge-gold"}">${esc(n.status)}</span></td>
                  <td style="text-align:right;"><div class="row-actions">
                    ${isPhone ? `<a href="${esc(buildWhatsAppUrl(n.contact, msg))}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-icon-sm" title="Send WhatsApp Alert"><i class="bi bi-whatsapp"></i></a>` : ""}
                    ${isMail ? `<a href="mailto:${encodeURIComponent(n.contact)}?subject=${encodeURIComponent(`${s.storeName || "US.FABI"} Alert`)}&body=${encodeURIComponent(msg)}" class="btn btn-outline btn-icon-sm" title="Email Subscriber"><i class="bi bi-envelope"></i></a>` : ""}
                    ${n.status !== "sent" ? `<button type="button" class="btn btn-outline btn-xs" data-sent="${esc(n.id)}">Mark Sent</button>` : ""}
                    <button type="button" class="btn btn-outline-crimson btn-icon-sm" data-del="${esc(n.id)}"><i class="bi bi-trash"></i></button>
                  </div></td>
                </tr>
              `;
            }).join("")}</tbody>
          </table>`}</div></div>`;
      } else {
        bodyHtml = `<div style="display:flex;flex-direction:column;gap:0.85rem;">${promos.length === 0 ? `<div class="card empty-state"><h3>No promotional broadcasts published</h3></div>` : promos.map((p) => `
          <div class="card card-pad" style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;">
            <div>
              <div style="display:flex;gap:0.45rem;align-items:center;margin-bottom:0.35rem;">
                <span class="badge badge-gold">${esc(p.audience || "All Customers")}</span>
                ${p.couponCode ? `<span class="badge badge-dark mono">${esc(p.couponCode)}</span>` : ""}
                <span class="text-xs text-muted">${esc(formatDateTime(p.createdAt))}</span>
              </div>
              <h4 style="font-size:1.05rem;">${esc(p.title)}</h4>
              <p class="text-sm text-secondary" style="margin-top:0.2rem;">${esc(p.message)}</p>
              <div class="text-xs text-muted" style="margin-top:0.35rem;">Link: ${esc(p.ctaUrl || "./shop.html")}</div>
            </div>
            <button type="button" class="btn btn-outline-crimson btn-xs" data-del="${esc(p.id)}"><i class="bi bi-trash"></i> Delete</button>
          </div>
        `).join("")}</div>`;
      }

      contentEl.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card clickable" data-ntab="orders"><div class="kpi-top"><span class="kpi-label">New Order Alerts</span><span class="kpi-icon gold"><i class="bi bi-receipt"></i></span></div><div class="kpi-value">${pendingOrders.length}</div></div>
          <div class="kpi-card clickable" data-ntab="back_in_stock"><div class="kpi-top"><span class="kpi-label">Back-in-Stock</span><span class="kpi-icon blue"><i class="bi bi-box-seam"></i></span></div><div class="kpi-value">${stockSubs.length}</div></div>
          <div class="kpi-card clickable" data-ntab="price_drop"><div class="kpi-top"><span class="kpi-label">Price-Drop</span><span class="kpi-icon emerald"><i class="bi bi-graph-up-arrow"></i></span></div><div class="kpi-value">${priceSubs.length}</div></div>
          <div class="kpi-card clickable" data-ntab="promotional"><div class="kpi-top"><span class="kpi-label">Live Broadcasts</span><span class="kpi-icon"><i class="bi bi-megaphone"></i></span></div><div class="kpi-value">${promos.length}</div></div>
        </div>

        <div class="grid-split-form">
          <div class="card card-pad">
            <h2 style="font-size:1.25rem;margin-bottom:0.3rem;">Publish Storefront Offer</h2>
            <p class="text-xs text-secondary" style="margin-bottom:1rem;">Published broadcasts appear live inside the storefront Offers & Updates drawer.</p>
            <form id="promo-form" style="display:flex;flex-direction:column;gap:0.8rem;">
              <div class="field"><label class="field-label">Headline<span class="req">*</span></label><input type="text" id="pr-title" class="input input-sm" required placeholder="Weekend Linen Drop — 15% Off" /></div>
              <div class="field"><label class="field-label">Audience</label><select id="pr-aud" class="select select-sm"><option>All Customers</option><option>Repeat Buyers</option><option>Registered Accounts</option></select></div>
              <div class="grid-2-col">
                <div class="field"><label class="field-label">Coupon Code</label><input type="text" id="pr-cpn" class="input input-sm mono" style="text-transform:uppercase;" placeholder="OPTIONAL" /></div>
                <div class="field"><label class="field-label">Link</label><input type="text" id="pr-url" class="input input-sm" value="./shop.html" /></div>
              </div>
              <div class="field"><label class="field-label">Message<span class="req">*</span></label><textarea id="pr-msg" class="textarea" required style="min-height:80px;" placeholder="Share campaign details…"></textarea></div>
              <button type="submit" class="btn btn-dark btn-sm"><i class="bi bi-broadcast"></i> Publish Campaign</button>
            </form>
          </div>

          <div style="display:flex;flex-direction:column;gap:1rem;min-width:0;">
            <div class="tab-pills">
              ${[["orders", `New Orders (${pendingOrders.length})`], ["back_in_stock", `Back-in-Stock (${stockSubs.length})`], ["price_drop", `Price-Drop (${priceSubs.length})`], ["promotional", `Broadcasts (${promos.length})`]].map(([k, lbl]) => `<button type="button" class="tab-pill ${tab === k ? "active" : ""}" data-ntab="${k}">${lbl}</button>`).join("")}
            </div>
            ${bodyHtml}
          </div>
        </div>
      `;

      contentEl.querySelectorAll("[data-ntab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.ntab; render(); }));
      contentEl.querySelectorAll("[data-sent]").forEach((b) => b.addEventListener("click", async () => {
        await updateNotificationStatus(b.dataset.sent, "sent", items.find((x) => x.id === b.dataset.sent));
        showToast("Marked as sent.", "success");
      }));
      contentEl.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
        if (!await confirmDialog({ title: "Delete Notification", message: "Delete this notification record?", confirmText: "Delete", variant: "crimson" })) return;
        await deleteNotification(b.dataset.del, items.find((x) => x.id === b.dataset.del));
        showToast("Notification deleted.", "info");
      }));
      document.getElementById("promo-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await createPromotionalNotification({
            title: document.getElementById("pr-title").value.trim(),
            audience: document.getElementById("pr-aud").value,
            couponCode: document.getElementById("pr-cpn").value.trim().toUpperCase(),
            ctaUrl: document.getElementById("pr-url").value.trim(),
            message: document.getElementById("pr-msg").value.trim()
          });
          showToast("Campaign published live to storefront!", "success");
          tab = "promotional";
          e.target.reset();
        } catch (err) { showToast(err.message || "Publish failed.", "error"); }
      });
    }
  }
});
