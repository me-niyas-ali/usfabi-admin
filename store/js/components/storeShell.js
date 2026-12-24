// store/js/components/storeShell.js
// Unified Storefront state manager + flagship desktop chrome (utility bar, header, nav,
// cart drawer, offers drawer, auth modal, mobile drawer, 4-column footer).

import {
  DEFAULT_STORE_SETTINGS,
  DEFAULT_HOMEPAGE_CONTENT,
  subscribeStoreSettings,
  subscribeHomepageContent,
  applyBrandingToDocument
} from "../../../shared/services/settingsService.js";
import { subscribeCategories } from "../../../shared/services/categoryService.js";
import {
  subscribeActiveProducts,
  subscribePromotionalNotifications,
  readCartFromStorage,
  writeCartToStorage,
  readGuestWishlist,
  writeGuestWishlist,
  mergeGuestWishlistToUser,
  saveUserWishlist
} from "../../../shared/services/storefrontService.js";
import {
  subscribeAuthState,
  getUserProfile,
  loginWithEmail,
  registerCustomer,
  logoutUser,
  requestPasswordReset
} from "../../../shared/services/authService.js";
import {
  esc,
  formatCurrency,
  getTotalStock,
  sanitizeUrl,
  sanitizeLink,
  getFirebaseErrorMessage,
  copyToClipboard,
  formatShortDate
} from "../../../shared/utils/formatters.js";
import { buildWhatsAppUrl } from "../../../shared/utils/whatsapp.js";
import { showToast, confirmDialog } from "../../../shared/utils/dom.js";

const DEFAULT_HERO_FALLBACK = "./assets/hero-editorial.jpg";
const DEFAULT_PROMO_FALLBACK = "./assets/promo-editorial.jpg";

export { DEFAULT_HERO_FALLBACK, DEFAULT_PROMO_FALLBACK };

export function createStoreApp({ pageTitle = "", activeNav = "", onReady = null } = {}) {
  const listeners = new Set();
  const unsubs = [];
  let announcementTimer = null;
  let announcementIdx = 0;

  const state = {
    storeSettings: { ...DEFAULT_STORE_SETTINGS },
    homepageContent: { ...DEFAULT_HOMEPAGE_CONTENT },
    categories: [],
    activeProducts: [],
    productsLoading: true,
    promoNotifications: [],
    user: null,
    userProfile: null,
    authReady: false,
    cart: readCartFromStorage(),
    wishlistIds: readGuestWishlist(),
    activeNav,
    pageTitle
  };

  function getActiveProductMap() {
    const map = new Map();
    for (const p of state.activeProducts) map.set(p.id, p);
    return map;
  }

  function getCartWithLivePricing() {
    const pMap = getActiveProductMap();
    return state.cart.map((item) => {
      const live = pMap.get(item.productId);
      const livePrice = live ? Number(live.price) || item.price : Number(item.price) || 0;
      const liveStock = live ? Math.max(0, Math.floor(Number(live.sizes?.[item.size]) || 0)) : null;
      const liveImage = live?.imageUrls?.[0] ? sanitizeUrl(live.imageUrls[0]) : sanitizeUrl(item.imageUrl || "");
      return {
        ...item,
        price: livePrice,
        liveProduct: live || null,
        liveStock,
        imageUrl: liveImage,
        unavailable: !state.productsLoading && !live
      };
    });
  }

  function getCartCount() {
    return state.cart.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
  }

  function getCartSubtotal() {
    return getCartWithLivePricing().reduce(
      (sum, i) => sum + (Number(i.price) || 0) * (Number(i.quantity) || 0),
      0
    );
  }

  function getActiveWishlistIds() {
    if (state.productsLoading) return state.wishlistIds;
    const pMap = getActiveProductMap();
    return state.wishlistIds.filter((id) => pMap.has(id));
  }

  function getSiblingColorCount(styleCode) {
    const code = String(styleCode || "").trim().toUpperCase();
    if (!code) return 0;
    return state.activeProducts.filter((p) => String(p.styleCode || "").toUpperCase() === code).length;
  }

  function emit() {
    renderHeaderDynamic();
    renderFooterDynamic();
    renderCartDrawer();
    renderOffersDrawer();
    renderMobileNav();
    for (const cb of listeners) {
      try { cb(state); } catch (err) { console.error("Store subscriber error:", err); }
    }
  }

  function onChange(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  // =========================================================================
  // Cart Operations
  // =========================================================================
  function addToCart(product, size, qty = 1, openDrawer = true) {
    if (!product || !size) {
      showToast("Please select a size first.", "warning");
      return { ok: false, reason: "no-size" };
    }
    const stock = Math.max(0, Math.floor(Number(product.sizes?.[size]) || 0));
    if (stock <= 0) {
      showToast(`Size ${size} is currently sold out.`, "error");
      return { ok: false, reason: "out-of-stock" };
    }

    const existingIdx = state.cart.findIndex((i) => i.productId === product.id && i.size === size);
    const existingQty = existingIdx >= 0 ? Number(state.cart[existingIdx].quantity) || 0 : 0;
    const nextQty = existingQty + qty;
    if (nextQty > stock) {
      showToast(`Only ${stock} unit(s) available in size ${size}.`, "warning");
      return { ok: false, reason: "stock-limit", available: stock };
    }

    if (existingIdx >= 0) {
      state.cart[existingIdx] = {
        ...state.cart[existingIdx],
        price: Number(product.price) || 0,
        quantity: nextQty,
        imageUrl: sanitizeUrl(product.imageUrls?.[0] || "")
      };
    } else {
      state.cart.push({
        productId: product.id,
        title: product.title || "Item",
        color: product.color || "",
        size,
        price: Number(product.price) || 0,
        quantity: qty,
        imageUrl: sanitizeUrl(product.imageUrls?.[0] || "")
      });
    }

    writeCartToStorage(state.cart);
    showToast(`Added ${product.title} (${size}) to your bag.`, "success");
    emit();
    if (openDrawer) openCartDrawer();
    return { ok: true };
  }

  function updateCartQty(productId, size, deltaOrAbs, isAbsolute = false) {
    const idx = state.cart.findIndex((i) => i.productId === productId && i.size === size);
    if (idx < 0) return;
    const pMap = getActiveProductMap();
    const live = pMap.get(productId);
    const maxStock = live ? Math.max(0, Math.floor(Number(live.sizes?.[size]) || 0)) : Infinity;
    const next = isAbsolute ? Math.floor(deltaOrAbs) : (Number(state.cart[idx].quantity) || 0) + deltaOrAbs;

    if (next <= 0) {
      state.cart.splice(idx, 1);
    } else if (next > maxStock) {
      showToast(`Only ${maxStock} left in stock for size ${size}.`, "warning");
      state.cart[idx].quantity = Math.max(1, maxStock);
    } else {
      state.cart[idx].quantity = next;
    }
    writeCartToStorage(state.cart);
    emit();
  }

  function removeFromCart(productId, size) {
    state.cart = state.cart.filter((i) => !(i.productId === productId && i.size === size));
    writeCartToStorage(state.cart);
    emit();
  }

  function clearCart() {
    state.cart = [];
    writeCartToStorage(state.cart);
    emit();
  }

  // =========================================================================
  // Wishlist Operations
  // =========================================================================
  async function toggleWishlist(productId) {
    if (!productId) return false;
    const exists = state.wishlistIds.includes(productId);
    const next = exists
      ? state.wishlistIds.filter((id) => id !== productId)
      : [...state.wishlistIds, productId];

    state.wishlistIds = next;
    if (state.user) {
      try {
        await saveUserWishlist(state.user.uid, next);
      } catch (err) {
        console.error("Wishlist save error:", err);
        showToast("Could not sync wishlist. Please try again.", "error");
        return !exists;
      }
    } else {
      writeGuestWishlist(next);
    }
    showToast(exists ? "Removed from wishlist." : "Saved to wishlist.", exists ? "info" : "success");
    emit();
    return !exists;
  }

  async function clearWishlist() {
    const ok = await confirmDialog({
      title: "Clear Wishlist",
      message: "Remove all saved items from your wishlist?",
      confirmText: "Clear All",
      variant: "crimson"
    });
    if (!ok) return;
    state.wishlistIds = [];
    if (state.user) {
      await saveUserWishlist(state.user.uid, []);
    } else {
      writeGuestWishlist([]);
    }
    showToast("Wishlist cleared.", "info");
    emit();
  }

  // =========================================================================
  // Announcements
  // =========================================================================
  function getAnnouncements() {
    const list = [];
    const s = state.storeSettings;
    const h = state.homepageContent;
    if (h?.includeDynamicShippingAnnouncement !== false && Number(s.freeShippingThreshold) > 0) {
      list.push(`Complimentary shipping on orders above ${formatCurrency(s.freeShippingThreshold, s.currencySymbol)}`);
    }
    if (Array.isArray(h?.announcements)) {
      h.announcements.forEach((msg) => {
        const clean = String(msg || "").trim();
        if (clean) list.push(clean);
      });
    }
    if (list.length === 0) {
      const methods = [];
      if (s.codEnabled !== false) methods.push("Cash on Delivery");
      if (s.upiEnabled !== false) methods.push("Manual UPI Accepted");
      list.push(methods.length ? methods.join("  •  ") : "Curated Modern Menswear");
    }
    return list;
  }

  function updateAnnouncementText() {
    const el = document.getElementById("store-announcement-text");
    if (!el) return;
    const items = getAnnouncements();
    const msg = items[announcementIdx % items.length];
    el.innerHTML = `<span class="gold-dot"></span>${esc(msg)}`;
  }

  // =========================================================================
  // Shell Markup Mount
  // =========================================================================
  const rootEl = document.body;
  const pageSlot = document.getElementById("page-content");
  if (!pageSlot) {
    console.warn("Missing #page-content element in storefront HTML.");
  }

  // Create header shell
  const chromeTop = document.createElement("div");
  chromeTop.id = "store-chrome-top";
  chromeTop.className = "no-print";
  chromeTop.innerHTML = `
    <div class="store-utility-bar">
      <div class="store-utility-inner">
        <div class="store-announcement-msg" id="store-announcement-text">
          <span class="gold-dot"></span>Loading latest updates…
        </div>
        <div class="store-utility-links">
          <button type="button" class="store-offers-trigger" id="offers-open-btn" hidden>
            <i class="bi bi-megaphone"></i> <span id="offers-trigger-label">Offers</span>
          </button>
          <a href="./account.html?tab=orders">Track Order</a>
          <a href="./help.html">Help</a>
          <a href="./contact.html">Contact</a>
        </div>
      </div>
    </div>
    <header class="store-header" id="store-header">
      <div class="store-header-inner">
        <div style="display:flex;align-items:center;gap:0.75rem;min-width:0;">
          <button type="button" class="btn btn-outline btn-icon mobile-menu-btn" id="mobile-menu-open" aria-label="Open navigation menu">
            <i class="bi bi-list" style="font-size:1.25rem;"></i>
          </button>
          <a href="./index.html" class="store-brand" id="store-header-brand"></a>
        </div>

        <nav class="store-nav" id="store-desktop-nav" aria-label="Main navigation"></nav>

        <div class="store-header-actions">
          <form class="header-search-form" id="desktop-search-form" role="search">
            <i class="bi bi-search"></i>
            <input type="search" class="header-search-input" id="desktop-search-input" placeholder="Search styles, colors…" aria-label="Search products" />
          </form>
          <a href="./wishlist.html" class="header-action-btn" aria-label="Wishlist" id="header-wishlist-btn">
            <i class="bi bi-heart"></i>
            <span class="header-count" id="header-wishlist-count" hidden>0</span>
          </a>
          <button type="button" class="header-action-btn" id="header-account-btn" aria-label="Account">
            <i class="bi bi-person"></i>
            <span class="action-label" id="header-account-label">Sign In</span>
          </button>
          <button type="button" class="header-action-btn bag-btn" id="header-bag-btn" aria-label="Shopping bag">
            <i class="bi bi-bag"></i>
            <span class="action-label" id="header-bag-subtotal">Bag</span>
            <span class="header-count" id="header-bag-count">0</span>
          </button>
        </div>
      </div>
      <div class="mobile-subbar">
        <div style="padding:0.55rem 1.25rem 0;">
          <form id="mobile-search-form" style="position:relative;" role="search">
            <i class="bi bi-search" style="position:absolute;left:0.75rem;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:0.85rem;"></i>
            <input type="search" class="input input-sm" id="mobile-search-input" placeholder="Search shirts, tees, colors…" style="padding-left:2.2rem;border-radius:999px;" />
          </form>
        </div>
        <div class="mobile-pill-strip" id="mobile-category-strip"></div>
      </div>
    </header>
  `;
  rootEl.insertBefore(chromeTop, rootEl.firstChild);

  // Footer
  const footerEl = document.createElement("footer");
  footerEl.className = "store-footer no-print";
  footerEl.id = "store-footer";
  rootEl.appendChild(footerEl);

  // Drawers & Auth Modal containers
  const overlayRoot = document.createElement("div");
  overlayRoot.className = "no-print";
  overlayRoot.innerHTML = `
    <div class="drawer-backdrop" id="drawer-backdrop" hidden></div>

    <aside class="drawer drawer-left" id="mobile-nav-drawer" hidden aria-label="Navigation menu">
      <div class="drawer-header">
        <h3 id="mobile-drawer-brand">US.FABI</h3>
        <button type="button" class="btn btn-ghost btn-icon-sm" data-close-drawers aria-label="Close menu"><i class="bi bi-x-lg"></i></button>
      </div>
      <div class="drawer-body" id="mobile-nav-body"></div>
    </aside>

    <aside class="drawer" id="cart-drawer" hidden aria-label="Shopping bag">
      <div class="drawer-header">
        <h3>Shopping Bag <span class="text-muted" id="cart-drawer-count" style="font-family:var(--font-body);font-size:0.9rem;font-weight:500;">(0)</span></h3>
        <button type="button" class="btn btn-ghost btn-icon-sm" data-close-drawers aria-label="Close bag"><i class="bi bi-x-lg"></i></button>
      </div>
      <div id="cart-shipping-banner" style="padding:0.85rem 1.35rem;background:var(--bg-main);border-bottom:1px solid var(--border-color);" hidden></div>
      <div class="drawer-body" id="cart-drawer-body"></div>
      <div class="drawer-footer" id="cart-drawer-footer"></div>
    </aside>

    <aside class="drawer" id="offers-drawer" hidden aria-label="Latest offers and announcements">
      <div class="drawer-header">
        <h3>Offers & Updates</h3>
        <button type="button" class="btn btn-ghost btn-icon-sm" data-close-drawers aria-label="Close offers"><i class="bi bi-x-lg"></i></button>
      </div>
      <div class="drawer-body" id="offers-drawer-body"></div>
    </aside>

    <div class="modal-backdrop" id="auth-modal" hidden role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
      <div class="modal-dialog modal-sm">
        <div class="modal-header">
          <h3 id="auth-modal-title">Sign In</h3>
          <button type="button" class="btn btn-ghost btn-icon-sm" id="auth-modal-close" aria-label="Close sign in dialog"><i class="bi bi-x-lg"></i></button>
        </div>
        <div class="modal-body" id="auth-modal-body"></div>
      </div>
    </div>
  `;
  rootEl.appendChild(overlayRoot);

  const backdrop = document.getElementById("drawer-backdrop");
  const mobileDrawer = document.getElementById("mobile-nav-drawer");
  const cartDrawer = document.getElementById("cart-drawer");
  const offersDrawer = document.getElementById("offers-drawer");
  const authModal = document.getElementById("auth-modal");

  function closeAllDrawers() {
    backdrop.hidden = true;
    mobileDrawer.hidden = true;
    cartDrawer.hidden = true;
    offersDrawer.hidden = true;
    document.body.style.overflow = "";
  }

  function openCartDrawer() {
    closeAllDrawers();
    renderCartDrawer();
    backdrop.hidden = false;
    cartDrawer.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function openMobileNav() {
    closeAllDrawers();
    renderMobileNav();
    backdrop.hidden = false;
    mobileDrawer.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function openOffersDrawer() {
    closeAllDrawers();
    renderOffersDrawer();
    backdrop.hidden = false;
    offersDrawer.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function openAuthModal(mode = "login") {
    closeAllDrawers();
    renderAuthModal(mode);
    authModal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeAuthModal() {
    authModal.hidden = true;
    document.body.style.overflow = "";
  }

  // Wire header/drawer static events
  backdrop.addEventListener("click", closeAllDrawers);
  overlayRoot.querySelectorAll("[data-close-drawers]").forEach((b) => b.addEventListener("click", closeAllDrawers));
  document.getElementById("mobile-menu-open").addEventListener("click", openMobileNav);
  document.getElementById("header-bag-btn").addEventListener("click", openCartDrawer);
  document.getElementById("offers-open-btn").addEventListener("click", openOffersDrawer);
  document.getElementById("auth-modal-close").addEventListener("click", closeAuthModal);
  authModal.addEventListener("click", (e) => { if (e.target === authModal) closeAuthModal(); });

  document.getElementById("header-account-btn").addEventListener("click", () => {
    if (state.user) {
      window.location.href = "./account.html?tab=orders";
    } else {
      openAuthModal("login");
    }
  });

  const handleSearchSubmit = (inputId) => (e) => {
    e.preventDefault();
    const q = String(document.getElementById(inputId)?.value || "").trim();
    window.location.href = q ? `./shop.html?q=${encodeURIComponent(q)}` : "./shop.html";
  };
  document.getElementById("desktop-search-form").addEventListener("submit", handleSearchSubmit("desktop-search-input"));
  document.getElementById("mobile-search-form").addEventListener("submit", handleSearchSubmit("mobile-search-input"));

  // Pre-fill search input if ?q= present
  try {
    const qParam = new URLSearchParams(window.location.search).get("q") || "";
    if (qParam) {
      const ds = document.getElementById("desktop-search-input");
      const ms = document.getElementById("mobile-search-input");
      if (ds) ds.value = qParam;
      if (ms) ms.value = qParam;
    }
  } catch { /* ignore */ }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!authModal.hidden) closeAuthModal();
      else closeAllDrawers();
      const more = document.getElementById("nav-more-menu");
      if (more) more.hidden = true;
    }
  });

  document.addEventListener("click", (e) => {
    const more = document.getElementById("nav-more-menu");
    const trigger = document.getElementById("nav-more-btn");
    if (more && !more.hidden && !more.contains(e.target) && !trigger?.contains(e.target)) {
      more.hidden = true;
    }
  });

  const headerEl = document.getElementById("store-header");
  window.addEventListener("scroll", () => {
    headerEl.classList.toggle("scrolled", window.scrollY > 12);
  }, { passive: true });

  // =========================================================================
  // Dynamic Chrome Renderers
  // =========================================================================
  function renderHeaderDynamic() {
    const s = state.storeSettings;
    const storeName = s.storeName || "US.FABI";
    const initial = storeName.trim().charAt(0).toUpperCase() || "U";
    const logoUrl = sanitizeUrl(s.logoUrl || "");

    const brandEl = document.getElementById("store-header-brand");
    brandEl.innerHTML = `
      ${logoUrl
        ? `<img src="${esc(logoUrl)}" alt="${esc(storeName)}" class="store-brand-logo" />`
        : `<span class="store-brand-monogram" aria-hidden="true">${esc(initial)}</span>`}
      <span class="store-brand-wordmark">
        <span class="store-brand-name">${esc(storeName)}</span>
        <span class="store-brand-sub">Modern Menswear</span>
      </span>
    `;

    // Desktop nav: Show Shop All + up to 6 categories inline, overflow remaining into "More"
    const navEl = document.getElementById("store-desktop-nav");
    const activeCats = state.categories;
    const primaryCats = activeCats.slice(0, 6);
    const overflowCats = activeCats.slice(6);
    const currentCat = (() => {
      try { return new URLSearchParams(window.location.search).get("category") || ""; } catch { return ""; }
    })();

    navEl.innerHTML = `
      <a href="./shop.html" class="store-nav-link ${activeNav === "shop" && !currentCat ? "active" : ""}">Shop All</a>
      ${primaryCats.map((c) => `
        <a href="./shop.html?category=${encodeURIComponent(c.name)}" class="store-nav-link ${currentCat.toLowerCase() === c.name.toLowerCase() ? "active" : ""}">${esc(c.name)}</a>
      `).join("")}
      ${overflowCats.length > 0 ? `
        <div class="nav-more-wrap">
          <button type="button" class="store-nav-link" id="nav-more-btn" style="background:transparent;border:0;display:inline-flex;align-items:center;gap:0.25rem;">
            More <i class="bi bi-chevron-down" style="font-size:0.7rem;"></i>
          </button>
          <div class="nav-more-menu" id="nav-more-menu" hidden>
            ${overflowCats.map((c) => `<a href="./shop.html?category=${encodeURIComponent(c.name)}">${esc(c.name)}</a>`).join("")}
          </div>
        </div>
      ` : ""}
    `;
    const moreBtn = document.getElementById("nav-more-btn");
    if (moreBtn) {
      moreBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const menu = document.getElementById("nav-more-menu");
        if (menu) menu.hidden = !menu.hidden;
      });
    }

    // Mobile category pills (all categories)
    const strip = document.getElementById("mobile-category-strip");
    strip.innerHTML = `
      <a href="./shop.html" class="pill-btn ${activeNav === "shop" && !currentCat ? "active" : ""}" style="padding:0.28rem 0.78rem;font-size:0.76rem;">All Styles</a>
      ${activeCats.map((c) => `
        <a href="./shop.html?category=${encodeURIComponent(c.name)}" class="pill-btn ${currentCat.toLowerCase() === c.name.toLowerCase() ? "active" : ""}" style="padding:0.28rem 0.78rem;font-size:0.76rem;">${esc(c.name)}</a>
      `).join("")}
    `;

    // Wishlist badge
    const wishCount = getActiveWishlistIds().length;
    const wishBadge = document.getElementById("header-wishlist-count");
    wishBadge.textContent = String(wishCount);
    wishBadge.hidden = wishCount === 0;

    // Account button
    const accLabel = document.getElementById("header-account-label");
    if (state.user) {
      const displayName = state.userProfile?.name || state.user.displayName || "Account";
      accLabel.textContent = displayName.split(" ")[0];
    } else {
      accLabel.textContent = "Sign In";
    }

    // Bag button
    const count = getCartCount();
    const subtotal = getCartSubtotal();
    document.getElementById("header-bag-count").textContent = String(count);
    document.getElementById("header-bag-subtotal").textContent =
      count > 0 ? formatCurrency(subtotal, s.currencySymbol) : "Bag";

    // Offers trigger in utility bar
    const offersBtn = document.getElementById("offers-open-btn");
    const offersCount = state.promoNotifications.length;
    offersBtn.hidden = offersCount === 0;
    document.getElementById("offers-trigger-label").textContent =
      offersCount === 1 ? "1 Offer" : `${offersCount} Offers`;

    updateAnnouncementText();
    applyBrandingToDocument(s, pageTitle);
  }

  function renderMobileNav() {
    const s = state.storeSettings;
    document.getElementById("mobile-drawer-brand").textContent = s.storeName || "US.FABI";
    const body = document.getElementById("mobile-nav-body");
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:0.25rem;">
        <a href="./index.html" class="account-tab-btn ${activeNav === "home" ? "active" : ""}"><span><i class="bi bi-house" style="margin-right:0.6rem;"></i>Home</span></a>
        <a href="./shop.html" class="account-tab-btn ${activeNav === "shop" ? "active" : ""}"><span><i class="bi bi-grid" style="margin-right:0.6rem;"></i>Shop All</span></a>
        <hr class="divider" style="margin:0.5rem 0;" />
        <div class="eyebrow" style="padding:0.25rem 0.9rem 0.35rem;color:var(--text-muted);">Categories</div>
        ${state.categories.map((c) => `
          <a href="./shop.html?category=${encodeURIComponent(c.name)}" class="account-tab-btn">
            <span>${esc(c.name)}</span>
            <i class="bi bi-chevron-right text-xs"></i>
          </a>
        `).join("")}
        <hr class="divider" style="margin:0.5rem 0;" />
        <a href="./wishlist.html" class="account-tab-btn"><span><i class="bi bi-heart" style="margin-right:0.6rem;"></i>Wishlist (${getActiveWishlistIds().length})</span></a>
        <a href="${state.user ? "./account.html?tab=orders" : "#"}" class="account-tab-btn" id="mobile-nav-account">
          <span><i class="bi bi-person" style="margin-right:0.6rem;"></i>${state.user ? "My Account & Orders" : "Sign In / Register"}</span>
        </a>
        ${state.promoNotifications.length > 0 ? `
          <button type="button" class="account-tab-btn" id="mobile-nav-offers">
            <span><i class="bi bi-megaphone" style="margin-right:0.6rem;color:var(--accent-gold-text);"></i>Offers (${state.promoNotifications.length})</span>
          </button>
        ` : ""}
        <a href="./help.html" class="account-tab-btn"><span><i class="bi bi-question-circle" style="margin-right:0.6rem;"></i>Help & FAQ</span></a>
        <a href="./contact.html" class="account-tab-btn"><span><i class="bi bi-envelope" style="margin-right:0.6rem;"></i>Contact Us</span></a>
      </div>
    `;
    const accBtn = document.getElementById("mobile-nav-account");
    if (!state.user && accBtn) {
      accBtn.addEventListener("click", (e) => { e.preventDefault(); openAuthModal("login"); });
    }
    const offBtn = document.getElementById("mobile-nav-offers");
    if (offBtn) offBtn.addEventListener("click", openOffersDrawer);
  }

  function renderCartDrawer() {
    const s = state.storeSettings;
    const sym = s.currencySymbol || "₹";
    const items = getCartWithLivePricing();
    const count = getCartCount();
    const subtotal = getCartSubtotal();

    document.getElementById("cart-drawer-count").textContent = `(${count})`;

    const shipBanner = document.getElementById("cart-shipping-banner");
    const threshold = Math.max(0, Number(s.freeShippingThreshold) || 0);
    if (threshold > 0 && count > 0) {
      const remaining = Math.max(0, threshold - subtotal);
      const pct = Math.min(100, (subtotal / threshold) * 100);
      shipBanner.hidden = false;
      shipBanner.innerHTML = `
        <div style="font-size:0.81rem;font-weight:500;display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">
          ${remaining === 0
            ? `<span style="color:var(--accent-emerald);"><i class="bi bi-check-circle-fill"></i> You unlocked free shipping</span>`
            : `<span>Add <strong>${esc(formatCurrency(remaining, sym))}</strong> for free shipping</span>`}
          <span class="text-xs text-muted tnum">${Math.round(pct)}%</span>
        </div>
        <div class="shipping-meter"><div class="shipping-meter-fill ${remaining === 0 ? "done" : ""}" style="width:${pct}%;"></div></div>
      `;
    } else {
      shipBanner.hidden = true;
    }

    const body = document.getElementById("cart-drawer-body");
    const footer = document.getElementById("cart-drawer-footer");

    if (items.length === 0) {
      body.innerHTML = `
        <div class="empty-state" style="padding:3.5rem 1rem;">
          <div class="empty-state-icon"><i class="bi bi-bag"></i></div>
          <h3>Your bag is empty</h3>
          <p>Explore our latest silhouettes and add pieces to begin checkout.</p>
          <a href="./shop.html" class="btn btn-dark btn-sm" style="margin-top:0.5rem;">Browse Collection</a>
        </div>
      `;
      footer.innerHTML = "";
      return;
    }

    body.innerHTML = items.map((item) => {
      const overStock = item.liveStock !== null && item.quantity > item.liveStock;
      const lineTotal = (Number(item.price) || 0) * (Number(item.quantity) || 0);
      return `
        <div class="cart-item">
          <a href="./product.html?id=${encodeURIComponent(item.productId)}" class="cart-item-img">
            ${item.imageUrl ? `<img src="${esc(item.imageUrl)}" alt="${esc(item.title)}" />` : ""}
          </a>
          <div style="display:flex;flex-direction:column;gap:0.3rem;min-width:0;">
            <div style="display:flex;justify-content:space-between;gap:0.5rem;align-items:flex-start;">
              <a href="./product.html?id=${encodeURIComponent(item.productId)}" style="font-weight:600;font-size:0.88rem;line-height:1.3;">${esc(item.title)}</a>
              <button type="button" class="btn btn-ghost btn-icon-sm" style="width:24px;min-height:24px;color:var(--text-muted);" data-cart-remove="${esc(item.productId)}" data-cart-size="${esc(item.size)}" aria-label="Remove item">
                <i class="bi bi-trash"></i>
              </button>
            </div>
            <div class="text-xs text-secondary">${esc(item.color || "—")} · Size <strong>${esc(item.size)}</strong></div>
            ${item.unavailable ? `<div class="text-xs text-crimson fw-600"><i class="bi bi-exclamation-circle"></i> Currently unavailable</div>` : ""}
            ${overStock ? `<div class="text-xs text-crimson fw-600"><i class="bi bi-exclamation-triangle"></i> Only ${item.liveStock} left in stock</div>` : ""}
            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:0.35rem;">
              <div class="qty-stepper">
                <button type="button" data-cart-dec="${esc(item.productId)}" data-cart-size="${esc(item.size)}" aria-label="Decrease quantity"><i class="bi bi-dash"></i></button>
                <span>${item.quantity}</span>
                <button type="button" data-cart-inc="${esc(item.productId)}" data-cart-size="${esc(item.size)}" ${item.liveStock !== null && item.quantity >= item.liveStock ? "disabled" : ""} aria-label="Increase quantity"><i class="bi bi-plus"></i></button>
              </div>
              <div class="fw-700 tnum" style="font-size:0.9rem;">${esc(formatCurrency(lineTotal, sym))}</div>
            </div>
          </div>
        </div>
      `;
    }).join("");

    body.querySelectorAll("[data-cart-dec]").forEach((btn) =>
      btn.addEventListener("click", () => updateCartQty(btn.dataset.cartDec, btn.dataset.cartSize, -1))
    );
    body.querySelectorAll("[data-cart-inc]").forEach((btn) =>
      btn.addEventListener("click", () => updateCartQty(btn.dataset.cartInc, btn.dataset.cartSize, 1))
    );
    body.querySelectorAll("[data-cart-remove]").forEach((btn) =>
      btn.addEventListener("click", () => removeFromCart(btn.dataset.cartRemove, btn.dataset.cartSize))
    );

    const hasProblem = items.some((i) => i.unavailable || (i.liveStock !== null && i.quantity > i.liveStock));
    footer.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:0.35rem;">
        <span class="text-sm text-secondary">Estimated Subtotal</span>
        <span style="font-size:1.15rem;font-weight:700;" class="tnum">${esc(formatCurrency(subtotal, sym))}</span>
      </div>
      <div class="text-xs text-muted" style="margin-bottom:0.9rem;">Coupons and shipping are calculated at checkout.</div>
      ${hasProblem ? `<div class="alert alert-error text-xs" style="margin-bottom:0.75rem;padding:0.55rem 0.75rem;"><i class="bi bi-exclamation-triangle-fill"></i><span>Adjust out-of-stock or unavailable items before checkout.</span></div>` : ""}
      <a href="./checkout.html" class="btn btn-dark btn-block btn-lg ${hasProblem ? "disabled" : ""}" id="cart-checkout-btn">
        Proceed to Checkout <i class="bi bi-arrow-right"></i>
      </a>
    `;
  }

  function renderOffersDrawer() {
    const body = document.getElementById("offers-drawer-body");
    const items = state.promoNotifications;
    if (items.length === 0) {
      body.innerHTML = `<div class="empty-state"><div class="empty-state-icon"><i class="bi bi-megaphone"></i></div><h3>No active offers</h3><p>Check back soon for seasonal drops and exclusive coupon codes.</p></div>`;
      return;
    }
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:0.9rem;">
        ${items.map((n) => {
          const cta = sanitizeLink(n.ctaUrl || "./shop.html", "./shop.html");
          return `
            <div class="card card-pad" style="background:var(--bg-main);">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;margin-bottom:0.35rem;">
                <span class="badge badge-gold">${esc(n.audience || "All Customers")}</span>
                <span class="text-xs text-muted">${esc(formatShortDate(n.createdAt))}</span>
              </div>
              <h4 style="font-size:1.05rem;margin-bottom:0.3rem;">${esc(n.title || "Store Offer")}</h4>
              <p class="text-sm text-secondary" style="line-height:1.5;margin-bottom:0.75rem;">${esc(n.message || "")}</p>
              <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;">
                ${n.couponCode ? `
                  <button type="button" class="btn btn-outline btn-xs mono" data-copy-coupon="${esc(n.couponCode)}">
                    <i class="bi bi-ticket-perforated"></i> ${esc(n.couponCode)} <i class="bi bi-copy"></i>
                  </button>
                ` : ""}
                <a href="${esc(cta)}" class="btn btn-dark btn-xs">Explore <i class="bi bi-arrow-right"></i></a>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
    body.querySelectorAll("[data-copy-coupon]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ok = await copyToClipboard(btn.dataset.copyCoupon);
        showToast(ok ? `Coupon ${btn.dataset.copyCoupon} copied!` : "Copy failed.", ok ? "success" : "warning");
      });
    });
  }

  function renderAuthModal(mode = "login") {
    const titleEl = document.getElementById("auth-modal-title");
    const bodyEl = document.getElementById("auth-modal-body");

    if (mode === "reset") {
      titleEl.textContent = "Reset Password";
      bodyEl.innerHTML = `
        <p class="text-sm text-secondary" style="margin-bottom:1rem;">Enter your account email and we will send a password reset link.</p>
        <form id="auth-form" style="display:flex;flex-direction:column;gap:0.9rem;">
          <div class="field">
            <label class="field-label" for="auth-email">Email Address</label>
            <input type="email" id="auth-email" class="input" required placeholder="you@example.com" />
          </div>
          <div id="auth-msg"></div>
          <button type="submit" class="btn btn-dark btn-block">Send Reset Link</button>
          <button type="button" class="btn btn-ghost btn-sm" id="switch-to-login">Back to Sign In</button>
        </form>
      `;
      bodyEl.querySelector("#switch-to-login").addEventListener("click", () => renderAuthModal("login"));
      bodyEl.querySelector("#auth-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const msg = bodyEl.querySelector("#auth-msg");
        const email = bodyEl.querySelector("#auth-email").value.trim();
        try {
          await requestPasswordReset(email);
          msg.innerHTML = `<div class="alert alert-success text-xs"><i class="bi bi-check-circle-fill"></i><span>Password reset link sent to ${esc(email)}.</span></div>`;
        } catch (err) {
          msg.innerHTML = `<div class="alert alert-error text-xs"><i class="bi bi-exclamation-octagon-fill"></i><span>${esc(getFirebaseErrorMessage(err))}</span></div>`;
        }
      });
      return;
    }

    if (mode === "register") {
      titleEl.textContent = "Create Account";
      bodyEl.innerHTML = `
        <form id="auth-form" style="display:flex;flex-direction:column;gap:0.85rem;">
          <div class="field">
            <label class="field-label" for="reg-name">Full Name<span class="req">*</span></label>
            <input type="text" id="reg-name" class="input" required placeholder="Your full name" />
          </div>
          <div class="field">
            <label class="field-label" for="reg-phone">Mobile Number (optional)</label>
            <div class="input-group">
              <span class="input-group-prefix">+91</span>
              <input type="tel" id="reg-phone" class="input" maxlength="10" placeholder="9876543210" />
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="reg-email">Email Address<span class="req">*</span></label>
            <input type="email" id="reg-email" class="input" required placeholder="you@example.com" />
          </div>
          <div class="field">
            <label class="field-label" for="reg-password">Password<span class="req">*</span></label>
            <input type="password" id="reg-password" class="input" required minlength="6" placeholder="At least 6 characters" />
          </div>
          <div id="auth-msg"></div>
          <button type="submit" class="btn btn-dark btn-block" id="auth-submit-btn">Create Account</button>
          <div style="text-align:center;font-size:0.84rem;color:var(--text-secondary);">
            Already have an account? <button type="button" style="background:0;border:0;color:var(--text-primary);font-weight:600;text-decoration:underline;" id="switch-to-login">Sign In</button>
          </div>
        </form>
      `;
      bodyEl.querySelector("#switch-to-login").addEventListener("click", () => renderAuthModal("login"));
      bodyEl.querySelector("#auth-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = bodyEl.querySelector("#auth-submit-btn");
        const msg = bodyEl.querySelector("#auth-msg");
        btn.disabled = true;
        btn.textContent = "Creating account…";
        try {
          await registerCustomer({
            name: bodyEl.querySelector("#reg-name").value.trim(),
            phone: bodyEl.querySelector("#reg-phone").value.trim(),
            email: bodyEl.querySelector("#reg-email").value.trim(),
            password: bodyEl.querySelector("#reg-password").value
          });
          showToast("Welcome! Your account is ready.", "success");
          closeAuthModal();
        } catch (err) {
          msg.innerHTML = `<div class="alert alert-error text-xs"><i class="bi bi-exclamation-octagon-fill"></i><span>${esc(getFirebaseErrorMessage(err))}</span></div>`;
          btn.disabled = false;
          btn.textContent = "Create Account";
        }
      });
      return;
    }

    titleEl.textContent = "Sign In";
    bodyEl.innerHTML = `
      <form id="auth-form" style="display:flex;flex-direction:column;gap:0.9rem;">
        <div class="field">
          <label class="field-label" for="login-email">Email Address</label>
          <input type="email" id="login-email" class="input" required placeholder="you@example.com" />
        </div>
        <div class="field">
          <label class="field-label" for="login-password">
            <span>Password</span>
            <button type="button" id="switch-to-reset" style="background:0;border:0;font-size:0.75rem;color:var(--accent-gold-text);font-weight:500;">Forgot password?</button>
          </label>
          <input type="password" id="login-password" class="input" required placeholder="Your password" />
        </div>
        <div id="auth-msg"></div>
        <button type="submit" class="btn btn-dark btn-block" id="auth-submit-btn">Sign In</button>
        <div style="text-align:center;font-size:0.84rem;color:var(--text-secondary);">
          New here? <button type="button" style="background:0;border:0;color:var(--text-primary);font-weight:600;text-decoration:underline;" id="switch-to-reg">Create an Account</button>
        </div>
      </form>
    `;
    bodyEl.querySelector("#switch-to-reset").addEventListener("click", () => renderAuthModal("reset"));
    bodyEl.querySelector("#switch-to-reg").addEventListener("click", () => renderAuthModal("register"));
    bodyEl.querySelector("#auth-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = bodyEl.querySelector("#auth-submit-btn");
      const msg = bodyEl.querySelector("#auth-msg");
      btn.disabled = true;
      btn.textContent = "Signing in…";
      try {
        await loginWithEmail(
          bodyEl.querySelector("#login-email").value.trim(),
          bodyEl.querySelector("#login-password").value
        );
        showToast("Signed in successfully.", "success");
        closeAuthModal();
      } catch (err) {
        msg.innerHTML = `<div class="alert alert-error text-xs"><i class="bi bi-exclamation-octagon-fill"></i><span>${esc(getFirebaseErrorMessage(err))}</span></div>`;
        btn.disabled = false;
        btn.textContent = "Sign In";
      }
    });
  }

  function renderFooterDynamic() {
    const s = state.storeSettings;
    const storeName = s.storeName || "US.FABI";
    const initial = storeName.trim().charAt(0).toUpperCase() || "U";
    const logoUrl = sanitizeUrl(s.logoUrl || "");
    const waUrl = s.whatsappNumber
      ? buildWhatsAppUrl(s.whatsappNumber, `Hi ${storeName}, I have a question about your collection.`)
      : "#";
    const paymentLabels = [];
    if (s.codEnabled !== false) paymentLabels.push("Cash on Delivery");
    if (s.upiEnabled !== false) paymentLabels.push("UPI Transfer");

    footerEl.innerHTML = `
      <div class="container-store">
        <div class="footer-grid">
          <div class="footer-col">
            <div style="display:flex;align-items:center;gap:0.65rem;margin-bottom:1rem;">
              ${logoUrl
                ? `<img src="${esc(logoUrl)}" alt="${esc(storeName)}" style="height:36px;max-width:130px;object-fit:contain;" />`
                : `<span class="store-brand-monogram" style="background:var(--accent-gold);color:#151412;">${esc(initial)}</span>`}
              <span style="font-family:var(--font-heading);font-size:1.35rem;font-weight:700;color:#FAF8F4;letter-spacing:0.04em;">${esc(storeName)}</span>
            </div>
            <p style="font-size:0.88rem;line-height:1.65;max-width:340px;margin-bottom:1.2rem;">
              ${esc(s.description || s.tagline || "Modern menswear crafted for everyday confidence.")}
            </p>
            ${s.whatsappNumber ? `
              <a href="${esc(waUrl)}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-sm">
                <i class="bi bi-whatsapp"></i> Chat on WhatsApp
              </a>
            ` : ""}
          </div>

          <div class="footer-col">
            <h4>Shop</h4>
            <ul class="footer-links">
              <li><a href="./shop.html">All Products</a></li>
              ${state.categories.map((c) => `<li><a href="./shop.html?category=${encodeURIComponent(c.name)}">${esc(c.name)}</a></li>`).join("")}
            </ul>
          </div>

          <div class="footer-col">
            <h4>Customer Care</h4>
            <ul class="footer-links">
              <li><a href="./account.html?tab=orders">My Orders & Tracking</a></li>
              <li><a href="./wishlist.html">Wishlist</a></li>
              <li><a href="./help.html">Help & FAQ</a></li>
              <li><a href="./contact.html">Contact Us</a></li>
              <li><a href="./policies.html?type=shipping">Shipping Policy</a></li>
              <li><a href="./policies.html?type=returns">Returns & Exchanges</a></li>
            </ul>
          </div>

          <div class="footer-col">
            <h4>Contact & Legal</h4>
            <ul class="footer-links">
              ${s.contactPhone ? `<li><a href="tel:${esc(s.contactPhone)}"><i class="bi bi-telephone" style="margin-right:0.4rem;"></i>${esc(s.contactPhone)}</a></li>` : ""}
              ${s.contactEmail ? `<li><a href="mailto:${esc(s.contactEmail)}"><i class="bi bi-envelope" style="margin-right:0.4rem;"></i>${esc(s.contactEmail)}</a></li>` : ""}
              ${s.storeAddress ? `<li style="line-height:1.5;"><i class="bi bi-geo-alt" style="margin-right:0.4rem;"></i>${esc(s.storeAddress)}</li>` : ""}
              <li style="padding-top:0.35rem;"><a href="./policies.html?type=privacy">Privacy Policy</a></li>
              <li><a href="./policies.html?type=terms">Terms & Conditions</a></li>
              <li><a href="./policies.html?type=refund">Refund Policy</a></li>
            </ul>
          </div>
        </div>

        <div class="footer-bottom">
          <div>© ${new Date().getFullYear()} ${esc(storeName)}. All rights reserved.</div>
          <div style="display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;">
            ${paymentLabels.map((lbl) => `<span style="padding:0.2rem 0.6rem;border:1px solid rgba(255,255,255,0.16);border-radius:4px;font-size:0.72rem;color:rgba(250,248,244,0.8);">${esc(lbl)}</span>`).join("")}
          </div>
        </div>
      </div>
    `;
  }

  // Initial synchronous chrome paint
  renderHeaderDynamic();
  renderFooterDynamic();
  renderCartDrawer();

  // Start rotating announcements
  announcementTimer = setInterval(() => {
    announcementIdx += 1;
    updateAnnouncementText();
  }, 4500);

  // =========================================================================
  // Live Firestore Subscriptions
  // =========================================================================
  unsubs.push(subscribeStoreSettings((s) => { state.storeSettings = s; emit(); }));
  unsubs.push(subscribeHomepageContent((h) => { state.homepageContent = h; emit(); }));
  unsubs.push(subscribeCategories((cats) => {
    state.categories = cats.filter((c) => c.isActive !== false);
    emit();
  }));
  unsubs.push(subscribeActiveProducts((prods) => {
    state.activeProducts = prods;
    state.productsLoading = false;
    emit();
  }));
  unsubs.push(subscribePromotionalNotifications((items) => {
    state.promoNotifications = items;
    emit();
  }));

  unsubs.push(subscribeAuthState(async (user) => {
    state.user = user || null;
    if (user) {
      try {
        const profile = await getUserProfile(user.uid);
        state.userProfile = profile;
        const baseWishlist = Array.isArray(profile?.wishlist) ? profile.wishlist : [];
        if (profile) {
          state.wishlistIds = await mergeGuestWishlistToUser(user.uid, baseWishlist);
        } else {
          state.wishlistIds = readGuestWishlist();
        }
      } catch (err) {
        console.warn("Could not load user profile:", err);
        state.userProfile = null;
      }
    } else {
      state.userProfile = null;
      state.wishlistIds = readGuestWishlist();
    }
    state.authReady = true;
    emit();
  }));

  const api = {
    state,
    onChange,
    getCartWithLivePricing,
    getCartCount,
    getCartSubtotal,
    getActiveWishlistIds,
    getActiveProductMap,
    getSiblingColorCount,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    toggleWishlist,
    clearWishlist,
    openCartDrawer,
    closeAllDrawers,
    openAuthModal,
    closeAuthModal,
    openOffersDrawer,
    refreshUserProfile: async () => {
      if (!state.user) return null;
      state.userProfile = await getUserProfile(state.user.uid);
      emit();
      return state.userProfile;
    },
    logout: async () => {
      await logoutUser();
      showToast("Signed out.", "info");
    },
    destroy: () => {
      clearInterval(announcementTimer);
      unsubs.forEach((u) => { try { u(); } catch { /* noop */ } });
    }
  };

  if (typeof onReady === "function") onReady(api);
  return api;
}

export function renderProductSkeletons(count = 4, colsClass = "") {
  return `
    <div class="product-grid ${colsClass}">
      ${Array.from({ length: count }).map(() => `
        <div class="product-card" aria-hidden="true">
          <div class="skeleton" style="aspect-ratio:4/5;border-radius:0;"></div>
          <div style="padding:1rem;display:flex;flex-direction:column;gap:0.6rem;">
            <div class="skeleton" style="height:12px;width:45%;"></div>
            <div class="skeleton" style="height:18px;width:90%;"></div>
            <div class="skeleton" style="height:18px;width:38%;"></div>
            <div class="skeleton" style="height:36px;width:100%;margin-top:0.5rem;"></div>
          </div>
        </div>
      `).join("")}
    </div>
  `;
}

export { getTotalStock };
