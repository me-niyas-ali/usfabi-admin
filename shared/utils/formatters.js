// shared/utils/formatters.js
// Formatting, sizing, URL safety, CSV export, date-range, and ID utilities.

export const CATEGORY_SIZE_PRESETS = {
  "T-Shirts": ["S", "M", "L", "XL", "XXL"],
  "T-Shirt": ["S", "M", "L", "XL", "XXL"],
  "Shirts": ["S", "M", "L", "XL", "XXL"],
  "Pants": ["28", "30", "32", "34", "36", "38"],
  "Jeans": ["28", "30", "32", "34", "36", "38"],
  "Socks": ["Free Size"]
};

const SIZE_ORDER = [
  "XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "XXXL", "3XL", "4XL",
  "26", "28", "30", "32", "34", "36", "38", "40", "42", "44", "46",
  "FREE SIZE", "ONE SIZE", "OS"
];

export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh",
  "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand",
  "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab",
  "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
  "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"
];

export function getDefaultSizesForCategory(category = "") {
  const clean = String(category || "").trim().toLowerCase();
  for (const [key, list] of Object.entries(CATEGORY_SIZE_PRESETS)) {
    if (key.toLowerCase() === clean) return [...list];
  }
  return ["S", "M", "L", "XL", "XXL"];
}

/**
 * Sorts size keys logically (XS..XXXL, numeric waist sizes ascending, Free Size, then custom).
 * Fixes Firestore map key ordering returning L, M, S, XL, XXL alphabetically.
 */
export function sortSizeKeys(keys = []) {
  return [...keys].sort((a, b) => {
    const au = String(a).trim().toUpperCase();
    const bu = String(b).trim().toUpperCase();
    const ai = SIZE_ORDER.indexOf(au);
    const bi = SIZE_ORDER.indexOf(bu);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    const an = Number(au);
    const bn = Number(bu);
    if (Number.isFinite(an) && Number.isFinite(bn)) return an - bn;
    return au.localeCompare(bu);
  });
}

export function getSizeEntries(sizes = {}) {
  const obj = sizes && typeof sizes === "object" ? sizes : {};
  return sortSizeKeys(Object.keys(obj)).map((key) => [key, Math.max(0, Number(obj[key]) || 0)]);
}

/**
 * Escapes arbitrary strings before inserting into HTML templates (prevents DOM XSS).
 */
export function esc(value = "") {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatCurrency(amount, currencySymbol = "₹") {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? num : 0;
  const isWhole = Math.abs(safe % 1) < 1e-6;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2
  }).format(safe);
  return `${currencySymbol || "₹"}${formatted}`;
}

export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === "function") {
    const d = value.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof value === "object" && typeof value.seconds === "number") {
    const d = new Date(value.seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDateTime(value, includeTime = true) {
  const d = toDate(value);
  if (!d) return "—";
  const opts = includeTime
    ? { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }
    : { day: "2-digit", month: "short", year: "numeric" };
  return new Intl.DateTimeFormat("en-IN", opts).format(d);
}

export function formatShortDate(value) {
  const d = toDate(value);
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short" }).format(d);
}

export function normalizeIndianPhone(input = "") {
  const digits = String(input || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `+91${digits.slice(1)}`;
  return `+${digits}`;
}

export function toWhatsAppDigits(phone = "") {
  return normalizeIndianPhone(phone).replace(/\D/g, "");
}

export function generateOrderId(prefix = "STORE") {
  const cleanPrefix = String(prefix || "STORE").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 8) || "STORE";
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let rand = "";
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const arr = new Uint8Array(4);
    crypto.getRandomValues(arr);
    for (let i = 0; i < 4; i++) rand += alphabet[arr[i] % alphabet.length];
  } else {
    for (let i = 0; i < 4; i++) rand += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${cleanPrefix}-${yy}${mm}${dd}-${rand}`;
}

export function getTotalStock(sizes = {}) {
  if (!sizes || typeof sizes !== "object") return 0;
  return Object.values(sizes).reduce((sum, qty) => sum + Math.max(0, Number(qty) || 0), 0);
}

export function getFirstAvailableSize(sizes = {}) {
  for (const [size, qty] of getSizeEntries(sizes)) {
    if (qty > 0) return size;
  }
  return "";
}

/**
 * Low-stock helper shared consistently across dashboard, inventory, products, and reports.
 */
export function isProductLowStock(product, threshold = 3) {
  const total = getTotalStock(product?.sizes);
  if (total === 0) return false;
  return Object.values(product?.sizes || {}).some((q) => {
    const n = Number(q) || 0;
    return n > 0 && n <= threshold;
  });
}

export function sanitizeUrl(url = "") {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
    return "";
  } catch {
    return "";
  }
}

/**
 * Sanitizes CTA / image links allowing http(s), relative ./ paths, #anchors,
 * and single-slash root paths — explicitly blocking protocol-relative //evil.com URLs.
 */
export function sanitizeLink(link = "", fallback = "") {
  const trimmed = String(link || "").trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith("//")) return fallback;
  if (trimmed.startsWith("./") || trimmed.startsWith("../") || trimmed.startsWith("#") || trimmed.startsWith("/")) {
    return trimmed;
  }
  return sanitizeUrl(trimmed) || fallback;
}

export function getQueryParam(key) {
  try {
    return new URLSearchParams(window.location.search).get(key) || "";
  } catch {
    return "";
  }
}

export function debounce(fn, wait = 200) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function csvEscape(value) {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(filename, headers, rows) {
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(","));
  }
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Consistent date range bounds shared by Dashboard and Reports.
 */
export function getDateRangeBounds(preset = "30d", customStart = "", customEnd = "") {
  const now = new Date();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  if (preset === "all") return { start: null, end: null };
  if (preset === "today") return { start: startOfDay(now), end: endOfDay(now) };
  if (preset === "yesterday") {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return { start: startOfDay(y), end: endOfDay(y) };
  }
  if (preset === "7d") {
    const s = new Date(now);
    s.setDate(s.getDate() - 6);
    return { start: startOfDay(s), end: endOfDay(now) };
  }
  if (preset === "30d") {
    const s = new Date(now);
    s.setDate(s.getDate() - 29);
    return { start: startOfDay(s), end: endOfDay(now) };
  }
  if (preset === "year") {
    return { start: new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0), end: endOfDay(now) };
  }
  if (preset === "custom") {
    const s = customStart ? startOfDay(new Date(customStart + "T00:00:00")) : null;
    const e = customEnd ? endOfDay(new Date(customEnd + "T00:00:00")) : null;
    return {
      start: s && !Number.isNaN(s.getTime()) ? s : null,
      end: e && !Number.isNaN(e.getTime()) ? e : null
    };
  }
  return { start: null, end: null };
}

export async function copyToClipboard(text) {
  const str = String(text ?? "");
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = str;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function getCurrencyIconClass(currency = "INR") {
  const c = String(currency || "INR").toUpperCase();
  if (c === "INR") return "bi-currency-rupee";
  if (c === "USD") return "bi-currency-dollar";
  if (c === "GBP") return "bi-currency-pound";
  if (c === "EUR") return "bi-currency-euro";
  return "bi-cash-stack";
}

export function formatOrderStatusClass(status = "") {
  const s = String(status || "").toLowerCase();
  if (s === "pending") return "status-pending";
  if (s === "confirmed") return "status-confirmed";
  if (s === "shipped") return "status-shipped";
  if (s === "delivered") return "status-delivered";
  if (s === "cancelled") return "status-cancelled";
  if (s === "approved") return "status-approved";
  if (s === "completed") return "status-completed";
  if (s === "rejected") return "status-rejected";
  if (s === "requested") return "status-requested";
  if (s === "paused") return "status-paused";
  if (s === "expired") return "status-expired";
  if (s === "active") return "status-active";
  if (s === "limit reached") return "status-limit";
  return "status-hidden";
}

export function getFirebaseErrorMessage(err, fallback = "Something went wrong. Please try again.") {
  const code = err?.code || "";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Invalid email address or password.";
  }
  if (code === "auth/email-already-in-use") {
    return "An account with this email already exists.";
  }
  if (code === "auth/weak-password") {
    return "Password must be at least 6 characters long.";
  }
  if (code === "auth/invalid-email") {
    return "Please enter a valid email address.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (code === "auth/network-request-failed") {
    return "Network error. Check your internet connection and retry.";
  }
  if (code === "permission-denied") {
    return "You do not have permission to perform this action.";
  }
  return err?.message || fallback;
}
