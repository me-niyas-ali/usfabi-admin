// shared/services/adminBadgeService.js
// Real-time sidebar badge counts for Admin Studio with clean listener unsubscribe.

import {
  collection,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "../firebase-config.js";
import { normalizeIndianPhone, toDate } from "../utils/formatters.js";

/**
 * Subscribes to products, orders, coupons, and users to compute live sidebar badge counts.
 * Call ONLY after admin role has been verified.
 * Returns a single unsubscribeAll() cleanup function.
 */
export function subscribeAdminBadges(onChange, onError) {
  const state = {
    products: 0,
    pendingOrders: 0,
    activeCoupons: 0,
    customers: 0
  };

  let latestUsers = [];
  let latestOrders = [];

  const emit = () => {
    onChange({ ...state });
  };

  const recomputeCustomerCount = () => {
    const keys = new Set();

    // 1. Registered non-admin users
    latestUsers.forEach((u) => {
      if (u.role === "admin") return;
      const phoneKey = normalizeIndianPhone(u.phone);
      keys.add(phoneKey || `uid:${u.id}`);
    });

    // 2. Guest orders matched by normalized phone number
    latestOrders.forEach((o) => {
      if (o.customerId && o.customerId !== "GUEST") return;
      const phoneKey = normalizeIndianPhone(o.phone);
      keys.add(phoneKey || `guest-order:${o.id}`);
    });

    state.customers = keys.size;
  };

  const handleErr = (label) => (err) => {
    console.warn(`Admin badge listener error (${label}):`, err);
    if (onError) onError(err);
  };

  const unsubProducts = onSnapshot(
    collection(db, "products"),
    (snap) => {
      state.products = snap.size;
      emit();
    },
    handleErr("products")
  );

  const unsubOrders = onSnapshot(
    collection(db, "orders"),
    (snap) => {
      latestOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      state.pendingOrders = latestOrders.filter((o) => o.status === "Pending").length;
      recomputeCustomerCount();
      emit();
    },
    handleErr("orders")
  );

  const unsubCoupons = onSnapshot(
    collection(db, "coupons"),
    (snap) => {
      const now = new Date();
      let active = 0;
      snap.forEach((docSnap) => {
        const c = docSnap.data();
        if (!c.isActive) return;
        const expiry = toDate(c.expiresAt);
        if (expiry && expiry < now) return;
        const limit = Number(c.usageLimit) || 0;
        const used = Number(c.usedCount) || 0;
        if (limit > 0 && used >= limit) return;
        active += 1;
      });
      state.activeCoupons = active;
      emit();
    },
    handleErr("coupons")
  );

  const unsubUsers = onSnapshot(
    collection(db, "users"),
    (snap) => {
      latestUsers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      recomputeCustomerCount();
      emit();
    },
    handleErr("users")
  );

  return function unsubscribeAll() {
    unsubProducts();
    unsubOrders();
    unsubCoupons();
    unsubUsers();
  };
}
