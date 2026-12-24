// admin/js/pages/login.js
// Split-screen editorial Admin Studio login with safe redirect validation and password reset.

import { FIREBASE_CONFIG } from "../../../shared/firebase-config.js";
import {
  subscribeAuthState,
  verifyAdminRole,
  loginWithEmail,
  logoutUser,
  requestPasswordReset
} from "../../../shared/services/authService.js";
import { subscribeStoreSettings } from "../../../shared/services/settingsService.js";
import { logAdminActivity } from "../../../shared/services/activityLogService.js";
import { esc, getQueryParam, sanitizeUrl, getFirebaseErrorMessage } from "../../../shared/utils/formatters.js";

const root = document.getElementById("login-root");
let mode = "login";
let storeSettings = { storeName: "US.FABI", tagline: "Modern Menswear Operations", logoUrl: "" };
let notice = sessionStorage.getItem("admin_auth_notice") || "";
if (notice) sessionStorage.removeItem("admin_auth_notice");
if (!notice && getQueryParam("error") === "unauthorized") {
  notice = "Access denied. Only administrator accounts can enter Admin Studio.";
}

function getSafeRedirect() {
  const raw = getQueryParam("redirect");
  if (!raw) return "./dashboard.html";
  if (/^[a-zA-Z0-9_-]+\.html(\?[a-zA-Z0-9_=&%-]*)?$/.test(raw) && !raw.startsWith("login.html")) {
    return `./${raw}`;
  }
  return "./dashboard.html";
}

function render() {
  const name = storeSettings.storeName || "US.FABI";
  const logo = sanitizeUrl(storeSettings.logoUrl || "");
  root.innerHTML = `
    <div class="admin-login-grid">
      <section class="admin-login-brand">
        <div style="display:flex;align-items:center;gap:0.8rem;position:relative;z-index:1;">
          ${logo
            ? `<img src="${esc(logo)}" alt="${esc(name)}" class="admin-brand-logo" style="width:42px;height:42px;" />`
            : `<span class="admin-brand-monogram" style="width:42px;height:42px;font-size:1.3rem;">${esc(name.charAt(0).toUpperCase())}</span>`}
          <div>
            <div style="font-family:var(--font-heading);font-size:1.35rem;font-weight:700;">${esc(name)}</div>
            <div class="admin-brand-sub">Admin Studio</div>
          </div>
        </div>

        <div style="max-width:440px;position:relative;z-index:1;">
          <div class="eyebrow" style="color:var(--accent-gold);margin-bottom:0.75rem;">Operations Console</div>
          <h1 style="font-size:clamp(2rem,3vw,2.75rem);color:#FAF8F4;margin-bottom:0.9rem;">Command Your Storefront Live.</h1>
          <p style="color:rgba(250,248,244,0.72);font-size:0.95rem;line-height:1.65;">
            Manage size-only colourways, atomic inventory movements, WhatsApp order confirmations, coupons, returns, reviews, and live homepage merchandising.
          </p>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;position:relative;z-index:1;font-size:0.78rem;color:rgba(250,248,244,0.6);">
          <span><i class="bi bi-cloud-check" style="color:var(--accent-gold);margin-right:0.35rem;"></i>Project: <span class="mono">${esc(FIREBASE_CONFIG.projectId || "unconfigured")}</span></span>
          <a href="../store/index.html" style="color:#FAF8F4;text-decoration:underline;">Visit Storefront <i class="bi bi-arrow-right"></i></a>
        </div>
      </section>

      <section class="admin-login-form-side">
        <div class="card admin-login-card">
          ${notice ? `<div class="alert alert-error text-xs" style="margin-bottom:1.15rem;"><i class="bi bi-shield-exclamation"></i><span>${esc(notice)}</span></div>` : ""}
          ${mode === "login" ? `
            <h2 style="font-size:1.75rem;margin-bottom:0.3rem;">Sign In</h2>
            <p class="text-sm text-secondary" style="margin-bottom:1.5rem;">Enter your administrator credentials to continue.</p>
            <form id="admin-login-form" style="display:flex;flex-direction:column;gap:1rem;">
              <div class="field">
                <label class="field-label" for="adm-email">Email Address</label>
                <input type="email" id="adm-email" class="input" required placeholder="admin@usfabi.com" />
              </div>
              <div class="field">
                <label class="field-label" for="adm-pw">
                  <span>Password</span>
                  <button type="button" id="go-reset" style="background:0;border:0;color:var(--accent-gold-text);font-size:0.76rem;font-weight:500;">Forgot password?</button>
                </label>
                <div style="position:relative;">
                  <input type="password" id="adm-pw" class="input" required placeholder="••••••••" style="padding-right:2.6rem;" />
                  <button type="button" id="toggle-pw" style="position:absolute;right:0.5rem;top:50%;transform:translateY(-50%);background:0;border:0;color:var(--text-muted);padding:0.25rem;" aria-label="Show password"><i class="bi bi-eye"></i></button>
                </div>
              </div>
              <div id="adm-err"></div>
              <button type="submit" class="btn btn-dark btn-lg btn-block" id="adm-submit">Enter Admin Studio</button>
            </form>
          ` : `
            <h2 style="font-size:1.75rem;margin-bottom:0.3rem;">Reset Password</h2>
            <p class="text-sm text-secondary" style="margin-bottom:1.5rem;">We will send a reset link to your registered administrator email.</p>
            <form id="admin-reset-form" style="display:flex;flex-direction:column;gap:1rem;">
              <div class="field">
                <label class="field-label" for="reset-email">Email Address</label>
                <input type="email" id="reset-email" class="input" required placeholder="admin@usfabi.com" />
              </div>
              <div id="adm-err"></div>
              <button type="submit" class="btn btn-dark btn-lg btn-block" id="adm-submit">Send Reset Link</button>
              <button type="button" class="btn btn-ghost btn-sm" id="go-login">Back to Sign In</button>
            </form>
          `}
        </div>
      </section>
    </div>
  `;

  if (mode === "login") {
    document.getElementById("go-reset").addEventListener("click", () => { mode = "reset"; render(); });
    document.getElementById("toggle-pw").addEventListener("click", (e) => {
      const inp = document.getElementById("adm-pw");
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      e.currentTarget.setAttribute("aria-label", show ? "Hide password" : "Show password");
      e.currentTarget.innerHTML = `<i class="bi ${show ? "bi-eye-slash" : "bi-eye"}"></i>`;
    });
    document.getElementById("admin-login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("adm-submit");
      const errBox = document.getElementById("adm-err");
      errBox.innerHTML = "";
      btn.disabled = true;
      btn.textContent = "Signing in…";
      try {
        const cred = await loginWithEmail(
          document.getElementById("adm-email").value.trim(),
          document.getElementById("adm-pw").value
        );
        const isAdmin = await verifyAdminRole(cred.user.uid);
        if (!isAdmin) {
          await logoutUser();
          errBox.innerHTML = `<div class="alert alert-error text-xs"><i class="bi bi-shield-exclamation"></i><span>Access denied. This account does not have administrator privileges.</span></div>`;
          btn.disabled = false;
          btn.textContent = "Enter Admin Studio";
          return;
        }
        await logAdminActivity({ action: "ADMIN_LOGIN", recordId: cred.user.uid, metadata: { email: cred.user.email || "" } });
        window.location.replace(getSafeRedirect());
      } catch (err) {
        errBox.innerHTML = `<div class="alert alert-error text-xs"><i class="bi bi-exclamation-octagon-fill"></i><span>${esc(getFirebaseErrorMessage(err))}</span></div>`;
        btn.disabled = false;
        btn.textContent = "Enter Admin Studio";
      }
    });
  } else {
    document.getElementById("go-login").addEventListener("click", () => { mode = "login"; render(); });
    document.getElementById("admin-reset-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errBox = document.getElementById("adm-err");
      const email = document.getElementById("reset-email").value.trim();
      try {
        await requestPasswordReset(email);
        errBox.innerHTML = `<div class="alert alert-success text-xs"><i class="bi bi-check-circle-fill"></i><span>Reset link sent to ${esc(email)}.</span></div>`;
      } catch (err) {
        errBox.innerHTML = `<div class="alert alert-error text-xs"><i class="bi bi-exclamation-octagon-fill"></i><span>${esc(getFirebaseErrorMessage(err))}</span></div>`;
      }
    });
  }
}

render();
subscribeStoreSettings((s) => {
  storeSettings = s;
  if (!document.activeElement || document.activeElement.tagName !== "INPUT") render();
});

const unsubAuth = subscribeAuthState(async (user) => {
  unsubAuth();
  if (user && await verifyAdminRole(user.uid)) {
    window.location.replace(getSafeRedirect());
  }
});
