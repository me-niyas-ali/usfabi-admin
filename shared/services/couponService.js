// shared/services/couponService.js
// Coupon CRUD, live status calculation, and exact-ID checkout validation (zero Node.js).

import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  Timestamp,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "../firebase-config.js";
import { toDate, formatCurrency } from "../utils/formatters.js";
import { logAdminActivity } from "./activityLogService.js";

/**
 * Computes the effective coupon status label:
 * "Paused" | "Expired" | "Limit Reached" | "Active"
 */
export function getCouponStatus(coupon) {
  if (!coupon) return "Paused";
  if (!coupon.isActive) return "Paused";

  const expiry = toDate(coupon.expiresAt);
  if (expiry && expiry < new Date()) {
    return "Expired";
  }

  const limit = Math.max(0, Math.floor(Number(coupon.usageLimit) || 0));
  const used = Math.max(0, Math.floor(Number(coupon.usedCount) || 0));
  if (limit > 0 && used >= limit) {
    return "Limit Reached";
  }

  return "Active";
}

/**
 * Parses an optional YYYY-MM-DD or ISO datetime string to a Firestore Timestamp (end of day if date-only).
 */
function parseExpiryToTimestamp(rawExpiry) {
  if (!rawExpiry) return null;
  if (typeof rawExpiry.toDate === "function") return rawExpiry;
  const str = String(rawExpiry).trim();
  if (!str) return null;

  // Date-only input (YYYY-MM-DD) expires at 23:59:59 local time
  const dateObj = /^\d{4}-\d{2}-\d{2}$/.test(str)
    ? new Date(`${str}T23:59:59`)
    : new Date(str);

  if (Number.isNaN(dateObj.getTime())) return null;
  return Timestamp.fromDate(dateObj);
}

/**
 * Normalizes coupon form data before writing to Firestore.
 */
function normalizeCouponPayload(raw) {
  const code = String(raw.code || "").trim().toUpperCase();
  const type = raw.type === "flat" ? "flat" : "percent";
  const value = Math.max(0, Number(raw.value) || 0);
  const minOrderAmount = Math.max(0, Number(raw.minOrderAmount) || 0);
  const maxDiscount =
    type === "percent" ? Math.max(0, Number(raw.maxDiscount) || 0) : 0;
  const usageLimit = Math.max(0, Math.floor(Number(raw.usageLimit) || 0));
  const expiresAt = parseExpiryToTimestamp(raw.expiresAt);

  return {
    code,
    type,
    value,
    minOrderAmount,
    maxDiscount,
    usageLimit,
    expiresAt,
    isActive: Boolean(raw.isActive)
  };
}

/**
 * Real-time listener for all coupons (Admin Studio only; blocked for public by Firestore rules).
 */
export function subscribeAllCoupons(onData, onError) {
  const q = query(collection(db, "coupons"), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const coupons = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(coupons);
    },
    (err) => {
      console.error("subscribeAllCoupons error:", err);
      if (onError) onError(err);
    }
  );
}

/**
 * Creates a new coupon with uppercase code as the unique document ID.
 */
export async function createCoupon(rawCoupon) {
  const payload = normalizeCouponPayload(rawCoupon);
  if (!payload.code) throw new Error("Coupon code is required.");

  const ref = doc(db, "coupons", payload.code);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    throw new Error(`Coupon code "${payload.code}" already exists.`);
  }

  await setDoc(ref, {
    ...payload,
    usedCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: "COUPON_CREATED",
    recordId: payload.code,
    metadata: {
      type: payload.type,
      value: payload.value,
      minOrderAmount: payload.minOrderAmount,
      usageLimit: payload.usageLimit
    }
  });

  return payload.code;
}

/**
 * Updates an existing coupon while preserving its code (doc ID) and usedCount.
 */
export async function updateCoupon(code, rawCoupon) {
  const docId = String(code || "").trim().toUpperCase();
  const payload = normalizeCouponPayload({ ...rawCoupon, code: docId });

  await updateDoc(doc(db, "coupons", docId), {
    type: payload.type,
    value: payload.value,
    minOrderAmount: payload.minOrderAmount,
    maxDiscount: payload.maxDiscount,
    usageLimit: payload.usageLimit,
    expiresAt: payload.expiresAt,
    isActive: payload.isActive,
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: "COUPON_UPDATED",
    recordId: docId,
    metadata: {
      type: payload.type,
      value: payload.value,
      usageLimit: payload.usageLimit,
      isActive: payload.isActive
    }
  });
}

/**
 * Toggles a coupon between Active and Paused.
 */
export async function toggleCouponActive(code, nextIsActive) {
  const docId = String(code || "").trim().toUpperCase();
  await updateDoc(doc(db, "coupons", docId), {
    isActive: Boolean(nextIsActive),
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: nextIsActive ? "COUPON_ACTIVATED" : "COUPON_PAUSED",
    recordId: docId,
    metadata: { isActive: Boolean(nextIsActive) }
  });
}

/**
 * Deletes a coupon permanently.
 */
export async function deleteCoupon(code) {
  const docId = String(code || "").trim().toUpperCase();
  await deleteDoc(doc(db, "coupons", docId));

  await logAdminActivity({
    action: "COUPON_DELETED",
    recordId: docId,
    metadata: {}
  });
}

/**
 * Public exact-ID lookup & discount calculation for Phase 9 store/checkout.html.
 * Uses getDoc (permitted publicly by Firestore rules) — never lists all coupons.
 */
export async function validateCouponForCheckout(rawCode, subtotal, currencySymbol = "₹") {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) {
    throw new Error("Please enter a coupon code.");
  }

  const snap = await getDoc(doc(db, "coupons", code));
  if (!snap.exists()) {
    throw new Error(`Coupon "${code}" is not valid.`);
  }

  const coupon = { id: snap.id, ...snap.data() };
  const status = getCouponStatus(coupon);

  if (status === "Paused") {
    throw new Error(`Coupon "${code}" is currently inactive.`);
  }
  if (status === "Expired") {
    throw new Error(`Coupon "${code}" has expired.`);
  }
  if (status === "Limit Reached") {
    throw new Error(`Coupon "${code}" has reached its maximum usage limit.`);
  }

  const cleanSubtotal = Math.max(0, Number(subtotal) || 0);
  const minOrder = Math.max(0, Number(coupon.minOrderAmount) || 0);
  if (cleanSubtotal < minOrder) {
    throw new Error(
      `Add ${formatCurrency(minOrder - cleanSubtotal, currencySymbol)} more to use "${code}" (Min order: ${formatCurrency(minOrder, currencySymbol)}).`
    );
  }

  let discountAmount = 0;
  const val = Math.max(0, Number(coupon.value) || 0);
  if (coupon.type === "percent") {
    discountAmount = (cleanSubtotal * val) / 100;
    const cap = Math.max(0, Number(coupon.maxDiscount) || 0);
    if (cap > 0 && discountAmount > cap) {
      discountAmount = cap;
    }
  } else {
    discountAmount = val;
  }

  discountAmount = Math.min(cleanSubtotal, Math.max(0, Math.round(discountAmount * 100) / 100));

  return {
    coupon,
    code,
    discountAmount
  };
}
