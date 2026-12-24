// store/js/pages/wishlist.js
// Wishlist page — fixes Move-to-Bag unconditional removal and resyncs sold-out sizes live.

import { createStoreApp, renderProductSkeletons } from "../components/storeShell.js";
import {
  esc,
  formatCurrency,
  getSizeEntries,
  getTotalStock,
  getFirstAvailableSize,
  sanitizeUrl
} from "../../../shared/utils/formatters.js";
import { installBootErrorCatcher } from "../../../shared/utils/dom.js";

const root = document.getElementById("page-content");
installBootErrorCatcher(root);

const selectedSizes = new Map();

root.innerHTML = `
  <section class="shop-header-band">
    <div class="container-store">
      <nav class="breadcrumb"><a href="./index.html">Home</a><span>/</span><span style="color:var(--text-primary);font-weight:500;">Wishlist</span></nav>
      <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
        <div>
          <h1 style="font-size:clamp(2rem,3vw,2.6rem);">Saved Wishlist</h1>
          <p class="text-secondary text-sm" id="wish-sub" style="margin-top:0.3rem;">Items saved for later.</p>
        </div>
        <button type="button" class="btn btn-outline-crimson btn-sm" id="wish-clear-btn" hidden><i class="bi bi-trash"></i> Clear Wishlist</button>
      </div>
    </div>
  </section>
  <div class="container-store" style="padding-top:2.25rem;padding-bottom:4.5rem;">
    <div id="wish-guest-banner" style="margin-bottom:1.5rem;" hidden></div>
    <div id="wish-grid"></div>
  </div>
`;

const app = createStoreApp({ pageTitle: "Wishlist" });
root.dataset.mounted = "true";

document.getElementById("wish-clear-btn").addEventListener("click", () => app.clearWishlist());

function renderWishlist() {
  const { productsLoading, user, storeSettings } = app.state;
  const sym = storeSettings.currencySymbol || "₹";
  const gridEl = document.getElementById("wish-grid");
  const guestBanner = document.getElementById("wish-guest-banner");
  const clearBtn = document.getElementById("wish-clear-btn");

  if (!user && app.state.authReady) {
    guestBanner.hidden = false;
    guestBanner.innerHTML = `
      <div class="alert alert-info" style="align-items:center;justify-content:space-between;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:0.65rem;">
          <i class="bi bi-info-circle-fill"></i>
          <span>Your wishlist is saved in this browser. Sign in to sync it across all your devices.</span>
        </div>
        <button type="button" class="btn btn-dark btn-xs" id="wish-signin-btn">Sign In / Register</button>
      </div>
    `;
    document.getElementById("wish-signin-btn").addEventListener("click", () => app.openAuthModal("login"));
  } else {
    guestBanner.hidden = true;
  }

  if (productsLoading) {
    gridEl.innerHTML = renderProductSkeletons(4);
    clearBtn.hidden = true;
    return;
  }

  const pMap = app.getActiveProductMap();
  const items = app.state.wishlistIds.map((id) => pMap.get(id)).filter(Boolean);
  document.getElementById("wish-sub").textContent = `${items.length} saved ${items.length === 1 ? "style" : "styles"}`;
  clearBtn.hidden = items.length === 0;

  if (items.length === 0) {
    gridEl.innerHTML = `
      <div class="card empty-state">
        <div class="empty-state-icon"><i class="bi bi-heart"></i></div>
        <h3>Your wishlist is empty</h3>
        <p>Save your favourite shirts, tees, and trousers here to revisit them anytime.</p>
        <a href="./shop.html" class="btn btn-dark">Explore Collection</a>
      </div>
    `;
    return;
  }

  const grid = document.createElement("div");
  grid.className = "product-grid";

  items.forEach((p) => {
    const urls = (Array.isArray(p.imageUrls) ? p.imageUrls : []).map(sanitizeUrl).filter(Boolean);
    const totalStock = getTotalStock(p.sizes);
    const isSoldOut = totalStock === 0;
    const entries = getSizeEntries(p.sizes);

    // Resync selected size if live stock became 0
    let curSize = selectedSizes.get(p.id) || "";
    if (!curSize || (Number(p.sizes?.[curSize]) || 0) <= 0) {
      curSize = getFirstAvailableSize(p.sizes);
      selectedSizes.set(p.id, curSize);
    }

    const card = document.createElement("article");
    card.className = "product-card";
    card.innerHTML = `
      <a href="./product.html?id=${encodeURIComponent(p.id)}" class="product-media">
        ${urls[0] ? `<img src="${esc(urls[0])}" alt="${esc(p.title)}" class="primary-img" loading="lazy" />` : ""}
        <div class="product-badges">
          ${isSoldOut ? `<span class="badge badge-crimson-solid">Sold Out</span>` : ""}
        </div>
        <button type="button" class="product-wishlist-btn" data-remove aria-label="Remove from wishlist"><i class="bi bi-x-lg"></i></button>
      </a>
      <div class="product-body">
        <div class="product-meta-row">
          <span>${esc(p.category || "Menswear")}</span>
          <span>${esc(p.color || "")}</span>
        </div>
        <a href="./product.html?id=${encodeURIComponent(p.id)}" class="product-title">${esc(p.title)}</a>
        <div class="product-price">${esc(formatCurrency(p.price, sym))}</div>
        <div class="product-card-footer">
          ${entries.length > 0 ? `
            <div class="size-grid">
              ${entries.map(([sz, qty]) => `
                <button type="button" class="size-pill ${sz === curSize ? "selected" : ""}" data-sz="${esc(sz)}" ${qty <= 0 ? "disabled" : ""}>${esc(sz)}</button>
              `).join("")}
            </div>
          ` : ""}
          <button type="button" class="btn ${isSoldOut ? "btn-outline" : "btn-dark"} btn-sm btn-block" data-move ${isSoldOut ? "disabled" : ""}>
            ${isSoldOut ? "Sold Out" : `<i class="bi bi-bag-plus"></i> Move to Bag`}
          </button>
        </div>
      </div>
    `;

    card.querySelector("[data-remove]").addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      app.toggleWishlist(p.id);
    });
    card.querySelectorAll("[data-sz]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        selectedSizes.set(p.id, btn.dataset.sz);
        card.querySelectorAll("[data-sz]").forEach((b) => b.classList.toggle("selected", b.dataset.sz === btn.dataset.sz));
      });
    });
    card.querySelector("[data-move]").addEventListener("click", async () => {
      if (isSoldOut) return;
      const result = app.addToCart(p, selectedSizes.get(p.id), 1, true);
      // Only remove from wishlist when actually added to bag
      if (result && result.ok) {
        await app.toggleWishlist(p.id);
      }
    });

    grid.appendChild(card);
  });

  gridEl.innerHTML = "";
  gridEl.appendChild(grid);
}

renderWishlist();
app.onChange(renderWishlist);
