// admin/js/pages/content.js
// Homepage CMS Editor — fixes duplicate Firebase App crash and dirty-state listener teardown!

import { initAdminShell } from "../components/adminShell.js";
import {
  DEFAULT_HOMEPAGE_CONTENT, subscribeHomepageContent, updateHomepageContent
} from "../../../shared/services/settingsService.js";
import { subscribeCategories } from "../../../shared/services/categoryService.js";
import { subscribeAllProducts, toggleProductFeatured } from "../../../shared/services/productService.js";
import { esc, getTotalStock, sanitizeUrl } from "../../../shared/utils/formatters.js";
import { confirmDialog } from "../../../shared/utils/dom.js";

const HERO_FALLBACK = "../store/assets/hero-editorial.jpg";
const PROMO_FALLBACK = "../store/assets/promo-editorial.jpg";

initAdminShell({
  pageKey: "content",
  title: "Homepage / Content",
  onAuthorized: ({ contentEl, registerCleanup, showToast }) => {
    let draft = structuredClone(DEFAULT_HOMEPAGE_CONTENT);
    let categories = [];
    let products = [];
    let dirty = false;
    let initialized = false;
    let prodSearch = "";

    // Subscribe once — NEVER tear down listeners on dirty state changes
    registerCleanup(subscribeHomepageContent((live) => {
      if (!dirty || !initialized) {
        draft = structuredClone(live);
        initialized = true;
        render();
      }
    }));
    registerCleanup(subscribeCategories((list) => { categories = list; renderCatsAndCurator(); }));
    registerCleanup(subscribeAllProducts((list) => { products = list; renderCatsAndCurator(); }));

    function markDirty() {
      dirty = true;
      const badge = document.getElementById("cms-dirty-badge");
      if (badge) { badge.className = "badge badge-gold-solid"; badge.textContent = "Unsaved Changes"; }
    }

    function updatePreviews() {
      const heroPreview = document.getElementById("cms-hero-preview");
      if (heroPreview) {
        const img = sanitizeUrl(draft.hero.imageUrl || "") || HERO_FALLBACK;
        heroPreview.innerHTML = `
          <img src="${esc(img)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.85;" />
          <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(21,20,18,0.88),rgba(21,20,18,0.22));"></div>
          <div style="position:relative;z-index:2;padding:2rem;max-width:440px;color:#FAF8F4;">
            <div class="eyebrow" style="color:var(--accent-gold);margin-bottom:0.4rem;">${esc(draft.hero.eyebrow)}</div>
            <div style="font-family:var(--font-heading);font-size:1.55rem;line-height:1.15;margin-bottom:0.45rem;">${esc(draft.hero.headline)}</div>
            <div class="text-xs" style="opacity:0.8;">${esc(draft.hero.subheadline)}</div>
          </div>
        `;
      }
      const promoPreview = document.getElementById("cms-promo-preview");
      if (promoPreview) {
        const img = sanitizeUrl(draft.promoBanner.imageUrl || "") || PROMO_FALLBACK;
        promoPreview.innerHTML = `
          <img src="${esc(img)}" alt="" style="width:160px;height:100%;object-fit:cover;min-height:120px;" />
          <div style="padding:1rem 1.25rem;color:#FAF8F4;">
            <div class="eyebrow" style="color:var(--accent-gold);">${esc(draft.promoBanner.eyebrow)}</div>
            <div style="font-family:var(--font-heading);font-size:1.2rem;margin:0.25rem 0;">${esc(draft.promoBanner.title)}</div>
            <div class="text-xs" style="opacity:0.75;">${esc(draft.promoBanner.description)}</div>
          </div>
        `;
      }
    }

    function render() {
      contentEl.innerHTML = `
        <section class="card card-pad">
          <h2 style="font-size:1.25rem;margin-bottom:0.35rem;">1. Announcement Bar</h2>
          <p class="text-xs text-secondary" style="margin-bottom:0.9rem;">Rotating messages shown across the top utility strip on every storefront page.</p>
          <label class="switch" style="margin-bottom:0.9rem;">
            <input type="checkbox" id="cms-dyn-ship" ${draft.includeDynamicShippingAnnouncement ? "checked" : ""} />
            <span class="switch-track"></span>
            <span>Auto-include dynamic Free Shipping threshold message</span>
          </label>
          <div id="cms-anns" style="display:flex;flex-direction:column;gap:0.5rem;"></div>
          <button type="button" class="btn btn-outline btn-xs" id="cms-add-ann" style="margin-top:0.65rem;align-self:flex-start;"><i class="bi bi-plus-lg"></i> Add Announcement</button>
        </section>

        <section class="card card-pad">
          <h2 style="font-size:1.25rem;margin-bottom:0.9rem;">2. Hero Editorial Banner</h2>
          <div id="cms-hero-preview" style="position:relative;min-height:175px;border-radius:var(--radius-md);overflow:hidden;background:var(--bg-obsidian);margin-bottom:1.1rem;display:flex;align-items:center;"></div>
          <div class="grid-2-col">
            <div class="field"><label class="field-label">Eyebrow</label><input type="text" id="h-eye" class="input input-sm" value="${esc(draft.hero.eyebrow)}" /></div>
            <div class="field"><label class="field-label">Custom Image URL (blank = editorial default)</label><input type="url" id="h-img" class="input input-sm" value="${esc(draft.hero.imageUrl)}" placeholder="https://..." /></div>
            <div class="field"><label class="field-label">Headline<span class="req">*</span></label><input type="text" id="h-head" class="input input-sm" value="${esc(draft.hero.headline)}" /></div>
            <div class="field"><label class="field-label">Subheadline</label><input type="text" id="h-sub" class="input input-sm" value="${esc(draft.hero.subheadline)}" /></div>
            <div class="field"><label class="field-label">Primary CTA Text</label><input type="text" id="h-p-txt" class="input input-sm" value="${esc(draft.hero.primaryCtaText)}" /></div>
            <div class="field"><label class="field-label">Primary CTA Link</label><input type="text" id="h-p-lnk" class="input input-sm" value="${esc(draft.hero.primaryCtaLink)}" /></div>
            <div class="field"><label class="field-label">Secondary CTA Text</label><input type="text" id="h-s-txt" class="input input-sm" value="${esc(draft.hero.secondaryCtaText)}" /></div>
            <div class="field"><label class="field-label">Secondary CTA Link</label><input type="text" id="h-s-lnk" class="input input-sm" value="${esc(draft.hero.secondaryCtaLink)}" /></div>
          </div>
        </section>

        <section class="card card-pad">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.9rem;flex-wrap:wrap;gap:0.5rem;">
            <h2 style="font-size:1.25rem;">3. Promotional Spotlight Banner</h2>
            <label class="switch"><input type="checkbox" id="p-en" ${draft.promoBanner.enabled ? "checked" : ""} /><span class="switch-track"></span><span>Enabled</span></label>
          </div>
          <div id="cms-promo-preview" style="display:grid;grid-template-columns:160px 1fr;border-radius:var(--radius-md);overflow:hidden;background:var(--bg-obsidian);margin-bottom:1.1rem;min-height:120px;"></div>
          <div class="grid-2-col">
            <div class="field"><label class="field-label">Eyebrow</label><input type="text" id="p-eye" class="input input-sm" value="${esc(draft.promoBanner.eyebrow)}" /></div>
            <div class="field"><label class="field-label">Title</label><input type="text" id="p-title" class="input input-sm" value="${esc(draft.promoBanner.title)}" /></div>
            <div class="field"><label class="field-label">Description</label><input type="text" id="p-desc" class="input input-sm" value="${esc(draft.promoBanner.description)}" /></div>
            <div class="field"><label class="field-label">Custom Image URL (blank = editorial default)</label><input type="url" id="p-img" class="input input-sm" value="${esc(draft.promoBanner.imageUrl)}" placeholder="https://..." /></div>
            <div class="field"><label class="field-label">CTA Text</label><input type="text" id="p-txt" class="input input-sm" value="${esc(draft.promoBanner.ctaText)}" /></div>
            <div class="field"><label class="field-label">CTA Link</label><input type="text" id="p-lnk" class="input input-sm" value="${esc(draft.promoBanner.ctaLink)}" /></div>
          </div>
        </section>

        <section class="card card-pad">
          <h2 style="font-size:1.25rem;margin-bottom:0.9rem;">4. Featured Categories & Order</h2>
          <div id="cms-cats-wrap"></div>
        </section>

        <section class="card card-pad">
          <h2 style="font-size:1.25rem;margin-bottom:0.9rem;">5. Merchandising Sections</h2>
          <div class="grid-3">
            <div class="card card-pad" style="background:var(--bg-main);display:flex;flex-direction:column;gap:0.65rem;">
              <label class="switch"><input type="checkbox" id="s-trend" ${draft.showTrendingNow ? "checked" : ""} /><span class="switch-track"></span><strong>Trending Now</strong></label>
              <input type="text" id="s-trend-t" class="input input-sm" value="${esc(draft.trendingTitle)}" />
            </div>
            <div class="card card-pad" style="background:var(--bg-main);display:flex;flex-direction:column;gap:0.65rem;">
              <label class="switch"><input type="checkbox" id="s-best" ${draft.showBestSellers ? "checked" : ""} /><span class="switch-track"></span><strong>Best Sellers</strong></label>
              <input type="text" id="s-best-t" class="input input-sm" value="${esc(draft.bestSellersTitle)}" />
            </div>
            <div class="card card-pad" style="background:var(--bg-main);display:flex;flex-direction:column;gap:0.65rem;">
              <label class="switch"><input type="checkbox" id="s-new" ${draft.showNewArrivals ? "checked" : ""} /><span class="switch-track"></span><strong>Collection / New Arrivals</strong></label>
              <input type="text" id="s-new-t" class="input input-sm" value="${esc(draft.newArrivalsTitle)}" />
            </div>
          </div>
        </section>

        <section class="card card-pad">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.9rem;">
            <div>
              <h2 style="font-size:1.25rem;">6. Featured Products Curator</h2>
              <p class="text-xs text-secondary">Immediate Firestore toggle for products appearing in Trending Now.</p>
            </div>
            <input type="search" id="cms-prod-search" class="input input-sm" value="${esc(prodSearch)}" placeholder="Search products…" style="width:220px;" />
          </div>
          <div id="cms-curator-wrap"></div>
        </section>

        <div class="sticky-save-bar">
          <div style="display:flex;align-items:center;gap:0.75rem;">
            <span class="badge ${dirty ? "badge-gold-solid" : "badge-emerald"}" id="cms-dirty-badge">${dirty ? "Unsaved Changes" : "Synced Live"}</span>
            <span class="text-xs" style="color:rgba(250,248,244,0.72);">Changes publish immediately to storefront visitors.</span>
          </div>
          <div style="display:flex;gap:0.6rem;">
            <button type="button" class="btn btn-outline-light btn-sm" id="cms-reset">Reset Defaults</button>
            <button type="button" class="btn btn-gold btn-sm" id="cms-publish"><i class="bi bi-cloud-check"></i> Publish Homepage Content</button>
          </div>
        </div>
      `;

      renderAnns();
      updatePreviews();
      renderCatsAndCurator();

      const bindHero = (id, key) => document.getElementById(id).addEventListener("input", (e) => { draft.hero[key] = e.target.value; markDirty(); updatePreviews(); });
      bindHero("h-eye", "eyebrow"); bindHero("h-img", "imageUrl"); bindHero("h-head", "headline"); bindHero("h-sub", "subheadline");
      bindHero("h-p-txt", "primaryCtaText"); bindHero("h-p-lnk", "primaryCtaLink"); bindHero("h-s-txt", "secondaryCtaText"); bindHero("h-s-lnk", "secondaryCtaLink");

      const bindPromo = (id, key) => document.getElementById(id).addEventListener("input", (e) => { draft.promoBanner[key] = e.target.value; markDirty(); updatePreviews(); });
      document.getElementById("p-en").addEventListener("change", (e) => { draft.promoBanner.enabled = e.target.checked; markDirty(); });
      bindPromo("p-eye", "eyebrow"); bindPromo("p-title", "title"); bindPromo("p-desc", "description"); bindPromo("p-img", "imageUrl");
      bindPromo("p-txt", "ctaText"); bindPromo("p-lnk", "ctaLink");

      document.getElementById("cms-dyn-ship").addEventListener("change", (e) => { draft.includeDynamicShippingAnnouncement = e.target.checked; markDirty(); });
      document.getElementById("cms-add-ann").addEventListener("click", () => { draft.announcements.push(""); markDirty(); renderAnns(); });

      const bindSec = (chk, txt, kChk, kTxt) => {
        document.getElementById(chk).addEventListener("change", (e) => { draft[kChk] = e.target.checked; markDirty(); });
        document.getElementById(txt).addEventListener("input", (e) => { draft[kTxt] = e.target.value; markDirty(); });
      };
      bindSec("s-trend", "s-trend-t", "showTrendingNow", "trendingTitle");
      bindSec("s-best", "s-best-t", "showBestSellers", "bestSellersTitle");
      bindSec("s-new", "s-new-t", "showNewArrivals", "newArrivalsTitle");

      document.getElementById("cms-prod-search").addEventListener("input", (e) => { prodSearch = e.target.value; renderCatsAndCurator(); });
      document.getElementById("cms-reset").addEventListener("click", async () => {
        if (!await confirmDialog({ title: "Reset Homepage Defaults", message: "Load default editorial copy into the draft? You still need to click Publish.", confirmText: "Load Defaults", variant: "gold" })) return;
        draft = structuredClone(DEFAULT_HOMEPAGE_CONTENT);
        dirty = true;
        render();
      });
      document.getElementById("cms-publish").addEventListener("click", async () => {
        const btn = document.getElementById("cms-publish");
        btn.disabled = true;
        try {
          await updateHomepageContent(draft);
          dirty = false;
          showToast("Homepage content published live!", "success");
          render();
        } catch (err) {
          showToast(err.message || "Publish failed.", "error");
          btn.disabled = false;
        }
      });
    }

    function renderAnns() {
      const wrap = document.getElementById("cms-anns");
      if (!wrap) return;
      if (draft.announcements.length === 0) {
        wrap.innerHTML = `<div class="text-xs text-muted">No custom announcements added yet.</div>`;
        return;
      }
      wrap.innerHTML = draft.announcements.map((msg, idx) => `
        <div style="display:flex;gap:0.4rem;align-items:center;">
          <input type="text" class="input input-sm" data-ann="${idx}" value="${esc(msg)}" placeholder="Announcement message…" style="flex:1;" />
          <button type="button" class="btn btn-outline btn-icon-sm" data-ann-up="${idx}" ${idx === 0 ? "disabled" : ""}><i class="bi bi-arrow-up"></i></button>
          <button type="button" class="btn btn-outline btn-icon-sm" data-ann-dn="${idx}" ${idx === draft.announcements.length - 1 ? "disabled" : ""}><i class="bi bi-arrow-down"></i></button>
          <button type="button" class="btn btn-outline-crimson btn-icon-sm" data-ann-rem="${idx}"><i class="bi bi-trash"></i></button>
        </div>
      `).join("");
      wrap.querySelectorAll("[data-ann]").forEach((inp) => inp.addEventListener("input", () => { draft.announcements[Number(inp.dataset.ann)] = inp.value; markDirty(); }));
      wrap.querySelectorAll("[data-ann-up]").forEach((b) => b.addEventListener("click", () => { const i = Number(b.dataset.annUp); [draft.announcements[i - 1], draft.announcements[i]] = [draft.announcements[i], draft.announcements[i - 1]]; markDirty(); renderAnns(); }));
      wrap.querySelectorAll("[data-ann-dn]").forEach((b) => b.addEventListener("click", () => { const i = Number(b.dataset.annDn); [draft.announcements[i + 1], draft.announcements[i]] = [draft.announcements[i], draft.announcements[i + 1]]; markDirty(); renderAnns(); }));
      wrap.querySelectorAll("[data-ann-rem]").forEach((b) => b.addEventListener("click", () => { draft.announcements.splice(Number(b.dataset.annRem), 1); markDirty(); renderAnns(); }));
    }

    function renderCatsAndCurator() {
      const catWrap = document.getElementById("cms-cats-wrap");
      if (catWrap) {
        const allNames = [...new Set([...categories.filter((c) => c.isActive !== false).map((c) => c.name), ...draft.featuredCategories])];
        catWrap.innerHTML = `
          <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-bottom:1rem;">
            ${allNames.map((name) => {
              const active = draft.featuredCategories.includes(name);
              return `<button type="button" class="tab-pill ${active ? "active" : ""}" data-cat-tog="${esc(name)}">${active ? `<i class="bi bi-check-lg"></i> ` : ""}${esc(name)}</button>`;
            }).join("")}
          </div>
          ${draft.featuredCategories.length > 0 ? `
            <div style="display:flex;flex-direction:column;gap:0.35rem;max-width:420px;">
              ${draft.featuredCategories.map((name, idx) => `
                <div style="display:flex;align-items:center;justify-content:space-between;padding:0.45rem 0.7rem;background:var(--bg-main);border-radius:6px;border:1px solid var(--border-color);font-size:0.85rem;">
                  <span><strong>${idx + 1}.</strong> ${esc(name)}</span>
                  <div class="row-actions">
                    <button type="button" class="btn btn-outline btn-icon-sm" data-c-up="${idx}" ${idx === 0 ? "disabled" : ""}><i class="bi bi-arrow-up"></i></button>
                    <button type="button" class="btn btn-outline btn-icon-sm" data-c-dn="${idx}" ${idx === draft.featuredCategories.length - 1 ? "disabled" : ""}><i class="bi bi-arrow-down"></i></button>
                  </div>
                </div>
              `).join("")}
            </div>
          ` : ""}
        `;
        catWrap.querySelectorAll("[data-cat-tog]").forEach((b) => b.addEventListener("click", () => {
          const n = b.dataset.catTog;
          draft.featuredCategories = draft.featuredCategories.includes(n)
            ? draft.featuredCategories.filter((x) => x !== n)
            : [...draft.featuredCategories, n];
          markDirty(); renderCatsAndCurator();
        }));
        catWrap.querySelectorAll("[data-c-up]").forEach((b) => b.addEventListener("click", () => { const i = Number(b.dataset.cUp); [draft.featuredCategories[i - 1], draft.featuredCategories[i]] = [draft.featuredCategories[i], draft.featuredCategories[i - 1]]; markDirty(); renderCatsAndCurator(); }));
        catWrap.querySelectorAll("[data-c-dn]").forEach((b) => b.addEventListener("click", () => { const i = Number(b.dataset.cDn); [draft.featuredCategories[i + 1], draft.featuredCategories[i]] = [draft.featuredCategories[i], draft.featuredCategories[i + 1]]; markDirty(); renderCatsAndCurator(); }));
      }

      const curWrap = document.getElementById("cms-curator-wrap");
      if (curWrap) {
        const needle = prodSearch.trim().toLowerCase();
        const qualifying = products.filter((p) => p.isFeatured && p.isActive && getTotalStock(p.sizes) > 0).length;
        const shown = products.filter((p) => !needle || [p.title, p.color, p.category, p.styleCode].some((v) => String(v || "").toLowerCase().includes(needle))).slice(0, 24);
        curWrap.innerHTML = `
          <div class="text-xs text-secondary" style="margin-bottom:0.75rem;">Qualifying for Trending Now (Published + Featured + In Stock): <strong>${qualifying}</strong></div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:0.75rem;">
            ${shown.map((p) => {
              const tot = getTotalStock(p.sizes);
              return `
                <div class="card" style="padding:0.65rem;display:flex;align-items:center;gap:0.65rem;border-color:${p.isFeatured ? "var(--accent-gold)" : "var(--border-color)"};">
                  ${p.imageUrls?.[0] ? `<img src="${esc(sanitizeUrl(p.imageUrls[0]))}" alt="" class="row-thumb" />` : `<div class="row-thumb"></div>`}
                  <div style="min-width:0;flex:1;">
                    <div class="fw-600 text-xs" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.title)}</div>
                    <div class="text-xs text-muted">${esc(p.color || "")} · Stock ${tot}</div>
                    <button type="button" class="btn ${p.isFeatured ? "btn-gold" : "btn-outline"} btn-xs" style="margin-top:0.35rem;" data-cur-tog="${esc(p.id)}">${p.isFeatured ? "★ Featured" : "☆ Feature"}</button>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        `;
        curWrap.querySelectorAll("[data-cur-tog]").forEach((b) => b.addEventListener("click", async () => {
          const p = products.find((x) => x.id === b.dataset.curTog);
          await toggleProductFeatured(p.id, !p.isFeatured, p.title);
          showToast(p.isFeatured ? "Removed from Featured." : "Added to Trending Now!", "success");
        }));
      }
    }
  }
});
