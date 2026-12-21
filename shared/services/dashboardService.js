// shared/services/dashboardService.js
// Real-time Firestore listeners powering Admin Dashboard analytics and alerts.

import {
  collection,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "../firebase-config.js";

/**
 * Subscribes to orders, products, and users in real time.
 * Emits { orders, products, users, loading } whenever any collection updates.
 * Returns a single cleanup function to unsubscribe all listeners on unmount.
 */
export function subscribeDashboardData(onUpdate, onError) {
  const state = {
    orders: [],
    products: [],
    users: [],
    ready: {
      orders: false,
      products: false,
      users: false
    }
  };

  const emit = () => {
    const allReady = state.ready.orders && state.ready.products && state.ready.users;
    onUpdate({
      orders: state.orders,
      products: state.products,
      users: state.users,
      loading: !allReady
    });
  };

  const handleErr = (source) => (err) => {
    console.error(`Dashboard listener error (${source}):`, err);
    if (onError) onError(err, source);
  };

  const unsubOrders = onSnapshot(
    collection(db, "orders"),
    (snap) => {
      state.orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      state.ready.orders = true;
      emit();
    },
    handleErr("orders")
  );

  const unsubProducts = onSnapshot(
    collection(db, "products"),
    (snap) => {
      state.products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      state.ready.products = true;
      emit();
    },
    handleErr("products")
  );

  const unsubUsers = onSnapshot(
    collection(db, "users"),
    (snap) => {
      state.users = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      state.ready.users = true;
      emit();
    },
    handleErr("users")
  );

  return function unsubscribeDashboard() {
    unsubOrders();
    unsubProducts();
    unsubUsers();
  };
}
