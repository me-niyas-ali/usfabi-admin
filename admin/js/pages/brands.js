// admin/js/pages/brands.js
import { initAdminShell } from "../components/adminShell.js";
import {
  subscribeBrands, createBrand, updateBrand, toggleBrandActive,
  swapBrandOrder, deleteBrandSafe
} from "../../../shared/services/brandService.js";
import { subscribeAllProducts } from "../../../shared/services/productService.js";
import { esc, formatDateTime, sanitizeUrl } from "../../../shared/utils/formatters.js";
import { confirmDialog } from "../../../shared/utils/dom.js";

initAdminShell({
  pageKey: "brands",
  title: "Brands",
  onAuthorized: ({ contentEl, registerCleanup, showToast }) => {
    let brands = [];
    let products = [];
    let editingId = null;
    let form = { name: "", logoUrl: "", description: "", displayOrder: 1, isActive: true };

    registerCleanup(subscribeBrands((list) => {
      brands = list;
      if (!editingId && brands.length > 0 && form.displayOrder === 1 && !form.name) {
        form.displayOrder = Math.max(...brands.map((b) => Number(b.displayOrder) || 0)) + 1;
      }
      render();
    }));
    registerCleanup(subscribeAllProducts((list) => { products = list; render(); }));

    function render() {
      const counts = {};
      products.forEach((p) => { if (p.brand) counts[p.brand] = (counts[p.brand] || 0) + 1; });
      const safeLogo = sanitizeUrl(form.logoUrl);

      contentEl.innerHTML = `
        <div class="grid-split-form">
          <div class="card card-pad">
            <h2 style="font-size:1.25rem;margin-bottom:1rem;">${editingId ? "Edit Brand" : "Add Brand"}</h2>
            <form id="brand-form" style="display:flex;flex-direction:column;gap:0.85rem;">
              <div class="field"><label class="field-label">Brand Name<span class="req">*</span></label><input type="text" id="bf-name" class="input" required value="${esc(form.name)}" placeholder="e.g. US.FABI" /></div>
              <div class="field">
                <label class="field-label">Logo URL (HTTPS)</label>
                <input type="url" id="bf-logo" class="input input-sm" value="${esc(form.logoUrl)}" placeholder="https://..." />
                ${safeLogo ? `<img src="${esc(safeLogo)}" alt="Logo preview" style="height:64px;object-fit:contain;margin-top:0.3rem;background:var(--bg-main);padding:0.4rem;border-radius:6px;border:1px solid var(--border-color);" />` : ""}
              </div>
              <div class="field"><label class="field-label">Description</label><textarea id="bf-desc" class="textarea" style="min-height:70px;">${esc(form.description)}</textarea></div>
              <div class="field"><label class="field-label">Display Order</label><input type="number" id="bf-order" class="input input-sm tnum" value="${esc(form.displayOrder)}" /></div>
              <label class="switch"><input type="checkbox" id="bf-active" ${form.isActive ? "checked" : ""} /><span class="switch-track"></span><span>Active</span></label>
              <div style="display:flex;gap:0.5rem;">
                <button type="submit" class="btn btn-dark btn-sm" style="flex:1;">${editingId ? "Update" : "Create Brand"}</button>
                ${editingId ? `<button type="button" class="btn btn-outline btn-sm" id="bf-cancel">Cancel</button>` : ""}
              </div>
            </form>
          </div>

          <div class="card">
            <div class="card-header"><h3 style="font-size:1.1rem;">All Brands (${brands.length})</h3></div>
            <div class="data-table-wrap">
              ${brands.length === 0 ? `<div class="empty-state"><h3>No brands yet</h3><p>Add brands to organize your catalogue and storefront filters.</p></div>` : `
                <table class="data-table">
                  <thead><tr><th>Order</th><th>Brand</th><th style="text-align:right;">Products</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead>
                  <tbody>
                    ${brands.map((b, idx) => `
                      <tr>
                        <td><div class="row-actions">
                          <button type="button" class="btn btn-outline btn-icon-sm" data-up="${idx}" ${idx === 0 ? "disabled" : ""}><i class="bi bi-arrow-up"></i></button>
                          <button type="button" class="btn btn-outline btn-icon-sm" data-dn="${idx}" ${idx === brands.length - 1 ? "disabled" : ""}><i class="bi bi-arrow-down"></i></button>
                        </div></td>
                        <td><div style="display:flex;align-items:center;gap:0.7rem;">
                          ${b.logoUrl ? `<img src="${esc(sanitizeUrl(b.logoUrl))}" alt="" style="width:44px;height:44px;object-fit:contain;border-radius:6px;background:var(--bg-main);border:1px solid var(--border-color);padding:3px;" />` : `<div style="width:44px;height:44px;border-radius:6px;background:var(--bg-subtle);display:flex;align-items:center;justify-content:center;font-weight:700;">${esc((b.name || "B").charAt(0))}</div>`}
                          <div><div class="fw-600">${esc(b.name)}</div><div class="text-xs text-muted">${esc(b.description || formatDateTime(b.createdAt, false))}</div></div>
                        </div></td>
                        <td style="text-align:right;" class="tnum"><span class="badge badge-neutral">${counts[b.name] || 0}</span></td>
                        <td><span class="status-pill ${b.isActive !== false ? "status-active" : "status-hidden"}">${b.isActive !== false ? "Active" : "Inactive"}</span></td>
                        <td style="text-align:right;"><div class="row-actions">
                          <button type="button" class="btn btn-outline btn-icon-sm" data-edit="${esc(b.id)}"><i class="bi bi-pencil"></i></button>
                          <button type="button" class="btn btn-outline btn-icon-sm" data-tog="${esc(b.id)}"><i class="bi ${b.isActive !== false ? "bi-eye-slash" : "bi-check-lg"}"></i></button>
                          <button type="button" class="btn btn-outline-crimson btn-icon-sm" data-del="${esc(b.id)}"><i class="bi bi-trash"></i></button>
                        </div></td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              `}
            </div>
          </div>
        </div>
      `;

      const resetForm = () => { editingId = null; form = { name: "", logoUrl: "", description: "", displayOrder: brands.length + 1, isActive: true }; render(); };
      document.getElementById("bf-cancel")?.addEventListener("click", resetForm);
      document.getElementById("brand-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const payload = {
          name: document.getElementById("bf-name").value.trim(),
          logoUrl: document.getElementById("bf-logo").value.trim(),
          description: document.getElementById("bf-desc").value.trim(),
          displayOrder: Number(document.getElementById("bf-order").value) || 0,
          isActive: document.getElementById("bf-active").checked
        };
        try {
          if (editingId) { await updateBrand(editingId, payload); showToast("Brand updated.", "success"); }
          else { await createBrand(payload); showToast("Brand created.", "success"); }
          resetForm();
        } catch (err) { showToast(err.message || "Save failed.", "error"); }
      });

      contentEl.querySelectorAll("[data-up]").forEach((b) => b.addEventListener("click", async () => { const i = Number(b.dataset.up); await swapBrandOrder(brands[i], brands[i - 1]); }));
      contentEl.querySelectorAll("[data-dn]").forEach((b) => b.addEventListener("click", async () => { const i = Number(b.dataset.dn); await swapBrandOrder(brands[i], brands[i + 1]); }));
      contentEl.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => {
        const x = brands.find((z) => z.id === b.dataset.edit);
        editingId = x.id;
        form = { name: x.name || "", logoUrl: x.logoUrl || "", description: x.description || "", displayOrder: x.displayOrder ?? 0, isActive: x.isActive !== false };
        render();
      }));
      contentEl.querySelectorAll("[data-tog]").forEach((b) => b.addEventListener("click", async () => {
        const x = brands.find((z) => z.id === b.dataset.tog);
        await toggleBrandActive(x.id, !(x.isActive !== false), x.name);
        showToast("Brand visibility updated.", "success");
      }));
      contentEl.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
        const x = brands.find((z) => z.id === b.dataset.del);
        const ok = await confirmDialog({ title: "Delete Brand", message: `Delete "${x.name}"? Blocked if products reference it.`, confirmText: "Delete", variant: "crimson" });
        if (!ok) return;
        try { await deleteBrandSafe(x.id, x.name); showToast("Brand deleted.", "info"); }
        catch (err) { showToast(err.message, "error", 5000); }
      }));
    }
  }
});
