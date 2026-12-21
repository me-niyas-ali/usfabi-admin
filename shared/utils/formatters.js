// shared/utils/formatters.js
// Formatting, normalization, order ID generation, and size-only stock helpers.

/**
 * Category-adaptive size presets.
 * Variations are strictly SIZE-ONLY (each color is a separate product document).
 */
export const CATEGORY_SIZE_PRESETS = {
  "T-Shirts": ["S", "M", "L", "XL", "XXL"],
  "T-Shirt": ["S", "M", "L", "XL", "XXL"],
  "Shirts": ["S", "M", "L", "XL", "XXL"],
  "Pants": ["28", "30", "32", "34", "36", "38"],
  "Jeans": ["28", "30", "32", "34", "36", "38"],
  "Socks": ["Free Size"]
};

export function getDefaultSizesForCategory(category = "") {
  const key = Object.keys(CATEGORY_SIZE_PRESETS).find(
    (k) => k.toLowerCase() === String(category).trim().toLowerCase()
  );
  return key ? CATEGORY_SIZE_PRESETS[key] : ["S", "M", "L", "XL", "XXL"];
}

/**
 * Formats a numeric amount using the store's dynamic currency symbol.
 */
export function formatCurrency(amount, currencySymbol = "₹") {
  const num = Number(amount) || 0;
  return `${currencySymbol}${num.toLocaleString("en-IN", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
}

/**
 * Converts Firestore Timestamp, Date, or ISO string to a JS Date safely.
 */
export function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  if (value instanceof Date) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Formats a timestamp into a readable date string (e.g., 21 Dec 2026, 09:30 AM).
 */
export function formatDateTime(value, includeTime = true) {
  const d = toDate(value);
  if (!d) return "—";
  const options = {
    day: "2-digit",
    month: "short",
    year: "numeric"
  };
  if (includeTime) {
    options.hour = "2-digit";
    options.minute = "2-digit";
  }
  return d.toLocaleString("en-IN", options);
}

/**
 * Normalizes an Indian mobile number to +91XXXXXXXXXX format.
 * Returns "" if empty, or the cleaned digits with +91 prefix when 10 digits are detected.
 */
export function normalizeIndianPhone(input = "") {
  const digits = String(input).replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `+91${digits.slice(1)}`;
  return `+${digits}`;
}

/**
 * Strips non-digits for wa.me links (e.g., 919876543210).
 */
export function toWhatsAppDigits(phone = "") {
  const normalized = normalizeIndianPhone(phone);
  return normalized.replace(/\D/g, "");
}

/**
 * Generates a readable unique Order ID in the format: STORE-YYMMDD-XXXX
 */
export function generateOrderId(prefix = "STORE") {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excludes ambiguous O/0/I/1
  let randomPart = "";
  const array = new Uint32Array(4);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(array);
    for (let i = 0; i < 4; i++) {
      randomPart += chars[array[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 4; i++) {
      randomPart += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  const cleanPrefix = String(prefix || "STORE")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8) || "STORE";
  return `${cleanPrefix}-${yy}${mm}${dd}-${randomPart}`;
}

/**
 * Calculates total stock across a product's size map.
 */
export function getTotalStock(sizes = {}) {
  if (!sizes || typeof sizes !== "object") return 0;
  return Object.values(sizes).reduce((sum, qty) => sum + Math.max(0, Number(qty) || 0), 0);
}

/**
 * Returns the first size label with stock > 0, or "" if sold out.
 */
export function getFirstAvailableSize(sizes = {}) {
  if (!sizes || typeof sizes !== "object") return "";
  const entry = Object.entries(sizes).find(([, qty]) => Number(qty) > 0);
  return entry ? entry[0] : "";
}

/**
 * Ensures image/logo URLs use safe http(s) protocols only (XSS protection).
 */
export function sanitizeUrl(url = "") {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
    return "";
  } catch {
    return "";
  }
}

/**
 * Reads a URL query parameter safely.
 */
export function getQueryParam(key) {
  const params = new URLSearchParams(window.location.search);
  return params.get(key) || "";
}
