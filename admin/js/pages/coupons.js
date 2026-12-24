// admin/js/pages/coupons.js
// Promo code CRUD with usage progress bars, expiry status computation, and decimal value support.

import { initAdminShell } from "../components/adminShell.js";
import {
  subscribeAllCoupons, getCouponStatus, createCoupon, updateCoupon, toggleCouponActive, deleteCoupon
} from "../../../shared/services/couponService.js";
import { validateCouponForm } from "../../../shared/utils/validators.js";
import { esc, formatCurrency, formatDateTime, formatOrderStatusClass, toDate, copyToClipboard } from "../../../shared/utils/formatters.js";
import { confirmDialog } from "../../../shared/utils/dom.js";

initAdminShell({
  pageKey: "coupons",
  title: "Coupons",
  onAuthorized: ({ contentEl, state, registerCleanup, showToast }) => {
    let coupons = [];
    let editingCode = null;
    let search = "";
    let fStatus = "ALL";
    let form = { code: "", type: "percent", value: "", minOrderAmount: "0", maxDiscount: "0", usageLimit: "0", expiresAt: "", isActive: true };

    registerCleanup(subscribeAllCoupons((list) => { coupons = list; render(); }));

    function render() {
      const sym = state.storeSettings.currencySymbol || "₹";
      const statuses = coupons.map((c) => getCouponStatus(c));
      const activeCount = statuses.filter((s) => s === "Active").length;
      const totalUsed = coupons.reduce((s, c) => s + (Number(c.usedCount) || 0), 0);

      const needle = search.trim().toLowerCase();
      const filtered = coupons.filter((c) => {
        const st = getCouponStatus(c);
        if (fStatus !== "ALL" && st !== fStatus) return false;
        if (!needle) return true;
        return String(c.code || c.id).toLowerCase().includes(needle);
      });

      contentEl.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Total Coupons</span><span class="kpi-icon"><i class="bi bi-ticket-perforated"></i></span></div><div class="kpi-value">${coupons.length}</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Active Now</span><span class="kpi-icon emerald"><i class="bi bi-check-circle"></i></span></div><div class="kpi-value">${activeCount}</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Paused / Ended</span><span class="kpi-icon crimson"><i class="bi bi-pause-circle"></i></span></div><div class="kpi-value">${coupons.length - activeCount}</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Total Redemptions</span><span class="kpi-icon gold"><i class="bi bi-graph-up-arrow"></i></span></div><div class="kpi-value">${totalUsed}</div></div>
        </div>

        <div class="grid-split-form">
          <div class="card card-pad">
            <h2 style="font-size:1.25rem;margin-bottom:1rem;">${editingCode ? `Edit ${editingCode}` : "Create Coupon"}</h2>
            <form id="cpn-form" style="display:flex;flex-direction:column;gap:0.85rem;">
              <div class="field"><label class="field-label">Coupon Code<span class="req">*</span></label><input type="text" id="cp-code" class="input mono" required style="text-transform:uppercase;" value="${esc(form.code)}" ${editingCode ? "disabled" : ""} placeholder="WELCOME10" /></div>
              <div class="grid-2-col">
                <div class="field"><label class="field-label">Discount Type</label><select id="cp-type" class="select"><option value="percent" ${form.type === "percent" ? "selected" : ""}>Percent (%)</option><option value="flat" ${form.type === "flat" ? "selected" : ""}>Flat (${esc(sym)})</option></select></div>
                <div class="field"><label class="field-label">Value<span class="req">*</span></label><input type="number" step="0.01" min="0.01" id="cp-val" class="input tnum" required value="${esc(form.value)}" placeholder="10" /></div>
              </div>
              <div class="grid-2-col">
                <div class="field"><label class="field-label">Min Order (${esc(sym)})</label><input type="number" step="0.01" min="0" id="cp-min" class="input input-sm tnum" value="${esc(form.minOrderAmount)}" /></div>
                <div class="field"><label class="field-label">Usage Limit (0=∞)</label><input type="number" step="1" min="0" id="cp-lim" class="input input-sm tnum" value="${esc(form.usageLimit)}" /></div>
              </div>
              ${form.type === "percent" ? `<div class="field"><label class="field-label">Max Discount Cap (${esc(sym)}, 0=none)</label><input type="number" step="0.01" min="0" id="cp-cap" class="input input-sm tnum" value="${esc(form.maxDiscount)}" /></div>` : ""}
              <div class="field"><label class="field-label">Expiry Date (optional)</label><input type="date" id="cp-exp" class="input input-sm" value="${esc(form.expiresAt)}" /></div>
              <label class="switch"><input type="checkbox" id="cp-act" ${form.isActive ? "checked" : ""} /><span class="switch-track"></span><span>Active Immediately</span></label>
              <div style="display:flex;gap:0.5rem;">
                <button type="submit" class="btn btn-dark btn-sm" style="flex:1;">${editingCode ? "Update Coupon" : "Create Coupon"}</button>
                ${editingCode ? `<button type="button" class="btn btn-outline btn-sm" id="cp-cancel">Cancel</button>` : ""}
              </div>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div class="tab-pills">
                ${["ALL", "Active", "Paused", "Expired", "Limit Reached"].map((st) => `<button type="button" class="tab-pill ${fStatus === st ? "active" : ""}" data-fst="${st}">${st === "ALL" ? "All" : st}</button>`).join("")}
              </div>
              <input type="search" id="cp-search" class="input input-sm" value="${esc(search)}" placeholder="Search code…" style="width:170px;" />
            </div>
            <div class="data-table-wrap">
              ${filtered.length === 0 ? `<div class="empty-state"><h3>No coupons found</h3></div>` : `
                <table class="data-table">
                  <thead><tr><th>Code</th><th>Discount</th><th>Usage</th><th>Expiry</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead>
                  <tbody>
                    ${filtered.map((c) => {
                      const code = c.code || c.id;
                      const st = getCouponStatus(c);
                      const used = Number(c.usedCount) || 0;
                      const lim = Number(c.usageLimit) || 0;
                      const pct = lim > 0 ? Math.min(100, Math.round((used / lim) * 100)) : 0;
                      return `
                        <tr>
                          <td><button type="button" class="badge badge-dark mono" data-copy="${esc(code)}" style="border:0;cursor:pointer;" title="Copy code">${esc(code)} <i class="bi bi-copy"></i></button></td>
                          <td>
                            <strong>${c.type === "percent" ? `${c.value}% OFF` : `${esc(formatCurrency(c.value, sym))} OFF`}</strong>
                            <div class="text-xs text-muted">Min ${esc(formatCurrency(c.minOrderAmount || 0, sym))}${c.type === "percent" && Number(c.maxDiscount) > 0 ? ` · Cap ${esc(formatCurrency(c.maxDiscount, sym))}` : ""}</div>
                          </td>
                          <td style="min-width:120px;">
                            <div class="text-xs tnum">${used} / ${lim > 0 ? lim : "∞"}</div>
                            ${lim > 0 ? `<div class="usage-bar" style="margin-top:0.25rem;"><div style="width:${pct}%;"></div></div>` : ""}
                          </td>
                          <td class="text-xs text-secondary">${c.expiresAt ? esc(formatDateTime(c.expiresAt, false)) : "No expiry"}</td>
                          <td><span class="status-pill ${formatOrderStatusClass(st)}">${esc(st)}</span></td>
                          <td style="text-align:right;"><div class="row-actions">
                            <button type="button" class="btn btn-outline btn-icon-sm" data-edit="${esc(code)}"><i class="bi bi-pencil"></i></button>
                            <button type="button" class="btn btn-outline btn-icon-sm" data-tog="${esc(code)}"><i class="bi ${c.isActive ? "bi-pause-circle" : "bi-play-circle"}"></i></button>
                            <button type="button" class="btn btn-outline-crimson btn-icon-sm" data-del="${esc(code)}"><i class="bi bi-trash"></i></button>
                          </div></td>
                        </tr>
                      `;
                    }).join("")}
                  </tbody>
                </table>
              `}
            </div>
          </div>
        </div>
      `;

      const reset = () => { editingCode = null; form = { code: "", type: "percent", value: "", minOrderAmount: "0", maxDiscount: "0", usageLimit: "0", expiresAt: "", isActive: true }; render(); };
      document.getElementById("cp-type").addEventListener("change", (e) => { form.type = e.target.value; form.code = document.getElementById("cp-code").value; form.value = document.getElementById("cp-val").value; render(); });
      document.getElementById("cp-cancel")?.addEventListener("click", reset);
      document.getElementById("cp-search").addEventListener("input", (e) => { search = e.target.value; render(); });
      contentEl.querySelectorAll("[data-fst]").forEach((b) => b.addEventListener("click", () => { fStatus = b.dataset.fst; render(); }));
      contentEl.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => { await copyToClipboard(b.dataset.copy); showToast(`Copied ${b.dataset.copy}`, "success"); }));

      document.getElementById("cpn-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const payload = {
          code: (editingCode || document.getElementById("cp-code").value).trim().toUpperCase(),
          type: document.getElementById("cp-type").value,
          value: Number(document.getElementById("cp-val").value),
          minOrderAmount: Number(document.getElementById("cp-min").value) || 0,
          maxDiscount: Number(document.getElementById("cp-cap")?.value) || 0,
          usageLimit: Math.floor(Number(document.getElementById("cp-lim").value) || 0),
          expiresAt: document.getElementById("cp-exp").value || "",
          isActive: document.getElementById("cp-act").checked
        };
        const check = validateCouponForm(payload);
        if (!check.valid) { showToast(Object.values(check.errors)[0], "error"); return; }
        try {
          if (editingCode) { await updateCoupon(editingCode, payload); showToast("Coupon updated.", "success"); }
          else { await createCoupon(payload); showToast("Coupon created.", "success"); }
          reset();
        } catch (err) { showToast(err.message || "Save failed.", "error"); }
      });

      contentEl.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => {
        const c = coupons.find((x) => (x.code || x.id) === b.dataset.edit);
        const expD = toDate(c.expiresAt);
        editingCode = c.code || c.id;
        form = {
          code: editingCode, type: c.type || "percent", value: String(c.value ?? ""),
          minOrderAmount: String(c.minOrderAmount ?? 0), maxDiscount: String(c.maxDiscount ?? 0),
          usageLimit: String(c.usageLimit ?? 0),
          expiresAt: expD ? expD.toISOString().slice(0, 10) : "",
          isActive: Boolean(c.isActive)
        };
        render();
      }));
      contentEl.querySelectorAll("[data-tog]").forEach((b) => b.addEventListener("click", async () => {
        const c = coupons.find((x) => (x.code || x.id) === b.dataset.tog);
        await toggleCouponActive(c.code || c.id, !c.isActive);
        showToast(c.isActive ? "Coupon paused." : "Coupon activated.", "success");
      }));
      contentEl.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
        const code = b.dataset.del;
        const ok = await confirmDialog({ title: "Delete Coupon", message: `Permanently delete coupon "${code}"?`, confirmText: "Delete", variant: "crimson" });
        if (!ok) return;
        await deleteCoupon(code);
        showToast("Coupon deleted.", "info");
      }));
    }
  }
});
