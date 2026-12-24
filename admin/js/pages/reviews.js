// admin/js/pages/reviews.js
import { initAdminShell } from "../components/adminShell.js";
import { subscribeAllReviews, setReviewStatus, deleteReview } from "../../../shared/services/reviewService.js";
import { subscribeAllProducts } from "../../../shared/services/productService.js";
import { esc, formatDateTime, sanitizeUrl } from "../../../shared/utils/formatters.js";
import { confirmDialog, openImageLightbox, renderStars } from "../../../shared/utils/dom.js";

initAdminShell({
  pageKey: "reviews",
  title: "Reviews",
  onAuthorized: ({ contentEl, registerCleanup, showToast }) => {
    let reviews = [];
    let products = [];
    let search = "";
    let fProd = "ALL";
    let fRating = "ALL";
    let fStatus = "ALL";

    registerCleanup(subscribeAllReviews((list) => { reviews = list; render(); }));
    registerCleanup(subscribeAllProducts((list) => { products = list; render(); }));

    function render() {
      const pending = reviews.filter((r) => r.status === "pending").length;
      const approved = reviews.filter((r) => r.status === "approved");
      const avg = approved.length > 0 ? approved.reduce((s, r) => s + (Number(r.rating) || 0), 0) / approved.length : 0;

      const needle = search.trim().toLowerCase();
      const filtered = reviews.filter((r) => {
        if (fStatus !== "ALL" && r.status !== fStatus) return false;
        if (fProd !== "ALL" && r.productId !== fProd) return false;
        if (fRating !== "ALL" && Math.round(Number(r.rating)) !== Number(fRating)) return false;
        if (!needle) return true;
        return [r.comment, r.title, r.customerName, r.customerEmail, r.productTitle].some((v) => String(v || "").toLowerCase().includes(needle));
      });

      contentEl.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Total Reviews</span><span class="kpi-icon"><i class="bi bi-chat-square-text"></i></span></div><div class="kpi-value">${reviews.length}</div></div>
          <div class="kpi-card clickable" data-fst="pending"><div class="kpi-top"><span class="kpi-label">Pending Approval</span><span class="kpi-icon gold"><i class="bi bi-hourglass-split"></i></span></div><div class="kpi-value">${pending}</div></div>
          <div class="kpi-card clickable" data-fst="approved"><div class="kpi-top"><span class="kpi-label">Published</span><span class="kpi-icon emerald"><i class="bi bi-check-circle"></i></span></div><div class="kpi-value">${approved.length}</div></div>
          <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Avg Live Rating</span><span class="kpi-icon gold"><i class="bi bi-star-fill"></i></span></div><div class="kpi-value">${avg > 0 ? avg.toFixed(1) : "—"}</div></div>
        </div>

        <div class="admin-toolbar">
          <div class="tab-pills">
            ${[["ALL", "All"], ["pending", "Pending"], ["approved", "Published"], ["hidden", "Hidden"]].map(([k, lbl]) => `<button type="button" class="tab-pill ${fStatus === k ? "active" : ""}" data-fst="${k}">${lbl}</button>`).join("")}
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <select id="rv-prod" class="select select-sm" style="width:180px;"><option value="ALL">All Products</option>${products.map((p) => `<option value="${esc(p.id)}" ${fProd === p.id ? "selected" : ""}>${esc(p.title)} (${esc(p.color || "")})</option>`).join("")}</select>
            <select id="rv-rat" class="select select-sm" style="width:120px;"><option value="ALL">All Stars</option>${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${fRating === String(n) ? "selected" : ""}>${n} ★</option>`).join("")}</select>
            <input type="search" id="rv-search" class="input input-sm" value="${esc(search)}" placeholder="Search text, author…" style="width:200px;" />
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:0.9rem;">
          ${filtered.length === 0 ? `<div class="card empty-state"><h3>No matching reviews</h3></div>` : filtered.map((r) => {
            const p = products.find((x) => x.id === r.productId);
            const photos = (Array.isArray(r.photoUrls) ? r.photoUrls : []).map(sanitizeUrl).filter(Boolean);
            const badgeCls = r.status === "approved" ? "badge-emerald" : r.status === "hidden" ? "badge-neutral" : "badge-gold";
            return `
              <article class="card card-pad">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;margin-bottom:0.5rem;">
                  <div style="display:flex;align-items:center;gap:0.7rem;flex-wrap:wrap;">
                    ${renderStars(r.rating, "0.95rem")}
                    <span class="badge ${badgeCls}">${esc(r.status)}</span>
                    <span class="text-xs text-muted">${esc(formatDateTime(r.createdAt))}</span>
                  </div>
                  <div class="row-actions">
                    ${r.status !== "approved" ? `<button type="button" class="btn btn-emerald btn-xs" data-act="approved" data-id="${esc(r.id)}">Approve</button>` : ""}
                    ${r.status !== "hidden" ? `<button type="button" class="btn btn-outline btn-xs" data-act="hidden" data-id="${esc(r.id)}">Hide</button>` : ""}
                    <button type="button" class="btn btn-outline-crimson btn-icon-sm" data-del="${esc(r.id)}" title="Delete"><i class="bi bi-trash"></i></button>
                  </div>
                </div>
                ${r.title ? `<h4 style="margin-bottom:0.25rem;">${esc(r.title)}</h4>` : ""}
                <p class="text-sm text-secondary" style="line-height:1.55;margin-bottom:0.75rem;">${esc(r.comment)}</p>
                ${photos.length > 0 ? `<div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.75rem;">${photos.map((u) => `<button type="button" data-photo="${esc(u)}" style="padding:0;border:1px solid var(--border-color);border-radius:6px;width:64px;height:64px;overflow:hidden;background:var(--bg-subtle);"><img src="${esc(u)}" alt="" style="width:100%;height:100%;object-fit:cover;" /></button>`).join("")}</div>` : ""}
                <div class="text-xs text-muted">By <strong style="color:var(--text-primary);">${esc(r.customerName || "Customer")}</strong> ${r.customerEmail ? `(${esc(r.customerEmail)})` : ""} · Product: <strong>${esc(r.productTitle || p?.title || r.productId)}</strong> ${p?.color ? `(${esc(p.color)})` : ""}</div>
              </article>
            `;
          }).join("")}
        </div>
      `;

      contentEl.querySelectorAll("[data-fst]").forEach((b) => b.addEventListener("click", () => { fStatus = b.dataset.fst; render(); }));
      document.getElementById("rv-prod").addEventListener("change", (e) => { fProd = e.target.value; render(); });
      document.getElementById("rv-rat").addEventListener("change", (e) => { fRating = e.target.value; render(); });
      document.getElementById("rv-search").addEventListener("input", (e) => { search = e.target.value; render(); });
      contentEl.querySelectorAll("[data-photo]").forEach((b) => b.addEventListener("click", () => openImageLightbox(b.dataset.photo, "Customer review photo")));
      contentEl.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", async () => {
        const rev = reviews.find((x) => x.id === b.dataset.id);
        await setReviewStatus(rev.id, b.dataset.act, rev);
        showToast(`Review ${b.dataset.act}.`, "success");
      }));
      contentEl.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
        const rev = reviews.find((x) => x.id === b.dataset.del);
        if (!await confirmDialog({ title: "Delete Review", message: "Permanently delete this review?", confirmText: "Delete", variant: "crimson" })) return;
        await deleteReview(rev.id, rev);
        showToast("Review deleted.", "info");
      }));
    }
  }
});
