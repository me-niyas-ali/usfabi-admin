// admin/js/pages/categories.js
import { initAdminShell } from "../components/adminShell.js";
import {
  subscribeCategories, createCategory, updateCategory, toggleCategoryActive,
  swapCategoryOrder, deleteCategorySafe, seedDefaultCategories
} from "../../../shared/services/categoryService.js";
import { subscribeAllProducts } from "../../../shared/services/productService.js";
import { esc, formatDateTime, sanitizeUrl } from "../../../shared/utils/formatters.js";
import { confirmDialog } from "../../../shared/utils/dom.js";

initAdminShell({
  pageKey: "categories",
  title: "Categories",
  onAuthorized: ({ contentEl, registerCleanup, setTopbarActions, showToast }) => {
    let categories = [];
    let products = [];
    let editingId = null;
    let form = { name: "", imageUrl: "", description: "", displayOrder: 1, isActive: true };

    registerCleanup(subscribeCategories((list) => {
      categories = list;
      if (!editingId && categories.length > 0 && form.displayOrder === 1 && !form.name) {
        form.displayOrder = Math.max(...categories.map((c) => Number(c.displayOrder) || 0)) + 1;
      }
      setTopbarActions(categories.length === 0 ? `<button type="button" class="btn btn-gold btn-sm" id="seed-cats-btn"><i class="bi bi-magic"></i> Seed 5 Default Categories</button>` : "");
      document.getElementById("seed-cats-btn")?.addEventListener("click", async () => {
        try { await seedDefaultCategories(); showToast("5 default categories added!", "success"); }
        catch (err) { showToast(err.message || "Seed failed.", "error"); }
      });
      render();
    }));
    registerCleanup(subscribeAllProducts((list) => { products = list; render(); }));

    function render() {
      const counts = {};
      products.forEach((p) => { if (p.category) counts[p.category] = (counts[p.category] || 0) + 1; });
      const safeImg = sanitizeUrl(form.imageUrl);

      contentEl.innerHTML = `
        <div class="grid-split-form">
          <div class="card card-pad">
            <h2 style="font-size:1.25rem;margin-bottom:1rem;">${editingId ? "Edit Category" : "Add Category"}</h2>
            <form id="cat-form" style="display:flex;flex-direction:column;gap:0.85rem;">
              <div class="field"><label class="field-label">Name<span class="req">*</span></label><input type="text" id="cf-name" class="input" required value="${esc(form.name)}" placeholder="e.g. Shirts" /></div>
              <div class="field">
                <label class="field-label">Image URL (HTTPS)</label>
                <input type="url" id="cf-img" class="input input-sm" value="${esc(form.imageUrl)}" placeholder="https://..." />
                ${safeImg ? `<img src="${esc(safeImg)}" alt="Preview" style="width:100%;max-height:140px;object-fit:cover;border-radius:6px;margin-top:0.3rem;border:1px solid var(--border-color);" />` : ""}
              </div>
              <div class="field"><label class="field-label">Description</label><textarea id="cf-desc" class="textarea" style="min-height:70px;">${esc(form.description)}</textarea></div>
              <div class="field"><label class="field-label">Display Order</label><input type="number" id="cf-order" class="input input-sm tnum" value="${esc(form.displayOrder)}" /></div>
              <label class="switch"><input type="checkbox" id="cf-active" ${form.isActive ? "checked" : ""} /><span class="switch-track"></span><span>Active on Storefront</span></label>
              <div style="display:flex;gap:0.5rem;">
                <button type="submit" class="btn btn-dark btn-sm" style="flex:1;">${editingId ? "Update" : "Create Category"}</button>
                ${editingId ? `<button type="button" class="btn btn-outline btn-sm" id="cf-cancel">Cancel</button>` : ""}
              </div>
            </form>
          </div>

          <div class="card">
            <div class="card-header"><h3 style="font-size:1.1rem;">All Categories (${categories.length})</h3><span class="text-xs text-muted">Reorder arrows update navigation live</span></div>
            <div class="data-table-wrap">
              ${categories.length === 0 ? `<div class="empty-state"><h3>No categories yet</h3><p>Add your first category or use the Seed button above.</p></div>` : `
                <table class="data-table">
                  <thead><tr><th>Order</th><th>Category</th><th style="text-align:right;">Products</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead>
                  <tbody>
                    ${categories.map((c, idx) => `
                      <tr>
                        <td style="white-space:nowrap;">
                          <div class="row-actions">
                            <button type="button" class="btn btn-outline btn-icon-sm" data-up="${idx}" ${idx === 0 ? "disabled" : ""} title="Move up"><i class="bi bi-arrow-up"></i></button>
                            <button type="button" class="btn btn-outline btn-icon-sm" data-dn="${idx}" ${idx === categories.length - 1 ? "disabled" : ""} title="Move down"><i class="bi bi-arrow-down"></i></button>
                          </div>
                        </td>
                        <td>
                          <div style="display:flex;align-items:center;gap:0.7rem;">
                            ${c.imageUrl ? `<img src="${esc(sanitizeUrl(c.imageUrl))}" alt="" class="row-thumb" />` : `<div class="row-thumb"></div>`}
                            <div>
                              <div class="fw-600">${esc(c.name)}</div>
                              <div class="text-xs text-muted">${esc(c.description || formatDateTime(c.createdAt, false))}</div>
                            </div>
                          </div>
                        </td>
                        <td style="text-align:right;" class="tnum"><span class="badge badge-neutral">${counts[c.name] || 0}</span></td>
                        <td><span class="status-pill ${c.isActive !== false ? "status-active" : "status-hidden"}">${c.isActive !== false ? "Active" : "Inactive"}</span></td>
                        <td style="text-align:right;">
                          <div class="row-actions">
                            <button type="button" class="btn btn-outline btn-icon-sm" data-edit="${esc(c.id)}" title="Edit"><i class="bi bi-pencil"></i></button>
                            <button type="button" class="btn btn-outline btn-icon-sm" data-tog="${esc(c.id)}" title="Toggle Active"><i class="bi ${c.isActive !== false ? "bi-eye-slash" : "bi-check-lg"}"></i></button>
                            <button type="button" class="btn btn-outline-crimson btn-icon-sm" data-del="${esc(c.id)}" title="Delete"><i class="bi bi-trash"></i></button>
                          </div>
                        </td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              `}
            </div>
          </div>
        </div>
      `;

      const resetForm = () => {
        editingId = null;
        form = { name: "", imageUrl: "", description: "", displayOrder: categories.length + 1, isActive: true };
        render();
      };
      document.getElementById("cf-cancel")?.addEventListener("click", resetForm);
      document.getElementById("cat-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const payload = {
          name: document.getElementById("cf-name").value.trim(),
          imageUrl: document.getElementById("cf-img").value.trim(),
          description: document.getElementById("cf-desc").value.trim(),
          displayOrder: Number(document.getElementById("cf-order").value) || 0,
          isActive: document.getElementById("cf-active").checked
        };
        try {
          if (editingId) { await updateCategory(editingId, payload); showToast("Category updated.", "success"); }
          else { await createCategory(payload); showToast("Category created.", "success"); }
          resetForm();
        } catch (err) { showToast(err.message || "Save failed.", "error"); }
      });

      contentEl.querySelectorAll("[data-up]").forEach((b) => b.addEventListener("click", async () => {
        const i = Number(b.dataset.up);
        await swapCategoryOrder(categories[i], categories[i - 1]);
      }));
      contentEl.querySelectorAll("[data-dn]").forEach((b) => b.addEventListener("click", async () => {
        const i = Number(b.dataset.dn);
        await swapCategoryOrder(categories[i], categories[i + 1]);
      }));
      contentEl.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => {
        const c = categories.find((x) => x.id === b.dataset.edit);
        editingId = c.id;
        form = { name: c.name || "", imageUrl: c.imageUrl || "", description: c.description || "", displayOrder: c.displayOrder ?? 0, isActive: c.isActive !== false };
        render();
      }));
      contentEl.querySelectorAll("[data-tog]").forEach((b) => b.addEventListener("click", async () => {
        const c = categories.find((x) => x.id === b.dataset.tog);
        await toggleCategoryActive(c.id, !(c.isActive !== false), c.name);
        showToast("Category visibility updated.", "success");
      }));
      contentEl.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
        const c = categories.find((x) => x.id === b.dataset.del);
        const ok = await confirmDialog({ title: "Delete Category", message: `Delete "${c.name}"? Deletion is blocked if products reference it.`, confirmText: "Delete", variant: "crimson" });
        if (!ok) return;
        try { await deleteCategorySafe(c.id, c.name); showToast("Category deleted.", "info"); }
        catch (err) { showToast(err.message, "error", 5000); }
      }));
    }
  }
});
