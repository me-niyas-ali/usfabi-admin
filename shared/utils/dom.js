// shared/utils/dom.js
// Minimal, XSS-safe DOM UI helpers (toast stack, confirm modal, generic modal controller).

import { esc } from "./formatters.js";

let toastStackEl = null;

function ensureToastStack() {
  if (toastStackEl && document.body.contains(toastStackEl)) return toastStackEl;
  toastStackEl = document.createElement("div");
  toastStackEl.className = "toast-stack no-print";
  toastStackEl.setAttribute("role", "status");
  toastStackEl.setAttribute("aria-live", "polite");
  document.body.appendChild(toastStackEl);
  return toastStackEl;
}

export function showToast(message, type = "info", duration = 3600) {
  const stack = ensureToastStack();
  while (stack.children.length >= 4) {
    stack.firstElementChild.remove();
  }
  const el = document.createElement("div");
  const iconMap = {
    success: "bi-check-circle-fill",
    error: "bi-exclamation-octagon-fill",
    warning: "bi-exclamation-triangle-fill",
    info: "bi-info-circle-fill"
  };
  el.className = `app-toast toast-${type}`;
  el.innerHTML = `
    <div style="display:flex;align-items:flex-start;gap:0.55rem;min-width:0;">
      <i class="bi ${iconMap[type] || iconMap.info}" style="margin-top:0.1rem;flex-shrink:0;"></i>
      <span style="word-break:break-word;">${esc(message)}</span>
    </div>
    <button type="button" aria-label="Dismiss notification"><i class="bi bi-x-lg"></i></button>
  `;
  const closeBtn = el.querySelector("button");
  const dismiss = () => {
    el.style.opacity = "0";
    el.style.transform = "translateY(8px)";
    el.style.transition = "all 0.16s ease";
    setTimeout(() => el.remove(), 170);
  };
  closeBtn.addEventListener("click", dismiss);
  stack.appendChild(el);
  if (duration > 0) setTimeout(dismiss, duration);
}

/**
 * Promise-based confirmation modal replacing ugly window.confirm() calls.
 */
export function confirmDialog({
  title = "Confirm Action",
  message = "Are you sure you want to continue?",
  confirmText = "Confirm",
  cancelText = "Cancel",
  variant = "dark"
} = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop no-print";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    const btnClass = variant === "crimson" ? "btn-crimson" : variant === "gold" ? "btn-gold" : "btn-dark";
    backdrop.innerHTML = `
      <div class="modal-dialog modal-sm">
        <div class="modal-header">
          <h3>${esc(title)}</h3>
          <button type="button" class="btn btn-ghost btn-icon-sm" data-close aria-label="Close"><i class="bi bi-x-lg"></i></button>
        </div>
        <div class="modal-body">
          <p style="font-size:0.92rem;color:var(--text-secondary);line-height:1.55;">${esc(message)}</p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline btn-sm" data-cancel>${esc(cancelText)}</button>
          <button type="button" class="btn ${btnClass} btn-sm" data-confirm>${esc(confirmText)}</button>
        </div>
      </div>
    `;
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKey);
      backdrop.remove();
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === "Escape") finish(false);
    };
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) finish(false);
    });
    backdrop.querySelector("[data-close]").addEventListener("click", () => finish(false));
    backdrop.querySelector("[data-cancel]").addEventListener("click", () => finish(false));
    backdrop.querySelector("[data-confirm]").addEventListener("click", () => finish(true));
    document.addEventListener("keydown", onKey);
    document.body.appendChild(backdrop);
    backdrop.querySelector("[data-confirm]").focus();
  });
}

/**
 * Creates a reusable accessible modal attached to document.body.
 */
export function createModal({ id = "", title = "", size = "", contentHtml = "", footerHtml = "", onClose = null } = {}) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop no-print";
  if (id) backdrop.id = id;
  backdrop.hidden = true;
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.innerHTML = `
    <div class="modal-dialog ${size ? `modal-${size}` : ""}">
      <div class="modal-header">
        <h3 data-modal-title>${esc(title)}</h3>
        <button type="button" class="btn btn-ghost btn-icon-sm" data-modal-close aria-label="Close dialog"><i class="bi bi-x-lg"></i></button>
      </div>
      <div class="modal-body" data-modal-body>${contentHtml}</div>
      <div class="modal-footer" data-modal-footer ${footerHtml ? "" : "hidden"}>${footerHtml}</div>
    </div>
  `;

  const close = () => {
    if (backdrop.hidden) return;
    backdrop.hidden = true;
    document.body.style.overflow = "";
    if (typeof onClose === "function") onClose();
  };

  const open = () => {
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
  };

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector("[data-modal-close]").addEventListener("click", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !backdrop.hidden) close();
  });

  document.body.appendChild(backdrop);
  return {
    el: backdrop,
    titleEl: backdrop.querySelector("[data-modal-title]"),
    bodyEl: backdrop.querySelector("[data-modal-body]"),
    footerEl: backdrop.querySelector("[data-modal-footer]"),
    open,
    close,
    setTitle(t) { this.titleEl.textContent = t; },
    setBody(html) { this.bodyEl.innerHTML = html; },
    setFooter(html) {
      this.footerEl.innerHTML = html;
      this.footerEl.hidden = !html;
    }
  };
}

/**
 * Lightbox modal for zooming product/review images.
 */
export function openImageLightbox(url, caption = "") {
  const safe = String(url || "");
  if (!safe) return;
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop no-print";
  backdrop.style.zIndex = "750";
  backdrop.innerHTML = `
    <div style="position:relative;max-width:92vw;max-height:90vh;display:flex;flex-direction:column;align-items:center;gap:0.75rem;">
      <button type="button" class="btn btn-ivory btn-icon" style="position:fixed;top:1.25rem;right:1.25rem;border-radius:50%;" aria-label="Close image preview"><i class="bi bi-x-lg"></i></button>
      <img src="${esc(safe)}" alt="${esc(caption || "Image preview")}" style="max-width:90vw;max-height:82vh;object-fit:contain;border-radius:8px;box-shadow:var(--shadow-lg);background:#151412;" />
      ${caption ? `<div style="color:#FAF8F4;font-size:0.86rem;background:rgba(21,20,18,0.75);padding:0.35rem 0.85rem;border-radius:999px;">${esc(caption)}</div>` : ""}
    </div>
  `;
  const close = () => {
    document.removeEventListener("keydown", onKey);
    backdrop.remove();
  };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop || e.target.closest("button")) close();
  });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(backdrop);
}

/**
 * Installs a safe, XSS-escaped global error banner if page bootstrap fails.
 */
export function installBootErrorCatcher(mountEl) {
  const renderErr = (title, detail) => {
    if (!mountEl || mountEl.dataset.mounted === "true") return;
    mountEl.innerHTML = `
      <div style="max-width:580px;margin:5rem auto;padding:2rem;">
        <div class="card card-pad" style="border-color:rgba(201,42,42,0.35);">
          <h2 style="font-size:1.35rem;color:var(--accent-crimson);margin-bottom:0.5rem;">${esc(title)}</h2>
          <pre style="background:var(--bg-subtle);padding:0.9rem;border-radius:6px;font-size:0.82rem;white-space:pre-wrap;overflow:auto;margin:0 0 1rem;">${esc(detail)}</pre>
          <button type="button" class="btn btn-dark btn-sm" onclick="window.location.reload()">Reload Page</button>
        </div>
      </div>
    `;
  };
  window.addEventListener("error", (e) => renderErr("Page Load Error", e.message || "Unexpected script error"));
  window.addEventListener("unhandledrejection", (e) => renderErr("Module Load Error", String(e.reason?.message || e.reason || "Promise rejected")));
}

/**
 * Builds crisp star rating HTML (supports fractional fills via half star).
 */
export function renderStars(rating = 0, size = "0.9rem") {
  const val = Math.max(0, Math.min(5, Number(rating) || 0));
  let out = `<span style="display:inline-flex;align-items:center;gap:0.12rem;color:var(--accent-gold);font-size:${size};" aria-label="${val.toFixed(1)} out of 5 stars">`;
  for (let i = 1; i <= 5; i++) {
    if (val >= i - 0.25) out += `<i class="bi bi-star-fill"></i>`;
    else if (val >= i - 0.75) out += `<i class="bi bi-star-half"></i>`;
    else out += `<i class="bi bi-star" style="color:var(--border-strong);"></i>`;
  }
  out += `</span>`;
  return out;
}
