// store/js/pages/contact.js
// Desktop 2-column Contact Support page with direct WhatsApp/tel/mailto cards and inquiry builder.

import { createStoreApp } from "../components/storeShell.js";
import { esc } from "../../../shared/utils/formatters.js";
import { buildWhatsAppUrl } from "../../../shared/utils/whatsapp.js";
import { showToast, installBootErrorCatcher } from "../../../shared/utils/dom.js";

const root = document.getElementById("page-content");
installBootErrorCatcher(root);

root.innerHTML = `
  <section class="shop-header-band">
    <div class="container-store-lg">
      <nav class="breadcrumb"><a href="./index.html">Home</a><span>/</span><span style="color:var(--text-primary);font-weight:500;">Contact Us</span></nav>
      <h1 style="font-size:clamp(2rem,3vw,2.6rem);margin-bottom:0.35rem;">Get in Touch</h1>
      <p class="text-secondary text-sm">Reach out for sizing help, order confirmation, returns, or wholesale inquiries.</p>
    </div>
  </section>

  <div class="container-store-lg" style="padding-top:2.25rem;padding-bottom:4.5rem;">
    <div style="display:grid;grid-template-columns:minmax(280px,1fr) minmax(0,1.4fr);gap:2rem;align-items:start;" id="contact-grid">
      <div id="contact-channels"></div>
      <div class="card card-pad">
        <h2 style="font-size:1.45rem;margin-bottom:0.35rem;">Send a Message</h2>
        <p class="text-sm text-secondary" style="margin-bottom:1.25rem;">Compose your message once and launch WhatsApp or your email app prefilled.</p>
        <form id="contact-form" style="display:flex;flex-direction:column;gap:0.95rem;">
          <div class="form-grid-2">
            <div class="field">
              <label class="field-label" for="cnt-name">Your Name<span class="req">*</span></label>
              <input type="text" id="cnt-name" class="input" required placeholder="Full name" />
            </div>
            <div class="field">
              <label class="field-label" for="cnt-contact">Phone or Email</label>
              <input type="text" id="cnt-contact" class="input" placeholder="+91 / email" />
            </div>
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label class="field-label" for="cnt-topic">Topic</label>
              <select id="cnt-topic" class="select">
                <option>Order Status / Tracking</option>
                <option>UPI Payment Verification</option>
                <option>Sizing & Product Question</option>
                <option>Return or Size Exchange</option>
                <option>Bulk / Collaboration</option>
                <option>General Feedback</option>
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="cnt-order">Order ID (optional)</label>
              <input type="text" id="cnt-order" class="input mono" placeholder="STORE-YYMMDD-XXXX" style="text-transform:uppercase;" />
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="cnt-message">Message<span class="req">*</span></label>
            <textarea id="cnt-message" class="textarea" required style="min-height:115px;" placeholder="How can we help you?"></textarea>
          </div>
          <div style="display:flex;gap:0.75rem;flex-wrap:wrap;">
            <button type="button" class="btn btn-whatsapp" id="send-wa-btn"><i class="bi bi-whatsapp"></i> Send via WhatsApp</button>
            <button type="button" class="btn btn-outline" id="send-mail-btn"><i class="bi bi-envelope"></i> Send via Email</button>
          </div>
        </form>
      </div>
    </div>
  </div>
`;

const styleTag = document.createElement("style");
styleTag.textContent = `@media (max-width: 900px) { #contact-grid { grid-template-columns: 1fr !important; } }`;
document.head.appendChild(styleTag);

const app = createStoreApp({ pageTitle: "Contact Us" });
root.dataset.mounted = "true";

document.getElementById("cnt-order").addEventListener("input", (e) => {
  e.target.value = e.target.value.toUpperCase();
});

function buildMessage() {
  const name = document.getElementById("cnt-name").value.trim();
  const contact = document.getElementById("cnt-contact").value.trim();
  const topic = document.getElementById("cnt-topic").value;
  const orderId = document.getElementById("cnt-order").value.trim();
  const msg = document.getElementById("cnt-message").value.trim();
  if (!name || !msg) {
    showToast("Please enter your name and message.", "warning");
    return null;
  }
  const lines = [
    `Hello ${app.state.storeSettings.storeName || "US.FABI"},`,
    `Topic: ${topic}`,
    orderId ? `Order ID: ${orderId}` : "",
    `Name: ${name}`,
    contact ? `Contact: ${contact}` : "",
    "",
    msg
  ].filter((l, i, arr) => !(l === "" && arr[i - 1] === ""));
  return { subject: `[${topic}] ${orderId ? orderId + " — " : ""}${name}`, body: lines.join("\n") };
}

document.getElementById("send-wa-btn").addEventListener("click", () => {
  const wa = app.state.storeSettings.whatsappNumber;
  if (!wa) { showToast("WhatsApp support number is not configured yet.", "warning"); return; }
  const payload = buildMessage();
  if (!payload) return;
  window.open(buildWhatsAppUrl(wa, payload.body), "_blank", "noopener");
});

document.getElementById("send-mail-btn").addEventListener("click", () => {
  const email = app.state.storeSettings.contactEmail;
  if (!email) { showToast("Support email is not configured yet.", "warning"); return; }
  const payload = buildMessage();
  if (!payload) return;
  window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(payload.subject)}&body=${encodeURIComponent(payload.body)}`;
});

let prefilled = false;
function renderChannels() {
  const s = app.state.storeSettings;
  if (!prefilled && app.state.user) {
    prefilled = true;
    const n = document.getElementById("cnt-name");
    const c = document.getElementById("cnt-contact");
    if (!n.value) n.value = app.state.userProfile?.name || app.state.user.displayName || "";
    if (!c.value) c.value = app.state.userProfile?.phone || app.state.user.email || "";
  }
  document.getElementById("send-wa-btn").disabled = !s.whatsappNumber;
  document.getElementById("send-mail-btn").disabled = !s.contactEmail;

  document.getElementById("contact-channels").innerHTML = `
    <div style="display:flex;flex-direction:column;gap:1rem;">
      <div class="card card-pad" style="display:flex;flex-direction:column;gap:1rem;">
        <h3 style="font-size:1.25rem;">Direct Support Channels</h3>
        ${s.whatsappNumber ? `
          <a href="${esc(buildWhatsAppUrl(s.whatsappNumber, `Hi ${s.storeName || "US.FABI"}!`))}" target="_blank" rel="noopener" style="display:flex;align-items:center;gap:0.85rem;padding:0.75rem;border:1px solid var(--border-color);border-radius:var(--radius-sm);">
            <div class="trust-icon" style="background:rgba(27,122,71,0.12);color:#1B7A47;"><i class="bi bi-whatsapp"></i></div>
            <div><div class="fw-600 text-sm">WhatsApp Concierge</div><div class="text-xs text-secondary">${esc(s.whatsappNumber)}</div></div>
          </a>
        ` : ""}
        ${s.contactPhone ? `
          <a href="tel:${esc(s.contactPhone)}" style="display:flex;align-items:center;gap:0.85rem;padding:0.75rem;border:1px solid var(--border-color);border-radius:var(--radius-sm);">
            <div class="trust-icon"><i class="bi bi-telephone"></i></div>
            <div><div class="fw-600 text-sm">Phone Support</div><div class="text-xs text-secondary">${esc(s.contactPhone)}</div></div>
          </a>
        ` : ""}
        ${s.contactEmail ? `
          <a href="mailto:${esc(s.contactEmail)}" style="display:flex;align-items:center;gap:0.85rem;padding:0.75rem;border:1px solid var(--border-color);border-radius:var(--radius-sm);">
            <div class="trust-icon"><i class="bi bi-envelope"></i></div>
            <div><div class="fw-600 text-sm">Email Desk</div><div class="text-xs text-secondary">${esc(s.contactEmail)}</div></div>
          </a>
        ` : ""}
        ${s.storeAddress ? `
          <div style="display:flex;align-items:flex-start;gap:0.85rem;padding:0.75rem;border:1px solid var(--border-color);border-radius:var(--radius-sm);">
            <div class="trust-icon"><i class="bi bi-geo-alt"></i></div>
            <div><div class="fw-600 text-sm">Dispatch Address</div><div class="text-xs text-secondary" style="line-height:1.5;">${esc(s.storeAddress)}</div></div>
          </div>
        ` : ""}
        <div class="alert alert-neutral text-xs"><i class="bi bi-clock"></i><span><strong>Support Hours:</strong> Mon–Sat, 10:00 AM – 7:00 PM IST</span></div>
        <a href="./help.html" class="btn btn-outline btn-sm">Browse Help & FAQ</a>
      </div>
    </div>
  `;
}

renderChannels();
app.onChange(renderChannels);
