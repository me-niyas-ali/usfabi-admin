// admin/js/pages/reports.js
// Comprehensive 6-tab Business Intelligence & Revenue Accounting suite with CSV export & Print.

import { initAdminShell } from "../components/adminShell.js";
import { renderSimpleBarChart } from "../components/charts.js";
import { subscribeAllOrders } from "../../../shared/services/orderService.js";
import { subscribeAllProducts } from "../../../shared/services/productService.js";
import { subscribeAllReturns } from "../../../shared/services/returnService.js";
import { subscribeUnifiedCustomers } from "../../../shared/services/customerService.js";
import {
  esc, formatCurrency, formatDateTime, getDateRangeBounds, getTotalStock, downloadCsv, toDate
} from "../../../shared/utils/formatters.js";

initAdminShell({
  pageKey: "reports",
  title: "Reports & Analytics",
  onAuthorized: ({ contentEl, state, registerCleanup, setTopbarActions, showToast }) => {
    let orders = [];
    let products = [];
    let returns = [];
    let customers = [];
    let preset = "30d";
    let customStart = "";
    let customEnd = "";
    let gstRate = 0;
    let activeTab = "sales";
    let granularity = "daily";

    let lastExportFn = () => {};

    setTopbarActions(`
      <button type="button" class="btn btn-outline btn-sm no-print" id="rep-export"><i class="bi bi-download"></i> Export CSV</button>
      <button type="button" class="btn btn-dark btn-sm no-print" id="rep-print"><i class="bi bi-printer"></i> Print Report</button>
    `);
    document.getElementById("rep-export").addEventListener("click", () => { lastExportFn(); showToast("CSV exported.", "success"); });
    document.getElementById("rep-print").addEventListener("click", () => window.print());

    registerCleanup(subscribeAllOrders((l) => { orders = l; render(); }));
    registerCleanup(subscribeAllProducts((l) => { products = l; render(); }));
    registerCleanup(subscribeAllReturns((l) => { returns = l; render(); }));
    registerCleanup(subscribeUnifiedCustomers(({ customers: l }) => { customers = l; render(); }));

    function inRange(val) {
      const { start, end } = getDateRangeBounds(preset, customStart, customEnd);
      if (!start && !end) return true;
      const d = toDate(val);
      if (!d) return false;
      if (start && d < start) return false;
      if (end && d > end) return false;
      return true;
    }

    function periodKey(dateObj) {
      if (granularity === "yearly") return String(dateObj.getFullYear());
      if (granularity === "monthly") return dateObj.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
      if (granularity === "weekly") {
        const tmp = new Date(dateObj);
        const day = tmp.getDay();
        tmp.setDate(tmp.getDate() - day);
        return `Wk ${tmp.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}`;
      }
      return dateObj.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });
    }

    function render() {
      const sym = state.storeSettings.currencySymbol || "₹";
      const rangedOrders = orders.filter((o) => inRange(o.createdAt));
      const activeOrders = rangedOrders.filter((o) => o.status !== "Cancelled");
      const cancelledOrders = rangedOrders.filter((o) => o.status === "Cancelled");
      const rangedReturns = returns.filter((r) => inRange(r.updatedAt || r.createdAt));

      const gross = activeOrders.reduce((s, o) => s + (Number(o.subtotal) || 0), 0);
      const discounts = activeOrders.reduce((s, o) => s + (Number(o.discountAmount) || 0), 0);
      const orderRevenue = activeOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
      const refunds = rangedReturns.filter((r) => r.refundStatus === "Refunded").reduce((s, r) => s + (Number(r.refundAmount) || 0), 0);
      const net = Math.max(0, orderRevenue - refunds);
      const tax = gstRate > 0 ? (net * gstRate) / (100 + gstRate) : 0;
      const cancelledVal = cancelledOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);

      // Build datasets per tab
      const pMap = new Map(products.map((p) => [p.id, p]));
      let tabContentHtml = "";
      let chartConfig = null;

      if (activeTab === "sales") {
        const buckets = new Map();
        activeOrders.forEach((o) => {
          const d = toDate(o.createdAt);
          if (!d) return;
          const k = periodKey(d);
          const cur = buckets.get(k) || { period: k, orders: 0, gross: 0, discounts: 0, revenue: 0 };
          cur.orders += 1;
          cur.gross += Number(o.subtotal) || 0;
          cur.discounts += Number(o.discountAmount) || 0;
          cur.revenue += Number(o.total) || 0;
          buckets.set(k, cur);
        });
        const rows = Array.from(buckets.values());
        lastExportFn = () => downloadCsv(`sales-report-${preset}.csv`, ["Period", "Orders", "Gross Sales", "Discounts", "Active Revenue"], rows.map((r) => [r.period, r.orders, r.gross, r.discounts, r.revenue]));
        chartConfig = { labels: rows.map((r) => r.period), values: rows.map((r) => Math.round(r.revenue * 100) / 100), color: "#D4A11E", currencySymbol: sym };
        tabContentHtml = `
          <div style="padding:1rem 1.25rem;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border-color);flex-wrap:wrap;gap:0.5rem;">
            <strong class="text-sm">Sales by Period</strong>
            <select id="rep-gran" class="select select-sm no-print" style="width:140px;">
              ${["daily", "weekly", "monthly", "yearly"].map((g) => `<option value="${g}" ${granularity === g ? "selected" : ""}>${g[0].toUpperCase() + g.slice(1)}</option>`).join("")}
            </select>
          </div>
          <div style="padding:1rem 1.25rem;"><div style="height:240px;"><canvas id="rep-chart"></canvas></div></div>
          <div class="data-table-wrap"><table class="data-table">
            <thead><tr><th>Period</th><th style="text-align:right;">Orders</th><th style="text-align:right;">Gross Sales</th><th style="text-align:right;">Discounts</th><th style="text-align:right;">Active Revenue</th></tr></thead>
            <tbody>${rows.length === 0 ? `<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text-muted);">No sales data in selected period.</td></tr>`
              : rows.map((r) => `<tr><td><strong>${esc(r.period)}</strong></td><td style="text-align:right;" class="tnum">${r.orders}</td><td style="text-align:right;" class="tnum">${esc(formatCurrency(r.gross, sym))}</td><td style="text-align:right;" class="tnum text-crimson">${esc(formatCurrency(r.discounts, sym))}</td><td style="text-align:right;" class="tnum fw-700">${esc(formatCurrency(r.revenue, sym))}</td></tr>`).join("")}</tbody>
          </table></div>
        `;
      } else if (activeTab === "products") {
        const map = new Map();
        activeOrders.forEach((o) => (o.items || []).forEach((i) => {
          const p = pMap.get(i.productId);
          const k = i.productId || i.title;
          const prev = map.get(k) || { title: `${i.title || "Item"} (${i.color || "—"})`, category: p?.category || i.category || "Removed Product", styleCode: p?.styleCode || "—", units: 0, rev: 0 };
          prev.units += Number(i.quantity) || 1;
          prev.rev += (Number(i.price) || 0) * (Number(i.quantity) || 1);
          map.set(k, prev);
        }));
        const rows = Array.from(map.values()).sort((a, b) => b.rev - a.rev);
        lastExportFn = () => downloadCsv(`product-sales-${preset}.csv`, ["Colourway", "Category", "Style Code", "Units Sold", "Revenue"], rows.map((r) => [r.title, r.category, r.styleCode, r.units, r.rev]));
        tabContentHtml = `<div class="data-table-wrap"><table class="data-table">
          <thead><tr><th>Colourway</th><th>Category</th><th>Style Code</th><th style="text-align:right;">Units Sold</th><th style="text-align:right;">Revenue</th></tr></thead>
          <tbody>${rows.length === 0 ? `<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text-muted);">No product sales.</td></tr>`
            : rows.map((r) => `<tr><td class="fw-600">${esc(r.title)}</td><td>${esc(r.category)}</td><td><span class="mono badge badge-neutral">${esc(r.styleCode)}</span></td><td style="text-align:right;" class="tnum">${r.units}</td><td style="text-align:right;" class="tnum fw-700">${esc(formatCurrency(r.rev, sym))}</td></tr>`).join("")}</tbody>
        </table></div>`;
      } else if (activeTab === "categories") {
        const map = new Map();
        activeOrders.forEach((o) => (o.items || []).forEach((i) => {
          const cat = pMap.get(i.productId)?.category || i.category || "Other";
          const prev = map.get(cat) || { category: cat, units: 0, rev: 0 };
          prev.units += Number(i.quantity) || 1;
          prev.rev += (Number(i.price) || 0) * (Number(i.quantity) || 1);
          map.set(cat, prev);
        }));
        const rows = Array.from(map.values()).sort((a, b) => b.rev - a.rev);
        lastExportFn = () => downloadCsv(`category-sales-${preset}.csv`, ["Category", "Units Sold", "Revenue"], rows.map((r) => [r.category, r.units, r.rev]));
        chartConfig = { labels: rows.map((r) => r.category), values: rows.map((r) => Math.round(r.rev * 100) / 100), color: "#151412", currencySymbol: sym };
        tabContentHtml = `
          <div style="padding:1rem 1.25rem;"><div style="height:240px;"><canvas id="rep-chart"></canvas></div></div>
          <div class="data-table-wrap"><table class="data-table">
            <thead><tr><th>Category</th><th style="text-align:right;">Units Sold</th><th style="text-align:right;">Revenue</th></tr></thead>
            <tbody>${rows.length === 0 ? `<tr><td colspan="3" style="text-align:center;padding:2rem;color:var(--text-muted);">No category sales.</td></tr>`
              : rows.map((r) => `<tr><td class="fw-600">${esc(r.category)}</td><td style="text-align:right;" class="tnum">${r.units}</td><td style="text-align:right;" class="tnum fw-700">${esc(formatCurrency(r.rev, sym))}</td></tr>`).join("")}</tbody>
          </table></div>
        `;
      } else if (activeTab === "inventory") {
        const rows = products.map((p) => {
          const units = getTotalStock(p.sizes);
          return { title: p.title, color: p.color || "", category: p.category || "", styleCode: p.styleCode || "", units, price: Number(p.price) || 0, valuation: units * (Number(p.price) || 0) };
        }).sort((a, b) => a.units - b.units);
        const totUnits = rows.reduce((s, r) => s + r.units, 0);
        const totVal = rows.reduce((s, r) => s + r.valuation, 0);
        lastExportFn = () => downloadCsv(`inventory-valuation.csv`, ["Title", "Color", "Category", "Style Code", "Units", "Unit Price", "Retail Value"], rows.map((r) => [r.title, r.color, r.category, r.styleCode, r.units, r.price, r.valuation]));
        tabContentHtml = `
          <div style="padding:1rem 1.25rem;border-bottom:1px solid var(--border-color);display:flex;gap:2rem;flex-wrap:wrap;font-size:0.9rem;">
            <div>Live Stock Units: <strong>${totUnits}</strong></div>
            <div>Retail Inventory Valuation: <strong class="tnum">${esc(formatCurrency(totVal, sym))}</strong></div>
          </div>
          <div class="data-table-wrap"><table class="data-table">
            <thead><tr><th>Colourway</th><th>Category</th><th style="text-align:right;">Units</th><th style="text-align:right;">Unit Price</th><th style="text-align:right;">Valuation</th></tr></thead>
            <tbody>${rows.map((r) => `<tr><td class="fw-600">${esc(r.title)} <span class="text-xs text-muted">${esc(r.color)}</span></td><td>${esc(r.category)}</td><td style="text-align:right;" class="tnum ${r.units === 0 ? "text-crimson fw-700" : ""}">${r.units}</td><td style="text-align:right;" class="tnum">${esc(formatCurrency(r.price, sym))}</td><td style="text-align:right;" class="tnum fw-600">${esc(formatCurrency(r.valuation, sym))}</td></tr>`).join("")}</tbody>
          </table></div>
        `;
      } else if (activeTab === "customers") {
        // Show full directory consistently (no silent 100-row mismatch vs CSV)
        const rows = [...customers].sort((a, b) => b.totalSpend - a.totalSpend);
        lastExportFn = () => downloadCsv(`customer-report.csv`, ["Name", "Email", "Phone", "Type", "City", "Orders", "Active Spend"], rows.map((c) => [c.name, c.email, c.phone, c.isRegistered ? "Registered" : "Guest", c.city, c.orderCount, c.totalSpend]));
        tabContentHtml = `<div class="data-table-wrap"><table class="data-table">
          <thead><tr><th>Customer</th><th>Type</th><th>City</th><th style="text-align:right;">Orders</th><th style="text-align:right;">Lifetime Spend</th></tr></thead>
          <tbody>${rows.length === 0 ? `<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text-muted);">No customers yet.</td></tr>`
            : rows.map((c) => `<tr><td class="fw-600">${esc(c.name)}<div class="text-xs text-muted">${esc(c.phone || c.email || "")}</div></td><td>${c.isRegistered ? "Registered" : "Guest"}</td><td>${esc(c.city || "—")}</td><td style="text-align:right;" class="tnum">${c.orderCount}</td><td style="text-align:right;" class="tnum fw-700">${esc(formatCurrency(c.totalSpend, sym))}</td></tr>`).join("")}</tbody>
        </table></div>`;
      } else if (activeTab === "returns") {
        lastExportFn = () => downloadCsv(`returns-report-${preset}.csv`, ["Order ID", "Date", "Type", "Item", "Reason", "Status", "Refund Status", "Refund Amount"], rangedReturns.map((r) => [r.orderId, formatDateTime(r.createdAt, false), r.requestType, r.item?.title || "", r.reason, r.status, r.refundStatus, r.refundAmount || 0]));
        tabContentHtml = `<div class="data-table-wrap"><table class="data-table">
          <thead><tr><th>Order</th><th>Date</th><th>Type</th><th>Item</th><th>Status / Refund</th><th style="text-align:right;">Refund Amount</th></tr></thead>
          <tbody>${rangedReturns.length === 0 ? `<tr><td colspan="6" style="text-align:center;padding:2rem;color:var(--text-muted);">No returns in selected range.</td></tr>`
            : rangedReturns.map((r) => `<tr><td class="mono text-xs fw-600">${esc(r.orderId)}</td><td class="text-xs text-muted">${esc(formatDateTime(r.createdAt, false))}</td><td>${esc(r.requestType)}</td><td>${esc(r.item?.title || "Item")}</td><td>${esc(r.status)} · ${esc(r.refundStatus || "—")}</td><td style="text-align:right;" class="tnum fw-600">${esc(formatCurrency(r.refundAmount || 0, sym))}</td></tr>`).join("")}</tbody>
        </table></div>`;
      }

      contentEl.innerHTML = `
        <div class="admin-toolbar no-print">
          <div class="tab-pills">
            ${[["today", "Today"], ["yesterday", "Yesterday"], ["7d", "7 Days"], ["30d", "30 Days"], ["year", "This Year"], ["all", "All Time"], ["custom", "Custom"]].map(([k, lbl]) => `<button type="button" class="tab-pill ${preset === k ? "active" : ""}" data-pre="${k}">${lbl}</button>`).join("")}
          </div>
          <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
            ${preset === "custom" ? `<input type="date" id="r-s" class="input input-sm" value="${esc(customStart)}" /><input type="date" id="r-e" class="input input-sm" value="${esc(customEnd)}" />` : ""}
            <select id="r-gst" class="select select-sm" style="width:150px;" title="Estimated inclusive GST">
              ${[0, 5, 12, 18].map((r) => `<option value="${r}" ${gstRate === r ? "selected" : ""}>Est. GST: ${r}%</option>`).join("")}
            </select>
          </div>
        </div>

        <div class="kpi-grid cols-6">
          <div class="kpi-card"><div class="kpi-label">Gross Sales</div><div class="kpi-value" style="font-size:1.3rem;">${esc(formatCurrency(gross, sym))}</div></div>
          <div class="kpi-card"><div class="kpi-label">Discounts</div><div class="kpi-value" style="font-size:1.3rem;color:var(--accent-crimson);">−${esc(formatCurrency(discounts, sym))}</div></div>
          <div class="kpi-card"><div class="kpi-label">Refunds</div><div class="kpi-value" style="font-size:1.3rem;color:var(--accent-crimson);">−${esc(formatCurrency(refunds, sym))}</div></div>
          <div class="kpi-card"><div class="kpi-label">Est. Tax (${gstRate}%)</div><div class="kpi-value" style="font-size:1.3rem;">${esc(formatCurrency(tax, sym))}</div></div>
          <div class="kpi-card" style="border-color:var(--accent-gold);"><div class="kpi-label">Net Revenue</div><div class="kpi-value" style="font-size:1.3rem;">${esc(formatCurrency(net, sym))}</div></div>
          <div class="kpi-card"><div class="kpi-label">Cancelled (Excl.)</div><div class="kpi-value" style="font-size:1.3rem;color:var(--text-muted);">${esc(formatCurrency(cancelledVal, sym))}</div></div>
        </div>

        <div class="tab-pills no-print">
          ${[["sales", "Sales"], ["products", "Product Sales"], ["categories", "Category Sales"], ["inventory", "Inventory Valuation"], ["customers", "Customer Report"], ["returns", "Returns & Refunds"]].map(([k, lbl]) => `<button type="button" class="tab-pill ${activeTab === k ? "active" : ""}" data-rtab="${k}">${lbl}</button>`).join("")}
        </div>

        <div class="card">${tabContentHtml}</div>
      `;

      contentEl.querySelectorAll("[data-pre]").forEach((b) => b.addEventListener("click", () => { preset = b.dataset.pre; render(); }));
      contentEl.querySelectorAll("[data-rtab]").forEach((b) => b.addEventListener("click", () => { activeTab = b.dataset.rtab; render(); }));
      document.getElementById("r-s")?.addEventListener("change", (e) => { customStart = e.target.value; render(); });
      document.getElementById("r-e")?.addEventListener("change", (e) => { customEnd = e.target.value; render(); });
      document.getElementById("r-gst")?.addEventListener("change", (e) => { gstRate = Number(e.target.value); render(); });
      document.getElementById("rep-gran")?.addEventListener("change", (e) => { granularity = e.target.value; render(); });

      if (chartConfig) renderSimpleBarChart(document.getElementById("rep-chart"), chartConfig);
    }
  }
});
