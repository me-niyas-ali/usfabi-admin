// store/js/pages/shop.js
// Desktop-first collection page with persistent left facet sidebar, mobile filter drawer,
// full URL query synchronization, active filter chips, and 3/4-column grid toggle.

import { createStoreApp, renderProductSkeletons } from "../components/storeShell.js";
import { mountProductGrid } from "../components/productCard.js";
import {
  esc,
  formatCurrency,
  getQueryParam,
  getTotalStock,
  sortSizeKeys,
  toDate
} from "../../../shared/utils/formatters.js";
import { installBootErrorCatcher } from "../../../shared/utils/dom.js";

const root = document.getElementById("page-content");
installBootErrorCatcher(root);

const filters = {
  q: getQueryParam("q"),
  category: getQueryParam("category") || "ALL",
  brand: getQueryParam("brand") || "ALL",
  size: getQueryParam("size") || "ALL",
  color: getQueryParam("color") || "ALL",
  minPrice: getQueryParam("minPrice"),
  maxPrice: getQueryParam("maxPrice"),
  inStock: getQueryParam("inStock") === "1",
  featured: getQueryParam("featured") === "1",
  sort: getQueryParam("sort") || "newest"
};
let colsClass = localStorage.getItem("usfabi_shop_cols") === "cols-3" ? "cols-3" : "";

function syncUrl() {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.category !== "ALL") params.set("category", filters.category);
  if (filters.brand !== "ALL") params.set("brand", filters.brand);
  if (filters.size !== "ALL") params.set("size", filters.size);
  if (filters.color !== "ALL") params.set("color", filters.color);
  if (filters.minPrice) params.set("minPrice", filters.minPrice);
  if (filters.maxPrice) params.set("maxPrice", filters.maxPrice);
  if (filters.inStock) params.set("inStock", "1");
  if (filters.featured) params.set("featured", "1");
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  const qs = params.toString();
  window.history.replaceState({}, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
}

root.innerHTML = `
  <section class="shop-header-band">
    <div class="container-store">
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="./index.html">Home</a><span>/</span><span>Shop</span>
        <span id="crumb-cat-wrap" hidden><span>/</span> <span id="crumb-cat" style="color:var(--text-primary);font-weight:500;"></span></span>
      </nav>
      <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:1.5rem;flex-wrap:wrap;">
        <div>
          <h1 style="font-size:clamp(2rem,3vw,2.7rem);" id="shop-heading">All Styles</h1>
          <p class="text-secondary text-sm" id="shop-sub" style="margin-top:0.35rem;">Loading catalogue…</p>
        </div>
        <div style="position:relative;min-width:260px;max-width:340px;flex:1;">
          <i class="bi bi-search" style="position:absolute;left:0.85rem;top:50%;transform:translateY(-50%);color:var(--text-muted);"></i>
          <input type="search" id="shop-search" class="input" placeholder="Search title, color, style code…" value="${esc(filters.q)}" style="padding-left:2.4rem;" />
        </div>
      </div>
    </div>
  </section>

  <div class="container-store">
    <div class="shop-layout">
      <aside class="shop-sidebar" id="shop-sidebar" aria-label="Product filters"></aside>

      <section style="min-width:0;">
        <div class="shop-toolbar">
          <div style="display:flex;align-items:center;gap:0.65rem;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm mobile-filter-trigger" id="open-mobile-filters">
              <i class="bi bi-sliders"></i> Filters
            </button>
            <span class="text-sm text-secondary tnum" id="shop-count"></span>
          </div>
          <div style="display:flex;align-items:center;gap:0.65rem;flex-wrap:wrap;">
            <select id="shop-sort" class="select select-sm" style="width:190px;" aria-label="Sort products">
              <option value="newest">Sort: Newest First</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="title_asc">Name: A to Z</option>
            </select>
            <div style="display:flex;border:1px solid var(--border-strong);border-radius:var(--radius-sm);overflow:hidden;" class="no-print" aria-label="Grid columns">
              <button type="button" class="btn btn-ghost btn-icon-sm" id="cols-3-btn" title="3 columns" style="border-radius:0;"><i class="bi bi-grid-3x3-gap"></i></button>
              <button type="button" class="btn btn-ghost btn-icon-sm" id="cols-4-btn" title="4 columns" style="border-radius:0;"><i class="bi bi-grid"></i></button>
            </div>
          </div>
        </div>
        <div class="active-chips" id="active-chips" hidden></div>
        <div id="shop-grid"></div>
      </section>
    </div>
  </div>

  <!-- Mobile Filter Drawer -->
  <div class="drawer-backdrop" id="filter-backdrop" hidden></div>
  <aside class="drawer drawer-left" id="filter-drawer" hidden aria-label="Mobile filters">
    <div class="drawer-header">
      <h3>Filter Styles</h3>
      <button type="button" class="btn btn-ghost btn-icon-sm" id="close-mobile-filters" aria-label="Close filters"><i class="bi bi-x-lg"></i></button>
    </div>
    <div class="drawer-body" id="mobile-filter-body"></div>
    <div class="drawer-footer" style="display:flex;gap:0.6rem;">
      <button type="button" class="btn btn-outline btn-sm" id="mobile-clear-filters" style="flex:1;">Clear All</button>
      <button type="button" class="btn btn-dark btn-sm" id="mobile-apply-filters" style="flex:1;">Show Results</button>
    </div>
  </aside>
`;

const app = createStoreApp({ pageTitle: "Shop Collection", activeNav: "shop" });
root.dataset.mounted = "true";

document.getElementById("shop-sort").value = filters.sort;
document.getElementById("shop-search").addEventListener("input", (e) => {
  filters.q = e.target.value;
  syncUrl();
  renderResults();
});
document.getElementById("shop-sort").addEventListener("change", (e) => {
  filters.sort = e.target.value;
  syncUrl();
  renderResults();
});

const updateDensityButtons = () => {
  document.getElementById("cols-3-btn").style.background = colsClass === "cols-3" ? "var(--bg-subtle-strong)" : "transparent";
  document.getElementById("cols-4-btn").style.background = colsClass === "" ? "var(--bg-subtle-strong)" : "transparent";
};
document.getElementById("cols-3-btn").addEventListener("click", () => {
  colsClass = "cols-3";
  localStorage.setItem("usfabi_shop_cols", "cols-3");
  updateDensityButtons();
  renderResults();
});
document.getElementById("cols-4-btn").addEventListener("click", () => {
  colsClass = "";
  localStorage.setItem("usfabi_shop_cols", "");
  updateDensityButtons();
  renderResults();
});
updateDensityButtons();

// Mobile filter drawer controls
const filterBackdrop = document.getElementById("filter-backdrop");
const filterDrawer = document.getElementById("filter-drawer");
const closeFilterDrawer = () => {
  filterBackdrop.hidden = true;
  filterDrawer.hidden = true;
  document.body.style.overflow = "";
};
document.getElementById("open-mobile-filters").addEventListener("click", () => {
  renderFacetsInto(document.getElementById("mobile-filter-body"));
  filterBackdrop.hidden = false;
  filterDrawer.hidden = false;
  document.body.style.overflow = "hidden";
});
document.getElementById("close-mobile-filters").addEventListener("click", closeFilterDrawer);
document.getElementById("mobile-apply-filters").addEventListener("click", closeFilterDrawer);
filterBackdrop.addEventListener("click", closeFilterDrawer);
document.getElementById("mobile-clear-filters").addEventListener("click", () => { clearAllFilters(); });

function clearAllFilters() {
  filters.q = "";
  filters.category = "ALL";
  filters.brand = "ALL";
  filters.size = "ALL";
  filters.color = "ALL";
  filters.minPrice = "";
  filters.maxPrice = "";
  filters.inStock = false;
  filters.featured = false;
  filters.sort = "newest";
  document.getElementById("shop-search").value = "";
  document.getElementById("shop-sort").value = "newest";
  syncUrl();
  renderAll();
}

function getFacetData() {
  const prods = app.state.activeProducts;
  const catCounts = {};
  const brandCounts = {};
  const colorCounts = {};
  const sizeCounts = {};

  app.state.categories.forEach((c) => { catCounts[c.name] = catCounts[c.name] || 0; });
  prods.forEach((p) => {
    if (p.category) catCounts[p.category] = (catCounts[p.category] || 0) + 1;
    if (p.brand) brandCounts[p.brand] = (brandCounts[p.brand] || 0) + 1;
    if (p.color) colorCounts[p.color] = (colorCounts[p.color] || 0) + 1;
    Object.entries(p.sizes || {}).forEach(([sz, q]) => {
      if ((Number(q) || 0) > 0) sizeCounts[sz] = (sizeCounts[sz] || 0) + 1;
    });
  });

  return {
    catCounts,
    brands: Object.entries(brandCounts).sort((a, b) => a[0].localeCompare(b[0])),
    colors: Object.entries(colorCounts).sort((a, b) => a[0].localeCompare(b[0])),
    sizes: sortSizeKeys(Object.keys(sizeCounts)).map((sz) => [sz, sizeCounts[sz]])
  };
}

function renderFacetsInto(target) {
  const sym = app.state.storeSettings.currencySymbol || "₹";
  const { catCounts, brands, colors, sizes } = getFacetData();
  const total = app.state.activeProducts.length;

  target.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;">
      <strong style="font-size:0.86rem;letter-spacing:0.06em;text-transform:uppercase;">Refine By</strong>
      <button type="button" style="background:0;border:0;font-size:0.76rem;color:var(--accent-gold-text);font-weight:600;" data-reset-all>Reset All</button>
    </div>

    <div class="facet-group">
      <div class="facet-title">Availability & Curation</div>
      <label class="switch">
        <input type="checkbox" data-facet-instock ${filters.inStock ? "checked" : ""} />
        <span class="switch-track"></span>
        <span>In stock only</span>
      </label>
      <label class="switch">
        <input type="checkbox" data-facet-featured ${filters.featured ? "checked" : ""} />
        <span class="switch-track"></span>
        <span>Trending / Featured</span>
      </label>
    </div>

    <div class="facet-group">
      <div class="facet-title">Category</div>
      <div class="facet-list">
        <button type="button" class="facet-option ${filters.category === "ALL" ? "active" : ""}" data-facet-cat="ALL">
          <span>All Styles</span><span class="count">${total}</span>
        </button>
        ${Object.entries(catCounts).map(([name, cnt]) => `
          <button type="button" class="facet-option ${filters.category.toLowerCase() === name.toLowerCase() ? "active" : ""}" data-facet-cat="${esc(name)}">
            <span>${esc(name)}</span><span class="count">${cnt}</span>
          </button>
        `).join("")}
      </div>
    </div>

    ${brands.length > 0 ? `
      <div class="facet-group">
        <div class="facet-title">Brand</div>
        <div class="facet-list">
          <button type="button" class="facet-option ${filters.brand === "ALL" ? "active" : ""}" data-facet-brand="ALL">
            <span>All Brands</span>
          </button>
          ${brands.map(([name, cnt]) => `
            <button type="button" class="facet-option ${filters.brand === name ? "active" : ""}" data-facet-brand="${esc(name)}">
              <span>${esc(name)}</span><span class="count">${cnt}</span>
            </button>
          `).join("")}
        </div>
      </div>
    ` : ""}

    ${sizes.length > 0 ? `
      <div class="facet-group">
        <div class="facet-title">Available Size</div>
        <div class="size-grid">
          ${sizes.map(([sz]) => `
            <button type="button" class="size-pill ${filters.size === sz ? "selected" : ""}" data-facet-size="${esc(sz)}">${esc(sz)}</button>
          `).join("")}
        </div>
      </div>
    ` : ""}

    ${colors.length > 0 ? `
      <div class="facet-group">
        <div class="facet-title">Colourway</div>
        <div style="display:flex;flex-wrap:wrap;gap:0.35rem;">
          ${colors.map(([clr]) => `
            <button type="button" class="pill-btn ${filters.color === clr ? "active" : ""}" style="padding:0.25rem 0.65rem;font-size:0.75rem;" data-facet-color="${esc(clr)}">${esc(clr)}</button>
          `).join("")}
        </div>
      </div>
    ` : ""}

    <div class="facet-group">
      <div class="facet-title">Price Range (${esc(sym)})</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
        <input type="number" class="input input-sm" placeholder="Min" min="0" value="${esc(filters.minPrice)}" data-facet-min />
        <input type="number" class="input input-sm" placeholder="Max" min="0" value="${esc(filters.maxPrice)}" data-facet-max />
      </div>
    </div>
  `;

  target.querySelector("[data-reset-all]").addEventListener("click", clearAllFilters);
  target.querySelector("[data-facet-instock]").addEventListener("change", (e) => {
    filters.inStock = e.target.checked; syncUrl(); renderAll();
  });
  target.querySelector("[data-facet-featured]").addEventListener("change", (e) => {
    filters.featured = e.target.checked; syncUrl(); renderAll();
  });
  target.querySelectorAll("[data-facet-cat]").forEach((b) =>
    b.addEventListener("click", () => { filters.category = b.dataset.facetCat; syncUrl(); renderAll(); })
  );
  target.querySelectorAll("[data-facet-brand]").forEach((b) =>
    b.addEventListener("click", () => { filters.brand = b.dataset.facetBrand; syncUrl(); renderAll(); })
  );
  target.querySelectorAll("[data-facet-size]").forEach((b) =>
    b.addEventListener("click", () => {
      filters.size = filters.size === b.dataset.facetSize ? "ALL" : b.dataset.facetSize;
      syncUrl(); renderAll();
    })
  );
  target.querySelectorAll("[data-facet-color]").forEach((b) =>
    b.addEventListener("click", () => {
      filters.color = filters.color === b.dataset.facetColor ? "ALL" : b.dataset.facetColor;
      syncUrl(); renderAll();
    })
  );
  target.querySelector("[data-facet-min]").addEventListener("input", (e) => {
    filters.minPrice = e.target.value; syncUrl(); renderResults();
  });
  target.querySelector("[data-facet-max]").addEventListener("input", (e) => {
    filters.maxPrice = e.target.value; syncUrl(); renderResults();
  });
}

function renderResults() {
  const { activeProducts, productsLoading, storeSettings } = app.state;
  const sym = storeSettings.currencySymbol || "₹";

  const heading = filters.category !== "ALL" ? filters.category : filters.featured ? "Trending & Featured" : "All Styles";
  document.getElementById("shop-heading").textContent = heading;
  const crumbWrap = document.getElementById("crumb-cat-wrap");
  crumbWrap.hidden = filters.category === "ALL";
  document.getElementById("crumb-cat").textContent = filters.category;

  const gridWrap = document.getElementById("shop-grid");
  if (productsLoading) {
    document.getElementById("shop-sub").textContent = "Loading collection…";
    gridWrap.innerHTML = renderProductSkeletons(8, colsClass);
    return;
  }

  const needle = filters.q.trim().toLowerCase();
  const minP = filters.minPrice !== "" ? Number(filters.minPrice) : null;
  const maxP = filters.maxPrice !== "" ? Number(filters.maxPrice) : null;

  const filtered = activeProducts.filter((p) => {
    if (filters.category !== "ALL" && String(p.category || "").toLowerCase() !== filters.category.toLowerCase()) return false;
    if (filters.brand !== "ALL" && p.brand !== filters.brand) return false;
    if (filters.color !== "ALL" && p.color !== filters.color) return false;
    if (filters.size !== "ALL" && (Number(p.sizes?.[filters.size]) || 0) <= 0) return false;
    if (filters.inStock && getTotalStock(p.sizes) <= 0) return false;
    if (filters.featured && !p.isFeatured) return false;
    const price = Number(p.price) || 0;
    if (minP !== null && Number.isFinite(minP) && price < minP) return false;
    if (maxP !== null && Number.isFinite(maxP) && price > maxP) return false;
    if (!needle) return true;
    return [p.title, p.color, p.category, p.styleCode, p.brand, p.description]
      .some((v) => String(v || "").toLowerCase().includes(needle));
  });

  filtered.sort((a, b) => {
    if (filters.sort === "price_asc") return (Number(a.price) || 0) - (Number(b.price) || 0);
    if (filters.sort === "price_desc") return (Number(b.price) || 0) - (Number(a.price) || 0);
    if (filters.sort === "title_asc") return String(a.title || "").localeCompare(String(b.title || ""));
    return (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0);
  });

  document.getElementById("shop-sub").textContent = `${activeProducts.length} active colourway${activeProducts.length === 1 ? "" : "s"} in the collection`;
  document.getElementById("shop-count").innerHTML = `Showing <strong>${filtered.length}</strong> ${filtered.length === 1 ? "result" : "results"}`;

  // Active chips
  const chips = [];
  if (filters.q.trim()) chips.push({ key: "q", label: `Search: "${filters.q.trim()}"` });
  if (filters.category !== "ALL") chips.push({ key: "category", label: `Category: ${filters.category}` });
  if (filters.brand !== "ALL") chips.push({ key: "brand", label: `Brand: ${filters.brand}` });
  if (filters.size !== "ALL") chips.push({ key: "size", label: `Size: ${filters.size}` });
  if (filters.color !== "ALL") chips.push({ key: "color", label: `Color: ${filters.color}` });
  if (filters.minPrice) chips.push({ key: "minPrice", label: `Min: ${formatCurrency(filters.minPrice, sym)}` });
  if (filters.maxPrice) chips.push({ key: "maxPrice", label: `Max: ${formatCurrency(filters.maxPrice, sym)}` });
  if (filters.inStock) chips.push({ key: "inStock", label: "In Stock Only" });
  if (filters.featured) chips.push({ key: "featured", label: "Featured" });

  const chipsEl = document.getElementById("active-chips");
  if (chips.length > 0) {
    chipsEl.hidden = false;
    chipsEl.innerHTML = chips.map((c) => `
      <span class="filter-chip">
        <span>${esc(c.label)}</span>
        <button type="button" data-clear-chip="${esc(c.key)}" aria-label="Remove ${esc(c.label)}"><i class="bi bi-x-lg"></i></button>
      </span>
    `).join("") + `<button type="button" class="btn btn-ghost btn-xs" id="clear-chips-all">Clear all</button>`;
    chipsEl.querySelectorAll("[data-clear-chip]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.clearChip;
        if (k === "inStock" || k === "featured") filters[k] = false;
        else if (k === "q" || k === "minPrice" || k === "maxPrice") filters[k] = "";
        else filters[k] = "ALL";
        if (k === "q") document.getElementById("shop-search").value = "";
        syncUrl(); renderAll();
      });
    });
    document.getElementById("clear-chips-all").addEventListener("click", clearAllFilters);
  } else {
    chipsEl.hidden = true;
  }

  if (filtered.length === 0) {
    gridWrap.innerHTML = `
      <div class="card">
        <div class="empty-state">
          <div class="empty-state-icon"><i class="bi bi-funnel"></i></div>
          <h3>No styles match these filters</h3>
          <p>Try removing one or more filters or broadening your price range.</p>
          <button type="button" class="btn btn-dark btn-sm" id="empty-reset-btn">Clear All Filters</button>
        </div>
      </div>
    `;
    document.getElementById("empty-reset-btn").addEventListener("click", clearAllFilters);
    return;
  }

  mountProductGrid(gridWrap, filtered, app, colsClass);
}

function renderAll() {
  renderFacetsInto(document.getElementById("shop-sidebar"));
  if (!filterDrawer.hidden) renderFacetsInto(document.getElementById("mobile-filter-body"));
  renderResults();
}

renderAll();
app.onChange(renderAll);
