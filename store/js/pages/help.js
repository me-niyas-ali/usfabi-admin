// store/js/pages/help.js
// Dynamic Help & FAQ Center with live search, category filters, and single-open accordion.

import { createStoreApp } from "../components/storeShell.js";
import { esc, formatCurrency } from "../../../shared/utils/formatters.js";
import { buildWhatsAppUrl } from "../../../shared/utils/whatsapp.js";
import { installBootErrorCatcher } from "../../../shared/utils/dom.js";

const root = document.getElementById("page-content");
installBootErrorCatcher(root);

const TOPICS = [
  "All Topics",
  "Shipping & Delivery",
  "Payments",
  "Sizing & Products",
  "Returns & Exchanges",
  "Account & Checkout"
];

let queryText = "";
let activeTopic = "All Topics";
let openId = "q1";

root.innerHTML = `
  <section class="shop-header-band">
    <div class="container-store-md">
      <nav class="breadcrumb"><a href="./index.html">Home</a><span>/</span><span style="color:var(--text-primary);font-weight:500;">Help & FAQ</span></nav>
      <h1 style="font-size:clamp(2rem,3vw,2.6rem);margin-bottom:0.4rem;">Help Center & FAQs</h1>
      <p class="text-secondary text-sm" style="margin-bottom:1.25rem;">Answers about shipping, COD/UPI payments, sizing, and 7-day exchanges.</p>
      <div style="position:relative;max-width:480px;">
        <i class="bi bi-search" style="position:absolute;left:0.9rem;top:50%;transform:translateY(-50%);color:var(--text-muted);"></i>
        <input type="search" id="faq-search" class="input" placeholder="Search questions (e.g. shipping, UPI, exchange)…" style="padding-left:2.45rem;" />
      </div>
    </div>
  </section>

  <div class="container-store-md" style="padding-top:2rem;padding-bottom:4.5rem;">
    <div class="pill-bar" id="faq-topics" style="margin-bottom:1.5rem;"></div>
    <div id="faq-list" style="display:flex;flex-direction:column;gap:0.75rem;margin-bottom:2.5rem;"></div>
    <div id="faq-cta"></div>
  </div>
`;

const app = createStoreApp({ pageTitle: "Help & FAQ" });
root.dataset.mounted = "true";

document.getElementById("faq-search").addEventListener("input", (e) => {
  queryText = e.target.value;
  renderFaqs();
});

function getFaqs() {
  const s = app.state.storeSettings;
  const sym = s.currencySymbol || "₹";
  const thr = Math.max(0, Number(s.freeShippingThreshold) || 0);
  const fee = Math.max(0, Number(s.flatShippingFee) || 0);

  return [
    {
      id: "q1",
      topic: "Shipping & Delivery",
      q: "What are your shipping fees and free-delivery threshold?",
      a: thr > 0
        ? `Orders above ${formatCurrency(thr, sym)} qualify for FREE shipping. For orders below ${formatCurrency(thr, sym)}, a flat shipping fee of ${formatCurrency(fee, sym)} applies at checkout.`
        : fee === 0 ? "We currently offer complimentary free shipping on all orders." : `A flat shipping fee of ${formatCurrency(fee, sym)} applies to every order.`
    },
    {
      id: "q2",
      topic: "Shipping & Delivery",
      q: "How long does delivery take and how can I track my order?",
      a: "Orders are normally dispatched within 24–48 business hours and arrive within 3–7 business days depending on your city. Signed-in shoppers can track live status (Placed → Confirmed → Shipped → Delivered) under Account → Orders. Guest buyers receive updates via WhatsApp."
    },
    {
      id: "q3",
      topic: "Payments",
      q: "Which payment methods do you accept?",
      a: `${s.codEnabled !== false ? "Cash on Delivery (COD) is available. " : ""}${s.upiEnabled !== false ? "We also accept direct Manual UPI transfers via Google Pay, PhonePe, Paytm, and BHIM." : ""}`.trim() || "Payment options are shown live during checkout."
    },
    {
      id: "q4",
      topic: "Payments",
      q: "Why does my UPI order show 'Pending Verification'?",
      a: "Because manual UPI transfers are verified directly against our bank statement, your order stays marked Pending Verification until our team confirms your UTR reference number. Sending your prefilled WhatsApp receipt speeds up confirmation."
    },
    {
      id: "q5",
      topic: "Sizing & Products",
      q: "How do I view other colours of the same style?",
      a: "Every colourway has its own product page for accurate photography and stock. Open any product and use the 'More Colors' visual swatches to switch instantly between matching colourways."
    },
    {
      id: "q6",
      topic: "Sizing & Products",
      q: "Can I get notified when a sold-out size comes back in stock?",
      a: "Yes! On any product details page, use the Stock & Price Drop Alerts box to select your size and submit your email or WhatsApp number."
    },
    {
      id: "q7",
      topic: "Returns & Exchanges",
      q: "What is your return and size exchange policy?",
      a: "We accept return and size exchange requests within 7 days of delivery for unworn items with original tags intact. For hygiene reasons, socks and innerwear are non-returnable. Open Account → Orders on any Delivered order to submit a request."
    },
    {
      id: "q8",
      topic: "Account & Checkout",
      q: "Can I place an order without creating an account?",
      a: "Yes — guest checkout is supported! However, creating an account saves your delivery address, syncs your wishlist across devices, lets you review products, and unlocks live order tracking and online exchange requests."
    }
  ];
}

function renderFaqs() {
  const topicsEl = document.getElementById("faq-topics");
  topicsEl.innerHTML = TOPICS.map((t) => `
    <button type="button" class="pill-btn ${activeTopic === t ? "active" : ""}" data-topic="${esc(t)}">${esc(t)}</button>
  `).join("");
  topicsEl.querySelectorAll("[data-topic]").forEach((b) =>
    b.addEventListener("click", () => { activeTopic = b.dataset.topic; renderFaqs(); })
  );

  const needle = queryText.trim().toLowerCase();
  const filtered = getFaqs().filter((f) => {
    if (activeTopic !== "All Topics" && f.topic !== activeTopic) return false;
    if (!needle) return true;
    return f.q.toLowerCase().includes(needle) || f.a.toLowerCase().includes(needle) || f.topic.toLowerCase().includes(needle);
  });

  const listEl = document.getElementById("faq-list");
  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="card empty-state" style="padding:2.5rem 1rem;"><div class="empty-state-icon"><i class="bi bi-search"></i></div><h3>No matching answers</h3><p>Try a different keyword or reach out directly.</p></div>`;
  } else {
    listEl.innerHTML = filtered.map((f) => {
      const isOpen = openId === f.id;
      return `
        <div class="faq-item">
          <button type="button" class="faq-trigger" data-faq="${esc(f.id)}" aria-expanded="${isOpen}">
            <span>
              <span class="badge badge-neutral" style="margin-right:0.6rem;font-size:0.68rem;">${esc(f.topic)}</span>
              ${esc(f.q)}
            </span>
            <i class="bi ${isOpen ? "bi-dash-lg" : "bi-plus-lg"}" style="flex-shrink:0;"></i>
          </button>
          ${isOpen ? `<div class="faq-body">${esc(f.a)}</div>` : ""}
        </div>
      `;
    }).join("");
    listEl.querySelectorAll("[data-faq]").forEach((b) => {
      b.addEventListener("click", () => { openId = openId === b.dataset.faq ? "" : b.dataset.faq; renderFaqs(); });
    });
  }

  const s = app.state.storeSettings;
  const waUrl = s.whatsappNumber ? buildWhatsAppUrl(s.whatsappNumber, `Hi ${s.storeName || "US.FABI"}, I have a question.`) : "";
  document.getElementById("faq-cta").innerHTML = `
    <div class="card card-pad" style="background:var(--bg-obsidian);color:#FAF8F4;display:flex;align-items:center;justify-content:space-between;gap:1.25rem;flex-wrap:wrap;">
      <div>
        <h3 style="color:#FAF8F4;margin-bottom:0.25rem;">Still have a question?</h3>
        <p class="text-sm" style="color:rgba(250,248,244,0.74);">Our support team responds Mon–Sat, 10 AM – 7 PM IST.</p>
      </div>
      <div style="display:flex;gap:0.6rem;flex-wrap:wrap;">
        ${waUrl ? `<a href="${esc(waUrl)}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-sm"><i class="bi bi-whatsapp"></i> WhatsApp</a>` : ""}
        <a href="./contact.html" class="btn btn-gold btn-sm">Contact Us</a>
        <a href="./policies.html?type=shipping" class="btn btn-outline-light btn-sm">View Policies</a>
      </div>
    </div>
  `;
}

renderFaqs();
app.onChange(renderFaqs);
