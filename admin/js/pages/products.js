// admin/js/pages/products.js
// Size-only colourway CRUD with Duplicate for Color, sanitized image previews,
// CSV export/import (with row-level error report), Quick-View modal, and decimal price support.

import { initAdminShell } from "../components/adminShell.js";
import {
  subscribeAllProducts,
  createProduct,
  updateProduct,
  toggleProductActive,
  toggleProductFeatured,
  deleteProduct,
  buildProductsCsv,
  parseProductsCsv
} from "../../../shared/services/productService.js";
import { subscribeCategories } from "../../../shared/services/categoryService.js";
import { subscribeBrands } from "../../../shared/services/brandService.js";
import { logAdminActivity } from "../../../shared/services/activityLogService.js";
import { validateProductForm } from "../../../shared/utils/validators.js";
import {
  esc,
  formatCurrency,
  formatDateTime,
  getDefaultSizesForCategory,
  getQueryParam,
  getSizeEntries,
  getTotalStock,
  isProductLowStock,
  sanitizeUrl,
  toDate
} from "../../../shared/utils/formatters.js";
import { confirmDialog, createModal } from "../../../shared/utils/dom.js";

function emptyForm(cat = "T-Shirts") {
  const sizes = {};
  getDefaultSizesForCategory(cat).forEach((s) => { sizes[s] = 0; });
  return {
    title: "", category: cat, brand: "", price: "", color: "", styleCode: "",
    fabric: "", fit: "", description: "", imageUrls: [""], sizes,
    isActive: true, isFeatured: false
  };
}

initAdminShell({
  pageKey: "products",
  title: "Products",
  onAuthorized: ({ contentEl, state, registerCleanup, setTopbarActions, showToast }) => {
    let products = [];
    let categories = [];
    let brands = [];
    let editingId = null;
    let duplicateBanner = false;
    let form = emptyForm();
    let showForm = getQueryParam("new") === "1";

    let search = "";
    let fCat = "ALL";
    let fVis = "ALL";
    let fStock = "ALL";
    let sortBy = "newest";

    const quickModal = createModal({ title: "Product Quick View", size: "lg" });
    const csvErrModal = createModal({ title: "CSV Import Summary", size: "md" });

    setTopbarActions(`
      <input type="file" id="csv-file-input" accept=".csv,text/csv" hidden />
      <button type="button" class="btn btn-outline btn-sm" id="btn-csv-import"><i class="bi bi-upload"></i> Import CSV</button>
      <button type="button" class="btn btn-outline btn-sm" id="btn-csv-export"><i class="bi bi-download"></i> Export CSV</button>
      <button type="button" class="btn btn-dark btn-sm" id="btn-new-product"><i class="bi bi-plus-lg"></i> Add Product</button>
    `);

    document.getElementById("btn-new-product").addEventListener("click", () => {
      editingId = null; duplicateBanner = false; form = emptyForm(categories[0]?.name || "T-Shirts"); showForm = true; render();
      contentEl.scrollIntoView({ behavior: "smooth" });
    });
    document.getElementById("btn-csv-export").addEventListener("click", () => {
      if (products.length === 0) { showToast("No products to export.", "warning"); return; }
      const csv = buildProductsCsv(products);
      const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `usfabi-products-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Exported ${products.length} colourways.`, "success");
    });
    document.getElementById("btn-csv-import").addEventListener("click", () => {
      document.getElementById("csv-file-input").click();
    });
    document.getElementById("csv-file-input").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      try {
        const text = await file.text();
        const rows = parseProductsCsv(text);
        let imported = 0;
        const errors = [];
        for (let i = 0; i < rows.length; i++) {
          const check = validateProductForm(rows[i]);
          if (!check.valid) {
            errors.push(`Row ${i + 2}: ${Object.values(check.errors).join("; ")}`);
            continue;
          }
          await createProduct(rows[i]);
          imported++;
        }
        await logAdminActivity({ action: "PRODUCTS_CSV_IMPORTED", recordId: file.name, metadata: { imported, skipped: errors.length } });
        if (errors.length > 0) {
          csvErrModal.setBody(`
            <div class="alert alert-warn" style="margin-bottom:1rem;"><i class="bi bi-exclamation-triangle-fill"></i><span>Imported <strong>${imported}</strong> product(s). Skipped <strong>${errors.length}</strong> invalid row(s).</span></div>
            <ul style="font-size:0.82rem;color:var(--text-secondary);padding-left:1.25rem;display:flex;flex-direction:column;gap:0.35rem;">${errors.map((er) => `<li>${esc(er)}</li>`).join("")}</ul>
          `);
          csvErrModal.open();
        } else {
          showToast(`Successfully imported ${imported} product(s).`, "success");
        }
      } catch (err) {
        showToast(err.message || "CSV import failed.", "error");
      }
    });

    registerCleanup(subscribeAllProducts((list) => { products = list; renderTableOnly(); }));
    registerCleanup(subscribeCategories((list) => { categories = list; if (showForm) render(); }));
    registerCleanup(subscribeBrands((list) => { brands = list; if (showForm) render(); }));

    function getColorCount(styleCode) {
      const c = String(styleCode || "").toUpperCase();
      return c ? products.filter((p) => String(p.styleCode || "").toUpperCase() === c).length : 1;
    }

    function openQuickView(p) {
      const sym = state.storeSettings.currencySymbol || "₹";
      const urls = (p.imageUrls || []).map(sanitizeUrl).filter(Boolean);
      quickModal.setTitle(p.title || "Product Details");
      quickModal.setBody(`
        <div class="grid-2" style="align-items:start;">
          <div style="display:flex;flex-direction:column;gap:0.65rem;">
            ${urls[0] ? `<img src="${esc(urls[0])}" alt="" style="width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:8px;background:var(--bg-subtle);" />` : `<div style="aspect-ratio:4/5;background:var(--bg-subtle);border-radius:8px;"></div>`}
            ${urls.length > 1 ? `<div style="display:flex;gap:0.4rem;flex-wrap:wrap;">${urls.map((u) => `<img src="${esc(u)}" alt="" style="width:52px;height:64px;object-fit:cover;border-radius:4px;border:1px solid var(--border-color);" />`).join("")}</div>` : ""}
          </div>
          <div style="display:flex;flex-direction:column;gap:0.75rem;">
            <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
              <span class="badge badge-neutral">${esc(p.category || "—")}</span>
              ${p.brand ? `<span class="badge badge-neutral">${esc(p.brand)}</span>` : ""}
              <span class="badge ${p.isActive ? "badge-emerald" : "badge-neutral"}">${p.isActive ? "Published" : "Hidden"}</span>
              ${p.isFeatured ? `<span class="badge badge-gold-solid">Trending</span>` : ""}
            </div>
            <div style="font-size:1.55rem;font-weight:700;" class="tnum">${esc(formatCurrency(p.price, sym))}</div>
            <div class="text-sm text-secondary">Color: <strong>${esc(p.color || "—")}</strong> · Style Code: <span class="mono fw-600">${esc(p.styleCode || "—")}</span></div>
            ${p.fabric || p.fit ? `<div class="text-xs text-secondary">${p.fabric ? `Fabric: <strong>${esc(p.fabric)}</strong>` : ""} ${p.fit ? `· Fit: <strong>${esc(p.fit)}</strong>` : ""}</div>` : ""}
            ${p.description ? `<p class="text-sm text-secondary" style="line-height:1.55;">${esc(p.description)}</p>` : ""}
            <div>
              <div class="eyebrow" style="margin-bottom:0.4rem;color:var(--text-muted);">Size Stock (Total: ${getTotalStock(p.sizes)})</div>
              <div style="display:flex;flex-wrap:wrap;gap:0.35rem;">
                ${getSizeEntries(p.sizes).map(([sz, q]) => `<span class="stock-chip ${q === 0 ? "zero" : q <= 3 ? "low" : ""}">${esc(sz)}: ${q}</span>`).join("")}
              </div>
            </div>
          </div>
        </div>
      `);
      quickModal.setFooter(`
        <button type="button" class="btn btn-outline btn-sm" id="qv-dup"><i class="bi bi-copy"></i> Duplicate for Color</button>
        <button type="button" class="btn btn-dark btn-sm" id="qv-edit"><i class="bi bi-pencil"></i> Edit</button>
      `);
      document.getElementById("qv-dup").addEventListener("click", () => { quickModal.close(); startDuplicate(p); });
      document.getElementById("qv-edit").addEventListener("click", () => { quickModal.close(); startEdit(p); });
      quickModal.open();
    }

    function startEdit(p) {
      editingId = p.id;
      duplicateBanner = false;
      form = {
        title: p.title || "", category: p.category || "T-Shirts", brand: p.brand || "",
        price: String(p.price ?? ""), color: p.color || "", styleCode: p.styleCode || "",
        fabric: p.fabric || "", fit: p.fit || "", description: p.description || "",
        imageUrls: Array.isArray(p.imageUrls) && p.imageUrls.length ? [...p.imageUrls] : [""],
        sizes: { ...(p.sizes || {}) },
        isActive: Boolean(p.isActive), isFeatured: Boolean(p.isFeatured)
      };
      showForm = true;
      render();
      document.getElementById("product-form-card")?.scrollIntoView({ behavior: "smooth" });
    }

    function startDuplicate(p) {
      editingId = null;
      duplicateBanner = true;
      const zeroSizes = {};
      getSizeEntries(p.sizes).forEach(([k]) => { zeroSizes[k] = 0; });
      form = {
        title: p.title || "", category: p.category || "T-Shirts", brand: p.brand || "",
        price: String(p.price ?? ""), color: "", styleCode: String(p.styleCode || "").toUpperCase(),
        fabric: p.fabric || "", fit: p.fit || "", description: p.description || "",
        imageUrls: [""], sizes: zeroSizes, isActive: true, isFeatured: false
      };
      showForm = true;
      render();
      document.getElementById("product-form-card")?.scrollIntoView({ behavior: "smooth" });
    }

    function renderFormHtml() {
      if (!showForm) return "";
      const catNames = [...new Set([...categories.map((c) => c.name), "T-Shirts", "Shirts", "Pants", "Jeans", "Socks", form.category].filter(Boolean))];
      const brandNames = [...new Set([...brands.map((b) => b.name), form.brand].filter(Boolean))];
      const sizeEntries = getSizeEntries(form.sizes);
      return `
        <section class="card card-pad" id="product-form-card" style="border-color:${editingId ? "var(--accent-gold)" : "var(--border-color)"};border-width:${editingId ? "2px" : "1px"};">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;margin-bottom:1.1rem;flex-wrap:wrap;">
            <div>
              <h2 style="font-size:1.35rem;">${editingId ? "Edit Colourway" : duplicateBanner ? "Duplicate for Another Colourway" : "Create New Colourway"}</h2>
              <p class="text-xs text-secondary">Variations are strictly size-only; each colourway is its own product linked by Style Code.</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="pf-close"><i class="bi bi-x-lg"></i> Close</button>
          </div>
          ${duplicateBanner ? `<div class="alert alert-warn text-xs" style="margin-bottom:1rem;"><i class="bi bi-copy"></i><span>Style metadata & size keys copied with zeroed stock. Enter the new <strong>Colour Name</strong> and upload new <strong>Image URLs</strong>.</span></div>` : ""}

          <form id="product-form" style="display:flex;flex-direction:column;gap:1rem;">
            <div class="grid-3-col">
              <div class="field"><label class="field-label">Product Title<span class="req">*</span></label><input type="text" id="pf-title" class="input" required value="${esc(form.title)}" placeholder="Heavyweight Cotton Tee" /></div>
              <div class="field">
                <label class="field-label">Category<span class="req">*</span></label>
                <select id="pf-cat" class="select">${catNames.map((c) => `<option value="${esc(c)}" ${c === form.category ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
              </div>
              <div class="field">
                <label class="field-label">Brand</label>
                <select id="pf-brand" class="select"><option value="">None / Unbranded</option>${brandNames.map((b) => `<option value="${esc(b)}" ${b === form.brand ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>
              </div>
            </div>

            <div class="grid-3-col">
              <div class="field"><label class="field-label">Price (${esc(state.storeSettings.currencySymbol || "₹")})<span class="req">*</span></label><input type="number" step="0.01" min="0.01" id="pf-price" class="input tnum" required value="${esc(form.price)}" placeholder="1299" /></div>
              <div class="field"><label class="field-label">Single Colour<span class="req">*</span></label><input type="text" id="pf-color" class="input" required value="${esc(form.color)}" placeholder="Olive Green" /></div>
              <div class="field"><label class="field-label">Style Code<span class="req">*</span></label><input type="text" id="pf-style" class="input mono" required value="${esc(form.styleCode)}" style="text-transform:uppercase;" placeholder="UF-TEE-01" /></div>
            </div>

            <div class="grid-2-col">
              <div class="field"><label class="field-label">Fabric</label><input type="text" id="pf-fabric" class="input" value="${esc(form.fabric)}" placeholder="100% Combed Cotton, 240 GSM" /></div>
              <div class="field"><label class="field-label">Fit</label><input type="text" id="pf-fit" class="input" value="${esc(form.fit)}" placeholder="Relaxed / Regular / Slim" /></div>
            </div>

            <div class="field"><label class="field-label">Description</label><textarea id="pf-desc" class="textarea" placeholder="Garment details, care instructions, silhouette notes…">${esc(form.description)}</textarea></div>

            <div style="background:var(--bg-main);padding:1rem;border-radius:var(--radius-md);border:1px solid var(--border-color);">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.65rem;">
                <strong class="text-sm">Image URLs (HTTPS) <span class="req" style="color:var(--accent-crimson);">*</span></strong>
                <button type="button" class="btn btn-outline btn-xs" id="pf-add-img"><i class="bi bi-plus-lg"></i> Add URL</button>
              </div>
              <div id="pf-imgs" style="display:flex;flex-direction:column;gap:0.55rem;">
                ${form.imageUrls.map((u, idx) => {
                  const safe = sanitizeUrl(u);
                  return `
                    <div style="display:grid;grid-template-columns:46px minmax(0,1fr) auto;gap:0.6rem;align-items:center;">
                      <div style="width:46px;height:56px;border-radius:4px;overflow:hidden;border:1px solid var(--border-color);background:#FFFFFF;display:flex;align-items:center;justify-content:center;">
                        ${safe ? `<img src="${esc(safe)}" alt="" style="width:100%;height:100%;object-fit:cover;" />` : `<i class="bi bi-image text-muted"></i>`}
                      </div>
                      <input type="url" class="input input-sm" data-img-idx="${idx}" value="${esc(u)}" placeholder="https://..." />
                      ${form.imageUrls.length > 1 ? `<button type="button" class="btn btn-outline-crimson btn-icon-sm" data-img-rem="${idx}" aria-label="Remove URL"><i class="bi bi-trash"></i></button>` : `<span></span>`}
                    </div>
                  `;
                }).join("")}
              </div>
            </div>

            <div style="background:var(--bg-main);padding:1rem;border-radius:var(--radius-md);border:1px solid var(--border-color);">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.65rem;">
                <strong class="text-sm">Size-Only Stock Grid</strong>
                <div style="display:flex;gap:0.4rem;">
                  <input type="text" id="pf-custom-sz" class="input input-sm" placeholder="Custom size (e.g. 40)" style="width:165px;" />
                  <button type="button" class="btn btn-outline btn-xs" id="pf-add-sz">Add Size</button>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:0.6rem;">
                ${sizeEntries.map(([sz, qty]) => `
                  <div style="background:#FFFFFF;border:1px solid var(--border-color);border-radius:5px;padding:0.45rem 0.55rem;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.25rem;">
                      <span class="text-xs fw-700">${esc(sz)}</span>
                      <button type="button" data-sz-rem="${esc(sz)}" style="background:0;border:0;color:var(--text-muted);font-size:0.85rem;padding:0;line-height:1;" aria-label="Remove size ${esc(sz)}">×</button>
                    </div>
                    <input type="number" min="0" step="1" class="input input-sm tnum" data-sz-val="${esc(sz)}" value="${qty}" style="min-height:30px;padding:0.2rem 0.45rem;" />
                  </div>
                `).join("")}
              </div>
            </div>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
              <div style="display:flex;gap:1.5rem;flex-wrap:wrap;">
                <label class="switch"><input type="checkbox" id="pf-active" ${form.isActive ? "checked" : ""} /><span class="switch-track"></span><span>Published on Storefront</span></label>
                <label class="switch"><input type="checkbox" id="pf-featured" ${form.isFeatured ? "checked" : ""} /><span class="switch-track"></span><span>Featured (Trending Now)</span></label>
              </div>
              <div style="display:flex;gap:0.6rem;">
                <button type="button" class="btn btn-outline" id="pf-cancel">Cancel</button>
                <button type="submit" class="btn btn-dark" id="pf-save">${editingId ? "Update Colourway" : "Create Colourway"}</button>
              </div>
            </div>
          </form>
        </section>
      `;
    }

    function render() {
      const catNames = [...new Set([...categories.map((c) => c.name), ...products.map((p) => p.category).filter(Boolean)])];
      contentEl.innerHTML = `
        ${renderFormHtml()}
        <section class="card">
          <div class="card-header">
            <div style="display:flex;gap:0.65rem;flex-wrap:wrap;align-items:center;flex:1;">
              <input type="search" id="p-search" class="input input-sm" placeholder="Search title, color, style code, brand…" value="${esc(search)}" style="width:270px;" />
              <select id="p-cat" class="select select-sm" style="width:150px;"><option value="ALL">All Categories</option>${catNames.map((c) => `<option value="${esc(c)}" ${fCat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
              <select id="p-vis" class="select select-sm" style="width:130px;"><option value="ALL" ${fVis === "ALL" ? "selected" : ""}>All Visibility</option><option value="ACTIVE" ${fVis === "ACTIVE" ? "selected" : ""}>Published</option><option value="HIDDEN" ${fVis === "HIDDEN" ? "selected" : ""}>Hidden</option></select>
              <select id="p-stock" class="select select-sm" style="width:135px;"><option value="ALL" ${fStock === "ALL" ? "selected" : ""}>All Stock</option><option value="IN_STOCK" ${fStock === "IN_STOCK" ? "selected" : ""}>In Stock</option><option value="LOW" ${fStock === "LOW" ? "selected" : ""}>Low (1–3)</option><option value="OUT" ${fStock === "OUT" ? "selected" : ""}>Out of Stock</option></select>
              <select id="p-sort" class="select select-sm" style="width:150px;"><option value="newest" ${sortBy === "newest" ? "selected" : ""}>Newest First</option><option value="price_asc" ${sortBy === "price_asc" ? "selected" : ""}>Price: Low → High</option><option value="price_desc" ${sortBy === "price_desc" ? "selected" : ""}>Price: High → Low</option></select>
            </div>
            <span class="text-xs text-muted tnum" id="p-count"></span>
          </div>
          <div class="data-table-wrap" id="p-table-wrap"></div>
        </section>
      `;

      wireForm();
      document.getElementById("p-search").addEventListener("input", (e) => { search = e.target.value; renderTableOnly(); });
      document.getElementById("p-cat").addEventListener("change", (e) => { fCat = e.target.value; renderTableOnly(); });
      document.getElementById("p-vis").addEventListener("change", (e) => { fVis = e.target.value; renderTableOnly(); });
      document.getElementById("p-stock").addEventListener("change", (e) => { fStock = e.target.value; renderTableOnly(); });
      document.getElementById("p-sort").addEventListener("change", (e) => { sortBy = e.target.value; renderTableOnly(); });
      renderTableOnly();
    }

    function wireForm() {
      if (!showForm) return;
      const syncBase = () => {
        form.title = document.getElementById("pf-title").value;
        form.category = document.getElementById("pf-cat").value;
        form.brand = document.getElementById("pf-brand").value;
        form.price = document.getElementById("pf-price").value;
        form.color = document.getElementById("pf-color").value;
        form.styleCode = document.getElementById("pf-style").value.toUpperCase();
        form.fabric = document.getElementById("pf-fabric").value;
        form.fit = document.getElementById("pf-fit").value;
        form.description = document.getElementById("pf-desc").value;
        form.isActive = document.getElementById("pf-active").checked;
        form.isFeatured = document.getElementById("pf-featured").checked;
      };
      const close = () => { showForm = false; editingId = null; duplicateBanner = false; render(); };
      document.getElementById("pf-close").addEventListener("click", close);
      document.getElementById("pf-cancel").addEventListener("click", close);
      document.getElementById("pf-cat").addEventListener("change", (e) => {
        syncBase();
        const nextSizes = {};
        getDefaultSizesForCategory(e.target.value).forEach((s) => { nextSizes[s] = Number(form.sizes[s]) || 0; });
        Object.entries(form.sizes).forEach(([k, v]) => { if (Number(v) > 0) nextSizes[k] = v; });
        form.sizes = nextSizes;
        render();
      });
      document.getElementById("pf-add-img").addEventListener("click", () => { syncBase(); form.imageUrls.push(""); render(); });
      contentEl.querySelectorAll("[data-img-idx]").forEach((inp) => {
        inp.addEventListener("input", () => { form.imageUrls[Number(inp.dataset.imgIdx)] = inp.value; });
      });
      contentEl.querySelectorAll("[data-img-rem]").forEach((btn) => {
        btn.addEventListener("click", () => { syncBase(); form.imageUrls.splice(Number(btn.dataset.imgRem), 1); render(); });
      });
      contentEl.querySelectorAll("[data-sz-val]").forEach((inp) => {
        inp.addEventListener("input", () => { form.sizes[inp.dataset.szVal] = Math.max(0, Math.floor(Number(inp.value) || 0)); });
      });
      contentEl.querySelectorAll("[data-sz-rem]").forEach((btn) => {
        btn.addEventListener("click", () => { syncBase(); delete form.sizes[btn.dataset.szRem]; render(); });
      });
      document.getElementById("pf-add-sz").addEventListener("click", () => {
        syncBase();
        const sz = document.getElementById("pf-custom-sz").value.trim();
        if (!sz) return;
        form.sizes[sz] = 0;
        render();
      });
      document.getElementById("product-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        syncBase();
        const check = validateProductForm(form);
        if (!check.valid) { showToast(Object.values(check.errors)[0], "error"); return; }
        const btn = document.getElementById("pf-save");
        btn.disabled = true;
        try {
          if (editingId) {
            await updateProduct(editingId, form);
            showToast("Product updated.", "success");
          } else {
            await createProduct(form);
            showToast("New colourway created.", "success");
          }
          close();
        } catch (err) {
          showToast(err.message || "Could not save product.", "error");
          btn.disabled = false;
        }
      });
    }

    function renderTableOnly() {
      const wrap = document.getElementById("p-table-wrap");
      if (!wrap) return;
      const sym = state.storeSettings.currencySymbol || "₹";
      const needle = search.trim().toLowerCase();
      const filtered = products.filter((p) => {
        if (fCat !== "ALL" && p.category !== fCat) return false;
        if (fVis === "ACTIVE" && !p.isActive) return false;
        if (fVis === "HIDDEN" && p.isActive) return false;
        const tot = getTotalStock(p.sizes);
        if (fStock === "IN_STOCK" && tot <= 0) return false;
        if (fStock === "LOW" && !isProductLowStock(p, 3)) return false;
        if (fStock === "OUT" && tot > 0) return false;
        if (!needle) return true;
        return [p.title, p.color, p.category, p.styleCode, p.brand].some((v) => String(v || "").toLowerCase().includes(needle));
      }).sort((a, b) => {
        if (sortBy === "price_asc") return (Number(a.price) || 0) - (Number(b.price) || 0);
        if (sortBy === "price_desc") return (Number(b.price) || 0) - (Number(a.price) || 0);
        return (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0);
      });

      const cnt = document.getElementById("p-count");
      if (cnt) cnt.textContent = `${filtered.length} of ${products.length} colourways`;

      if (filtered.length === 0) {
        wrap.innerHTML = `<div class="empty-state"><div class="empty-state-icon"><i class="bi bi-box-seam"></i></div><h3>No matching products</h3><p>Add a colourway or adjust your filters.</p></div>`;
        return;
      }

      wrap.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Product</th><th>Category & Color</th><th>Style Code</th><th style="text-align:right;">Price</th><th>Size Stock</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead>
          <tbody>
            ${filtered.map((p) => {
              const tot = getTotalStock(p.sizes);
              const cc = getColorCount(p.styleCode);
              return `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:0.75rem;">
                      ${p.imageUrls?.[0] ? `<img src="${esc(sanitizeUrl(p.imageUrls[0]))}" alt="" class="row-thumb" />` : `<div class="row-thumb"></div>`}
                      <div style="min-width:0;">
                        <div class="fw-600" style="max-width:240px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.title)}</div>
                        <div class="text-xs text-muted">${esc(p.brand || "Unbranded")} · ${esc(formatDateTime(p.createdAt, false))}</div>
                        ${p.isFeatured ? `<span class="badge badge-gold" style="margin-top:0.2rem;font-size:0.65rem;">Trending</span>` : ""}
                      </div>
                    </div>
                  </td>
                  <td><div class="text-sm">${esc(p.category)}</div><div class="text-xs text-secondary">${esc(p.color || "—")}</div></td>
                  <td><span class="mono badge badge-neutral">${esc(p.styleCode || "—")}</span><div class="text-xs text-muted" style="margin-top:0.15rem;">${cc} ${cc === 1 ? "color" : "colors"}</div></td>
                  <td style="text-align:right;" class="fw-600 tnum">${esc(formatCurrency(p.price, sym))}</td>
                  <td>
                    <div style="display:flex;flex-wrap:wrap;gap:0.25rem;max-width:260px;">
                      ${getSizeEntries(p.sizes).map(([sz, q]) => `<span class="stock-chip ${q === 0 ? "zero" : q <= 3 ? "low" : ""}">${esc(sz)}:${q}</span>`).join("")}
                    </div>
                    <div class="text-xs text-muted" style="margin-top:0.2rem;">Total: <strong>${tot}</strong></div>
                  </td>
                  <td><span class="status-pill ${p.isActive ? "status-active" : "status-hidden"}">${p.isActive ? "Published" : "Hidden"}</span></td>
                  <td style="text-align:right;">
                    <div class="row-actions">
                      <button type="button" class="btn btn-outline btn-icon-sm" data-qv="${esc(p.id)}" title="Quick view"><i class="bi bi-eye"></i></button>
                      <button type="button" class="btn btn-outline btn-icon-sm" data-edit="${esc(p.id)}" title="Edit"><i class="bi bi-pencil"></i></button>
                      <button type="button" class="btn btn-outline btn-icon-sm" data-dup="${esc(p.id)}" title="Duplicate for another color"><i class="bi bi-copy"></i></button>
                      <button type="button" class="btn btn-outline btn-icon-sm" data-feat="${esc(p.id)}" title="${p.isFeatured ? "Unfeature" : "Feature in Trending"}" style="${p.isFeatured ? "color:var(--accent-gold-text);border-color:var(--accent-gold);" : ""}"><i class="bi ${p.isFeatured ? "bi-star-fill" : "bi-star"}"></i></button>
                      <button type="button" class="btn btn-outline btn-icon-sm" data-tog="${esc(p.id)}" title="${p.isActive ? "Hide" : "Publish"}"><i class="bi ${p.isActive ? "bi-eye-slash" : "bi-check-lg"}"></i></button>
                      <button type="button" class="btn btn-outline-crimson btn-icon-sm" data-del="${esc(p.id)}" title="Delete"><i class="bi bi-trash"></i></button>
                    </div>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      `;

      const byId = (id) => products.find((x) => x.id === id);
      wrap.querySelectorAll("[data-qv]").forEach((b) => b.addEventListener("click", () => openQuickView(byId(b.dataset.qv))));
      wrap.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => startEdit(byId(b.dataset.edit))));
      wrap.querySelectorAll("[data-dup]").forEach((b) => b.addEventListener("click", () => startDuplicate(byId(b.dataset.dup))));
      wrap.querySelectorAll("[data-feat]").forEach((b) => b.addEventListener("click", async () => {
        const p = byId(b.dataset.feat);
        await toggleProductFeatured(p.id, !p.isFeatured, p.title);
        showToast(p.isFeatured ? "Removed from Trending." : "Added to Trending Now.", "success");
      }));
      wrap.querySelectorAll("[data-tog]").forEach((b) => b.addEventListener("click", async () => {
        const p = byId(b.dataset.tog);
        await toggleProductActive(p.id, !p.isActive, p.title);
        showToast(p.isActive ? "Product hidden from storefront." : "Product published.", "success");
      }));
      wrap.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
        const p = byId(b.dataset.del);
        const ok = await confirmDialog({
          title: "Delete Colourway",
          message: `Permanently delete "${p.title} (${p.color})"?`,
          confirmText: "Delete", variant: "crimson"
        });
        if (!ok) return;
        await deleteProduct(p.id, p.title);
        showToast("Product deleted.", "info");
      }));
    }

    render();
  }
});
