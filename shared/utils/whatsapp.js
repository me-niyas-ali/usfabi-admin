// shared/utils/whatsapp.js
// Builds prefilled WhatsApp links for customer checkout confirmations and admin updates.

import { formatCurrency, toWhatsAppDigits } from "./formatters.js";

export function buildWhatsAppUrl(phoneNumber, message) {
  const digits = toWhatsAppDigits(phoneNumber);
  if (!digits) return "#";
  return `https://wa.me/${digits}?text=${encodeURIComponent(String(message || ""))}`;
}

export function buildCustomerOrderWhatsAppUrl(order, settings = {}) {
  const storeName = settings.storeName || "US.FABI";
  const storePhone = settings.whatsappNumber || settings.contactPhone || "";
  const sym = settings.currencySymbol || "₹";
  const addr = order?.address || {};
  const addressLine = [addr.street, addr.landmark, addr.city, addr.state, addr.pinCode]
    .filter(Boolean)
    .join(", ");

  const itemLines = (Array.isArray(order?.items) ? order.items : [])
    .map((item, idx) => {
      const lineTotal = (Number(item.price) || 0) * (Number(item.quantity) || 1);
      return `${idx + 1}. ${item.title || "Item"} (${item.color || "—"} | Size ${item.size || "—"}) × ${item.quantity || 1} — ${formatCurrency(lineTotal, sym)}`;
    })
    .join("\n");

  const lines = [
    `Hello *${storeName}*, I just placed an order!`,
    "",
    `*Order ID:* ${order?.orderId || "—"}`,
    `*Customer:* ${order?.customerName || "—"}`,
    `*Phone:* ${order?.phone || "—"}`,
    addressLine ? `*Delivery Address:* ${addressLine}` : "",
    "",
    "*Items:*",
    itemLines || "—",
    "",
    `Subtotal: ${formatCurrency(order?.subtotal || 0, sym)}`,
    Number(order?.discountAmount) > 0
      ? `Coupon (${order?.couponCode || "DISCOUNT"}): -${formatCurrency(order.discountAmount, sym)}`
      : "",
    `Shipping: ${Number(order?.shippingFee) > 0 ? formatCurrency(order.shippingFee, sym) : "FREE"}`,
    `*Total Payable:* ${formatCurrency(order?.total || 0, sym)}`,
    `*Payment Method:* ${order?.paymentMethod || "COD"}`,
    order?.paymentMethod === "UPI" && order?.upiTransactionId
      ? `*UPI UTR:* ${order.upiTransactionId} (Pending Verification)`
      : "",
    "",
    "Please confirm my order. Thank you!"
  ].filter((line, i, arr) => !(line === "" && arr[i - 1] === ""));

  return buildWhatsAppUrl(storePhone, lines.join("\n"));
}

export function buildAdminStatusWhatsAppUrl(order, status, settings = {}) {
  const storeName = settings.storeName || "US.FABI";
  const sym = settings.currencySymbol || "₹";
  const target = order?.whatsappNumber || order?.phone || "";
  const id = order?.orderId || order?.id || "—";
  const name = order?.customerName || "Customer";
  const total = formatCurrency(order?.total || 0, sym);

  const templates = {
    Confirmed: `Hi ${name}, great news! Your *${storeName}* order *${id}* (${total}) has been *Confirmed* and is being prepared for dispatch. Thank you for shopping with us!`,
    Shipped: `Hi ${name}, your *${storeName}* order *${id}* has been *Shipped* and is on its way to you! Reply here if you need tracking assistance.`,
    Delivered: `Hi ${name}, your *${storeName}* order *${id}* has been *Delivered*. We hope you love it! Feel free to leave a review or reach out if you need an exchange.`,
    Cancelled: `Hi ${name}, your *${storeName}* order *${id}* has been *Cancelled*.${order?.cancelReason ? ` Reason: ${order.cancelReason}.` : ""} Reply here if you have any questions or would like to reorder.`
  };

  const msg =
    templates[status] ||
    `Hi ${name}, here is an update regarding your *${storeName}* order *${id}*: Status is now *${status}*.`;

  return buildWhatsAppUrl(target, msg);
}

export function buildCustomerGreetingWhatsAppUrl(customer, settings = {}) {
  const storeName = settings.storeName || "US.FABI";
  const target = customer?.whatsappNumber || customer?.phone || "";
  const name = customer?.name || "there";
  return buildWhatsAppUrl(
    target,
    `Hi ${name}, greetings from *${storeName}*! Thank you for being a valued customer. Let us know if we can help you find anything from our latest collection.`
  );
}
