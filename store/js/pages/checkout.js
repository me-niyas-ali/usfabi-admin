// store/js/pages/checkout.js
// Two-column desktop checkout with guest/account prefill, dynamic COD & Manual UPI,
// coupon validation with live recomputation, atomic stock deduction, and printable receipt handoff.

import { createStoreApp } from "../components/storeShell.js";
import { validateCouponForCheckout } from "../../../shared/services/couponService.js";
import { createOrderAtomic } from "../../../shared/services/orderService.js";
import { validateCheckoutForm } from "../../../shared/utils/validators.js";
import {
  esc,
  formatCurrency,
  INDIAN_STATES,
  copyToClipboard
} from "../../../shared/utils/formatters.js";
import { showToast, installBootErrorCatcher } from "../../../shared/utils/dom.js";

const root = document.getElementById("page-content");
installBootErrorCatcher(root);

const touched = new Set();
const form = {
  customerName: "",
  phone: "",
  whatsappNumber: "",
  street: "",
  landmark: "",
  city: "",
  state: "",
  pinCode: "",
  upiTransactionId: "",
  saveAddressToProfile: true
};

let paymentMethod = "COD";
let appliedCoupon = null; // { code, coupon, discountAmount }
let couponError = "";
let formErrors = {};
let submitting = false;
let shellMounted = false;

const app = createStoreApp({ pageTitle: "Checkout" });
root.dataset.mounted = "true";

function computeCouponDiscount(coupon, subtotal) {
  if (!coupon || subtotal <= 0) return 0;
  const min = Number(coupon.minOrderAmount) || 0;
  if (subtotal < min) return 0;
  const val = Number(coupon.value) || 0;
  let disc = coupon.type === "percent" ? (subtotal * val) / 100 : val;
  if (coupon.type === "percent" && Number(coupon.maxDiscount) > 0) {
    disc = Math.min(disc, Number(coupon.maxDiscount));
  }
  return Math.min(subtotal, Math.max(0, Math.round(disc * 100) / 100));
}

function prefillFromProfile() {
  const { user, userProfile } = app.state;
  if (!user) return;
  const addr = userProfile?.address || {};
  const setIfUntouched = (key, val) => {
    if (!touched.has(key) && val && !form[key]) form[key] = String(val);
  };
  setIfUntouched("customerName", userProfile?.name || user.displayName || "");
  const cleanPhone = String(userProfile?.phone || "").replace(/^\+91/, "").replace(/\D/g, "").slice(-10);
  setIfUntouched("phone", cleanPhone);
  setIfUntouched("street", addr.street || "");
  setIfUntouched("landmark", addr.landmark || "");
  setIfUntouched("city", addr.city || "");
  setIfUntouched("state", addr.state || "");
  setIfUntouched("pinCode", addr.pinCode || "");
}

function ensureValidPaymentMethod() {
  const s = app.state.storeSettings;
  const codOk = s.codEnabled !== false;
  const upiOk = s.upiEnabled !== false;
  if (paymentMethod === "COD" && !codOk && upiOk) paymentMethod = "UPI";
  if (paymentMethod === "UPI" && !upiOk && codOk) paymentMethod = "COD";
}

function mountShellIfNeeded() {
  if (shellMounted) return;
  shellMounted = true;
  root.innerHTML = `
    <section class="shop-header-band">
      <div class="container-store-lg">
        <nav class="breadcrumb"><a href="./index.html">Home</a><span>/</span><a href="./shop.html">Shop</a><span>/</span><span style="color:var(--text-primary);font-weight:500;">Checkout</span></nav>
        <h1 style="font-size:clamp(1.9rem,2.8vw,2.5rem);">Secure Checkout</h1>
      </div>
    </section>
    <div class="container-store-lg" id="checkout-container"></div>
  `;
}

function renderEmptyBag() {
  mountShellIfNeeded();
  document.getElementById("checkout-container").innerHTML = `
    <div style="padding:4rem 0;">
      <div class="card empty-state">
        <div class="empty-state-icon"><i class="bi bi-bag"></i></div>
        <h3>Your shopping bag is empty</h3>
        <p>Add items from our collection to proceed with checkout.</p>
        <a href="./shop.html" class="btn btn-dark">Start Shopping</a>
      </div>
    </div>
  `;
}

function renderCheckout() {
  const items = app.getCartWithLivePricing();
  if (items.length === 0) {
    renderEmptyBag();
    return;
  }

  mountShellIfNeeded();
  prefillFromProfile();
  ensureValidPaymentMethod();

  const s = app.state.storeSettings;
  const sym = s.currencySymbol || "₹";
  const codOk = s.codEnabled !== false;
  const upiOk = s.upiEnabled !== false;
  const subtotal = app.getCartSubtotal();

  // Live recompute coupon discount on qty change
  let discountAmount = 0;
  let couponNote = "";
  if (appliedCoupon) {
    const min = Number(appliedCoupon.coupon?.minOrderAmount) || 0;
    if (subtotal < min) {
      couponNote = `Add ${formatCurrency(min - subtotal, sym)} more to reactivate ${appliedCoupon.code}.`;
    } else {
      discountAmount = computeCouponDiscount(appliedCoupon.coupon, subtotal);
    }
  }

  const discountedSub = Math.max(0, subtotal - discountAmount);
  const freeThreshold = Math.max(0, Number(s.freeShippingThreshold) || 0);
  const flatFee = Math.max(0, Number(s.flatShippingFee) || 0);
  const shippingFee = freeThreshold > 0 && discountedSub >= freeThreshold ? 0 : flatFee;
  const total = Math.round((discountedSub + shippingFee) * 100) / 100;
  const hasStockIssue = items.some((i) => i.unavailable || (i.liveStock !== null && i.quantity > i.liveStock));
  const upiDeepLink = s.upiId
    ? `upi://pay?pa=${encodeURIComponent(s.upiId)}&pn=${encodeURIComponent(s.upiAccountName || s.storeName || "US.FABI")}&am=${total.toFixed(2)}&cu=${encodeURIComponent(s.currency || "INR")}`
    : "";

  const errHtml = (key) => formErrors[key] ? `<div class="field-error">${esc(formErrors[key])}</div>` : "";
  const invCls = (key) => formErrors[key] ? "is-invalid" : "";

  const activeElId = document.activeElement?.id || "";
  const selStart = document.activeElement?.selectionStart;

  document.getElementById("checkout-container").innerHTML = `
    <div class="checkout-layout">
      <div style="display:flex;flex-direction:column;gap:1.5rem;">
        ${app.state.user ? `
          <div class="alert alert-success" style="align-items:center;">
            <i class="bi bi-person-check-fill"></i>
            <span>Signed in as <strong>${esc(app.state.userProfile?.name || app.state.user.email)}</strong>. Orders sync automatically to your account.</span>
          </div>
        ` : `
          <div class="card card-pad" style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;background:var(--bg-surface);">
            <div>
              <div class="fw-600">Checking out as a guest</div>
              <div class="text-xs text-secondary">Have an account? Sign in to prefill your saved address and track orders easily.</div>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="chk-signin-btn">Sign In / Register</button>
          </div>
        `}

        <div class="card card-pad">
          <h2 style="font-size:1.35rem;margin-bottom:1.15rem;">1. Delivery Details</h2>
          <div style="display:flex;flex-direction:column;gap:1rem;">
            <div class="field">
              <label class="field-label" for="chk-name">Full Name<span class="req">*</span></label>
              <input id="chk-name" data-field="customerName" type="text" class="input ${invCls("customerName")}" value="${esc(form.customerName)}" placeholder="Full recipient name" />
              ${errHtml("customerName")}
            </div>

            <div class="form-grid-2">
              <div class="field">
                <label class="field-label" for="chk-phone">Mobile Number<span class="req">*</span></label>
                <div class="input-group">
                  <span class="input-group-prefix">+91</span>
                  <input id="chk-phone" data-field="phone" type="tel" maxlength="10" class="input ${invCls("phone")}" value="${esc(form.phone)}" placeholder="9876543210" />
                </div>
                ${errHtml("phone")}
              </div>
              <div class="field">
                <label class="field-label" for="chk-wa">WhatsApp Number (optional)</label>
                <div class="input-group">
                  <span class="input-group-prefix">+91</span>
                  <input id="chk-wa" data-field="whatsappNumber" type="tel" maxlength="10" class="input ${invCls("whatsappNumber")}" value="${esc(form.whatsappNumber)}" placeholder="Same as mobile if blank" />
                </div>
                ${errHtml("whatsappNumber")}
              </div>
            </div>

            <div class="field">
              <label class="field-label" for="chk-street">Street Address / House & Area<span class="req">*</span></label>
              <input id="chk-street" data-field="street" type="text" class="input ${invCls("street")}" value="${esc(form.street)}" placeholder="House / Flat, Street, Locality" />
              ${errHtml("street")}
            </div>

            <div class="field">
              <label class="field-label" for="chk-landmark">Landmark (optional)</label>
              <input id="chk-landmark" data-field="landmark" type="text" class="input" value="${esc(form.landmark)}" placeholder="Near metro, hospital, etc." />
            </div>

            <div class="form-grid-3">
              <div class="field">
                <label class="field-label" for="chk-city">City<span class="req">*</span></label>
                <input id="chk-city" data-field="city" type="text" class="input ${invCls("city")}" value="${esc(form.city)}" placeholder="Kozhikode" />
                ${errHtml("city")}
              </div>
              <div class="field">
                <label class="field-label" for="chk-state">State<span class="req">*</span></label>
                <input id="chk-state" data-field="state" type="text" list="indian-states-list" class="input ${invCls("state")}" value="${esc(form.state)}" placeholder="Kerala" />
                <datalist id="indian-states-list">${INDIAN_STATES.map((st) => `<option value="${esc(st)}"></option>`).join("")}</datalist>
                ${errHtml("state")}
              </div>
              <div class="field">
                <label class="field-label" for="chk-pin">PIN Code<span class="req">*</span></label>
                <input id="chk-pin" data-field="pinCode" type="text" inputmode="numeric" maxlength="6" class="input ${invCls("pinCode")}" value="${esc(form.pinCode)}" placeholder="673001" />
                ${errHtml("pinCode")}
              </div>
            </div>

            ${app.state.user ? `
              <label class="check-row" style="margin-top:0.25rem;">
                <input type="checkbox" id="chk-save-addr" ${form.saveAddressToProfile ? "checked" : ""} />
                <span>Save these delivery details to my account profile</span>
              </label>
            ` : ""}
          </div>
        </div>

        <div class="card card-pad">
          <h2 style="font-size:1.35rem;margin-bottom:1.15rem;">2. Payment Method</h2>
          ${!codOk && !upiOk ? `
            <div class="alert alert-error"><i class="bi bi-exclamation-octagon-fill"></i><span>Payments are temporarily unavailable. Please contact support via WhatsApp to place your order.</span></div>
          ` : `
            <div style="display:flex;flex-direction:column;gap:0.85rem;">
              ${codOk ? `
                <label class="pay-option ${paymentMethod === "COD" ? "selected" : ""}">
                  <input type="radio" name="payMethod" value="COD" ${paymentMethod === "COD" ? "checked" : ""} style="margin-top:0.25rem;accent-color:var(--bg-obsidian);" />
                  <div>
                    <div class="fw-600"><i class="bi bi-cash-coin" style="color:var(--accent-emerald);margin-right:0.35rem;"></i> Cash on Delivery (COD)</div>
                    <div class="text-xs text-secondary" style="margin-top:0.15rem;">Pay in cash when your order arrives at your doorstep.</div>
                  </div>
                </label>
              ` : ""}

              ${upiOk ? `
                <label class="pay-option ${paymentMethod === "UPI" ? "selected" : ""}">
                  <input type="radio" name="payMethod" value="UPI" ${paymentMethod === "UPI" ? "checked" : ""} style="margin-top:0.25rem;accent-color:var(--bg-obsidian);" />
                  <div style="flex:1;">
                    <div class="fw-600"><i class="bi bi-qr-code" style="color:var(--accent-gold-text);margin-right:0.35rem;"></i> Manual UPI Transfer</div>
                    <div class="text-xs text-secondary" style="margin-top:0.15rem;">Transfer the exact total via GPay, PhonePe, Paytm, or BHIM and enter your UTR number.</div>
                  </div>
                </label>
              ` : ""}

              ${paymentMethod === "UPI" && upiOk ? `
                <div class="upi-box">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
                    <div>
                      <div class="text-xs text-muted" style="text-transform:uppercase;letter-spacing:0.08em;">Pay exact amount</div>
                      <div style="font-size:1.35rem;font-weight:700;" class="tnum">${esc(formatCurrency(total, sym))}</div>
                    </div>
                    ${s.upiId ? `
                      <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                        <span class="mono" style="padding:0.38rem 0.7rem;background:#FFFFFF;border:1px solid var(--border-strong);border-radius:5px;font-size:0.84rem;">${esc(s.upiId)}</span>
                        <button type="button" class="btn btn-outline btn-xs" id="copy-upi-btn"><i class="bi bi-copy"></i> Copy UPI ID</button>
                      </div>
                    ` : ""}
                  </div>
                  ${s.upiAccountName ? `<div class="text-xs text-secondary">Account Name: <strong>${esc(s.upiAccountName)}</strong></div>` : ""}
                  ${upiDeepLink ? `<a href="${esc(upiDeepLink)}" class="btn btn-outline btn-sm" style="align-self:flex-start;"><i class="bi bi-phone"></i> Open UPI App</a>` : ""}
                  <div class="field">
                    <label class="field-label" for="chk-utr">UTR / Transaction Reference ID<span class="req">*</span></label>
                    <input id="chk-utr" data-field="upiTransactionId" type="text" maxlength="30" class="input mono ${invCls("upiTransactionId")}" value="${esc(form.upiTransactionId)}" placeholder="e.g. 412345678901" />
                    <div class="field-hint">8–30 alphanumeric characters from your payment receipt. Marked Pending Verification until our team confirms receipt.</div>
                    ${errHtml("upiTransactionId")}
                  </div>
                </div>
              ` : ""}
            </div>
          `}
        </div>
      </div>

      <aside class="checkout-summary">
        <div class="card card-pad" style="display:flex;flex-direction:column;gap:1.15rem;">
          <h2 style="font-size:1.35rem;">Order Summary</h2>

          <div style="display:flex;flex-direction:column;gap:0.85rem;max-height:360px;overflow-y:auto;padding-right:0.25rem;">
            ${items.map((item) => {
              const over = item.liveStock !== null && item.quantity > item.liveStock;
              return `
                <div style="display:grid;grid-template-columns:60px minmax(0,1fr) auto;gap:0.75rem;align-items:center;padding-bottom:0.85rem;border-bottom:1px solid var(--border-color);">
                  <div style="width:60px;aspect-ratio:4/5;border-radius:4px;overflow:hidden;background:var(--bg-subtle);">
                    ${item.imageUrl ? `<img src="${esc(item.imageUrl)}" alt="${esc(item.title)}" style="width:100%;height:100%;object-fit:cover;" />` : ""}
                  </div>
                  <div style="min-width:0;">
                    <div class="fw-600 text-sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.title)}</div>
                    <div class="text-xs text-secondary">${esc(item.color || "—")} · Size ${esc(item.size)}</div>
                    ${item.unavailable ? `<div class="text-xs text-crimson fw-600">Unavailable — remove to continue</div>` : ""}
                    ${over ? `<div class="text-xs text-crimson fw-600">Only ${item.liveStock} in stock</div>` : ""}
                    <div style="display:flex;align-items:center;gap:0.5rem;margin-top:0.35rem;">
                      <div class="qty-stepper">
                        <button type="button" data-sum-dec="${esc(item.productId)}" data-sum-sz="${esc(item.size)}"><i class="bi bi-dash"></i></button>
                        <span>${item.quantity}</span>
                        <button type="button" data-sum-inc="${esc(item.productId)}" data-sum-sz="${esc(item.size)}" ${item.liveStock !== null && item.quantity >= item.liveStock ? "disabled" : ""}><i class="bi bi-plus"></i></button>
                      </div>
                      <button type="button" class="btn btn-ghost btn-xs" style="color:var(--text-muted);" data-sum-rem="${esc(item.productId)}" data-sum-sz="${esc(item.size)}">Remove</button>
                    </div>
                  </div>
                  <div class="fw-700 text-sm tnum">${esc(formatCurrency(item.price * item.quantity, sym))}</div>
                </div>
              `;
            }).join("")}
          </div>

          <div>
            <div class="field-label" style="margin-bottom:0.4rem;">Promo / Coupon Code</div>
            ${appliedCoupon ? `
              <div class="alert alert-success" style="align-items:center;justify-content:space-between;padding:0.65rem 0.85rem;">
                <div>
                  <span class="mono fw-700">${esc(appliedCoupon.code)}</span>
                  <div class="text-xs">${couponNote || `Saving ${formatCurrency(discountAmount, sym)}`}</div>
                </div>
                <button type="button" class="btn btn-ghost btn-xs" id="remove-coupon-btn">Remove</button>
              </div>
            ` : `
              <form id="coupon-form" style="display:flex;gap:0.5rem;">
                <input type="text" id="coupon-input" class="input input-sm mono" placeholder="ENTER CODE" style="text-transform:uppercase;flex:1;" />
                <button type="submit" class="btn btn-outline btn-sm" id="apply-coupon-btn">Apply</button>
              </form>
              ${couponError ? `<div class="field-error" style="margin-top:0.35rem;">${esc(couponError)}</div>` : ""}
            `}
          </div>

          <div style="display:flex;flex-direction:column;gap:0.5rem;border-top:1px solid var(--border-color);padding-top:1rem;font-size:0.9rem;">
            <div style="display:flex;justify-content:space-between;">
              <span class="text-secondary">Subtotal</span>
              <span class="tnum fw-500">${esc(formatCurrency(subtotal, sym))}</span>
            </div>
            ${discountAmount > 0 ? `
              <div style="display:flex;justify-content:space-between;color:var(--accent-emerald);">
                <span>Coupon (${esc(appliedCoupon.code)})</span>
                <span class="tnum fw-600">−${esc(formatCurrency(discountAmount, sym))}</span>
              </div>
            ` : ""}
            <div style="display:flex;justify-content:space-between;">
              <span class="text-secondary">Shipping</span>
              <span class="tnum fw-500">${shippingFee === 0 ? `<strong style="color:var(--accent-emerald);">FREE</strong>` : esc(formatCurrency(shippingFee, sym))}</span>
            </div>
            ${freeThreshold > 0 && shippingFee > 0 ? `<div class="text-xs text-muted">Add ${esc(formatCurrency(freeThreshold - discountedSub, sym))} more for free shipping.</div>` : ""}
            <div style="display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid var(--border-color);padding-top:0.75rem;margin-top:0.25rem;font-size:1.15rem;font-weight:700;">
              <span>Total Payable</span>
              <span class="tnum">${esc(formatCurrency(total, sym))}</span>
            </div>
          </div>

          <button type="button" class="btn btn-dark btn-lg btn-block" id="place-order-btn" ${(submitting || hasStockIssue || (!codOk && !upiOk)) ? "disabled" : ""}>
            ${submitting ? `<span class="spinner" style="width:18px;height:18px;border-width:2px;"></span> Placing Order…` : `Place ${paymentMethod} Order · ${esc(formatCurrency(total, sym))}`}
          </button>
          <div class="text-xs text-muted" style="text-align:center;"><i class="bi bi-lock-fill"></i> Prices & inventory are verified atomically on submission.</div>
        </div>
      </aside>
    </div>
  `;

  // Bind field inputs while keeping focus cleanly
  document.querySelectorAll("[data-field]").forEach((input) => {
    input.addEventListener("input", () => {
      const k = input.dataset.field;
      touched.add(k);
      let val = input.value;
      if (k === "pinCode" || k === "phone" || k === "whatsappNumber") val = val.replace(/\D/g, "");
      if (k === "upiTransactionId") val = val.replace(/[^A-Za-z0-9]/g, "");
      input.value = val;
      form[k] = val;
      if (formErrors[k]) {
        delete formErrors[k];
        input.classList.remove("is-invalid");
      }
    });
  });

  const saveChk = document.getElementById("chk-save-addr");
  if (saveChk) saveChk.addEventListener("change", (e) => { form.saveAddressToProfile = e.target.checked; });

  const signInBtn = document.getElementById("chk-signin-btn");
  if (signInBtn) signInBtn.addEventListener("click", () => app.openAuthModal("login"));

  document.querySelectorAll('input[name="payMethod"]').forEach((r) => {
    r.addEventListener("change", () => { paymentMethod = r.value; renderCheckout(); });
  });

  const copyUpi = document.getElementById("copy-upi-btn");
  if (copyUpi) {
    copyUpi.addEventListener("click", async () => {
      const ok = await copyToClipboard(s.upiId);
      showToast(ok ? "UPI ID copied!" : "Copy failed.", ok ? "success" : "warning");
    });
  }

  document.querySelectorAll("[data-sum-dec]").forEach((b) => b.addEventListener("click", () => app.updateCartQty(b.dataset.sumDec, b.dataset.sumSz, -1)));
  document.querySelectorAll("[data-sum-inc]").forEach((b) => b.addEventListener("click", () => app.updateCartQty(b.dataset.sumInc, b.dataset.sumSz, 1)));
  document.querySelectorAll("[data-sum-rem]").forEach((b) => b.addEventListener("click", () => app.removeFromCart(b.dataset.sumRem, b.dataset.sumSz)));

  const couponForm = document.getElementById("coupon-form");
  if (couponForm) {
    couponForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      couponError = "";
      const code = document.getElementById("coupon-input").value.trim().toUpperCase();
      if (!code) return;
      const btn = document.getElementById("apply-coupon-btn");
      btn.disabled = true;
      btn.textContent = "Checking…";
      try {
        appliedCoupon = await validateCouponForCheckout(code, subtotal, sym);
        showToast(`Coupon ${appliedCoupon.code} applied!`, "success");
      } catch (err) {
        couponError = err.message || "Invalid coupon code.";
      }
      renderCheckout();
    });
  }
  const remCoupon = document.getElementById("remove-coupon-btn");
  if (remCoupon) {
    remCoupon.addEventListener("click", () => { appliedCoupon = null; couponError = ""; renderCheckout(); });
  }

  document.getElementById("place-order-btn").addEventListener("click", async () => {
    const check = validateCheckoutForm(form, paymentMethod);
    if (!check.valid) {
      formErrors = check.errors;
      showToast("Please fix the highlighted checkout fields.", "error");
      renderCheckout();
      return;
    }
    submitting = true;
    renderCheckout();
    try {
      const receipt = await createOrderAtomic({
        customerId: app.state.user ? app.state.user.uid : "GUEST",
        customerName: form.customerName.trim(),
        phone: form.phone.trim(),
        whatsappNumber: form.whatsappNumber.trim(),
        address: {
          street: form.street.trim(),
          landmark: form.landmark.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          pinCode: form.pinCode.trim()
        },
        cartItems: app.state.cart,
        couponCode: appliedCoupon && computeCouponDiscount(appliedCoupon.coupon, subtotal) > 0 ? appliedCoupon.code : "",
        paymentMethod,
        upiTransactionId: paymentMethod === "UPI" ? form.upiTransactionId.trim() : "",
        saveAddressToProfile: Boolean(app.state.user && form.saveAddressToProfile)
      });

      const receiptJson = JSON.stringify(receipt);
      try {
        sessionStorage.setItem("last_order_receipt", receiptJson);
        sessionStorage.setItem(`order_receipt_${receipt.orderId}`, receiptJson);
      } catch { /* ignore storage quota */ }
      app.clearCart();
      window.location.replace(`./order-success.html?orderId=${encodeURIComponent(receipt.orderId)}`);
    } catch (err) {
      showToast(err.message || "Could not place order. Please review your bag and retry.", "error", 5200);
      submitting = false;
      renderCheckout();
    }
  });

  if (activeElId) {
    const nextEl = document.getElementById(activeElId);
    if (nextEl && typeof nextEl.focus === "function") {
      nextEl.focus();
      try { if (typeof selStart === "number") nextEl.setSelectionRange(selStart, selStart); } catch { /* ignore */ }
    }
  }
}

renderCheckout();
app.onChange(() => {
  // Don't blow away focus while user types; only re-render on cart/auth/settings changes when not typing inside text input
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" && document.activeElement?.dataset?.field) return;
  renderCheckout();
});
