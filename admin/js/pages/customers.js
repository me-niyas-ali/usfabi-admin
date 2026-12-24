// admin/js/pages/customers.js
import { initAdminShell } from "../components/adminShell.js";
import { subscribeUnifiedCustomers } from "../../../shared/services/customerService.js";
import { esc, formatCurrency, formatDateTime, formatOrderStatusClass, getCurrencyIconClass } from "../../../shared/utils/formatters.js";
import { buildCustomerGreetingWhatsAppUrl } from "../../../shared/utils/whatsapp.js";
import { createModal } from "../../../shared/utils/dom.js";

initAdminShell({
  pageKey: "customers",
  title: "Customers",
  onAuthorized: ({ contentEl, state, registerCleanup }) => {
    let customers = [];
    let segment = "ALL";
    let search = "";
    const detailModal = createModal({ title: "Customer Profile", size: "lg" });

    registerCleanup(subscribeUnifiedCustomers(({ customers: list }) => {
      customers = list;
      render();
    }));

    function ordersHref(c) {
      if (c.phone) return `./orders.html?phone=${encodeURIComponent(c.phone)}`;
      if (c.uid) return `./orders.html?customer=${encodeURIComponent(c.uid)}`;
      return `./orders.html?search=${encodeURIComponent(c.name || "")}`;
    }

    function openDetail(c) {
      const s = state.storeSettings;
      const sym = s.currencySymbol || "₹";
      const addr = c.address || {};
      detailModal.setTitle(c.name || "Customer");
      detailModal.setBody(`
        <div style="display:flex;flex-direction:column;gap:1.1rem;">
          <div class="grid-2-col">
            <div class="card card-pad" style="background:var(--bg-main);">
              <div class="eyebrow" style="color:var(--text-muted);margin-bottom:0.35rem;">Contact & Address</div>
              <div class="text-sm">${c.phone ? `<a href="tel:${esc(c.phone)}" style="text-decoration:underline;">${esc(c.phone)}</a>` : "No phone"}</div>
              ${c.email ? `<div class="text-xs text-secondary">${esc(c.email)}</div>` : ""}
              <div class="text-xs text-secondary" style="margin-top:0.4rem;">${esc([addr.street, addr.landmark, addr.city, addr.state, addr.pinCode].filter(Boolean).join(", ") || "No saved address")}</div>
            </div>
            <div class="card card-pad" style="background:var(--bg-main);">
              <div class="eyebrow" style="color:var(--text-muted);margin-bottom:0.35rem;">Lifetime Summary</div>
              <div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.4rem;">
                ${c.isRegistered ? `<span class="badge badge-dark">Registered</span>` : `<span class="badge badge-neutral">Guest Buyer</span>`}
                ${c.isRepeatBuyer ? `<span class="badge badge-gold">Repeat Buyer</span>` : ""}
              </div>
              <div class="text-sm">Orders: <strong>${c.orderCount}</strong> (${c.cancelledOrderCount} cancelled)</div>
              <div class="text-sm">Active Spend: <strong class="tnum">${esc(formatCurrency(c.totalSpend, sym))}</strong></div>
              <div class="text-xs text-muted">Last activity: ${c.lastActivity ? esc(formatDateTime(new Date(c.lastActivity), false)) : "—"}</div>
            </div>
          </div>
          <div class="data-table-wrap" style="border:1px solid var(--border-color);border-radius:var(--radius-md);">
            <table class="data-table">
              <thead><tr><th>Order ID</th><th>Date</th><th>Payment</th><th>Status</th><th style="text-align:right;">Total</th></tr></thead>
              <tbody>
                ${c.orders.length === 0 ? `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:1.5rem;">No orders yet.</td></tr>`
                  : c.orders.map((o) => `
                    <tr>
                      <td><a href="./orders.html?search=${encodeURIComponent(o.orderId || o.id)}" class="mono fw-600 text-xs" style="text-decoration:underline;">${esc(o.orderId || o.id)}</a></td>
                      <td class="text-xs text-muted">${esc(formatDateTime(o.createdAt, false))}</td>
                      <td class="text-xs">${esc(o.paymentMethod || "COD")}</td>
                      <td><span class="status-pill ${formatOrderStatusClass(o.status)}">${esc(o.status)}</span></td>
                      <td style="text-align:right;" class="tnum fw-600">${esc(formatCurrency(o.total || 0, sym))}</td>
                    </tr>
                  `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `);
      detailModal.setFooter(`
        ${c.phone ? `<a href="${esc(buildCustomerGreetingWhatsAppUrl(c, s))}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-sm"><i class="bi bi-whatsapp"></i> WhatsApp Greeting</a>` : ""}
        <a href="${esc(ordersHref(c))}" class="btn btn-dark btn-sm">View Orders</a>
      `);
      detailModal.open();
    }

    function render() {
      const s = state.storeSettings;
      const sym = s.currencySymbol || "₹";
      const curIcon = getCurrencyIconClass(s.currency);
      const regCnt = customers.filter((c) => c.isRegistered).length;
      const repCnt = customers.filter((c) => c.isRepeatBuyer).length;
      const totSpend = customers.reduce((sum, c) => sum + (Number(c.totalSpend) || 0), 0);

      const needle = search.trim().toLowerCase();
      const filtered = customers.filter((c) => {
        if (segment === "REGISTERED" && !c.isRegistered) return false;
        if (segment === "GUEST" && c.isRegistered) return false;
        if (segment === "REPEAT" && !c.isRepeatBuyer) return false;
        if (!needle) return true;
        return [c.name, c.phone, c.whatsappNumber, c.email, c.city, c.state].some((v) => String(v || "").toLowerCase().includes(needle));
      });

      contentEl.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Total Customers</span><span class="kpi-icon"><i class="bi bi-people"></i></span></div><div class="kpi-value">${customers.length}</div><div class="kpi-sub">${regCnt} registered · ${customers.length - regCnt} guest</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Registered</span><span class="kpi-icon blue"><i class="bi bi-person-check"></i></span></div><div class="kpi-value">${regCnt}</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Repeat Buyers</span><span class="kpi-icon gold"><i class="bi bi-arrow-repeat"></i></span></div><div class="kpi-value">${repCnt}</div><div class="kpi-sub">2+ orders placed</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Customer Spend</span><span class="kpi-icon emerald"><i class="bi ${curIcon}"></i></span></div><div class="kpi-value">${esc(formatCurrency(totSpend, sym))}</div><div class="kpi-sub">Excl. cancelled orders</div></div>
        </div>

        <div class="admin-toolbar">
          <div class="tab-pills">
            ${[["ALL", "All"], ["REGISTERED", "Registered"], ["GUEST", "Guests"], ["REPEAT", "Repeat Buyers"]].map(([k, lbl]) => `
              <button type="button" class="tab-pill ${segment === k ? "active" : ""}" data-seg="${k}">${lbl}</button>
            `).join("")}
          </div>
          <input type="search" id="cust-search" class="input input-sm" value="${esc(search)}" placeholder="Search name, phone, email, city…" style="width:260px;" />
        </div>

        <div class="card"><div class="data-table-wrap">
          ${filtered.length === 0 ? `<div class="empty-state"><h3>No matching customers</h3></div>` : `
            <table class="data-table">
              <thead><tr><th>Customer</th><th>Phone</th><th>Segment</th><th>Location</th><th style="text-align:right;">Orders</th><th style="text-align:right;">Spend</th><th>Last Activity</th><th style="text-align:right;">Actions</th></tr></thead>
              <tbody>
                ${filtered.map((c) => `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:0.65rem;">
                        <div style="width:34px;height:34px;border-radius:50%;background:${c.isRegistered ? "var(--bg-obsidian)" : "var(--bg-subtle)"};color:${c.isRegistered ? "var(--accent-gold)" : "var(--text-secondary)"};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:0.82rem;flex-shrink:0;">${esc((c.name || "C").charAt(0).toUpperCase())}</div>
                        <div>
                          <button type="button" style="background:0;border:0;padding:0;font-weight:600;text-align:left;cursor:pointer;" data-view="${esc(c.key)}">${esc(c.name)}</button>
                          <div class="text-xs text-muted">${esc(c.email || "—")}</div>
                        </div>
                      </div>
                    </td>
                    <td class="text-sm tnum">${esc(c.phone || "—")}</td>
                    <td>${c.isRegistered ? `<span class="badge badge-dark">Registered</span>` : `<span class="badge badge-neutral">Guest</span>`} ${c.isRepeatBuyer ? `<span class="badge badge-gold">Repeat</span>` : ""}</td>
                    <td class="text-xs text-secondary">${esc([c.city, c.state].filter(Boolean).join(", ") || "—")}</td>
                    <td style="text-align:right;" class="tnum"><strong>${c.orderCount}</strong>${c.cancelledOrderCount ? `<div class="text-xs text-muted">${c.cancelledOrderCount} cancelled</div>` : ""}</td>
                    <td style="text-align:right;" class="tnum fw-600">${esc(formatCurrency(c.totalSpend, sym))}</td>
                    <td class="text-xs text-muted">${c.lastActivity ? esc(formatDateTime(new Date(c.lastActivity), false)) : "—"}</td>
                    <td style="text-align:right;"><div class="row-actions">
                      <button type="button" class="btn btn-outline btn-icon-sm" data-view="${esc(c.key)}" title="Details"><i class="bi bi-eye"></i></button>
                      <a href="${esc(ordersHref(c))}" class="btn btn-outline btn-icon-sm" title="Orders"><i class="bi bi-receipt"></i></a>
                      ${c.phone ? `<a href="${esc(buildCustomerGreetingWhatsAppUrl(c, s))}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-icon-sm" title="WhatsApp Greeting"><i class="bi bi-whatsapp"></i></a>` : ""}
                    </div></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          `}
        </div></div>
      `;

      contentEl.querySelectorAll("[data-seg]").forEach((b) => b.addEventListener("click", () => { segment = b.dataset.seg; render(); }));
      document.getElementById("cust-search").addEventListener("input", (e) => { search = e.target.value; render(); });
      contentEl.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => openDetail(customers.find((c) => c.key === b.dataset.view))));
    }
  }
});
