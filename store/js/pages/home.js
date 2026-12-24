// store/js/pages/home.js
// Flagship Desktop Editorial Homepage — renders all CMS controls including Best Sellers,
// Trending Now, New Arrivals / Collection visibility, Promo Spotlight, and Categories.

import {
  createStoreApp,
  DEFAULT_HERO_FALLBACK,
  DEFAULT_PROMO_FALLBACK,
  renderProductSkeletons
} from "../components/storeShell.js";
import { mountProductGrid } from "../components/productCard.js";
import {
  esc,
  formatCurrency,
  getTotalStock,
  sanitizeUrl,
  sanitizeLink,
  toDate
} from "../../../shared/utils/formatters.js";
import { buildWhatsAppUrl } from "../../../shared/utils/whatsapp.js";
import { installBootErrorCatcher } from "../../../shared/utils/dom.js";

const root = document.getElementById("page-content");
installBootErrorCatcher(root);

// Local homepage catalogue filters
let search = "";
let selectedCategory = "ALL";
let sortBy = "newest";
let catalogueLimit = 12;

// Build static structural sections once so inputs preserve focus during live Firestore updates
root.innerHTML = `
  <section class="store-hero" id="hero-section"></section>
  <section class="trust-strip" id="trust-section"></section>
  <section class="store-section" id="categories-section"></section>
  <section class="store-section section-alt" id="trending-section" hidden></section>
  <section class="store-section" id="bestsellers-section" hidden></section>
  <section class="store-section" id="promo-section" style="padding-top:1.5rem;" hidden></section>
  <section class="store-section section-alt" id="catalogue-section" hidden>
    <div class="container-store">
      <div class="section-head">
        <div>
          <div class="eyebrow">Live Catalogue</div>
          <h2 id="catalogue-title">New Arrivals</h2>
        </div>
        <a href="./shop.html" class="section-link" id="catalogue-view-all">View All Styles <i class="bi bi-arrow-right"></i></a>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:1.5rem;">
        <div class="pill-bar" id="home-cat-pills"></div>
        <div style="display:flex;align-items:center;gap:0.65rem;flex-wrap:wrap;">
          <div style="position:relative;">
            <i class="bi bi-search" style="position:absolute;left:0.75rem;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:0.84rem;"></i>
            <input type="search" id="home-search-input" class="input input-sm" placeholder="Filter by title, color, brand…" style="padding-left:2.15rem;width:240px;" />
          </div>
          <select id="home-sort-select" class="select select-sm" style="width:185px;" aria-label="Sort products">
            <option value="newest">Sort: Newest First</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
          <button type="button" class="btn btn-outline btn-sm" id="home-clear-filters" hidden>Clear</button>
        </div>
      </div>

      <div id="home-catalogue-grid"></div>
      <div style="text-align:center;margin-top:2.25rem;display:flex;justify-content:center;gap:0.75rem;flex-wrap:wrap;" id="home-catalogue-actions"></div>
    </div>
  </section>
  <section class="editorial-cta-band" id="concierge-section"></section>
`;

const app = createStoreApp({ pageTitle: "", activeNav: "home" });
root.dataset.mounted = "true";

document.getElementById("home-search-input").addEventListener("input", (e) => {
  search = e.target.value;
  catalogueLimit = 12;
  renderCatalogue();
});

document.getElementById("home-sort-select").addEventListener("change", (e) => {
  sortBy = e.target.value;
  renderCatalogue();
});

document.getElementById("home-clear-filters").addEventListener("click", () => {
  search = "";
  selectedCategory = "ALL";
  sortBy = "newest";
  catalogueLimit = 12;
  document.getElementById("home-search-input").value = "";
  document.getElementById("home-sort-select").value = "newest";
  renderCatalogue();
});

function renderHero() {
  const hero = app.state.homepageContent?.hero || {};
  const imgUrl = sanitizeUrl(hero.imageUrl || "") || DEFAULT_HERO_FALLBACK;
  const primaryLink = sanitizeLink(hero.primaryCtaLink, "./shop.html");
  const secondaryLink = sanitizeLink(hero.secondaryCtaLink, "#trending-section");

  document.getElementById("hero-section").innerHTML = `
    <img src="${esc(imgUrl)}" alt="${esc(hero.headline || "Editorial menswear collection")}" class="store-hero-media" />
    <div class="store-hero-overlay"></div>
    <div class="container-store" style="position:relative;z-index:2;width:100%;">
      <div class="store-hero-content">
        ${hero.eyebrow ? `<div class="hero-eyebrow">${esc(hero.eyebrow)}</div>` : ""}
        <h1>${esc(hero.headline || "Refined Essentials for the Modern Wardrobe")}</h1>
        ${hero.subheadline ? `<p class="hero-sub">${esc(hero.subheadline)}</p>` : ""}
        <div class="hero-actions">
          <a href="${esc(primaryLink)}" class="btn btn-gold btn-lg">${esc(hero.primaryCtaText || "Shop Collection")} <i class="bi bi-arrow-right"></i></a>
          ${hero.secondaryCtaText ? `<a href="${esc(secondaryLink)}" class="btn btn-outline-light btn-lg">${esc(hero.secondaryCtaText)}</a>` : ""}
        </div>
      </div>
    </div>
  `;
}

function renderTrustStrip() {
  const s = app.state.storeSettings;
  const sym = s.currencySymbol || "₹";
  const threshold = Math.max(0, Number(s.freeShippingThreshold) || 0);
  const fee = Math.max(0, Number(s.flatShippingFee) || 0);

  const shipTitle = threshold > 0
    ? `Free Shipping Above ${formatCurrency(threshold, sym)}`
    : fee === 0 ? "Free Pan-India Shipping" : `Flat ${formatCurrency(fee, sym)} Shipping`;

  const paySub = s.codEnabled !== false && s.upiEnabled !== false
    ? "Cash on Delivery & UPI"
    : s.upiEnabled !== false ? "Direct Manual UPI Transfer"
    : "Cash on Delivery Available";

  document.getElementById("trust-section").innerHTML = `
    <div class="container-store" style="padding:0;">
      <div class="trust-grid">
        <div class="trust-item">
          <div class="trust-icon"><i class="bi bi-truck"></i></div>
          <div>
            <div class="trust-title">${esc(shipTitle)}</div>
            <div class="trust-sub">Reliable doorstep dispatch</div>
          </div>
        </div>
        <div class="trust-item">
          <div class="trust-icon"><i class="bi bi-shield-check"></i></div>
          <div>
            <div class="trust-title">Verified Checkout</div>
            <div class="trust-sub">${esc(paySub)}</div>
          </div>
        </div>
        <div class="trust-item">
          <div class="trust-icon"><i class="bi bi-whatsapp"></i></div>
          <div>
            <div class="trust-title">Direct WhatsApp Support</div>
            <div class="trust-sub">Instant confirmation & sizing help</div>
          </div>
        </div>
        <div class="trust-item">
          <div class="trust-icon"><i class="bi bi-arrow-left-right"></i></div>
          <div>
            <div class="trust-title">Easy Size Exchanges</div>
            <div class="trust-sub">7-day hassle-free requests</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCategories() {
  const { categories, homepageContent, activeProducts } = app.state;
  const countMap = {};
  activeProducts.forEach((p) => {
    if (p.category) countMap[p.category] = (countMap[p.category] || 0) + 1;
  });
  const catMap = new Map(categories.map((c) => [c.name, c]));
  const orderedNames =
    Array.isArray(homepageContent?.featuredCategories) && homepageContent.featuredCategories.length > 0
      ? homepageContent.featuredCategories
      : categories.map((c) => c.name);
  const names = orderedNames.length > 0 ? orderedNames : ["T-Shirts", "Shirts", "Pants", "Jeans", "Socks"];

  const cards = names.map((name) => {
    const doc = catMap.get(name);
    const firstProdImg = activeProducts.find((p) => p.category === name && p.imageUrls?.[0])?.imageUrls?.[0];
    return {
      name,
      imageUrl: sanitizeUrl(doc?.imageUrl || firstProdImg || "") || DEFAULT_PROMO_FALLBACK,
      count: countMap[name] || 0
    };
  });

  document.getElementById("categories-section").innerHTML = `
    <div class="container-store">
      <div class="section-head">
        <div>
          <div class="eyebrow">Curated Wardrobe</div>
          <h2>Shop by Category</h2>
        </div>
        <a href="./shop.html" class="section-link">Explore All <i class="bi bi-arrow-right"></i></a>
      </div>
      <div class="category-grid">
        ${cards.map((c) => `
          <a href="./shop.html?category=${encodeURIComponent(c.name)}" class="category-card">
            <img src="${esc(c.imageUrl)}" alt="${esc(c.name)}" loading="lazy" />
            <div class="category-card-overlay">
              <div class="category-card-title">
                <span>${esc(c.name)}</span>
                <i class="bi bi-arrow-right"></i>
              </div>
              <div class="category-card-count">${c.count} ${c.count === 1 ? "Style" : "Styles"}</div>
            </div>
          </a>
        `).join("")}
      </div>
    </div>
  `;
}

function renderTrending() {
  const { homepageContent, activeProducts } = app.state;
  const el = document.getElementById("trending-section");
  const trending = homepageContent?.showTrendingNow === false
    ? []
    : activeProducts.filter((p) => p.isFeatured && getTotalStock(p.sizes) > 0).slice(0, 4);

  if (trending.length === 0) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.innerHTML = `
    <div class="container-store">
      <div class="section-head">
        <div>
          <div class="eyebrow">Editor's Selection</div>
          <h2>${esc(homepageContent?.trendingTitle || "Trending Now")}</h2>
        </div>
        <a href="./shop.html?featured=1" class="section-link">View All Featured <i class="bi bi-arrow-right"></i></a>
      </div>
      <div id="trending-grid"></div>
    </div>
  `;
  mountProductGrid(document.getElementById("trending-grid"), trending, app);
}

function renderBestSellers() {
  const { homepageContent, activeProducts } = app.state;
  const el = document.getElementById("bestsellers-section");
  if (homepageContent?.showBestSellers === false) {
    el.hidden = true;
    return;
  }

  // Pick in-stock items prioritized by featured/stock breadth, avoiding duplicates of the first 4 trending items
  const trendingIds = new Set(
    (homepageContent?.showTrendingNow === false ? [] : activeProducts.filter((p) => p.isFeatured && getTotalStock(p.sizes) > 0).slice(0, 4))
      .map((p) => p.id)
  );
  const candidates = activeProducts.filter((p) => getTotalStock(p.sizes) > 0 && !trendingIds.has(p.id));
  // Rank modestly by stock depth (more inventory typically signals core bestsellers) and recency
  const best = candidates
    .sort((a, b) => (Number(b.isFeatured) - Number(a.isFeatured)) || (getTotalStock(b.sizes) - getTotalStock(a.sizes)))
    .slice(0, 4);

  if (best.length === 0) {
    el.hidden = true;
    return;
  }

  el.hidden = false;
  el.innerHTML = `
    <div class="container-store">
      <div class="section-head">
        <div>
          <div class="eyebrow">Most Requested</div>
          <h2>${esc(homepageContent?.bestSellersTitle || "Best Sellers")}</h2>
        </div>
        <a href="./shop.html?inStock=1" class="section-link">Shop In-Stock <i class="bi bi-arrow-right"></i></a>
      </div>
      <div id="bestsellers-grid"></div>
    </div>
  `;
  mountProductGrid(document.getElementById("bestsellers-grid"), best, app);
}

function renderPromo() {
  const promo = app.state.homepageContent?.promoBanner || {};
  const el = document.getElementById("promo-section");
  if (promo.enabled === false || !promo.title) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const imgUrl = sanitizeUrl(promo.imageUrl || "") || DEFAULT_PROMO_FALLBACK;
  const ctaLink = sanitizeLink(promo.ctaLink, "./shop.html");

  el.innerHTML = `
    <div class="container-store">
      <div class="promo-split">
        <div class="promo-split-media">
          <img src="${esc(imgUrl)}" alt="${esc(promo.title)}" loading="lazy" />
        </div>
        <div class="promo-split-body">
          ${promo.eyebrow ? `<div class="eyebrow" style="color:var(--accent-gold);">${esc(promo.eyebrow)}</div>` : ""}
          <h2>${esc(promo.title)}</h2>
          ${promo.description ? `<p>${esc(promo.description)}</p>` : ""}
          <div style="margin-top:0.5rem;">
            <a href="${esc(ctaLink)}" class="btn btn-gold btn-lg">${esc(promo.ctaText || "Explore All Styles")} <i class="bi bi-arrow-right"></i></a>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCatalogue() {
  const { homepageContent, activeProducts, productsLoading, categories } = app.state;
  const section = document.getElementById("catalogue-section");
  if (homepageContent?.showNewArrivals === false) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  document.getElementById("catalogue-title").textContent = homepageContent?.newArrivalsTitle || "New Arrivals";

  const catNames = [...new Set([
    ...categories.map((c) => c.name),
    ...activeProducts.map((p) => p.category).filter(Boolean)
  ])];

  const pillsEl = document.getElementById("home-cat-pills");
  pillsEl.innerHTML = `
    <button type="button" class="pill-btn ${selectedCategory === "ALL" ? "active" : ""}" data-cat="ALL">All</button>
    ${catNames.map((name) => `
      <button type="button" class="pill-btn ${selectedCategory === name ? "active" : ""}" data-cat="${esc(name)}">${esc(name)}</button>
    `).join("")}
  `;
  pillsEl.querySelectorAll("[data-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedCategory = btn.dataset.cat;
      catalogueLimit = 12;
      renderCatalogue();
    });
  });

  const hasFilters = Boolean(search.trim()) || selectedCategory !== "ALL" || sortBy !== "newest";
  document.getElementById("home-clear-filters").hidden = !hasFilters;

  const gridWrap = document.getElementById("home-catalogue-grid");
  const actionsWrap = document.getElementById("home-catalogue-actions");
  if (productsLoading) {
    gridWrap.innerHTML = renderProductSkeletons(8);
    actionsWrap.innerHTML = "";
    return;
  }

  const needle = search.trim().toLowerCase();
  const filtered = activeProducts.filter((p) => {
    if (selectedCategory !== "ALL" && p.category !== selectedCategory) return false;
    if (!needle) return true;
    return [p.title, p.color, p.category, p.styleCode, p.brand]
      .some((v) => String(v || "").toLowerCase().includes(needle));
  });

  filtered.sort((a, b) => {
    if (sortBy === "price_asc") return (Number(a.price) || 0) - (Number(b.price) || 0);
    if (sortBy === "price_desc") return (Number(b.price) || 0) - (Number(a.price) || 0);
    return (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0);
  });

  document.getElementById("catalogue-view-all").innerHTML =
    `View All ${activeProducts.length} Styles <i class="bi bi-arrow-right"></i>`;

  if (filtered.length === 0) {
    gridWrap.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon"><i class="bi bi-search"></i></div>
        <h3>No matching styles found</h3>
        <p>Try clearing your search or exploring another category.</p>
      </div>
    `;
    actionsWrap.innerHTML = "";
    return;
  }

  mountProductGrid(gridWrap, filtered.slice(0, catalogueLimit), app);

  const remaining = filtered.length - catalogueLimit;
  actionsWrap.innerHTML = `
    ${remaining > 0 ? `<button type="button" class="btn btn-outline btn-lg" id="home-load-more">Show More (${remaining} remaining)</button>` : ""}
    <a href="./shop.html${selectedCategory !== "ALL" ? `?category=${encodeURIComponent(selectedCategory)}` : ""}" class="btn btn-dark btn-lg">Explore Full Catalogue <i class="bi bi-arrow-right"></i></a>
  `;
  const loadMoreBtn = document.getElementById("home-load-more");
  if (loadMoreBtn) {
    loadMoreBtn.addEventListener("click", () => {
      catalogueLimit += 12;
      renderCatalogue();
    });
  }
}

function renderConciergeBand() {
  const s = app.state.storeSettings;
  const waUrl = s.whatsappNumber
    ? buildWhatsAppUrl(s.whatsappNumber, `Hi ${s.storeName || "US.FABI"}, I'd like styling or sizing assistance.`)
    : "./contact.html";

  document.getElementById("concierge-section").innerHTML = `
    <div class="container-store">
      <div class="editorial-cta-inner">
        <div style="max-width:580px;">
          <div class="eyebrow" style="color:var(--accent-gold);margin-bottom:0.5rem;">Personal Assistance</div>
          <h2 style="font-size:clamp(1.6rem,2.4vw,2.15rem);color:#FAF8F4;margin-bottom:0.55rem;">Unsure about your size or fit?</h2>
          <p style="color:rgba(250,248,244,0.74);font-size:0.95rem;line-height:1.6;">
            Message our team directly for garment measurements, colourway recommendations, or help tracking an existing order.
          </p>
        </div>
        <div style="display:flex;gap:0.75rem;flex-wrap:wrap;">
          ${s.whatsappNumber ? `<a href="${esc(waUrl)}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-lg"><i class="bi bi-whatsapp"></i> WhatsApp Stylist</a>` : ""}
          <a href="./help.html" class="btn btn-outline-light btn-lg">Visit Help Center</a>
        </div>
      </div>
    </div>
  `;
}

function renderAll() {
  renderHero();
  renderTrustStrip();
  renderCategories();
  renderTrending();
  renderBestSellers();
  renderPromo();
  renderCatalogue();
  renderConciergeBand();
}

renderAll();
app.onChange(renderAll);
