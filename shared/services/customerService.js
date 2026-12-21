// shared/services/customerService.js
// Unified Customer Directory combining registered Firestore users and guest orders,
// matched by UID and normalized +91 phone numbers.

import {
  collection,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "../firebase-config.js";
import { normalizeIndianPhone, toDate } from "../utils/formatters.js";

/**
 * Combines registered non-admin users and all orders into unified customer profiles.
 * - Matches orders to registered accounts by UID first, then by normalized +91 phone.
 * - Aggregates multiple guest orders sharing the same normalized phone number.
 * - Repeat buyers have 2+ total orders.
 * - Customer spend strictly excludes Cancelled orders.
 */
export function buildUnifiedCustomers(users = [], orders = []) {
  const byKey = new Map();
  const uidToKey = new Map();

  // 1. Seed all registered non-admin users
  users.forEach((u) => {
    if (u.role === "admin") return;

    const phoneNorm = normalizeIndianPhone(u.phone);
    const key = phoneNorm || `uid:${u.id}`;
    const createdMs = toDate(u.createdAt)?.getTime() || 0;

    const profile = {
      key,
      uid: u.id,
      name: String(u.name || "").trim() || "Registered Customer",
      email: String(u.email || "").trim(),
      phone: phoneNorm || String(u.phone || "").trim(),
      whatsappNumber: phoneNorm || String(u.phone || "").trim(),
      address: u.address || {},
      city: u.address?.city || "",
      state: u.address?.state || "",
      isRegistered: true,
      orderCount: 0,
      activeOrderCount: 0,
      cancelledOrderCount: 0,
      totalSpend: 0,
      lastActivity: createdMs,
      createdAtMs: createdMs,
      orders: []
    };

    byKey.set(key, profile);
    uidToKey.set(u.id, key);
  });

  // 2. Fold every order into its matching registered or guest customer record
  orders.forEach((order) => {
    const orderUid = order.customerId && order.customerId !== "GUEST" ? order.customerId : "";
    const phoneNorm = normalizeIndianPhone(order.phone);
    const waNorm = normalizeIndianPhone(order.whatsappNumber);
    const orderMs = toDate(order.createdAt)?.getTime() || 0;

    // Resolve customer bucket: UID match -> normalized phone match -> new guest bucket
    let targetKey = "";
    if (orderUid && uidToKey.has(orderUid)) {
      targetKey = uidToKey.get(orderUid);
    } else if (phoneNorm && byKey.has(phoneNorm)) {
      targetKey = phoneNorm;
    } else {
      targetKey = phoneNorm || (orderUid ? `uid:${orderUid}` : `guest-order:${order.id}`);
    }

    let customer = byKey.get(targetKey);
    if (!customer) {
      customer = {
        key: targetKey,
        uid: orderUid,
        name: String(order.customerName || "").trim() || "Guest Customer",
        email: "",
        phone: phoneNorm || String(order.phone || "").trim(),
        whatsappNumber: waNorm || phoneNorm || String(order.phone || "").trim(),
        address: order.address || {},
        city: order.address?.city || "",
        state: order.address?.state || "",
        isRegistered: Boolean(orderUid),
        orderCount: 0,
        activeOrderCount: 0,
        cancelledOrderCount: 0,
        totalSpend: 0,
        lastActivity: orderMs,
        createdAtMs: orderMs,
        orders: []
      };
      byKey.set(targetKey, customer);
      if (orderUid) uidToKey.set(orderUid, targetKey);
    } else {
      // Fill missing metadata from order if user profile lacked it
      if ((!customer.name || customer.name === "Registered Customer") && order.customerName) {
        customer.name = String(order.customerName).trim();
      }
      if (!customer.phone && phoneNorm) {
        customer.phone = phoneNorm;
      }
      if (!customer.whatsappNumber && (waNorm || phoneNorm)) {
        customer.whatsappNumber = waNorm || phoneNorm;
      }
      if (!customer.city && order.address?.city) {
        customer.city = order.address.city;
      }
      if (!customer.state && order.address?.state) {
        customer.state = order.address.state;
      }
      if (!customer.address?.street && order.address?.street) {
        customer.address = order.address;
      }
    }

    customer.orders.push(order);
    customer.orderCount += 1;

    if (order.status === "Cancelled") {
      customer.cancelledOrderCount += 1;
    } else {
      customer.activeOrderCount += 1;
      customer.totalSpend += Number(order.total) || 0;
    }

    if (orderMs > customer.lastActivity) {
      customer.lastActivity = orderMs;
    }
  });

  // 3. Finalize repeat flags and sort each customer's order list newest-first
  const customers = Array.from(byKey.values()).map((c) => {
    const sortedOrders = [...c.orders].sort((a, b) => {
      const ta = toDate(a.createdAt)?.getTime() || 0;
      const tb = toDate(b.createdAt)?.getTime() || 0;
      return tb - ta;
    });

    return {
      ...c,
      totalSpend: Math.round(c.totalSpend * 100) / 100,
      isRepeatBuyer: c.orderCount >= 2,
      orders: sortedOrders
    };
  });

  customers.sort((a, b) => b.lastActivity - a.lastActivity || b.totalSpend - a.totalSpend);
  return customers;
}

/**
 * Real-time subscription emitting unified customers + live KPI totals.
 */
export function subscribeUnifiedCustomers(onUpdate, onError) {
  let latestUsers = [];
  let latestOrders = [];
  let usersReady = false;
  let ordersReady = false;

  const emit = () => {
    const customers = buildUnifiedCustomers(latestUsers, latestOrders);
    onUpdate({
      customers,
      loading: !(usersReady && ordersReady)
    });
  };

  const handleErr = (source) => (err) => {
    console.error(`Customer directory listener error (${source}):`, err);
    if (onError) onError(err, source);
  };

  const unsubUsers = onSnapshot(
    collection(db, "users"),
    (snap) => {
      latestUsers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      usersReady = true;
      emit();
    },
    handleErr("users")
  );

  const unsubOrders = onSnapshot(
    collection(db, "orders"),
    (snap) => {
      latestOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      ordersReady = true;
      emit();
    },
    handleErr("orders")
  );

  return function unsubscribeCustomers() {
    unsubUsers();
    unsubOrders();
  };
}
