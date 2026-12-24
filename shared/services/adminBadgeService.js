// shared/services/adminBadgeService.js
// Real-time sidebar badge counts for Admin Studio reusing unified customer & coupon logic.

import {
  collection,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "../firebase-config.js";
import { buildUnifiedCustomers } from "./customerService.js";
import { getCouponStatus } from "./couponService.js";

export function subscribeAdminBadges(onChange, onError) {
  const state = {
    products: 0,
    pendingOrders: 0,
    activeCoupons: 0,
    customers: 0,
    pendingReturns: 0,
    pendingReviews: 0
  };

  let latestUsers = [];
  let latestOrders = [];

  const emit = () => onChange({ ...state });
  const recomputeCustomers = () => {
    state.customers = buildUnifiedCustomers(latestUsers, latestOrders).length;
  };
  const handleErr = (label) => (err) => {
    console.warn(`Admin badge listener error (${label}):`, err);
    if (onError) onError(err);
  };

  const unsubProducts = onSnapshot(
    collection(db, "products"),
    (snap) => { state.products = snap.size; emit(); },
    handleErr("products")
  );
  const unsubOrders = onSnapshot(
    collection(db, "orders"),
    (snap) => {
      latestOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      state.pendingOrders = latestOrders.filter((o) => o.status === "Pending").length;
      recomputeCustomers();
      emit();
    },
    handleErr("orders")
  );
  const unsubCoupons = onSnapshot(
    collection(db, "coupons"),
    (snap) => {
      let active = 0;
      snap.forEach((docSnap) => {
        if (getCouponStatus(docSnap.data()) === "Active") active += 1;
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
      recomputeCustomers();
      emit();
    },
    handleErr("users")
  );
  const unsubReturns = onSnapshot(
    collection(db, "returns"),
    (snap) => {
      let pending = 0;
      snap.forEach((d) => { if (d.data()?.status === "Requested") pending += 1; });
      state.pendingReturns = pending;
      emit();
    },
    handleErr("returns")
  );
  const unsubReviews = onSnapshot(
    collection(db, "reviews"),
    (snap) => {
      let pending = 0;
      snap.forEach((d) => { if (d.data()?.status === "pending") pending += 1; });
      state.pendingReviews = pending;
      emit();
    },
    handleErr("reviews")
  );

  return function unsubscribeAll() {
    unsubProducts();
    unsubOrders();
    unsubCoupons();
    unsubUsers();
    unsubReturns();
    unsubReviews();
  };
}
