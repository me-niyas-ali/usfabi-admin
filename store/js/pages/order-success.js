// store/js/pages/order-success.js
// Order receipt confirmation with WhatsApp handoff, Firestore recovery for signed-in users, and print layout.

import { createStoreApp } from "../components/storeShell.js";
import { getOrderById } from "../../../shared/services/orderService.js";
import {
  esc,
  formatCurrency,
  formatDateTime,
  formatOrderStatusClass,
  getQueryParam,
  sanitizeUrl,
  copyToClipboard
} from "../../../shared/utils/formatters.js";
import { buildCustomerOrderWhatsAppUrl } from "../../../shared/utils/whatsapp.js";
import { showToast, installBootErrorCatcher } from "../../../shared/utils/dom.js";

const root = document.getElementById("page-content");
installBootErrorCatcher(root);

const orderId = getQueryParam("orderId");
let receipt = null;
let loaded = false;

const app = createStoreApp({ pageTitle: "Order Confirmed" });
root.dataset.mounted = "true";

async function loadReceipt() {
  try {
    const keyed = orderId ? sessionStorage.getItem(`order_receipt_${orderId}`) : null;
    const raw = keyed || sessionStorage.getItem("last_order_receipt");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!orderId || parsed.orderId === orderId) {
        receipt = parsed;
      }
    }
  } catch { /* ignore */ }

  if (!receipt && orderId && app.state.user) {
    try {
      const remote = await getOrderById(orderId);
      if (remote) receipt = remote;
    } catch { /* permission denied or missing */ }
  }
  loaded = true;
  renderReceipt();
}

function renderReceipt() {
  if (!loaded) {
    root.innerHTML = `<div class="container-store-md" style="padding:5rem 2rem;text-align:center;"><div class="spinner spinner-lg"></div></div>`;
    return;
  }

  if (!receipt) {
    root.innerHTML = `
      <div class="container-store-md" style="padding:5rem 2rem;">
        <div class="card empty-state">
          <div class="empty-state-icon"><i class="bi bi-shield-lock"></i></div>
          <h3>Order Receipt Unavailable</h3>
          <p>For customer privacy, guest receipts are only shown in the session where the order was placed. Sign in to view orders saved to your account.</p>
          <div style="display:flex;gap:0.75rem;flex-wrap:wrap;justify-content:center;">
            <a href="./account.html?tab=orders" class="btn btn-dark">My Orders</a>
            <a href="./shop.html" class="btn btn-outline">Continue Shopping</a>
          </div>
        </div>
      </div>
    `;
    return;
  }

  const s = app.state.storeSettings;
  const sym = s.currencySymbol || "₹";
  const addr = receipt.address || {};
  const waUrl = buildCustomerOrderWhatsAppUrl(receipt, s);
  const payBadge = receipt.paymentMethod === "UPI"
    ? (receipt.paymentVerified ? `<span class="badge badge-emerald">UPI Verified</span>` : `<span class="badge badge-gold">UPI — Pending Verification</span>`)
    : `<span class="badge badge-neutral">Cash on Delivery</span>`;

  root.innerHTML = `
    <div class="container-store-md" style="padding-bottom:4.5rem;">
      <div class="success-hero">
        <div class="success-check"><i class="bi bi-check-lg"></i></div>
        <h1 style="font-size:clamp(2rem,3vw,2.6rem);margin-bottom:0.45rem;">Thank You for Your Order</h1>
        <p class="text-secondary" style="margin-bottom:1rem;">We received your order and reserved your items.</p>
        <button type="button" class="btn btn-outline btn-sm mono" id="copy-order-id">
          Order ID: <strong>${esc(receipt.orderId)}</strong> <i class="bi bi-copy"></i>
        </button>
      </div>

      ${s.whatsappNumber ? `
        <div class="whatsapp-cta-card no-print" style="margin-bottom:1.75rem;">
          <div style="max-width:520px;">
            <div class="eyebrow" style="color:var(--accent-gold);margin-bottom:0.35rem;">Faster Dispatch</div>
            <h3 style="color:#FAF8F4;font-size:1.35rem;margin-bottom:0.3rem;">Confirm your order on WhatsApp</h3>
            <p class="text-sm" style="color:rgba(250,248,244,0.78);">Tap below to send your prefilled receipt directly to our team for instant confirmation${receipt.paymentMethod === "UPI" ? " and faster UPI verification" : ""}.</p>
          </div>
          <a href="${esc(waUrl)}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-lg">
            <i class="bi bi-whatsapp"></i> Confirm on WhatsApp
          </a>
        </div>
      ` : ""}

      <div class="card card-pad" id="printable-receipt">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;border-bottom:1px solid var(--border-color);padding-bottom:1.25rem;margin-bottom:1.25rem;">
          <div>
            <h2 style="font-size:1.5rem;">${esc(s.storeName || "US.FABI")}</h2>
            <div class="text-xs text-muted" style="margin-top:0.2rem;">Order placed ${esc(formatDateTime(receipt.createdAt || receipt.createdAtIso))}</div>
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
            <span class="status-pill ${formatOrderStatusClass(receipt.status || "Pending")}">${esc(receipt.status || "Pending")}</span>
            ${payBadge}
          </div>
        </div>

        <div class="form-grid-2" style="margin-bottom:1.5rem;font-size:0.88rem;">
          <div>
            <div class="eyebrow" style="margin-bottom:0.35rem;color:var(--text-muted);">Deliver To</div>
            <div class="fw-600">${esc(receipt.customerName)}</div>
            <div class="text-secondary">${esc(receipt.phone)}</div>
            <div class="text-secondary" style="margin-top:0.25rem;">${esc([addr.street, addr.landmark, addr.city, addr.state, addr.pinCode].filter(Boolean).join(", "))}</div>
          </div>
          <div>
            <div class="eyebrow" style="margin-bottom:0.35rem;color:var(--text-muted);">Payment Summary</div>
            <div>Method: <strong>${esc(receipt.paymentMethod || "COD")}</strong></div>
            ${receipt.upiTransactionId ? `<div>UTR: <span class="mono fw-600">${esc(receipt.upiTransactionId)}</span></div>` : ""}
            ${receipt.couponCode ? `<div>Coupon Applied: <span class="mono fw-600">${esc(receipt.couponCode)}</span></div>` : ""}
          </div>
        </div>

        <div class="clean-table-wrap" style="margin-bottom:1.25rem;">
          <table class="clean-table">
            <thead>
              <tr><th>Item</th><th>Size</th><th>Qty</th><th style="text-align:right;">Price</th><th style="text-align:right;">Total</th></tr>
            </thead>
            <tbody>
              ${(Array.isArray(receipt.items) ? receipt.items : []).map((i) => `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:0.65rem;">
                      ${i.imageUrl ? `<img src="${esc(sanitizeUrl(i.imageUrl))}" alt="" style="width:42px;height:52px;object-fit:cover;border-radius:4px;" />` : ""}
                      <div>
                        <div class="fw-600">${esc(i.title)}</div>
                        <div class="text-xs text-muted">${esc(i.color || "")}</div>
                      </div>
                    </div>
                  </td>
                  <td>${esc(i.size)}</td>
                  <td class="tnum">${i.quantity}</td>
                  <td style="text-align:right;" class="tnum">${esc(formatCurrency(i.price, sym))}</td>
                  <td style="text-align:right;" class="tnum fw-600">${esc(formatCurrency((Number(i.price) || 0) * (Number(i.quantity) || 1), sym))}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        <div style="max-width:300px;margin-left:auto;display:flex;flex-direction:column;gap:0.45rem;font-size:0.9rem;">
          <div style="display:flex;justify-content:space-between;"><span class="text-secondary">Subtotal</span><span class="tnum">${esc(formatCurrency(receipt.subtotal || 0, sym))}</span></div>
          ${Number(receipt.discountAmount) > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--accent-emerald);"><span>Discount</span><span class="tnum">−${esc(formatCurrency(receipt.discountAmount, sym))}</span></div>` : ""}
          <div style="display:flex;justify-content:space-between;"><span class="text-secondary">Shipping</span><span class="tnum">${Number(receipt.shippingFee) > 0 ? esc(formatCurrency(receipt.shippingFee, sym)) : "FREE"}</span></div>
          <div style="display:flex;justify-content:space-between;border-top:1px solid var(--border-color);padding-top:0.6rem;font-size:1.1rem;font-weight:700;"><span>Total Payable</span><span class="tnum">${esc(formatCurrency(receipt.total || 0, sym))}</span></div>
        </div>
      </div>

      <div class="no-print" style="display:flex;justify-content:center;gap:0.75rem;flex-wrap:wrap;margin-top:1.75rem;">
        <a href="./account.html?tab=orders" class="btn btn-dark"><i class="bi bi-box-seam"></i> Track Order</a>
        <button type="button" class="btn btn-outline" id="print-receipt-btn"><i class="bi bi-printer"></i> Print Receipt</button>
        <a href="./shop.html" class="btn btn-outline">Continue Shopping</a>
      </div>
    </div>
  `;

  document.getElementById("copy-order-id").addEventListener("click", async () => {
    const ok = await copyToClipboard(receipt.orderId);
    showToast(ok ? "Order ID copied!" : "Copy failed.", ok ? "success" : "warning");
  });
  document.getElementById("print-receipt-btn").addEventListener("click", () => window.print());
}

app.onChange(() => {
  if (app.state.authReady && !loaded) loadReceipt();
  else if (loaded && !receipt && app.state.user) loadReceipt();
});
loadReceipt();
