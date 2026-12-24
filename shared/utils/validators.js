// shared/utils/validators.js
// Input validation helpers shared by Storefront and Admin Studio.

import { sanitizeUrl } from "./formatters.js";

export function isValidEmail(email = "") {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

export function isValidIndianPhone(phone = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits);
  if (digits.length === 12 && digits.startsWith("91")) return /^[6-9]\d{9}$/.test(digits.slice(2));
  if (digits.length === 11 && digits.startsWith("0")) return /^[6-9]\d{9}$/.test(digits.slice(1));
  return false;
}

export function isValidPinCode(pin = "") {
  return /^\d{6}$/.test(String(pin || "").trim());
}

export function isValidUtr(utr = "") {
  return /^[A-Za-z0-9]{8,30}$/.test(String(utr || "").trim());
}

export function validateCheckoutForm(form = {}, paymentMethod = "COD") {
  const errors = {};
  const name = String(form.customerName || "").trim();
  const phone = String(form.phone || "").trim();
  const whatsapp = String(form.whatsappNumber || "").trim();
  const street = String(form.street || "").trim();
  const city = String(form.city || "").trim();
  const state = String(form.state || "").trim();
  const pinCode = String(form.pinCode || "").trim();
  const utr = String(form.upiTransactionId || "").trim();

  if (name.length < 2) errors.customerName = "Please enter your full name (at least 2 characters).";
  if (!isValidIndianPhone(phone)) errors.phone = "Enter a valid 10-digit Indian mobile number.";
  if (whatsapp && !isValidIndianPhone(whatsapp)) errors.whatsappNumber = "Enter a valid 10-digit WhatsApp number or leave blank.";
  if (street.length < 5) errors.street = "Please enter a complete street address.";
  if (city.length < 2) errors.city = "Please enter your city.";
  if (state.length < 2) errors.state = "Please select or enter your state.";
  if (!isValidPinCode(pinCode)) errors.pinCode = "Enter a valid 6-digit PIN code.";

  if (paymentMethod === "UPI" && !isValidUtr(utr)) {
    errors.upiTransactionId = "Enter a valid 8–30 character alphanumeric UTR / Transaction ID.";
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateProductForm(product = {}) {
  const errors = {};
  if (!String(product.title || "").trim()) errors.title = "Product title is required.";
  if (!String(product.category || "").trim()) errors.category = "Category is required.";
  if (!String(product.color || "").trim()) errors.color = "Single colour name is required.";
  if (!String(product.styleCode || "").trim()) errors.styleCode = "Style code is required to group sibling colourways.";

  const price = Number(product.price);
  if (!Number.isFinite(price) || price <= 0) errors.price = "Enter a valid positive price.";

  const validImgs = (Array.isArray(product.imageUrls) ? product.imageUrls : [])
    .map((u) => sanitizeUrl(u))
    .filter(Boolean);
  if (validImgs.length === 0) errors.imageUrls = "Provide at least one valid http/https image URL.";

  const entries = Object.entries(product.sizes || {});
  if (entries.length === 0) {
    errors.sizes = "Add at least one size.";
  } else {
    for (const [size, qty] of entries) {
      const n = Number(qty);
      if (!Number.isInteger(n) || n < 0) {
        errors.sizes = `Stock for size "${size}" must be a whole number (0 or higher).`;
        break;
      }
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateCouponForm(coupon = {}) {
  const errors = {};
  const code = String(coupon.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) {
    errors.code = "Code must be 3–20 uppercase letters or digits (no spaces).";
  }

  const type = coupon.type === "flat" ? "flat" : "percent";
  const value = Number(coupon.value);
  if (!Number.isFinite(value) || value <= 0) {
    errors.value = "Discount value must be greater than 0.";
  } else if (type === "percent" && value > 100) {
    errors.value = "Percentage discount cannot exceed 100%.";
  }

  const minOrder = Number(coupon.minOrderAmount || 0);
  if (!Number.isFinite(minOrder) || minOrder < 0) {
    errors.minOrderAmount = "Minimum order amount cannot be negative.";
  }

  const limit = Number(coupon.usageLimit || 0);
  if (!Number.isInteger(limit) || limit < 0) {
    errors.usageLimit = "Usage limit must be a whole number (0 for unlimited).";
  }

  return { valid: Object.keys(errors).length === 0, errors };
}
