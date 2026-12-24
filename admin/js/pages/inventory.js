// admin/js/pages/inventory.js
// Size-level atomic stock adjustments and immutable movement history ledger.

import { initAdminShell } from "../components/adminShell.js";
import { subscribeAllProducts } from "../../../shared/services/productService.js";
import { adjustProductSizeStock, subscribeInventoryLogs } from "../../../shared/services/inventoryService.js";
import {
  esc, formatDateTime, getQueryParam, getSizeEntries, getTotalStock, isProductLowStock, sanitizeUrl
} from "../../../shared/utils/formatters.js";
import { createModal } from "../../../shared/utils/dom.js";

initAdminShell({
  pageKey: "inventory",
  title: "Inventory",
  onAuthorized: ({ contentEl, registerCleanup, showToast }) => {
    let products = [];
    let logs = [];
    let tab = "stock";
    let search = getQueryParam("search");
    let stockFilter = getQueryParam("filter") || "all";
    const adjustModal = createModal({ title: "Adjust Size Stock", size: "sm" });

    registerCleanup(subscribeAllProducts((list) => { products = list; render(); }));
    registerCleanup(subscribeInventoryLogs(150, (list) => { logs = list; render(); }));

    function openAdjust(product, initialSize = "", initialMode = "STOCK_IN") {
      const entries = getSizeEntries(product.sizes);
      let size = initialSize || entries[0]?.[0] || "";
      let mode = initialMode;
      let qty = 1;

      const draw = () => {
        const cur = Number(product.sizes?.[size]) || 0;
        const preview = mode === "STOCK_IN" ? cur + qty : mode === "STOCK_OUT" ? cur - qty : qty;
        const invalid = !size || preview < 0 || preview === cur;
        adjustModal.setBody(`
          <div style="display:flex;flex-direction:column;gap:0.9rem;">
            <div class="text-sm"><strong>${esc(product.title)}</strong> <span class="text-secondary">(${esc(product.color || "")})</span></div>
            <div class="field">
              <label class="field-label">Size</label>
              <select id="adj-size" class="select">${entries.map(([sz, q]) => `<option value="${esc(sz)}" ${sz === size ? "selected" : ""}>${esc(sz)} (Current: ${q})</option>`).join("")}</select>
            </div>
            <div class="tab-pills">
              ${[["STOCK_IN", "+ Stock IN"], ["STOCK_OUT", "− Stock OUT"], ["MANUAL_ADJUSTMENT", "Manual Set"]].map(([m, lbl]) => `
                <button type="button" class="tab-pill ${mode === m ? "active" : ""}" data-adj-mode="${m}">${lbl}</button>
              `).join("")}
            </div>
            <div class="field">
              <label class="field-label">${mode === "MANUAL_ADJUSTMENT" ? "New Exact Quantity" : "Quantity"}</label>
              <input type="number" min="0" step="1" id="adj-qty" class="input tnum" value="${qty}" />
            </div>
            <div class="alert ${preview < 0 ? "alert-error" : "alert-neutral"} text-sm" style="justify-content:space-between;">
              <span>Result Preview:</span>
              <strong class="tnum">${cur} → ${preview}</strong>
            </div>
            <div class="field">
              <label class="field-label">Reason / Note</label>
              <input type="text" id="adj-reason" class="input input-sm" placeholder="Supplier restock, damaged unit, audit count…" />
            </div>
          </div>
        `);
        adjustModal.setFooter(`
          <button type="button" class="btn btn-outline btn-sm" id="adj-cancel">Cancel</button>
          <button type="button" class="btn btn-dark btn-sm" id="adj-save" ${invalid ? "disabled" : ""}>Apply Adjustment</button>
        `);
        document.getElementById("adj-cancel").addEventListener("click", () => adjustModal.close());
        document.getElementById("adj-size").addEventListener("change", (e) => { size = e.target.value; draw(); });
        adjustModal.bodyEl.querySelectorAll("[data-adj-mode]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.adjMode; qty = mode === "MANUAL_ADJUSTMENT" ? cur : 1; draw(); }));
        document.getElementById("adj-qty").addEventListener("input", (e) => { qty = Math.max(0, Math.floor(Number(e.target.value) || 0)); const btn = document.getElementById("adj-save"); const next = mode === "STOCK_IN" ? cur + qty : mode === "STOCK_OUT" ? cur - qty : qty; adjustModal.bodyEl.querySelector(".alert strong").textContent = `${cur} → ${next}`; btn.disabled = !size || next < 0 || next === cur; });
        document.getElementById("adj-save").addEventListener("click", async () => {
          const btn = document.getElementById("adj-save");
          btn.disabled = true;
          try {
            await adjustProductSizeStock({ productId: product.id, size, mode, quantity: qty, reason: document.getElementById("adj-reason").value.trim() });
            showToast(`Updated ${product.title} (${size}) stock.`, "success");
            adjustModal.close();
          } catch (err) {
            showToast(err.message || "Adjustment failed.", "error");
            btn.disabled = false;
          }
        });
      };
      draw();
      adjustModal.open();
    }

    function render() {
      const totalUnits = products.reduce((s, p) => s + getTotalStock(p.sizes), 0);
      const lowList = products.filter((p) => isProductLowStock(p, 3));
      const outList = products.filter((p) => getTotalStock(p.sizes) === 0);

      contentEl.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card clickable" data-f="all"><div class="kpi-top"><span class="kpi-label">Total Units</span><span class="kpi-icon"><i class="bi bi-boxes"></i></span></div><div class="kpi-value">${totalUnits}</div><div class="kpi-sub">Across ${products.length} colourways</div></div>
          <div class="kpi-card clickable" data-f="low"><div class="kpi-top"><span class="kpi-label">Low-Stock Alerts</span><span class="kpi-icon gold"><i class="bi bi-exclamation-triangle"></i></span></div><div class="kpi-value">${lowList.length}</div><div class="kpi-sub">Sizes with 1–3 units</div></div>
          <div class="kpi-card clickable" data-f="out"><div class="kpi-top"><span class="kpi-label">Out of Stock</span><span class="kpi-icon crimson"><i class="bi bi-bag-x"></i></span></div><div class="kpi-value">${outList.length}</div><div class="kpi-sub">Zero available stock</div></div>
          <div class="kpi-card clickable" data-tab-jump="logs"><div class="kpi-top"><span class="kpi-label">Logged Movements</span><span class="kpi-icon emerald"><i class="bi bi-clock-history"></i></span></div><div class="kpi-value">${logs.length}</div><div class="kpi-sub">Recent 150 ledger entries</div></div>
        </div>

        <div class="admin-toolbar">
          <div class="tab-pills">
            <button type="button" class="tab-pill ${tab === "stock" ? "active" : ""}" data-tab="stock">Size-Level Stock</button>
            <button type="button" class="tab-pill ${tab === "logs" ? "active" : ""}" data-tab="logs">Movement History (${logs.length})</button>
          </div>
          ${tab === "stock" ? `
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
              <input type="search" id="inv-search" class="input input-sm" value="${esc(search)}" placeholder="Search title, color, style code…" style="width:240px;" />
              <select id="inv-filter" class="select select-sm" style="width:140px;">
                <option value="all" ${stockFilter === "all" ? "selected" : ""}>All Stock</option>
                <option value="low" ${stockFilter === "low" ? "selected" : ""}>Low Stock</option>
                <option value="out" ${stockFilter === "out" ? "selected" : ""}>Out of Stock</option>
                <option value="healthy" ${stockFilter === "healthy" ? "selected" : ""}>Healthy</option>
              </select>
            </div>
          ` : ""}
        </div>

        <div class="card"><div class="data-table-wrap" id="inv-table"></div></div>
      `;

      contentEl.querySelectorAll("[data-f]").forEach((el) => el.addEventListener("click", () => { tab = "stock"; stockFilter = el.dataset.f; render(); }));
      contentEl.querySelectorAll("[data-tab-jump]").forEach((el) => el.addEventListener("click", () => { tab = el.dataset.tabJump; render(); }));
      contentEl.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; render(); }));

      const tbl = document.getElementById("inv-table");
      if (tab === "logs") {
        tbl.innerHTML = logs.length === 0 ? `<div class="empty-state"><h3>No inventory movements logged</h3></div>` : `
          <table class="data-table">
            <thead><tr><th>Timestamp</th><th>Product / Size</th><th>Type</th><th style="text-align:right;">Change</th><th>Reason</th><th>Actor</th></tr></thead>
            <tbody>
              ${logs.map((l) => {
                const delta = Number(l.delta) || 0;
                const badgeCls = l.type === "ORDER_DEDUCTION" || l.type === "STOCK_OUT" ? "badge-crimson" : l.type === "ORDER_RESTOCK" || l.type === "STOCK_IN" ? "badge-emerald" : "badge-gold";
                return `
                  <tr>
                    <td class="text-xs text-muted" style="white-space:nowrap;">${esc(formatDateTime(l.timestamp))}</td>
                    <td><strong>${esc(l.productTitle || l.productId)}</strong><div class="text-xs text-secondary">${esc(l.color || "")} · Size ${esc(l.size || "—")}</div></td>
                    <td><span class="badge ${badgeCls}">${esc(String(l.type || "").replaceAll("_", " "))}</span></td>
                    <td style="text-align:right;" class="tnum"><span class="text-muted">${l.previousStock ?? "—"} →</span> <strong>${l.newStock ?? "—"}</strong> <span class="text-xs ${delta >= 0 ? "text-emerald" : "text-crimson"}">(${delta >= 0 ? `+${delta}` : delta})</span></td>
                    <td class="text-xs text-secondary">${esc(l.reason || "—")}</td>
                    <td class="text-xs text-muted">${esc(l.adminEmail || "System / Checkout")}</td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        `;
        return;
      }

      document.getElementById("inv-search").addEventListener("input", (e) => { search = e.target.value; renderStockRows(); });
      document.getElementById("inv-filter").addEventListener("change", (e) => { stockFilter = e.target.value; renderStockRows(); });
      renderStockRows();
    }

    function renderStockRows() {
      const tbl = document.getElementById("inv-table");
      if (!tbl || tab !== "stock") return;
      const needle = search.trim().toLowerCase();
      const filtered = products.filter((p) => {
        const tot = getTotalStock(p.sizes);
        const low = isProductLowStock(p, 3);
        if (stockFilter === "low" && !low) return false;
        if (stockFilter === "out" && tot > 0) return false;
        if (stockFilter === "healthy" && (tot === 0 || low)) return false;
        if (!needle) return true;
        return [p.title, p.color, p.styleCode, p.category].some((v) => String(v || "").toLowerCase().includes(needle));
      });
      if (filtered.length === 0) {
        tbl.innerHTML = `<div class="empty-state"><h3>No matching products</h3></div>`;
        return;
      }
      tbl.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Product</th><th>Size Stock (Click to Adjust)</th><th style="text-align:right;">Total</th><th style="text-align:right;">Quick Actions</th></tr></thead>
          <tbody>
            ${filtered.map((p) => {
              const tot = getTotalStock(p.sizes);
              return `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:0.65rem;">
                      ${p.imageUrls?.[0] ? `<img src="${esc(sanitizeUrl(p.imageUrls[0]))}" alt="" class="row-thumb" />` : `<div class="row-thumb"></div>`}
                      <div><div class="fw-600">${esc(p.title)}</div><div class="text-xs text-secondary">${esc(p.color || "—")} · <span class="mono">${esc(p.styleCode || "")}</span></div></div>
                    </div>
                  </td>
                  <td><div style="display:flex;flex-wrap:wrap;gap:0.35rem;">${getSizeEntries(p.sizes).map(([sz, q]) => `<button type="button" class="stock-chip clickable ${q === 0 ? "zero" : q <= 3 ? "low" : ""}" data-adj="${esc(p.id)}" data-sz="${esc(sz)}">${esc(sz)}: ${q}</button>`).join("")}</div></td>
                  <td style="text-align:right;"><span class="badge ${tot === 0 ? "badge-crimson" : "badge-neutral"} tnum">${tot}</span></td>
                  <td style="text-align:right;">
                    <div class="row-actions">
                      <button type="button" class="btn btn-outline btn-xs" data-qact="${esc(p.id)}" data-mode="STOCK_IN">+ IN</button>
                      <button type="button" class="btn btn-outline btn-xs" data-qact="${esc(p.id)}" data-mode="STOCK_OUT">− OUT</button>
                      <button type="button" class="btn btn-outline btn-xs" data-qact="${esc(p.id)}" data-mode="MANUAL_ADJUSTMENT">Set</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      `;
      tbl.querySelectorAll("[data-adj]").forEach((b) => b.addEventListener("click", () => openAdjust(products.find((p) => p.id === b.dataset.adj), b.dataset.sz, "STOCK_IN")));
      tbl.querySelectorAll("[data-qact]").forEach((b) => b.addEventListener("click", () => openAdjust(products.find((p) => p.id === b.dataset.qact), "", b.dataset.mode)));
    }
  }
});
