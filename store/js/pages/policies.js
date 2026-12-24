// store/js/pages/policies.js
// Store Policies page with dynamic store name/currency/shipping rules and tab sync.

import { createStoreApp } from "../components/storeShell.js";
import { esc, formatCurrency, getQueryParam } from "../../../shared/utils/formatters.js";
import { installBootErrorCatcher } from "../../../shared/utils/dom.js";

const root = document.getElementById("page-content");
installBootErrorCatcher(root);

function normalizeType(raw) {
  const t = String(raw || "").toLowerCase();
  if (["return", "returns", "exchange", "exchanges"].includes(t)) return "returns";
  if (["refund", "refunds"].includes(t)) return "refund";
  if (t === "privacy") return "privacy";
  if (t === "terms") return "terms";
  return "shipping";
}

let activeType = normalizeType(getQueryParam("type"));

const TABS = [
  { key: "shipping", label: "Shipping Policy" },
  { key: "returns", label: "Returns & Exchanges" },
  { key: "refund", label: "Refund Policy" },
  { key: "privacy", label: "Privacy Policy" },
  { key: "terms", label: "Terms & Conditions" }
];

root.innerHTML = `
  <section class="shop-header-band">
    <div class="container-store-md">
      <nav class="breadcrumb"><a href="./index.html">Home</a><span>/</span><span style="color:var(--text-primary);font-weight:500;">Policies</span></nav>
      <h1 style="font-size:clamp(2rem,3vw,2.6rem);margin-bottom:0.35rem;">Store Policies</h1>
      <p class="text-secondary text-sm">Clear shipping, return, privacy, and service terms.</p>
    </div>
  </section>
  <div class="container-store-md" style="padding-top:2rem;padding-bottom:4.5rem;">
    <div class="pill-bar" id="policy-tabs" style="margin-bottom:1.5rem;"></div>
    <article class="card card-pad" id="policy-content" style="line-height:1.72;font-size:0.93rem;"></article>
  </div>
`;

const app = createStoreApp({ pageTitle: "Store Policies" });
root.dataset.mounted = "true";

function renderPolicy() {
  const s = app.state.storeSettings;
  const name = s.storeName || "US.FABI";
  const sym = s.currencySymbol || "₹";
  const thr = Math.max(0, Number(s.freeShippingThreshold) || 0);
  const fee = Math.max(0, Number(s.flatShippingFee) || 0);

  const tabsEl = document.getElementById("policy-tabs");
  tabsEl.innerHTML = TABS.map((t) => `
    <button type="button" class="pill-btn ${activeType === t.key ? "active" : ""}" data-type="${t.key}">${esc(t.label)}</button>
  `).join("");
  tabsEl.querySelectorAll("[data-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeType = btn.dataset.type;
      window.history.replaceState({}, "", `${window.location.pathname}?type=${activeType}`);
      renderPolicy();
    });
  });

  const sections = {
    shipping: `
      <h2 style="font-size:1.55rem;margin-bottom:1rem;">Shipping Policy</h2>
      <ul style="padding-left:1.25rem;display:flex;flex-direction:column;gap:0.65rem;color:var(--text-secondary);">
        <li><strong style="color:var(--text-primary);">Rates:</strong> ${thr > 0 ? `Orders of ${esc(formatCurrency(thr, sym))} or more ship FREE. Orders below that threshold carry a flat shipping fee of ${esc(formatCurrency(fee, sym))}.` : fee === 0 ? "Free shipping on all orders." : `Flat shipping fee of ${esc(formatCurrency(fee, sym))} per order.`}</li>
        <li><strong style="color:var(--text-primary);">Dispatch Time:</strong> In-stock orders are processed within 24–48 business hours. Orders placed on weekends or public holidays ship the next business day.</li>
        <li><strong style="color:var(--text-primary);">Delivery Window:</strong> Estimated delivery across India is 3–7 business days depending on PIN code serviceability.</li>
        <li><strong style="color:var(--text-primary);">Tracking:</strong> Signed-in customers can view live milestones under Account → Orders. Guest orders receive status updates via WhatsApp.</li>
      </ul>
    `,
    returns: `
      <h2 style="font-size:1.55rem;margin-bottom:1rem;">Returns & Size Exchanges</h2>
      <ul style="padding-left:1.25rem;display:flex;flex-direction:column;gap:0.65rem;color:var(--text-secondary);">
        <li><strong style="color:var(--text-primary);">Eligibility Window:</strong> Submit requests within 7 days of delivery for unworn, unwashed items with original tags intact.</li>
        <li><strong style="color:var(--text-primary);">Non-Returnable Items:</strong> For hygiene reasons, socks and innerwear are not eligible for return or exchange unless received defective.</li>
        <li><strong style="color:var(--text-primary);">How to Request:</strong> Open Account → Orders on any Delivered order and select Return / Exchange to choose an available size or colourway.</li>
      </ul>
    `,
    refund: `
      <h2 style="font-size:1.55rem;margin-bottom:1rem;">Refund Policy</h2>
      <ul style="padding-left:1.25rem;display:flex;flex-direction:column;gap:0.65rem;color:var(--text-secondary);">
        <li><strong style="color:var(--text-primary);">Approval & Inspection:</strong> Once your returned parcel passes quality inspection, approved refunds are initiated within 3–5 business days.</li>
        <li><strong style="color:var(--text-primary);">Payment Method:</strong> Verified UPI orders are refunded to the originating UPI account. COD refunds are issued via bank transfer/UPI after confirming details on WhatsApp.</li>
        <li><strong style="color:var(--text-primary);">Shipping Charges:</strong> Original flat shipping charges are non-refundable except for defective or incorrect items shipped by ${esc(name)}.</li>
      </ul>
    `,
    privacy: `
      <h2 style="font-size:1.55rem;margin-bottom:1rem;">Privacy Policy</h2>
      <ul style="padding-left:1.25rem;display:flex;flex-direction:column;gap:0.65rem;color:var(--text-secondary);">
        <li><strong style="color:var(--text-primary);">Data Collected:</strong> ${esc(name)} stores only the name, email, phone/WhatsApp number, and shipping address required to fulfill orders and manage your wishlist or account.</li>
        <li><strong style="color:var(--text-primary);">Security:</strong> Authentication and order storage are powered by Google Firebase with role-based security rules protecting customer profiles and orders.</li>
        <li><strong style="color:var(--text-primary);">No Data Resale:</strong> We never sell or rent customer contact details to third parties.</li>
      </ul>
    `,
    terms: `
      <h2 style="font-size:1.55rem;margin-bottom:1rem;">Terms & Conditions</h2>
      <ul style="padding-left:1.25rem;display:flex;flex-direction:column;gap:0.65rem;color:var(--text-secondary);">
        <li><strong style="color:var(--text-primary);">Pricing & Stock:</strong> All prices are listed in ${esc(s.currency || "INR")} (${esc(sym)}) and verified live against inventory at checkout.</li>
        <li><strong style="color:var(--text-primary);">Manual UPI Verification:</strong> UPI orders remain unconfirmed until our team verifies the submitted UTR reference number.</li>
        <li><strong style="color:var(--text-primary);">Order Cancellation:</strong> ${esc(name)} reserves the right to cancel unverified or stock-affected orders and notify you promptly.</li>
      </ul>
    `
  };

  document.getElementById("policy-content").innerHTML = `
    ${sections[activeType] || sections.shipping}
    <hr class="divider" style="margin:1.75rem 0;" />
    <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
      <span class="text-sm text-secondary">Questions about this policy?</span>
      <a href="./contact.html" class="btn btn-dark btn-sm">Contact Support</a>
    </div>
  `;
}

renderPolicy();
app.onChange(renderPolicy);
