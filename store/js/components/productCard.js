// store/js/components/productCard.js
// Editorial 4:5 Product Card with secondary hover image, wishlist toggle,
// sibling colourway indicator, logically sorted size pills, and live stock caps.

import {
  esc,
  formatCurrency,
  getSizeEntries,
  getTotalStock,
  getFirstAvailableSize,
  sanitizeUrl
} from "../../../shared/utils/formatters.js";

/**
 * Renders an interactive ProductCard DOM node bound to StoreApp.
 */
export function createProductCardElement(product, app) {
  const s = app.state.storeSettings;
  const sym = s.currencySymbol || "₹";
  const urls = (Array.isArray(product.imageUrls) ? product.imageUrls : []).map(sanitizeUrl).filter(Boolean);
  const primary = urls[0] || "";
  const secondary = urls[1] || "";
  const sizeEntries = getSizeEntries(product.sizes);
  const totalStock = getTotalStock(product.sizes);
  const isSoldOut = totalStock === 0;
  const isWishlisted = app.state.wishlistIds.includes(product.id);
  const siblingCount = app.getSiblingColorCount(product.styleCode);

  let selectedSize = getFirstAvailableSize(product.sizes);

  const el = document.createElement("article");
  el.className = "product-card";
  el.dataset.productId = product.id;

  el.innerHTML = `
    <a href="./product.html?id=${encodeURIComponent(product.id)}" class="product-media">
      ${primary ? `<img src="${esc(primary)}" alt="${esc(product.title)} in ${esc(product.color || "")}" class="primary-img ${secondary ? "has-secondary" : ""}" loading="lazy" />` : ""}
      ${secondary ? `<img src="${esc(secondary)}" alt="${esc(product.title)} alternate view" class="secondary-img" loading="lazy" />` : ""}
      <div class="product-badges">
        ${isSoldOut ? `<span class="badge badge-crimson-solid">Sold Out</span>` : ""}
        ${!isSoldOut && product.isFeatured ? `<span class="badge badge-gold-solid">Trending</span>` : ""}
      </div>
      <button type="button" class="product-wishlist-btn ${isWishlisted ? "active" : ""}" data-wishlist aria-label="${isWishlisted ? "Remove from wishlist" : "Add to wishlist"}">
        <i class="bi ${isWishlisted ? "bi-heart-fill" : "bi-heart"}"></i>
      </button>
    </a>
    <div class="product-body">
      <div class="product-meta-row">
        <span>${esc(product.category || "Menswear")}</span>
        <span>${esc(product.color || "")}</span>
      </div>
      <a href="./product.html?id=${encodeURIComponent(product.id)}" class="product-title">${esc(product.title || "Untitled")}</a>
      <div class="product-price-row">
        <span class="product-price">${esc(formatCurrency(product.price, sym))}</span>
        ${siblingCount > 1 ? `<span class="product-colors-hint"><i class="bi bi-palette"></i> ${siblingCount} colors</span>` : ""}
      </div>
      <div class="product-card-footer">
        ${sizeEntries.length > 0 ? `
          <div class="size-grid" role="radiogroup" aria-label="Select size for ${esc(product.title)}">
            ${sizeEntries.map(([sz, qty]) => `
              <button type="button"
                class="size-pill ${sz === selectedSize ? "selected" : ""}"
                data-size="${esc(sz)}"
                ${qty <= 0 ? "disabled" : ""}
                title="${qty <= 0 ? "Out of stock" : `${qty} available`}"
                aria-checked="${sz === selectedSize ? "true" : "false"}"
                role="radio">
                ${esc(sz)}
              </button>
            `).join("")}
          </div>
        ` : ""}
        <button type="button" class="btn ${isSoldOut ? "btn-outline" : "btn-dark"} btn-sm btn-block" data-add-bag ${isSoldOut ? "disabled" : ""}>
          ${isSoldOut ? "Sold Out" : `<i class="bi bi-bag-plus"></i> Add to Bag`}
        </button>
      </div>
    </div>
  `;

  // Wishlist toggle (prevent navigating link)
  const wishBtn = el.querySelector("[data-wishlist]");
  wishBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await app.toggleWishlist(product.id);
  });

  // Size selection
  el.querySelectorAll("[data-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      selectedSize = btn.dataset.size;
      el.querySelectorAll("[data-size]").forEach((b) => {
        const active = b.dataset.size === selectedSize;
        b.classList.toggle("selected", active);
        b.setAttribute("aria-checked", active ? "true" : "false");
      });
    });
  });

  // Add to bag
  const addBtn = el.querySelector("[data-add-bag]");
  addBtn.addEventListener("click", () => {
    if (isSoldOut) return;
    app.addToCart(product, selectedSize, 1, true);
  });

  return el;
}

/**
 * Helper to mount an array of product cards into a grid container cleanly.
 */
export function mountProductGrid(container, products, app, colsClass = "") {
  container.innerHTML = "";
  const grid = document.createElement("div");
  grid.className = `product-grid ${colsClass}`.trim();
  const frag = document.createDocumentFragment();
  products.forEach((p) => frag.appendChild(createProductCardElement(p, app)));
  grid.appendChild(frag);
  container.appendChild(grid);
}
