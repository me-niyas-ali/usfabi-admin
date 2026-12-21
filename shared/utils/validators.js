// shared/utils/validators.js
// Reusable client-side validation matching Firestore Security Rules.

import { sanitizeUrl } from "./formatters.js";

export function isValidEmail(email = "") {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

export function isValidIndianPhone(phone = "") {
  const digits = String(phone).replace(/\D/g, "");
  if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits);
  if (digits.length === 12 && digits.startsWith("91")) return /^[6-9]\d{9}$/.test(digits.slice(2));
  if (digits.length === 11 && digits.startsWith("0")) return /^[6-9]\d{9}$/.test(digits.slice(1));
  return false;
}

export function isValidPinCode(pin = "") {
  return /^\d{6}$/.test(String(pin).trim());
}

export function isValidUtr(utr = "") {
  return /^[A-Za-z0-9]{8,30}$/.test(String(utr).trim());
}

/**
 * Validates checkout form input before calling atomic checkout transaction.
 */
export function validateCheckoutForm(form, paymentMethod) {
  const errors = {};
  if (!String(form.customerName || "").trim() || form.customerName.trim().length < 2) {
    errors.customerName = "Please enter your full name.";
  }
  if (!isValidIndianPhone(form.phone)) {
    errors.phone = "Enter a valid 10-digit Indian mobile number.";
  }
  if (form.whatsappNumber && !isValidIndianPhone(form.whatsappNumber)) {
    errors.whatsappNumber = "Enter a valid 10-digit WhatsApp number or leave blank.";
  }
  if (!String(form.street || "").trim()) {
    errors.street = "Street address is required.";
  }
  if (!String(form.city || "").trim()) {
    errors.city = "City is required.";
  }
  if (!String(form.state || "").trim()) {
    errors.state = "State is required.";
  }
  if (!isValidPinCode(form.pinCode)) {
    errors.pinCode = "Enter a valid 6-digit PIN code.";
  }
  if (paymentMethod === "UPI" && !isValidUtr(form.upiTransactionId)) {
    errors.upiTransactionId = "Enter a valid UPI Transaction ID / UTR (8–30 letters or digits).";
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
}

/**
 * Validates product data before saving to Firestore.
 * Enforces size-only variations and single color per product document.
 */
export function validateProductForm(product) {
  const errors = {};
  if (!String(product.title || "").trim()) {
    errors.title = "Product title is required.";
  }
  if (!String(product.category || "").trim()) {
    errors.category = "Category is required.";
  }
  if (!String(product.color || "").trim()) {
    errors.color = "Single colour name is required (each colour is a separate product).";
  }
  if (!String(product.styleCode || "").trim()) {
    errors.styleCode = "Style code is required to link matching colours.";
  }
  const price = Number(product.price);
  if (Number.isNaN(price) || price <= 0) {
    errors.price = "Price must be greater than 0.";
  }

  const validUrls = (product.imageUrls || [])
    .map((u) => sanitizeUrl(u))
    .filter(Boolean);
  if (validUrls.length === 0) {
    errors.imageUrls = "Add at least one valid HTTPS product image URL.";
  }

  const sizes = product.sizes || {};
  const sizeKeys = Object.keys(sizes);
  if (sizeKeys.length === 0) {
    errors.sizes = "Add at least one size option.";
  } else {
    for (const [sizeLabel, qty] of Object.entries(sizes)) {
      const n = Number(qty);
      if (!Number.isInteger(n) || n < 0) {
        errors.sizes = `Stock for size "${sizeLabel}" must be a whole number (0 or more).`;
        break;
      }
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
}

/**
 * Validates coupon form input.
 */
export function validateCouponForm(coupon) {
  const errors = {};
  const code = String(coupon.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) {
    errors.code = "Code must be 3–20 uppercase letters or numbers.";
  }
  if (!["percent", "flat"].includes(coupon.type)) {
    errors.type = "Invalid discount type.";
  }
  const val = Number(coupon.value);
  if (Number.isNaN(val) || val <= 0) {
    errors.value = "Discount value must be greater than 0.";
  }
  if (coupon.type === "percent" && val > 100) {
    errors.value = "Percentage discount cannot exceed 100%.";
  }
  if (Number(coupon.minOrderAmount) < 0) {
    errors.minOrderAmount = "Minimum order amount cannot be negative.";
  }
  if (Number(coupon.usageLimit) < 0) {
    errors.usageLimit = "Usage limit cannot be negative (0 = unlimited).";
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
}
