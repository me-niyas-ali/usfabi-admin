// admin/js/pages/orders.js
// Order Operations Hub — independent URL filter chips, confirmation on status changes,
// UPI verify/reset, WhatsApp updates, Atomic Cancel & Restock, and Printable Invoice Sheet.

import { initAdminShell } from "../components/adminShell.js";
import {
  subscribeAllOrders,
  updateOrderStatus,
  setOrderPaymentVerified,
  setOrderWhatsappConfirmed,
  cancelOrderAndRestockAtomic
} from "../../../shared/services/orderService.js";
import {
  esc, formatCurrency, formatDateTime, formatOrderStatusClass,
  getCurrencyIconClass, getQueryParam, normalizeIndianPhone, sanitizeUrl, copyToClipboard
} from "../../../shared/utils/formatters.js";
import { buildAdminStatusWhatsAppUrl } from "../../../shared/utils/whatsapp.js";
import { confirmDialog, createModal } from "../../../shared/utils/dom.js";

initAdminShell({
  pageKey: "orders",
  title: "Orders",
  onAuthorized: ({ contentEl, state, registerCleanup, showToast }) => {
    let orders = [];
    let fStatus = getQueryParam("status") || "ALL";
    let search = getQueryParam("search");
    let fCustomer = getQueryParam("customer");
    let fPhone = getQueryParam("phone");

    const detailModal = createModal({ title: "Order Details", size: "xl" });
    const invoiceModal = createModal({
      id: "invoice-print-backdrop",
      title: "Printable Invoice",
      size: "lg",
      onClose: () => document.body.classList.remove("printing-invoice")
    });

    function syncUrl() {
      const p = new URLSearchParams();
      if (fStatus !== "ALL") p.set("status", fStatus);
      if (search.trim()) p.set("search", search.trim());
      if (fCustomer) p.set("customer", fCustomer);
      if (fPhone) p.set("phone", fPhone);
      const qs = p.toString();
      window.history.replaceState({}, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    }

    registerCleanup(subscribeAllOrders((list) => {
      orders = list;
      render();
    }));

    function openInvoice(order) {
      const s = state.storeSettings;
      const sym = s.currencySymbol || "₹";
      const addr = order.address || {};
      const logo = sanitizeUrl(s.logoUrl || "");
      invoiceModal.setTitle(`Invoice — ${order.orderId || order.id}`);
      invoiceModal.setBody(`
        <div style="padding:0.5rem;font-size:0.88rem;line-height:1.5;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;border-bottom:2px solid #151412;padding-bottom:1rem;margin-bottom:1.25rem;">
            <div style="display:flex;gap:0.75rem;align-items:center;">
              ${logo ? `<img src="${esc(logo)}" alt="" style="height:44px;object-fit:contain;" />` : ""}
              <div>
                <h2 style="font-size:1.5rem;">${esc(s.storeName || "US.FABI")}</h2>
                ${s.tagline ? `<div class="text-xs text-secondary">${esc(s.tagline)}</div>` : ""}
                <div class="text-xs text-muted">${esc([s.storeAddress, s.contactPhone, s.contactEmail].filter(Boolean).join(" · "))}</div>
              </div>
            </div>
            <div style="text-align:right;">
              <div class="mono fw-700" style="font-size:1rem;">${esc(order.orderId || order.id)}</div>
              <div class="text-xs text-muted">${esc(formatDateTime(order.createdAt))}</div>
              <div style="margin-top:0.25rem;"><span class="status-pill ${formatOrderStatusClass(order.status)}">${esc(order.status)}</span></div>
            </div>
          </div>

          <div class="grid-2-col" style="margin-bottom:1.25rem;">
            <div>
              <div class="eyebrow" style="color:var(--text-muted);margin-bottom:0.25rem;">Bill & Ship To</div>
              <div class="fw-600">${esc(order.customerName)}</div>
              <div>${esc(order.phone)}${order.whatsappNumber && order.whatsappNumber !== order.phone ? ` / WA: ${esc(order.whatsappNumber)}` : ""}</div>
              <div class="text-secondary">${esc([addr.street, addr.landmark, addr.city, addr.state, addr.pinCode].filter(Boolean).join(", "))}</div>
            </div>
            <div>
              <div class="eyebrow" style="color:var(--text-muted);margin-bottom:0.25rem;">Payment Summary</div>
              <div>Method: <strong>${esc(order.paymentMethod || "COD")}</strong></div>
              ${order.upiTransactionId ? `<div>UTR: <span class="mono">${esc(order.upiTransactionId)}</span> (${order.paymentVerified ? "Verified" : "Pending"})</div>` : ""}
              ${order.couponCode ? `<div>Coupon: <span class="mono">${esc(order.couponCode)}</span></div>` : ""}
              <div>Account: ${order.customerId && order.customerId !== "GUEST" ? "Registered Customer" : "Guest Checkout"}</div>
            </div>
          </div>

          <table class="data-table" style="border:1px solid var(--border-color);margin-bottom:1.25rem;">
            <thead><tr><th>#</th><th>Item</th><th>Color</th><th>Size</th><th style="text-align:right;">Qty</th><th style="text-align:right;">Unit</th><th style="text-align:right;">Amount</th></tr></thead>
            <tbody>
              ${(order.items || []).map((i, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td><strong>${esc(i.title)}</strong></td>
                  <td>${esc(i.color || "—")}</td>
                  <td>${esc(i.size)}</td>
                  <td style="text-align:right;" class="tnum">${i.quantity}</td>
                  <td style="text-align:right;" class="tnum">${esc(formatCurrency(i.price, sym))}</td>
                  <td style="text-align:right;" class="tnum fw-600">${esc(formatCurrency((Number(i.price) || 0) * (Number(i.quantity) || 1), sym))}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>

          <div style="max-width:290px;margin-left:auto;display:flex;flex-direction:column;gap:0.4rem;">
            <div style="display:flex;justify-content:space-between;"><span class="text-secondary">Subtotal</span><span class="tnum">${esc(formatCurrency(order.subtotal || 0, sym))}</span></div>
            ${Number(order.discountAmount) > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--accent-emerald);"><span>Discount</span><span class="tnum">−${esc(formatCurrency(order.discountAmount, sym))}</span></div>` : ""}
            <div style="display:flex;justify-content:space-between;"><span class="text-secondary">Shipping</span><span class="tnum">${Number(order.shippingFee) > 0 ? esc(formatCurrency(order.shippingFee, sym)) : "FREE"}</span></div>
            <div style="display:flex;justify-content:space-between;border-top:2px solid #151412;padding-top:0.5rem;font-size:1.1rem;font-weight:700;"><span>Grand Total</span><span class="tnum">${esc(formatCurrency(order.total || 0, sym))}</span></div>
          </div>

          <div class="text-xs text-muted" style="margin-top:1.75rem;padding-top:0.75rem;border-top:1px solid var(--border-color);display:flex;justify-content:space-between;">
            <span>Thank you for shopping with ${esc(s.storeName || "US.FABI")}.</span>
            <span>Printed ${esc(formatDateTime(new Date()))}</span>
          </div>
        </div>
      `);
      invoiceModal.setFooter(`
        <button type="button" class="btn btn-outline btn-sm" id="inv-close">Close</button>
        <button type="button" class="btn btn-dark btn-sm" id="inv-print"><i class="bi bi-printer"></i> Print / Save PDF</button>
      `);
      document.getElementById("inv-close").addEventListener("click", () => invoiceModal.close());
      document.getElementById("inv-print").addEventListener("click", () => {
        document.body.classList.add("printing-invoice");
        window.print();
        setTimeout(() => document.body.classList.remove("printing-invoice"), 500);
      });
      invoiceModal.open();
    }

    function openDetail(orderId) {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return;
      const s = state.storeSettings;
      const sym = s.currencySymbol || "₹";
      const addr = order.address || {};
      const locked = order.status === "Cancelled" || order.restocked === true;
      const waStatuses = order.status === "Cancelled" ? ["Cancelled"] : ["Confirmed", "Shipped", "Delivered"];

      detailModal.setTitle(`Order ${order.orderId || order.id}`);
      detailModal.setBody(`
        <div style="display:flex;flex-direction:column;gap:1.15rem;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;padding:0.85rem 1rem;background:var(--bg-main);border-radius:var(--radius-md);border:1px solid var(--border-color);">
            <div style="display:flex;align-items:center;gap:0.65rem;flex-wrap:wrap;">
              <span class="status-pill ${formatOrderStatusClass(order.status)}">${esc(order.status)}</span>
              ${!locked ? `
                <select id="dt-status" class="select select-sm" style="width:155px;">
                  ${["Pending", "Confirmed", "Shipped", "Delivered"].map((st) => `<option value="${st}" ${order.status === st ? "selected" : ""}>${st}</option>`).join("")}
                </select>
                <button type="button" class="btn btn-dark btn-xs" id="dt-status-save">Update Status</button>
              ` : `<span class="badge badge-crimson"><i class="bi bi-lock-fill"></i> Locked (Cancelled / Restocked)</span>`}
            </div>
            <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-xs" id="dt-wa-tog"><i class="bi bi-whatsapp"></i> ${order.whatsappConfirmed ? "Confirmed ✓" : "Mark WA Confirmed"}</button>
              <button type="button" class="btn btn-outline btn-xs" id="dt-invoice"><i class="bi bi-printer"></i> Invoice</button>
            </div>
          </div>

          <div class="grid-2-col">
            <div class="card card-pad" style="background:var(--bg-surface);">
              <div class="eyebrow" style="margin-bottom:0.4rem;color:var(--text-muted);">Customer & Shipping</div>
              <div class="fw-600">${esc(order.customerName)}</div>
              <div class="text-sm" style="display:flex;gap:0.75rem;margin-top:0.2rem;">
                <a href="tel:${esc(order.phone)}" style="text-decoration:underline;">${esc(order.phone)}</a>
                <a href="${esc(buildAdminStatusWhatsAppUrl(order, order.status, s))}" target="_blank" rel="noopener" style="color:#1B7A47;font-weight:600;"><i class="bi bi-whatsapp"></i> Chat</a>
              </div>
              <div class="text-xs text-secondary" style="margin-top:0.45rem;line-height:1.5;">${esc([addr.street, addr.landmark, addr.city, addr.state, addr.pinCode].filter(Boolean).join(", "))}</div>
            </div>

            <div class="card card-pad" style="background:var(--bg-surface);">
              <div class="eyebrow" style="margin-bottom:0.4rem;color:var(--text-muted);">Payment & Verification</div>
              <div class="fw-600">${esc(order.paymentMethod || "COD")} ${order.paymentMethod === "UPI" ? (order.paymentVerified ? `<span class="badge badge-emerald">Verified</span>` : `<span class="badge badge-gold">Pending Verification</span>`) : ""}</div>
              ${order.paymentMethod === "UPI" ? `
                <div style="display:flex;align-items:center;gap:0.4rem;margin:0.4rem 0;">
                  <span class="mono badge badge-neutral">${esc(order.upiTransactionId || "No UTR")}</span>
                  ${order.upiTransactionId ? `<button type="button" class="btn btn-ghost btn-icon-sm" id="dt-copy-utr"><i class="bi bi-copy"></i></button>` : ""}
                </div>
                <button type="button" class="btn ${order.paymentVerified ? "btn-outline" : "btn-emerald"} btn-xs" id="dt-verify-upi">
                  ${order.paymentVerified ? "Reset to Pending" : "Verify UPI Payment Received"}
                </button>
                ${order.paymentVerified && order.paymentVerifiedBy ? `<div class="text-xs text-muted" style="margin-top:0.35rem;">Verified by ${esc(order.paymentVerifiedBy)}</div>` : ""}
              ` : `<div class="text-xs text-secondary" style="margin-top:0.3rem;">Collect ${esc(formatCurrency(order.total, sym))} upon delivery.</div>`}
            </div>
          </div>

          <div>
            <div class="eyebrow" style="margin-bottom:0.4rem;color:var(--text-muted);">Send WhatsApp Status Update</div>
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
              ${waStatuses.map((st) => `<a href="${esc(buildAdminStatusWhatsAppUrl(order, st, s))}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-xs"><i class="bi bi-whatsapp"></i> ${st}</a>`).join("")}
            </div>
          </div>

          <div class="data-table-wrap" style="border:1px solid var(--border-color);border-radius:var(--radius-md);">
            <table class="data-table">
              <thead><tr><th>Product</th><th>Size</th><th style="text-align:right;">Qty</th><th style="text-align:right;">Total</th></tr></thead>
              <tbody>
                ${(order.items || []).map((i) => `
                  <tr>
                    <td><div style="display:flex;align-items:center;gap:0.6rem;">
                      ${i.imageUrl ? `<img src="${esc(sanitizeUrl(i.imageUrl))}" alt="" class="row-thumb" style="width:36px;height:45px;" />` : ""}
                      <div><div class="fw-600 text-sm">${esc(i.title)}</div><div class="text-xs text-muted">${esc(i.color || "")}</div></div>
                    </div></td>
                    <td>${esc(i.size)}</td>
                    <td style="text-align:right;" class="tnum">${i.quantity}</td>
                    <td style="text-align:right;" class="tnum fw-600">${esc(formatCurrency((Number(i.price) || 0) * (Number(i.quantity) || 1), sym))}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>

          <div style="display:flex;justify-content:flex-end;">
            <div style="width:280px;display:flex;flex-direction:column;gap:0.35rem;font-size:0.88rem;">
              <div style="display:flex;justify-content:space-between;"><span class="text-secondary">Subtotal</span><span class="tnum">${esc(formatCurrency(order.subtotal || 0, sym))}</span></div>
              ${Number(order.discountAmount) > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--accent-emerald);"><span>Coupon (${esc(order.couponCode || "")})</span><span class="tnum">−${esc(formatCurrency(order.discountAmount, sym))}</span></div>` : ""}
              <div style="display:flex;justify-content:space-between;"><span class="text-secondary">Shipping</span><span class="tnum">${Number(order.shippingFee) > 0 ? esc(formatCurrency(order.shippingFee, sym)) : "FREE"}</span></div>
              <div style="display:flex;justify-content:space-between;border-top:1px solid var(--border-color);padding-top:0.45rem;font-size:1.05rem;font-weight:700;"><span>Total</span><span class="tnum">${esc(formatCurrency(order.total || 0, sym))}</span></div>
            </div>
          </div>

          ${locked ? `
            <div class="alert alert-error text-xs"><i class="bi bi-lock-fill"></i><span>This order is cancelled${order.restocked ? " and inventory has been restocked atomically" : ""}.${order.cancelReason ? ` Reason: ${esc(order.cancelReason)}` : ""}</span></div>
          ` : `
            <div class="card card-pad" style="border-color:rgba(201,42,42,0.3);background:var(--accent-crimson-soft);">
              <h4 style="font-size:0.92rem;color:var(--accent-crimson);margin-bottom:0.35rem;"><i class="bi bi-arrow-counterclockwise"></i> Atomic Cancel & Restock</h4>
              <p class="text-xs text-secondary" style="margin-bottom:0.65rem;">Cancels this order and atomically restores every line item's size stock back to inventory.${order.status === "Delivered" ? " <strong>Warning:</strong> This order is already Delivered." : ""}</p>
              <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                <input type="text" id="dt-cancel-reason" class="input input-sm" placeholder="Cancellation reason (optional)" style="flex:1;min-width:200px;" />
                <button type="button" class="btn btn-crimson btn-sm" id="dt-cancel-btn">Cancel & Restock</button>
              </div>
            </div>
          `}
        </div>
      `);
      detailModal.setFooter(`<button type="button" class="btn btn-outline btn-sm" id="dt-close">Close</button>`);
      document.getElementById("dt-close").addEventListener("click", () => detailModal.close());
      document.getElementById("dt-invoice").addEventListener("click", () => { detailModal.close(); openInvoice(order); });
      document.getElementById("dt-wa-tog").addEventListener("click", async () => {
        await setOrderWhatsappConfirmed(order.id, !order.whatsappConfirmed, order);
        showToast("WhatsApp confirmation updated.", "success");
        openDetail(order.id);
      });
      document.getElementById("dt-copy-utr")?.addEventListener("click", async () => {
        await copyToClipboard(order.upiTransactionId); showToast("UTR copied!", "success");
      });
      document.getElementById("dt-verify-upi")?.addEventListener("click", async () => {
        const next = !order.paymentVerified;
        const ok = await confirmDialog({
          title: next ? "Verify UPI Payment" : "Reset UPI Verification",
          message: next ? `Confirm you received ${formatCurrency(order.total, sym)} (UTR: ${order.upiTransactionId}) in your bank account?` : "Reset this UPI payment back to Pending Verification?",
          confirmText: next ? "Mark Verified" : "Reset", variant: next ? "gold" : "crimson"
        });
        if (!ok) return;
        await setOrderPaymentVerified(order.id, next, order);
        showToast(next ? "UPI payment verified!" : "Reset to pending.", "success");
        openDetail(order.id);
      });
      document.getElementById("dt-status-save")?.addEventListener("click", async () => {
        const next = document.getElementById("dt-status").value;
        if (next === order.status) return;
        const ok = await confirmDialog({
          title: "Change Order Status",
          message: `Change ${order.orderId} from "${order.status}" to "${next}"?`,
          confirmText: "Update Status", variant: "dark"
        });
        if (!ok) return;
        try {
          await updateOrderStatus(order.id, next, order);
          showToast(`Order moved to ${next}.`, "success");
          openDetail(order.id);
        } catch (err) { showToast(err.message, "error"); }
      });
      document.getElementById("dt-cancel-btn")?.addEventListener("click", async () => {
        const reason = document.getElementById("dt-cancel-reason").value.trim();
        const ok = await confirmDialog({
          title: "Cancel & Restock Order",
          message: `Cancel ${order.orderId} and atomically return its items to inventory? This cannot be undone.${order.status === "Delivered" ? " Note: order is marked Delivered." : ""}`,
          confirmText: "Cancel & Restock", variant: "crimson"
        });
        if (!ok) return;
        try {
          await cancelOrderAndRestockAtomic(order.id, reason);
          showToast("Order cancelled and stock restocked.", "success");
          detailModal.close();
        } catch (err) { showToast(err.message, "error"); }
      });
      detailModal.open();
    }

    function render() {
      const s = state.storeSettings;
      const sym = s.currencySymbol || "₹";
      const curIcon = getCurrencyIconClass(s.currency);
      const counts = { ALL: orders.length, Pending: 0, Confirmed: 0, Shipped: 0, Delivered: 0, Cancelled: 0 };
      let unverifiedUpi = 0;
      let activeRev = 0;
      orders.forEach((o) => {
        if (o.status in counts) counts[o.status] += 1;
        if (o.status !== "Cancelled") activeRev += Number(o.total) || 0;
        if (o.paymentMethod === "UPI" && !o.paymentVerified && o.status !== "Cancelled") unverifiedUpi += 1;
      });

      const needle = search.trim().toLowerCase();
      const phoneFilterNorm = fPhone ? normalizeIndianPhone(fPhone) : "";
      const filtered = orders.filter((o) => {
        if (fStatus !== "ALL" && o.status !== fStatus) return false;
        if (fCustomer && o.customerId !== fCustomer) return false;
        if (phoneFilterNorm && normalizeIndianPhone(o.phone) !== phoneFilterNorm) return false;
        if (!needle) return true;
        return [o.orderId, o.id, o.customerName, o.phone, o.whatsappNumber, o.upiTransactionId, o.couponCode, o.address?.city, o.address?.state]
          .some((v) => String(v || "").toLowerCase().includes(needle));
      });

      contentEl.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card clickable" data-st="Pending"><div class="kpi-top"><span class="kpi-label">Pending Confirmation</span><span class="kpi-icon gold"><i class="bi bi-clock"></i></span></div><div class="kpi-value">${counts.Pending}</div><div class="kpi-sub">${unverifiedUpi} unverified UPI</div></div>
          <div class="kpi-card clickable" data-st="Confirmed"><div class="kpi-top"><span class="kpi-label">Active Orders</span><span class="kpi-icon blue"><i class="bi bi-receipt"></i></span></div><div class="kpi-value">${counts.ALL - counts.Cancelled}</div><div class="kpi-sub">${counts.Shipped} shipped</div></div>
          <div class="kpi-card clickable" data-st="Delivered"><div class="kpi-top"><span class="kpi-label">Delivered</span><span class="kpi-icon emerald"><i class="bi bi-bag-check"></i></span></div><div class="kpi-value">${counts.Delivered}</div><div class="kpi-sub">${counts.Cancelled} cancelled</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Active Revenue</span><span class="kpi-icon gold"><i class="bi ${curIcon}"></i></span></div><div class="kpi-value">${esc(formatCurrency(activeRev, sym))}</div><div class="kpi-sub">All-time excl. cancelled</div></div>
        </div>

        <div class="admin-toolbar">
          <div class="tab-pills">
            ${["ALL", "Pending", "Confirmed", "Shipped", "Delivered", "Cancelled"].map((st) => `
              <button type="button" class="tab-pill ${fStatus === st ? "active" : ""}" data-st="${st}">
                ${st === "ALL" ? "All" : st} <span class="badge ${st === "Pending" && counts.Pending > 0 ? "badge-gold-solid" : "badge-neutral"}" style="padding:0.1rem 0.4rem;">${counts[st]}</span>
              </button>
            `).join("")}
          </div>
          <input type="search" id="ord-search" class="input input-sm" value="${esc(search)}" placeholder="Search Order ID, phone, UTR, city…" style="width:270px;" />
        </div>

        ${(fCustomer || fPhone || search || fStatus !== "ALL") ? `
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;">
            ${fCustomer ? `<span class="filter-chip">Customer UID: <span class="mono">${esc(fCustomer)}</span> <button type="button" id="clr-cust"><i class="bi bi-x-lg"></i></button></span>` : ""}
            ${fPhone ? `<span class="filter-chip">Phone: ${esc(fPhone)} <button type="button" id="clr-phone"><i class="bi bi-x-lg"></i></button></span>` : ""}
            <button type="button" class="btn btn-ghost btn-xs" id="clr-all-ord">Clear all filters</button>
          </div>
        ` : ""}

        <div class="card"><div class="data-table-wrap">
          ${filtered.length === 0 ? `<div class="empty-state"><h3>No orders match</h3><p>Try clearing filters or wait for new storefront orders.</p></div>` : `
            <table class="data-table">
              <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Payment</th><th style="text-align:right;">Total</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead>
              <tbody>
                ${filtered.map((o) => {
                  const first = o.items?.[0];
                  const locked = o.status === "Cancelled" || o.restocked;
                  return `
                    <tr>
                      <td>
                        <div class="mono fw-700 text-xs">${esc(o.orderId || o.id)}</div>
                        <div class="text-xs text-muted">${esc(formatDateTime(o.createdAt))}</div>
                        ${o.couponCode ? `<span class="badge badge-gold mono" style="margin-top:0.2rem;font-size:0.65rem;">${esc(o.couponCode)}</span>` : ""}
                      </td>
                      <td>
                        <div class="fw-600">${esc(o.customerName)}</div>
                        <div class="text-xs text-secondary">${esc(o.phone)} · ${esc(o.address?.city || "—")}</div>
                        ${o.whatsappConfirmed ? `<span class="badge badge-emerald" style="margin-top:0.2rem;font-size:0.64rem;"><i class="bi bi-whatsapp"></i> WA Confirmed</span>` : ""}
                      </td>
                      <td>
                        <div style="display:flex;align-items:center;gap:0.5rem;">
                          ${first?.imageUrl ? `<img src="${esc(sanitizeUrl(first.imageUrl))}" alt="" class="row-thumb" style="width:34px;height:42px;" />` : ""}
                          <div class="text-xs"><strong>${(o.items || []).length}</strong> item(s)<div class="text-muted">${esc(first?.title || "")}</div></div>
                        </div>
                      </td>
                      <td>
                        <div class="text-xs fw-600">${esc(o.paymentMethod || "COD")}</div>
                        ${o.paymentMethod === "UPI" ? (o.paymentVerified ? `<span class="badge badge-emerald" style="font-size:0.65rem;">Verified</span>` : `<span class="badge badge-gold" style="font-size:0.65rem;">Pending Verify</span>`) : ""}
                      </td>
                      <td style="text-align:right;" class="tnum fw-700">${esc(formatCurrency(o.total || 0, sym))}</td>
                      <td>
                        <span class="status-pill ${formatOrderStatusClass(o.status)}">${esc(o.status)}</span>
                        ${o.restocked ? `<div class="text-xs text-muted" style="margin-top:0.2rem;"><i class="bi bi-lock-fill"></i> Restocked</div>` : ""}
                      </td>
                      <td style="text-align:right;">
                        <div class="row-actions">
                          <button type="button" class="btn btn-outline btn-icon-sm" data-view="${esc(o.id)}" title="View Details"><i class="bi bi-eye"></i></button>
                          <button type="button" class="btn btn-outline btn-icon-sm" data-inv="${esc(o.id)}" title="Print Invoice"><i class="bi bi-printer"></i></button>
                          <a href="${esc(buildAdminStatusWhatsAppUrl(o, o.status, s))}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-icon-sm" title="WhatsApp Update"><i class="bi bi-whatsapp"></i></a>
                          <button type="button" class="btn btn-outline-crimson btn-icon-sm" data-can="${esc(o.id)}" ${locked ? "disabled" : ""} title="Cancel & Restock"><i class="bi bi-arrow-counterclockwise"></i></button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          `}
        </div></div>
      `;

      contentEl.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => { fStatus = b.dataset.st; syncUrl(); render(); }));
      document.getElementById("ord-search").addEventListener("input", (e) => { search = e.target.value; syncUrl(); render(); });
      document.getElementById("clr-cust")?.addEventListener("click", () => { fCustomer = ""; syncUrl(); render(); });
      document.getElementById("clr-phone")?.addEventListener("click", () => { fPhone = ""; syncUrl(); render(); });
      document.getElementById("clr-all-ord")?.addEventListener("click", () => { fStatus = "ALL"; search = ""; fCustomer = ""; fPhone = ""; syncUrl(); render(); });
      contentEl.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => openDetail(b.dataset.view)));
      contentEl.querySelectorAll("[data-inv]").forEach((b) => b.addEventListener("click", () => openInvoice(orders.find((x) => x.id === b.dataset.inv))));
      contentEl.querySelectorAll("[data-can]").forEach((b) => b.addEventListener("click", () => openDetail(b.dataset.can)));
    }
  }
});
