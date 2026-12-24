// store/js/pages/product.js
// Luxury 60/40 Desktop Product Details Page with lightbox gallery, More Colors,
// sorted sizes, Size Guide modal, restock/price-drop alerts, 3-photo Reviews, and related rails.

import { createStoreApp } from "../components/storeShell.js";
import { mountProductGrid } from "../components/productCard.js";
import {
  subscribeProductById,
  subscribeMoreColors,
  subscribeApprovedReviews,
  submitProductReview,
  subscribeProductAlert,
  readRecentlyViewedIds,
  pushRecentlyViewedId
} from "../../../shared/services/storefrontService.js";
import {
  esc,
  formatCurrency,
  formatDateTime,
  getQueryParam,
  getSizeEntries,
  getTotalStock,
  getFirstAvailableSize,
  sanitizeUrl
} from "../../../shared/utils/formatters.js";
import {
  showToast,
  createModal,
  openImageLightbox,
  installBootErrorCatcher,
  renderStars
} from "../../../shared/utils/dom.js";

const root = document.getElementById("page-content");
installBootErrorCatcher(root);

const productId = getQueryParam("id");
if (productId) pushRecentlyViewedId(productId);

let product = null;
let productLoaded = false;
let siblingColors = [];
let reviews = [];
let activeImageIdx = 0;
let selectedSize = "";
let unsubSiblings = null;
let unsubReviews = null;

// Size guide modal
const sizeGuideModal = createModal({
  title: "Size Guide (Measurements in Inches)",
  size: "lg",
  contentHtml: `
    <div style="display:flex;flex-direction:column;gap:1.5rem;">
      <div>
        <h4 style="margin-bottom:0.5rem;">T-Shirts & Shirts</h4>
        <div class="clean-table-wrap">
          <table class="clean-table">
            <thead><tr><th>Size</th><th>Chest</th><th>Shoulder</th><th>Length</th></tr></thead>
            <tbody>
              <tr><td><strong>S</strong></td><td>38"</td><td>17.5"</td><td>27"</td></tr>
              <tr><td><strong>M</strong></td><td>40"</td><td>18.2"</td><td>28"</td></tr>
              <tr><td><strong>L</strong></td><td>42"</td><td>19.0"</td><td>29"</td></tr>
              <tr><td><strong>XL</strong></td><td>44"</td><td>19.8"</td><td>30"</td></tr>
              <tr><td><strong>XXL</strong></td><td>46"</td><td>20.5"</td><td>30.5"</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      <div>
        <h4 style="margin-bottom:0.5rem;">Pants & Jeans</h4>
        <div class="clean-table-wrap">
          <table class="clean-table">
            <thead><tr><th>Waist</th><th>Hip</th><th>Thigh</th><th>Outseam</th></tr></thead>
            <tbody>
              <tr><td><strong>28</strong></td><td>36"</td><td>21.5"</td><td>40"</td></tr>
              <tr><td><strong>30</strong></td><td>38"</td><td>22.5"</td><td>40.5"</td></tr>
              <tr><td><strong>32</strong></td><td>40"</td><td>23.5"</td><td>41"</td></tr>
              <tr><td><strong>34</strong></td><td>42"</td><td>24.5"</td><td>41.5"</td></tr>
              <tr><td><strong>36</strong></td><td>44"</td><td>25.5"</td><td>42"</td></tr>
              <tr><td><strong>38</strong></td><td>46"</td><td>26.5"</td><td>42"</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      <div class="alert alert-neutral text-xs"><i class="bi bi-rulers"></i><span><strong>Socks:</strong> Free Size fits UK 6–11 / EU 39–45 comfortably. For relaxed silhouettes, choose your standard size.</span></div>
    </div>
  `
});

const app = createStoreApp({ pageTitle: "Product Details", activeNav: "shop" });
root.dataset.mounted = "true";

if (!productId) {
  productLoaded = true;
  renderMissing();
} else {
  subscribeProductById(productId, (p) => {
    product = p;
    productLoaded = true;
    if (p) {
      document.title = `${p.title} (${p.color || ""}) | ${app.state.storeSettings.storeName || "US.FABI"}`;
      if (!selectedSize || (Number(p.sizes?.[selectedSize]) || 0) <= 0) {
        selectedSize = getFirstAvailableSize(p.sizes);
      }
      if (!unsubSiblings) {
        unsubSiblings = subscribeMoreColors(p.styleCode, p.id, (sibs) => {
          siblingColors = sibs;
          renderMoreColors();
        });
      }
      if (!unsubReviews) {
        unsubReviews = subscribeApprovedReviews(p.id, (revs) => {
          reviews = revs;
          renderReviewsSection();
          renderRatingAnchor();
        });
      }
      renderProductShell();
    } else {
      renderMissing();
    }
  });
}

function renderMissing() {
  root.innerHTML = `
    <div class="container-store-md" style="padding:5rem 2rem;">
      <div class="card empty-state">
        <div class="empty-state-icon"><i class="bi bi-box-seam"></i></div>
        <h3>Product Unavailable</h3>
        <p>This style may have been removed or is currently hidden from the storefront.</p>
        <a href="./shop.html" class="btn btn-dark">Browse Collection</a>
      </div>
    </div>
  `;
}

function renderProductShell() {
  if (!product) return;
  const s = app.state.storeSettings;
  const sym = s.currencySymbol || "₹";
  const urls = (Array.isArray(product.imageUrls) ? product.imageUrls : []).map(sanitizeUrl).filter(Boolean);
  if (activeImageIdx >= urls.length) activeImageIdx = 0;
  const sizeEntries = getSizeEntries(product.sizes);
  const totalStock = getTotalStock(product.sizes);
  const isSoldOut = totalStock === 0;
  const isWish = app.state.wishlistIds.includes(product.id);
  const selectedStock = selectedSize ? (Number(product.sizes?.[selectedSize]) || 0) : 0;

  root.innerHTML = `
    <div class="container-store">
      <nav class="breadcrumb" style="padding-top:1.75rem;" aria-label="Breadcrumb">
        <a href="./index.html">Home</a><span>/</span>
        <a href="./shop.html">Shop</a><span>/</span>
        <a href="./shop.html?category=${encodeURIComponent(product.category || "")}">${esc(product.category || "Menswear")}</a><span>/</span>
        <span style="color:var(--text-primary);font-weight:500;">${esc(product.title)}</span>
      </nav>

      <div class="pdp-layout">
        <div class="pdp-gallery">
          <div class="pdp-thumb-rail" id="pdp-thumbs">
            ${urls.map((u, idx) => `
              <button type="button" class="pdp-thumb ${idx === activeImageIdx ? "active" : ""}" data-thumb="${idx}" aria-label="View image ${idx + 1}">
                <img src="${esc(u)}" alt="${esc(product.title)} thumbnail ${idx + 1}" />
              </button>
            `).join("")}
          </div>
          <div class="pdp-stage" id="pdp-stage" title="Click to zoom">
            ${urls[activeImageIdx] ? `<img src="${esc(urls[activeImageIdx])}" alt="${esc(product.title)} in ${esc(product.color || "")}" id="pdp-main-img" />` : ""}
            <span class="badge badge-dark" style="position:absolute;bottom:0.9rem;right:0.9rem;opacity:0.86;"><i class="bi bi-zoom-in"></i> Zoom</span>
          </div>
        </div>

        <div class="pdp-info">
          <div>
            <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.5rem;">
              <span class="eyebrow">${esc(product.category || "Menswear")}</span>
              ${product.brand ? `<span class="badge badge-neutral">${esc(product.brand)}</span>` : ""}
              ${product.isFeatured && !isSoldOut ? `<span class="badge badge-gold-solid">Trending</span>` : ""}
              ${isSoldOut ? `<span class="badge badge-crimson-solid">Sold Out</span>` : ""}
            </div>
            <h1 class="pdp-title">${esc(product.title)}</h1>
            <div style="display:flex;align-items:center;gap:0.9rem;flex-wrap:wrap;margin-top:0.55rem;font-size:0.86rem;color:var(--text-secondary);">
              <span>Color: <strong style="color:var(--text-primary);">${esc(product.color || "—")}</strong></span>
              <span class="mono" style="font-size:0.76rem;padding:0.15rem 0.45rem;background:var(--bg-subtle);border-radius:4px;">${esc(product.styleCode || "")}</span>
              <span id="pdp-rating-anchor"></span>
            </div>
          </div>

          <div style="border-top:1px solid var(--border-color);border-bottom:1px solid var(--border-color);padding:1rem 0;">
            <div class="pdp-price">${esc(formatCurrency(product.price, sym))}</div>
            <div class="text-xs text-muted" style="margin-top:0.2rem;">Inclusive of all taxes</div>
          </div>

          <div id="pdp-more-colors"></div>

          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:0.65rem;">
              <div style="font-size:0.84rem;font-weight:600;">Select Size ${selectedSize ? `<span class="text-secondary" style="font-weight:500;">— ${esc(selectedSize)}</span>` : ""}</div>
              <button type="button" id="open-size-guide" style="background:0;border:0;font-size:0.8rem;color:var(--accent-gold-text);font-weight:600;display:inline-flex;align-items:center;gap:0.35rem;text-decoration:underline;">
                <i class="bi bi-rulers"></i> Size Guide
              </button>
            </div>
            <div class="size-grid" role="radiogroup" aria-label="Product sizes">
              ${sizeEntries.map(([sz, qty]) => `
                <button type="button" class="size-pill size-lg ${sz === selectedSize ? "selected" : ""}" data-pdp-size="${esc(sz)}" ${qty <= 0 ? "disabled" : ""} role="radio" aria-checked="${sz === selectedSize}">
                  ${esc(sz)}
                </button>
              `).join("")}
            </div>
            ${!isSoldOut && selectedStock > 0 && selectedStock <= 3 ? `
              <div class="text-xs text-crimson fw-600" style="margin-top:0.55rem;display:flex;align-items:center;gap:0.35rem;">
                <i class="bi bi-fire"></i> Only ${selectedStock} left in size ${esc(selectedSize)} — order soon!
              </div>
            ` : ""}
          </div>

          ${isSoldOut ? `<div class="alert alert-error"><i class="bi bi-bag-x"></i><span>This colourway is currently sold out. Request a restock alert below or explore another colourway.</span></div>` : ""}

          <div style="display:flex;gap:0.75rem;">
            <button type="button" class="btn ${isSoldOut ? "btn-outline" : "btn-dark"} btn-lg" id="pdp-add-bag" style="flex:1;" ${isSoldOut ? "disabled" : ""}>
              ${isSoldOut ? "Out of Stock" : `<i class="bi bi-bag-plus"></i> Add to Bag — ${esc(formatCurrency(product.price, sym))}`}
            </button>
            <button type="button" class="btn btn-outline btn-lg" id="pdp-wish-btn" aria-label="Toggle wishlist" style="width:52px;padding:0;color:${isWish ? "var(--accent-crimson)" : "inherit"};">
              <i class="bi ${isWish ? "bi-heart-fill" : "bi-heart"}" style="font-size:1.15rem;"></i>
            </button>
          </div>

          <div class="card" style="padding:1rem 1.15rem;background:var(--bg-main);display:flex;flex-direction:column;gap:0.5rem;font-size:0.84rem;">
            <div><i class="bi bi-truck" style="margin-right:0.5rem;color:var(--accent-gold-text);"></i>${Number(s.freeShippingThreshold) > 0 ? `Free shipping above ${esc(formatCurrency(s.freeShippingThreshold, sym))} (otherwise ${esc(formatCurrency(s.flatShippingFee || 0, sym))}).` : "Fast doorstep delivery across India."}</div>
            <div><i class="bi bi-shield-check" style="margin-right:0.5rem;color:var(--accent-gold-text);"></i>${s.codEnabled !== false && s.upiEnabled !== false ? "Cash on Delivery & Manual UPI Accepted." : s.upiEnabled !== false ? "Manual UPI Accepted." : "Cash on Delivery Available."}</div>
            <div><i class="bi bi-arrow-left-right" style="margin-right:0.5rem;color:var(--accent-gold-text);"></i>7-day size exchange support via your Account page.</div>
          </div>

          <div style="border-top:1px solid var(--border-color);padding-top:1rem;display:flex;flex-direction:column;gap:0.75rem;">
            ${product.description ? `<div><h4 style="font-size:0.82rem;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:0.35rem;">Description</h4><p class="text-sm text-secondary" style="line-height:1.65;">${esc(product.description)}</p></div>` : ""}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;">
              ${product.fabric ? `<div class="card" style="padding:0.75rem;"><div class="text-xs text-muted">Fabric</div><div class="text-sm fw-600">${esc(product.fabric)}</div></div>` : ""}
              ${product.fit ? `<div class="card" style="padding:0.75rem;"><div class="text-xs text-muted">Fit</div><div class="text-sm fw-600">${esc(product.fit)}</div></div>` : ""}
            </div>
          </div>

          <div class="card card-pad" style="background:var(--bg-surface);">
            <h4 style="font-size:0.9rem;margin-bottom:0.25rem;"><i class="bi bi-bell" style="color:var(--accent-gold-text);margin-right:0.4rem;"></i>Stock & Price Drop Alerts</h4>
            <p class="text-xs text-secondary" style="margin-bottom:0.8rem;">Get notified when this style restocks or drops in price.</p>
            <form id="pdp-alert-form" style="display:flex;flex-direction:column;gap:0.65rem;">
              <div class="form-grid-2">
                <select id="alert-type" class="select select-sm">
                  <option value="back_in_stock" ${isSoldOut ? "selected" : ""}>Back-in-Stock Alert</option>
                  <option value="price_drop" ${!isSoldOut ? "selected" : ""}>Price Drop Alert</option>
                </select>
                <select id="alert-size" class="select select-sm">
                  ${sizeEntries.map(([sz]) => `<option value="${esc(sz)}" ${sz === selectedSize ? "selected" : ""}>Size ${esc(sz)}</option>`).join("")}
                </select>
              </div>
              <div style="display:flex;gap:0.5rem;">
                <input type="text" id="alert-contact" class="input input-sm" placeholder="Email or 10-digit WhatsApp number" value="${esc(app.state.user?.email || app.state.userProfile?.phone || "")}" style="flex:1;" />
                <button type="submit" class="btn btn-dark btn-sm" id="alert-submit-btn">Notify Me</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>

    <section class="store-section section-alt" id="reviews-section"></section>
    <section class="store-section" id="related-section" hidden></section>
    <section class="store-section section-alt" id="recent-section" hidden></section>
  `;

  // Wire gallery
  root.querySelectorAll("[data-thumb]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeImageIdx = Number(btn.dataset.thumb);
      const mainImg = document.getElementById("pdp-main-img");
      if (mainImg && urls[activeImageIdx]) mainImg.src = urls[activeImageIdx];
      root.querySelectorAll("[data-thumb]").forEach((b) => b.classList.toggle("active", Number(b.dataset.thumb) === activeImageIdx));
    });
  });
  document.getElementById("pdp-stage").addEventListener("click", () => {
    if (urls[activeImageIdx]) openImageLightbox(urls[activeImageIdx], `${product.title} — ${product.color || ""}`);
  });

  // Wire size guide
  document.getElementById("open-size-guide").addEventListener("click", () => sizeGuideModal.open());

  // Wire sizes
  root.querySelectorAll("[data-pdp-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      selectedSize = btn.dataset.pdpSize;
      renderProductShell();
    });
  });

  // Wire cart & wishlist
  document.getElementById("pdp-add-bag").addEventListener("click", () => {
    app.addToCart(product, selectedSize, 1, true);
  });
  document.getElementById("pdp-wish-btn").addEventListener("click", async () => {
    await app.toggleWishlist(product.id);
    renderProductShell();
  });

  // Wire alert subscription (optional input prefilled when logged in)
  document.getElementById("pdp-alert-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const contact = (document.getElementById("alert-contact").value.trim()) || app.state.user?.email || "";
    const type = document.getElementById("alert-type").value;
    const size = document.getElementById("alert-size").value;
    if (contact.length < 5) {
      showToast("Enter a valid email address or mobile number.", "warning");
      return;
    }
    const btn = document.getElementById("alert-submit-btn");
    btn.disabled = true;
    try {
      await subscribeProductAlert({
        productId: product.id,
        productTitle: product.title,
        color: product.color || "",
        size,
        type,
        contact
      });
      showToast("You're subscribed! We'll notify you soon.", "success");
      document.getElementById("alert-contact").value = "";
    } catch (err) {
      showToast(err.message || "Could not save alert.", "error");
    } finally {
      btn.disabled = false;
    }
  });

  renderMoreColors();
  renderRatingAnchor();
  renderReviewsSection();
  renderRelatedAndRecent();
}

function renderMoreColors() {
  const el = document.getElementById("pdp-more-colors");
  if (!el || !product) return;
  if (siblingColors.length === 0) {
    el.innerHTML = "";
    return;
  }
  const all = [product, ...siblingColors];
  el.innerHTML = `
    <div>
      <div class="text-xs fw-600" style="text-transform:uppercase;letter-spacing:0.08em;margin-bottom:0.55rem;">More Colors (${all.length})</div>
      <div class="color-swatches">
        ${all.map((item) => `
          <a href="./product.html?id=${encodeURIComponent(item.id)}" class="color-swatch ${item.id === product.id ? "current" : ""}">
            ${item.imageUrls?.[0] ? `<img src="${esc(sanitizeUrl(item.imageUrls[0]))}" alt="${esc(item.color || "")}" loading="lazy" />` : `<div style="aspect-ratio:4/5;background:var(--bg-subtle);"></div>`}
            <span>${esc(item.color || "Color")}</span>
          </a>
        `).join("")}
      </div>
    </div>
  `;
}

function renderRatingAnchor() {
  const el = document.getElementById("pdp-rating-anchor");
  if (!el) return;
  if (reviews.length === 0) {
    el.innerHTML = `<a href="#reviews-section" class="text-xs text-muted" style="text-decoration:underline;">Be first to review</a>`;
    return;
  }
  const avg = reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / reviews.length;
  el.innerHTML = `
    <a href="#reviews-section" style="display:inline-flex;align-items:center;gap:0.35rem;">
      ${renderStars(avg, "0.82rem")}
      <span class="fw-600" style="color:var(--text-primary);">${avg.toFixed(1)}</span>
      <span class="text-muted">(${reviews.length})</span>
    </a>
  `;
}

function renderReviewsSection() {
  const section = document.getElementById("reviews-section");
  if (!section || !product) return;
  const count = reviews.length;
  const avg = count > 0 ? reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / count : 0;
  const dist = [5, 4, 3, 2, 1].map((star) => ({
    star,
    cnt: reviews.filter((r) => Math.round(Number(r.rating)) === star).length
  }));

  section.innerHTML = `
    <div class="container-store">
      <div class="section-head">
        <div>
          <div class="eyebrow">Verified Feedback</div>
          <h2>Customer Reviews</h2>
        </div>
      </div>

      <div class="pdp-reviews-layout">
        <div style="display:flex;flex-direction:column;gap:1.25rem;">
          <div class="card card-pad">
            <div style="display:flex;align-items:center;gap:1rem;margin-bottom:1.1rem;">
              <div style="font-family:var(--font-heading);font-size:2.6rem;font-weight:700;line-height:1;">${count > 0 ? avg.toFixed(1) : "—"}</div>
              <div>
                ${renderStars(avg, "1rem")}
                <div class="text-xs text-secondary" style="margin-top:0.2rem;">Based on ${count} published ${count === 1 ? "review" : "reviews"}</div>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:0.4rem;">
              ${dist.map((d) => `
                <div class="rating-bar-row">
                  <span class="text-secondary">${d.star} <i class="bi bi-star-fill" style="color:var(--accent-gold);font-size:0.7rem;"></i></span>
                  <div class="rating-bar-track"><div class="rating-bar-fill" style="width:${count > 0 ? (d.cnt / count) * 100 : 0}%;"></div></div>
                  <span class="text-muted tnum" style="text-align:right;">${d.cnt}</span>
                </div>
              `).join("")}
            </div>
          </div>

          <div class="card card-pad" id="write-review-card">
            <h4 style="margin-bottom:0.3rem;">Write a Review</h4>
            ${app.state.user ? `
              <p class="text-xs text-muted" style="margin-bottom:0.9rem;">Reviews are moderated before publishing publicly.</p>
              <form id="review-form" style="display:flex;flex-direction:column;gap:0.8rem;">
                <div>
                  <div class="field-label" style="margin-bottom:0.35rem;">Rating<span class="req">*</span></div>
                  <div id="star-picker" style="display:flex;gap:0.35rem;font-size:1.35rem;cursor:pointer;color:var(--accent-gold);">
                    ${[1, 2, 3, 4, 5].map((n) => `<i class="bi bi-star-fill" data-star-val="${n}"></i>`).join("")}
                  </div>
                </div>
                <div class="field">
                  <label class="field-label" for="rev-title">Headline (optional)</label>
                  <input type="text" id="rev-title" class="input input-sm" placeholder="Great fit & fabric" />
                </div>
                <div class="field">
                  <label class="field-label" for="rev-comment">Your Review<span class="req">*</span></label>
                  <textarea id="rev-comment" class="textarea" required minlength="5" placeholder="Share how it fits, fabric feel, and quality…"></textarea>
                </div>
                <div class="field">
                  <label class="field-label" for="rev-photos">Photo URLs (optional, up to 3)</label>
                  <textarea id="rev-photos" class="textarea" style="min-height:60px;" placeholder="One HTTPS image URL per line"></textarea>
                </div>
                <button type="submit" class="btn btn-dark btn-sm" id="rev-submit-btn">Submit Review</button>
              </form>
            ` : `
              <p class="text-sm text-secondary" style="margin-bottom:0.9rem;">Sign in to share your experience with this style.</p>
              <button type="button" class="btn btn-dark btn-sm" id="rev-signin-btn">Sign In to Review</button>
            `}
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:1rem;">
          ${count === 0 ? `
            <div class="card empty-state" style="padding:3rem 1.5rem;">
              <div class="empty-state-icon"><i class="bi bi-chat-square-text"></i></div>
              <h3>No reviews yet</h3>
              <p>Be the first to review ${esc(product.title)}.</p>
            </div>
          ` : reviews.map((r) => {
            const validPhotos = (Array.isArray(r.photoUrls) ? r.photoUrls : []).map(sanitizeUrl).filter(Boolean);
            return `
              <article class="card card-pad">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;margin-bottom:0.5rem;">
                  <div>
                    ${renderStars(r.rating, "0.86rem")}
                    ${r.title ? `<h4 style="margin-top:0.35rem;font-size:0.98rem;">${esc(r.title)}</h4>` : ""}
                  </div>
                  <span class="text-xs text-muted">${esc(formatDateTime(r.createdAt, false))}</span>
                </div>
                <p class="text-sm text-secondary" style="line-height:1.6;margin-bottom:0.75rem;">${esc(r.comment)}</p>
                ${validPhotos.length > 0 ? `
                  <div style="display:flex;gap:0.6rem;flex-wrap:wrap;margin-bottom:0.75rem;">
                    ${validPhotos.map((u) => `
                      <button type="button" style="padding:0;border:1px solid var(--border-color);border-radius:6px;overflow:hidden;width:72px;height:72px;background:var(--bg-subtle);" data-review-photo="${esc(u)}" aria-label="Enlarge review photo">
                        <img src="${esc(u)}" alt="Customer review photo" style="width:100%;height:100%;object-fit:cover;" loading="lazy" />
                      </button>
                    `).join("")}
                  </div>
                ` : ""}
                <div class="text-xs fw-600" style="color:var(--text-primary);"><i class="bi bi-patch-check-fill" style="color:var(--accent-emerald);margin-right:0.3rem;"></i>${esc(r.customerName || "Customer")}</div>
              </article>
            `;
          }).join("")}
        </div>
      </div>
    </div>
  `;

  const signInBtn = document.getElementById("rev-signin-btn");
  if (signInBtn) signInBtn.addEventListener("click", () => app.openAuthModal("login"));

  let chosenRating = 5;
  const picker = document.getElementById("star-picker");
  if (picker) {
    const paint = () => {
      picker.querySelectorAll("[data-star-val]").forEach((icon) => {
        const val = Number(icon.dataset.starVal);
        icon.className = val <= chosenRating ? "bi bi-star-fill" : "bi bi-star";
      });
    };
    picker.querySelectorAll("[data-star-val]").forEach((icon) => {
      icon.addEventListener("click", () => { chosenRating = Number(icon.dataset.starVal); paint(); });
    });
    document.getElementById("review-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("rev-submit-btn");
      btn.disabled = true;
      try {
        const rawPhotos = document.getElementById("rev-photos").value
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 3);
        await submitProductReview({
          productId: product.id,
          productTitle: product.title,
          rating: chosenRating,
          title: document.getElementById("rev-title").value.trim(),
          comment: document.getElementById("rev-comment").value.trim(),
          photoUrls: rawPhotos,
          customerName: app.state.userProfile?.name || app.state.user?.displayName || "Verified Shopper"
        });
        showToast("Thank you! Your review is pending approval.", "success");
        e.target.reset();
        chosenRating = 5;
        paint();
      } catch (err) {
        showToast(err.message || "Could not submit review.", "error");
      } finally {
        btn.disabled = false;
      }
    });
  }

  section.querySelectorAll("[data-review-photo]").forEach((btn) => {
    btn.addEventListener("click", () => openImageLightbox(btn.dataset.reviewPhoto, "Customer review photo"));
  });
}

function renderRelatedAndRecent() {
  if (!product) return;
  const active = app.state.activeProducts;
  const curStyle = String(product.styleCode || "").toUpperCase();

  // Fix: actually exclude same styleCode siblings from You May Also Like
  const related = active
    .filter((p) => p.id !== product.id && p.category === product.category && String(p.styleCode || "").toUpperCase() !== curStyle)
    .slice(0, 4);

  const relEl = document.getElementById("related-section");
  if (related.length > 0 && relEl) {
    relEl.hidden = false;
    relEl.innerHTML = `
      <div class="container-store">
        <div class="section-head">
          <div><div class="eyebrow">Pair With</div><h2>You May Also Like</h2></div>
          <a href="./shop.html?category=${encodeURIComponent(product.category || "")}" class="section-link">More ${esc(product.category || "")} <i class="bi bi-arrow-right"></i></a>
        </div>
        <div id="related-grid"></div>
      </div>
    `;
    mountProductGrid(document.getElementById("related-grid"), related, app);
  } else if (relEl) relEl.hidden = true;

  const recentIds = readRecentlyViewedIds().filter((id) => id !== product.id);
  const pMap = app.getActiveProductMap();
  const recent = recentIds.map((id) => pMap.get(id)).filter(Boolean).slice(0, 4);
  const recEl = document.getElementById("recent-section");
  if (recent.length > 0 && recEl) {
    recEl.hidden = false;
    recEl.innerHTML = `
      <div class="container-store">
        <div class="section-head">
          <div><div class="eyebrow">Your History</div><h2>Recently Viewed</h2></div>
        </div>
        <div id="recent-grid"></div>
      </div>
    `;
    mountProductGrid(document.getElementById("recent-grid"), recent, app);
  } else if (recEl) recEl.hidden = true;
}

app.onChange(() => {
  if (product) renderRelatedAndRecent();
});
