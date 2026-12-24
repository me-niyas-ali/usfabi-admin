// admin/js/pages/dashboard.js
// Desktop Operations Dashboard — reuses customerService.buildUnifiedCustomers,
// shared getDateRangeBounds, consistent low-stock (1..3 units) rule, and dynamic currency icons.

import { initAdminShell } from "../components/adminShell.js";
import { renderSalesOverviewChart, renderStatusDoughnutChart } from "../components/charts.js";
import { subscribeDashboardData } from "../../../shared/services/dashboardService.js";
import { buildUnifiedCustomers } from "../../../shared/services/customerService.js";
import {
  esc,
  formatCurrency,
  formatDateTime,
  formatOrderStatusClass,
  getCurrencyIconClass,
  getDateRangeBounds,
  getSizeEntries,
  getTotalStock,
  isProductLowStock,
  sanitizeUrl,
  toDate
} from "../../../shared/utils/formatters.js";

initAdminShell({
  pageKey: "dashboard",
  title: "Dashboard",
  topbarActionsHtml: `<a href="./products.html?new=1" class="btn btn-dark btn-sm"><i class="bi bi-plus-lg"></i> Add Product</a>`,
  onAuthorized: ({ contentEl, state, registerCleanup, onSettingsChange }) => {
    let orders = [];
    let products = [];
    let users = [];
    let loading = true;
    let preset = "30d";
    let customStart = "";
    let customEnd = "";

    const unsub = subscribeDashboardData((data) => {
      orders = data.orders;
      products = data.products;
      users = data.users;
      loading = data.loading;
      render();
    });
    registerCleanup(unsub);
    registerCleanup(onSettingsChange(() => render()));

    function buildSeries(activeOrders, start, end) {
      const buckets = new Map();
      const spanDays = start && end ? Math.max(1, Math.round((end - start) / 86400000)) : 90;
      const mode = spanDays <= 1 ? "hour" : spanDays <= 62 ? "day" : "month";

      if (mode === "hour") {
        for (let h = 0; h < 24; h++) {
          const key = String(h).padStart(2, "0") + ":00";
          buckets.set(key, { revenue: 0, orders: 0 });
        }
      } else if (mode === "day" && start && end) {
        const cur = new Date(start);
        while (cur <= end) {
          const key = cur.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
          buckets.set(key, { revenue: 0, orders: 0 });
          cur.setDate(cur.getDate() + 1);
        }
      }

      activeOrders.forEach((o) => {
        const d = toDate(o.createdAt);
        if (!d) return;
        let key = "";
        if (mode === "hour") key = String(d.getHours()).padStart(2, "0") + ":00";
        else if (mode === "day") key = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
        else key = d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
        const cur = buckets.get(key) || { revenue: 0, orders: 0 };
        cur.revenue += Number(o.total) || 0;
        cur.orders += 1;
        buckets.set(key, cur);
      });

      const labels = Array.from(buckets.keys());
      return {
        labels,
        revenue: labels.map((k) => Math.round(buckets.get(k).revenue * 100) / 100),
        orders: labels.map((k) => buckets.get(k).orders)
      };
    }

    function render() {
      const s = state.storeSettings;
      const sym = s.currencySymbol || "₹";
      const curIcon = getCurrencyIconClass(s.currency);
      const { start, end } = getDateRangeBounds(preset, customStart, customEnd);

      const rangedOrders = orders.filter((o) => {
        if (!start && !end) return true;
        const d = toDate(o.createdAt);
        if (!d) return false; // Consistent with Reports: exclude undated docs from bounded ranges
        if (start && d < start) return false;
        if (end && d > end) return false;
        return true;
      });

      const activeOrders = rangedOrders.filter((o) => o.status !== "Cancelled");
      const cancelledOrders = rangedOrders.filter((o) => o.status === "Cancelled");
      const pendingOrders = rangedOrders.filter((o) => o.status === "Pending");

      const activeRevenue = activeOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
      const totalRevenue = rangedOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
      const gmv = activeOrders.reduce((sum, o) => sum + (Number(o.subtotal) || 0), 0);
      const discounts = activeOrders.reduce((sum, o) => sum + (Number(o.discountAmount) || 0), 0);
      const shipping = activeOrders.reduce((sum, o) => sum + (Number(o.shippingFee) || 0), 0);
      const cancelledValue = cancelledOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
      const codTotal = activeOrders.filter((o) => o.paymentMethod === "COD").reduce((sum, o) => sum + (Number(o.total) || 0), 0);
      const upiTotal = activeOrders.filter((o) => o.paymentMethod === "UPI").reduce((sum, o) => sum + (Number(o.total) || 0), 0);
      const aov = activeOrders.length > 0 ? activeRevenue / activeOrders.length : 0;

      const statusCounts = { Pending: 0, Confirmed: 0, Shipped: 0, Delivered: 0, Cancelled: 0 };
      rangedOrders.forEach((o) => { if (o.status in statusCounts) statusCounts[o.status] += 1; });

      const activeProductsCount = products.filter((p) => p.isActive).length;
      const lowStockProducts = products.filter((p) => isProductLowStock(p, 3));
      const outStockProducts = products.filter((p) => getTotalStock(p.sizes) === 0);
      const unifiedCustomers = buildUnifiedCustomers(users, orders);

      // Best-selling products (non-cancelled ranged orders)
      const sellerMap = new Map();
      activeOrders.forEach((o) => {
        (Array.isArray(o.items) ? o.items : []).forEach((item) => {
          const key = item.productId || item.title;
          const prev = sellerMap.get(key) || { title: item.title || "Item", color: item.color || "", units: 0, revenue: 0 };
          prev.units += Number(item.quantity) || 1;
          prev.revenue += (Number(item.price) || 0) * (Number(item.quantity) || 1);
          sellerMap.set(key, prev);
        });
      });
      const bestSellers = Array.from(sellerMap.values()).sort((a, b) => b.units - a.units || b.revenue - a.revenue).slice(0, 5);

      const lowAlerts = [...lowStockProducts, ...outStockProducts]
        .sort((a, b) => getTotalStock(a.sizes) - getTotalStock(b.sizes))
        .slice(0, 8);

      const recentOrders = [...rangedOrders]
        .sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0))
        .slice(0, 6);

      const recentCustomers = unifiedCustomers.slice(0, 6);

      if (loading && products.length === 0 && orders.length === 0) {
        contentEl.innerHTML = `<div class="card card-pad" style="text-align:center;padding:4rem;"><div class="spinner spinner-lg"></div><p class="text-sm text-secondary" style="margin-top:0.75rem;">Loading live metrics…</p></div>`;
        return;
      }

      contentEl.innerHTML = `
        <div class="admin-toolbar">
          <div class="tab-pills">
            ${[
              ["today", "Today"], ["yesterday", "Yesterday"], ["7d", "Last 7 Days"],
              ["30d", "Last 30 Days"], ["all", "All Time"], ["custom", "Custom"]
            ].map(([k, lbl]) => `<button type="button" class="tab-pill ${preset === k ? "active" : ""}" data-preset="${k}">${lbl}</button>`).join("")}
          </div>
          ${preset === "custom" ? `
            <div style="display:flex;align-items:center;gap:0.5rem;">
              <input type="date" id="d-start" class="input input-sm" value="${esc(customStart)}" />
              <span class="text-xs text-muted">to</span>
              <input type="date" id="d-end" class="input input-sm" value="${esc(customEnd)}" />
            </div>
          ` : `<span class="badge badge-emerald"><i class="bi bi-broadcast"></i> Live Firestore Sync</span>`}
        </div>

        <div class="kpi-grid">
          <a href="./orders.html" class="kpi-card clickable">
            <div class="kpi-top"><span class="kpi-label">Active Revenue</span><span class="kpi-icon gold"><i class="bi ${curIcon}"></i></span></div>
            <div class="kpi-value">${esc(formatCurrency(activeRevenue, sym))}</div>
            <div class="kpi-sub">Excludes cancelled orders</div>
          </a>
          <a href="./orders.html" class="kpi-card clickable">
            <div class="kpi-top"><span class="kpi-label">Total Revenue (All)</span><span class="kpi-icon"><i class="bi bi-graph-up-arrow"></i></span></div>
            <div class="kpi-value">${esc(formatCurrency(totalRevenue, sym))}</div>
            <div class="kpi-sub">Includes ${cancelledOrders.length} cancelled</div>
          </a>
          <a href="./orders.html" class="kpi-card clickable">
            <div class="kpi-top"><span class="kpi-label">Total Orders</span><span class="kpi-icon blue"><i class="bi bi-receipt"></i></span></div>
            <div class="kpi-value">${rangedOrders.length}</div>
            <div class="kpi-sub">AOV: ${esc(formatCurrency(aov, sym))}</div>
          </a>
          <a href="./orders.html?status=Pending" class="kpi-card clickable">
            <div class="kpi-top"><span class="kpi-label">Pending Orders</span><span class="kpi-icon gold"><i class="bi bi-clock"></i></span></div>
            <div class="kpi-value">${pendingOrders.length}</div>
            <div class="kpi-sub">Awaiting confirmation</div>
          </a>
          <a href="./products.html" class="kpi-card clickable">
            <div class="kpi-top"><span class="kpi-label">Active Colourways</span><span class="kpi-icon emerald"><i class="bi bi-box-seam"></i></span></div>
            <div class="kpi-value">${activeProductsCount}</div>
            <div class="kpi-sub">${products.length} total product docs</div>
          </a>
          <a href="./customers.html" class="kpi-card clickable">
            <div class="kpi-top"><span class="kpi-label">Total Customers</span><span class="kpi-icon"><i class="bi bi-people"></i></span></div>
            <div class="kpi-value">${unifiedCustomers.length}</div>
            <div class="kpi-sub">Unified registered + guests</div>
          </a>
          <a href="./inventory.html?filter=low" class="kpi-card clickable">
            <div class="kpi-top"><span class="kpi-label">Low Stock Alerts</span><span class="kpi-icon gold"><i class="bi bi-exclamation-triangle"></i></span></div>
            <div class="kpi-value">${lowStockProducts.length}</div>
            <div class="kpi-sub">Sizes with 1–3 units left</div>
          </a>
          <a href="./inventory.html?filter=out" class="kpi-card clickable">
            <div class="kpi-top"><span class="kpi-label">Out of Stock</span><span class="kpi-icon crimson"><i class="bi bi-bag-x"></i></span></div>
            <div class="kpi-value">${outStockProducts.length}</div>
            <div class="kpi-sub">Zero total stock</div>
          </a>
        </div>

        <div class="grid-chart">
          <div class="card">
            <div class="card-header"><h3 style="font-size:1.15rem;">Sales Overview</h3><span class="text-xs text-muted">Active revenue & order volume</span></div>
            <div class="card-body"><div style="height:290px;"><canvas id="sales-chart"></canvas></div></div>
          </div>
          <div class="card">
            <div class="card-header"><h3 style="font-size:1.15rem;">Order Status Summary</h3><span class="text-xs text-muted tnum">${rangedOrders.length} orders</span></div>
            <div class="card-body" style="display:flex;flex-direction:column;gap:1rem;">
              <div style="height:190px;position:relative;">
                <canvas id="status-chart"></canvas>
                <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none;">
                  <div style="font-family:var(--font-heading);font-size:1.75rem;font-weight:700;">${rangedOrders.length}</div>
                  <div class="text-xs text-muted">Orders</div>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.45rem;font-size:0.8rem;">
                ${Object.entries(statusCounts).map(([st, cnt]) => {
                  const pct = rangedOrders.length ? Math.round((cnt / rangedOrders.length) * 100) : 0;
                  return `<div style="display:flex;justify-content:space-between;padding:0.25rem 0.45rem;background:var(--bg-main);border-radius:4px;"><span>${st}</span><strong class="tnum">${cnt} (${pct}%)</strong></div>`;
                }).join("")}
              </div>
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h3 style="font-size:1.15rem;">Revenue Summary</h3><a href="./reports.html" class="text-xs fw-600 text-gold">Full Reports →</a></div>
            <div class="card-body" style="display:flex;flex-direction:column;gap:0.6rem;font-size:0.9rem;">
              <div style="display:flex;justify-content:space-between;"><span class="text-secondary">Gross Merchandise Value (Subtotal)</span><strong class="tnum">${esc(formatCurrency(gmv, sym))}</strong></div>
              <div style="display:flex;justify-content:space-between;"><span class="text-secondary">Coupon Discounts</span><span class="tnum text-crimson">−${esc(formatCurrency(discounts, sym))}</span></div>
              <div style="display:flex;justify-content:space-between;"><span class="text-secondary">Shipping Fees Collected</span><span class="tnum">${esc(formatCurrency(shipping, sym))}</span></div>
              <div style="display:flex;justify-content:space-between;"><span class="text-secondary">Cancelled Value (Excluded)</span><span class="tnum text-muted">${esc(formatCurrency(cancelledValue, sym))}</span></div>
              <hr class="divider" />
              <div style="display:flex;justify-content:space-between;font-size:1.05rem;"><strong>Active Order Revenue</strong><strong class="tnum">${esc(formatCurrency(activeRevenue, sym))}</strong></div>
              <div class="grid-2-col" style="margin-top:0.35rem;">
                <div style="padding:0.65rem 0.85rem;background:var(--bg-main);border-radius:6px;"><div class="text-xs text-muted">COD Revenue</div><div class="fw-700 tnum">${esc(formatCurrency(codTotal, sym))}</div></div>
                <div style="padding:0.65rem 0.85rem;background:var(--bg-main);border-radius:6px;"><div class="text-xs text-muted">UPI Revenue</div><div class="fw-700 tnum">${esc(formatCurrency(upiTotal, sym))}</div></div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header"><h3 style="font-size:1.15rem;">Best-Selling Products</h3><span class="text-xs text-muted">Top 5 in range</span></div>
            <div class="data-table-wrap">
              <table class="data-table">
                <thead><tr><th>Product</th><th style="text-align:right;">Units</th><th style="text-align:right;">Revenue</th></tr></thead>
                <tbody>
                  ${bestSellers.length === 0 ? `<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:2rem;">No sales in this range yet.</td></tr>`
                    : bestSellers.map((b, idx) => `
                      <tr>
                        <td><strong>#${idx + 1}</strong> ${esc(b.title)} <span class="text-xs text-muted">${esc(b.color)}</span></td>
                        <td style="text-align:right;" class="tnum fw-600">${b.units}</td>
                        <td style="text-align:right;" class="tnum fw-600">${esc(formatCurrency(b.revenue, sym))}</td>
                      </tr>
                    `).join("")}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h3 style="font-size:1.15rem;">Recent Orders</h3><a href="./orders.html" class="text-xs fw-600 text-gold">Manage All →</a></div>
            <div class="data-table-wrap">
              <table class="data-table">
                <thead><tr><th>Order</th><th>Customer</th><th>Status</th><th style="text-align:right;">Total</th></tr></thead>
                <tbody>
                  ${recentOrders.length === 0 ? `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:2rem;">No orders found.</td></tr>`
                    : recentOrders.map((o) => `
                      <tr>
                        <td><a href="./orders.html?search=${encodeURIComponent(o.orderId || o.id)}" class="mono fw-600 text-xs">${esc(o.orderId || o.id)}</a><div class="text-xs text-muted">${esc(formatDateTime(o.createdAt, false))}</div></td>
                        <td>${esc(o.customerName || "Guest")}</td>
                        <td><span class="status-pill ${formatOrderStatusClass(o.status)}">${esc(o.status)}</span></td>
                        <td style="text-align:right;" class="tnum fw-600">${esc(formatCurrency(o.total || 0, sym))}</td>
                      </tr>
                    `).join("")}
                </tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <div class="card-header"><h3 style="font-size:1.15rem;">Low-Stock & Sold-Out Alerts</h3><a href="./inventory.html?filter=low" class="text-xs fw-600 text-gold">Restock →</a></div>
            <div class="data-table-wrap">
              <table class="data-table">
                <thead><tr><th>Product</th><th>Critical Sizes</th><th style="text-align:right;">Action</th></tr></thead>
                <tbody>
                  ${lowAlerts.length === 0 ? `<tr><td colspan="3" style="text-align:center;color:var(--accent-emerald);padding:2rem;"><i class="bi bi-check-circle-fill"></i> All products healthy!</td></tr>`
                    : lowAlerts.map((p) => {
                      const crit = getSizeEntries(p.sizes).filter(([, q]) => q <= 3);
                      return `
                        <tr>
                          <td>
                            <div style="display:flex;align-items:center;gap:0.6rem;">
                              ${p.imageUrls?.[0] ? `<img src="${esc(sanitizeUrl(p.imageUrls[0]))}" alt="" class="row-thumb" style="width:32px;height:40px;" />` : ""}
                              <div><div class="fw-600 text-sm">${esc(p.title)}</div><div class="text-xs text-muted">${esc(p.color || "")}</div></div>
                            </div>
                          </td>
                          <td><div style="display:flex;gap:0.25rem;flex-wrap:wrap;">${crit.map(([sz, q]) => `<span class="stock-chip ${q === 0 ? "zero" : "low"}">${esc(sz)}: ${q}</span>`).join("")}</div></td>
                          <td style="text-align:right;"><a href="./inventory.html?search=${encodeURIComponent(p.title)}" class="btn btn-outline btn-xs">Restock</a></td>
                        </tr>
                      `;
                    }).join("")}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 style="font-size:1.15rem;">Recent Customers</h3><a href="./customers.html" class="text-xs fw-600 text-gold">View Directory →</a></div>
          <div class="data-table-wrap">
            <table class="data-table">
              <thead><tr><th>Customer</th><th>Type</th><th>City</th><th style="text-align:right;">Orders</th><th style="text-align:right;">Active Spend</th></tr></thead>
              <tbody>
                ${recentCustomers.length === 0 ? `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:2rem;">No customers yet.</td></tr>`
                  : recentCustomers.map((c) => `
                    <tr>
                      <td><strong>${esc(c.name)}</strong><div class="text-xs text-muted">${esc(c.phone || c.email || "")}</div></td>
                      <td>${c.isRegistered ? `<span class="badge badge-dark">Registered</span>` : `<span class="badge badge-neutral">Guest</span>`} ${c.isRepeatBuyer ? `<span class="badge badge-gold">Repeat</span>` : ""}</td>
                      <td class="text-secondary">${esc(c.city || "—")}</td>
                      <td style="text-align:right;" class="tnum">${c.orderCount}</td>
                      <td style="text-align:right;" class="tnum fw-600">${esc(formatCurrency(c.totalSpend, sym))}</td>
                    </tr>
                  `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;

      contentEl.querySelectorAll("[data-preset]").forEach((btn) =>
        btn.addEventListener("click", () => { preset = btn.dataset.preset; render(); })
      );
      document.getElementById("d-start")?.addEventListener("change", (e) => { customStart = e.target.value; render(); });
      document.getElementById("d-end")?.addEventListener("change", (e) => { customEnd = e.target.value; render(); });

      renderSalesOverviewChart(document.getElementById("sales-chart"), { ...buildSeries(activeOrders, start, end), currencySymbol: sym });
      renderStatusDoughnutChart(document.getElementById("status-chart"), statusCounts);
    }
  }
});
