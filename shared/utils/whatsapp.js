// shared/utils/whatsapp.js
// Builds prefilled wa.me URLs for customer checkout, support, and admin order updates.

import { formatCurrency, toWhatsAppDigits } from "./formatters.js";

export function buildWhatsAppUrl(phoneNumber, message) {
  const digits = toWhatsAppDigits(phoneNumber);
  if (!digits) return "#";
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Customer -> Store order confirmation message (Order Success Page).
 */
export function buildCustomerOrderWhatsAppUrl(order, settings = {}) {
  const symbol = settings.currencySymbol || "₹";
  const storeName = settings.storeName || "Store";
  const addr = order.address || {};
  const addressLine = [addr.street, addr.landmark, addr.city, addr.state, addr.pinCode]
    .filter(Boolean)
    .join(", ");

  const itemLines = (order.items || [])
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.title}${item.color ? ` (${item.color})` : ""} | Size: ${item.size} | Qty: ${item.quantity} | ${formatCurrency(item.price * item.quantity, symbol)}`
    )
    .join("\n");

  const lines = [
    `Hello *${storeName}*, I have placed an order!`,
    ``,
    `*Order ID:* ${order.orderId}`,
    `*Customer:* ${order.customerName}`,
    `*Phone:* ${order.phone}`,
    `*Delivery Address:* ${addressLine}`,
    ``,
    `*Items Ordered:*`,
    itemLines,
    ``,
    `*Subtotal:* ${formatCurrency(order.subtotal, symbol)}`,
    order.couponCode
      ? `*Coupon (${order.couponCode}):* -${formatCurrency(order.discountAmount, symbol)}`
      : null,
    `*Shipping:* ${Number(order.shippingFee) === 0 ? "FREE" : formatCurrency(order.shippingFee, symbol)}`,
    `*Total Payable:* ${formatCurrency(order.total, symbol)}`,
    `*Payment Method:* ${order.paymentMethod}`,
    order.paymentMethod === "UPI" && order.upiTransactionId
      ? `*UPI UTR:* ${order.upiTransactionId} (Pending Verification)`
      : null,
    ``,
    `Please confirm my order. Thank you!`
  ].filter((line) => line !== null);

  return buildWhatsAppUrl(settings.whatsappNumber, lines.join("\n"));
}

/**
 * Admin -> Customer status update message (Admin Orders Page).
 */
export function buildAdminStatusWhatsAppUrl(order, status, settings = {}) {
  const symbol = settings.currencySymbol || "₹";
  const storeName = settings.storeName || "our store";
  const targetPhone = order.whatsappNumber || order.phone;

  const templates = {
    Confirmed: `Hi ${order.customerName}, your order *${order.orderId}* (${formatCurrency(order.total, symbol)}) at *${storeName}* has been *CONFIRMED*! We are preparing your items for dispatch.`,
    Shipped: `Hi ${order.customerName}, great news! Your order *${order.orderId}* from *${storeName}* has been *SHIPPED*. You will receive delivery updates shortly.`,
    Delivered: `Hi ${order.customerName}, your order *${order.orderId}* from *${storeName}* has been *DELIVERED*. Thank you for shopping with us! We would love your review.`,
    Cancelled: `Hi ${order.customerName}, your order *${order.orderId}* at *${storeName}* has been *CANCELLED*. Please reply here if you need any assistance or wish to reorder.`
  };

  const message =
    templates[status] ||
    `Hi ${order.customerName}, regarding your order *${order.orderId}* at *${storeName}* (Status: ${status}).`;

  return buildWhatsAppUrl(targetPhone, message);
}

/**
 * Admin -> Customer friendly greeting (Admin Customers Page).
 */
export function buildCustomerGreetingWhatsAppUrl(customer, settings = {}) {
  const storeName = settings.storeName || "our store";
  const msg = `Hi ${customer.name || "there"}, greetings from *${storeName}*! Thank you for being a valued customer. Let us know if we can help you find anything new today.`;
  return buildWhatsAppUrl(customer.whatsappNumber || customer.phone, msg);
}
