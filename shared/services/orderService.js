// shared/services/orderService.js
// Real-time order listeners, admin fulfillment updates, atomic single-restock cancellation,
// and atomic storefront checkout order creation (zero Node.js / no Cloud Functions).

import {
  collection,
  doc,
  getDoc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "../firebase-config.js";
import {
  generateOrderId,
  normalizeIndianPhone,
  sanitizeUrl,
  toDate
} from "../utils/formatters.js";
import { logAdminActivity } from "./activityLogService.js";
import { DEFAULT_STORE_SETTINGS } from "./settingsService.js";

export const ORDER_STATUSES = [
  "Pending",
  "Confirmed",
  "Shipped",
  "Delivered",
  "Cancelled"
];

/**
 * Real-time listener for ALL orders (Admin Studio).
 */
export function subscribeAllOrders(onData, onError) {
  const q = query(collection(db, "orders"), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const orders = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(orders);
    },
    (err) => {
      console.error("subscribeAllOrders error:", err);
      if (onError) onError(err);
    }
  );
}

/**
 * Real-time listener for a single authenticated customer's orders (Phase 10 account.html).
 */
export function subscribeCustomerOrders(customerUid, onData, onError) {
  if (!customerUid) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, "orders"),
    where("customerId", "==", customerUid),
    orderBy("createdAt", "desc")
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const orders = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(orders);
    },
    (err) => {
      console.error("subscribeCustomerOrders error:", err);
      if (onError) onError(err);
    }
  );
}

/**
 * Fetches a single order document by ID (returns null if missing).
 */
export async function getOrderById(orderId) {
  if (!orderId) return null;
  const snap = await getDoc(doc(db, "orders", orderId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/**
 * Updates non-cancellation order statuses (Pending, Confirmed, Shipped, Delivered).
 * Cancellation MUST go through cancelOrderAndRestockAtomic() to guarantee single restocking.
 */
export async function updateOrderStatus(orderId, nextStatus, currentOrder = {}) {
  if (!ORDER_STATUSES.includes(nextStatus)) {
    throw new Error(`Invalid order status: "${nextStatus}".`);
  }
  if (nextStatus === "Cancelled") {
    throw new Error("Use Cancel & Restock to cancel an order safely.");
  }
  if (currentOrder.status === "Cancelled" || currentOrder.restocked === true) {
    throw new Error(
      "Cancelled and restocked orders are locked and cannot be reopened to protect inventory accuracy."
    );
  }

  // First move out of Pending: take stock and count the coupon use.
  // Orders without the flag predate this and were deducted at checkout.
  if (nextStatus !== "Pending" && currentOrder.stockDeducted === false) {
    await applyStockAndUpdateStatus(orderId, nextStatus);
    await logStatusChange(orderId, nextStatus, currentOrder);
    return;
  }

  const orderRef = doc(db, "orders", orderId);
  const updatePayload = {
    status: nextStatus,
    updatedAt: serverTimestamp()
  };

  if (nextStatus === "Confirmed") updatePayload.confirmedAt = serverTimestamp();
  if (nextStatus === "Shipped") updatePayload.shippedAt = serverTimestamp();
  if (nextStatus === "Delivered") updatePayload.deliveredAt = serverTimestamp();

  await updateDoc(orderRef, updatePayload);
  await logStatusChange(orderId, nextStatus, currentOrder);
}

function logStatusChange(orderId, nextStatus, currentOrder) {
  return logAdminActivity({
    action: "ORDER_STATUS_UPDATED",
    recordId: orderId,
    metadata: {
      previousStatus: currentOrder.status || "",
      newStatus: nextStatus,
      customerName: currentOrder.customerName || "",
      total: Number(currentOrder.total) || 0
    }
  });
}

async function applyStockAndUpdateStatus(orderId, nextStatus) {
  const user = auth.currentUser;
  if (!user) throw new Error("Administrator authentication required.");

  const orderRef = doc(db, "orders", orderId);

  await runTransaction(db, async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) throw new Error("Order document no longer exists.");
    const order = orderSnap.data();
    if (order.status === "Cancelled") throw new Error("This order is cancelled.");

    const statusUpdate = { status: nextStatus, updatedAt: serverTimestamp() };
    if (nextStatus === "Confirmed") statusUpdate.confirmedAt = serverTimestamp();
    if (nextStatus === "Shipped") statusUpdate.shippedAt = serverTimestamp();
    if (nextStatus === "Delivered") statusUpdate.deliveredAt = serverTimestamp();

    // Another tab or admin may already have deducted it
    if (order.stockDeducted !== false) {
      tx.update(orderRef, statusUpdate);
      return;
    }

    const items = Array.isArray(order.items) ? order.items : [];
    const products = new Map();
    for (const pid of new Set(items.map((i) => i.productId))) {
      const ref = doc(db, "products", String(pid));
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error("A product in this order no longer exists. Cancel the order instead.");
      products.set(pid, { ref, data: snap.data(), sizes: { ...(snap.data().sizes || {}) } });
    }

    const couponRef = order.couponCode ? doc(db, "coupons", order.couponCode) : null;
    const couponSnap = couponRef ? await tx.get(couponRef) : null;

    const logs = [];
    for (const item of items) {
      const product = products.get(item.productId);
      const size = String(item.size || "").trim();
      const qty = Number(item.quantity);
      if (!size || !Number.isInteger(qty) || qty <= 0) {
        throw new Error("This order has an invalid size or quantity. Cancel it instead.");
      }
      const available = Math.max(0, Math.floor(Number(product.sizes[size]) || 0));
      if (available < qty) {
        throw new Error(`Not enough stock: only ${available} of "${product.data.title}" in size ${size}.`);
      }
      product.sizes[size] = available - qty;
      logs.push({
        productId: item.productId,
        productTitle: product.data.title || "",
        color: product.data.color || "",
        styleCode: product.data.styleCode || "",
        orderId,
        size,
        type: "ORDER_DEDUCTION",
        previousStock: available,
        delta: -qty,
        newStock: available - qty,
        reason: `Order ${nextStatus.toLowerCase()} (${orderId})`,
        adminUid: user.uid,
        adminEmail: user.email || "",
        timestamp: serverTimestamp()
      });
    }

    for (const product of products.values()) {
      tx.update(product.ref, { sizes: product.sizes, updatedAt: serverTimestamp() });
    }
    if (couponSnap?.exists()) {
      tx.update(couponRef, {
        usedCount: Math.max(0, Number(couponSnap.data().usedCount) || 0) + 1,
        updatedAt: serverTimestamp()
      });
    }
    for (const log of logs) tx.set(doc(collection(db, "inventory_logs")), log);
    tx.update(orderRef, { ...statusUpdate, stockDeducted: true });
  });
}

/**
 * Recalculates an order from current product prices, coupon and shipping settings.
 * Returns a list of human-readable problems (empty when everything matches).
 */
export async function checkOrderPricing(order) {
  const issues = [];
  const money = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const differs = (a, b) => Math.abs(money(a) - money(b)) > 0.01;

  const settingsSnap = await getDoc(doc(db, "settings", "store"));
  const settings = { ...DEFAULT_STORE_SETTINGS, ...(settingsSnap.data() || {}) };

  let subtotal = 0;
  for (const item of order.items || []) {
    const snap = await getDoc(doc(db, "products", String(item.productId)));
    const qty = Number(item.quantity);
    if (!snap.exists()) {
      issues.push(`"${item.title}" no longer exists.`);
      continue;
    }
    if (!Number.isInteger(qty) || qty <= 0) issues.push(`Invalid quantity for "${item.title}".`);
    const price = Number(snap.data().price) || 0;
    if (differs(item.price, price)) {
      issues.push(`"${snap.data().title}" was ordered at ${money(item.price)}, current price is ${money(price)}.`);
    }
    subtotal += price * (qty || 0);
  }

  let discount = 0;
  if (order.couponCode) {
    const snap = await getDoc(doc(db, "coupons", order.couponCode));
    const coupon = snap.data();
    if (!coupon) {
      issues.push(`Coupon ${order.couponCode} does not exist.`);
    } else {
      const limit = Number(coupon.usageLimit) || 0;
      const expiry = toDate(coupon.expiresAt);
      const placed = toDate(order.createdAt) || new Date();
      if (!coupon.isActive) issues.push(`Coupon ${order.couponCode} is inactive.`);
      if (expiry && expiry < placed) issues.push(`Coupon ${order.couponCode} had expired.`);
      if (order.stockDeducted === false && limit > 0 && (Number(coupon.usedCount) || 0) >= limit) {
        issues.push(`Coupon ${order.couponCode} has reached its usage limit.`);
      }
      if (subtotal < (Number(coupon.minOrderAmount) || 0)) {
        issues.push(`Order is below the minimum for coupon ${order.couponCode}.`);
      }
      discount = Number(coupon.value) || 0;
      if (coupon.type === "percent") {
        discount = (subtotal * discount) / 100;
        const cap = Number(coupon.maxDiscount) || 0;
        if (cap > 0) discount = Math.min(discount, cap);
      }
      discount = Math.min(subtotal, Math.max(0, money(discount)));
    }
  }

  const afterDiscount = Math.max(0, subtotal - discount);
  const threshold = Number(settings.freeShippingThreshold) || 0;
  const shipping = threshold > 0 && afterDiscount >= threshold ? 0 : Math.max(0, Number(settings.flatShippingFee) || 0);
  const total = money(afterDiscount + shipping);
  if (differs(order.total, total)) {
    issues.push(`Order total is ${money(order.total)}, but it calculates to ${total}.`);
  }
  return issues;
}

/**
 * Explicitly confirms or resets manual UPI payment verification.
 * Never treats a submitted UTR alone as proof of payment.
 */
export async function setOrderPaymentVerified(orderId, verified, orderMeta = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Administrator authentication required.");

  await updateDoc(doc(db, "orders", orderId), {
    paymentVerified: Boolean(verified),
    paymentVerifiedAt: verified ? serverTimestamp() : null,
    paymentVerifiedBy: verified ? (user.email || user.uid) : "",
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: verified ? "ORDER_PAYMENT_VERIFIED" : "ORDER_PAYMENT_UNVERIFIED",
    recordId: orderId,
    metadata: {
      paymentMethod: orderMeta.paymentMethod || "",
      upiTransactionId: orderMeta.upiTransactionId || "",
      total: Number(orderMeta.total) || 0
    }
  });
}

/**
 * Marks or unmarks whether an order has been confirmed with the customer on WhatsApp.
 */
export async function setOrderWhatsappConfirmed(orderId, confirmed, orderMeta = {}) {
  await updateDoc(doc(db, "orders", orderId), {
    whatsappConfirmed: Boolean(confirmed),
    whatsappConfirmedAt: confirmed ? serverTimestamp() : null,
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: confirmed ? "ORDER_WHATSAPP_CONFIRMED" : "ORDER_WHATSAPP_UNCONFIRMED",
    recordId: orderId,
    metadata: {
      customerName: orderMeta.customerName || "",
      phone: orderMeta.phone || ""
    }
  });
}

/**
 * Atomically cancels an order and restores size-level stock EXACTLY ONCE.
 * - Verifies order.status !== "Cancelled" and order.restocked !== true inside the transaction.
 * - Reads all unique product documents BEFORE issuing any writes (Firestore transaction rule).
 * - Safely combines multiple line items referencing the same productId.
 * - Skips deleted products gracefully while logging skipped items.
 * - Marks restocked: true and writes ORDER_RESTOCK entries to inventory_logs.
 */
export async function cancelOrderAndRestockAtomic(orderId, reason = "") {
  const user = auth.currentUser;
  if (!user) throw new Error("Administrator authentication required.");

  const orderRef = doc(db, "orders", orderId);
  const cleanReason = String(reason || "").trim() || "Cancelled by administrator";

  const summary = await runTransaction(db, async (tx) => {
    // 1. Read order live inside transaction
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) {
      throw new Error("Order document no longer exists.");
    }

    const orderData = orderSnap.data();
    if (orderData.restocked === true) {
      throw new Error("This order has already been restocked. Duplicate restocking is blocked.");
    }
    if (orderData.status === "Cancelled") {
      throw new Error("This order is already cancelled.");
    }

    // Orders never confirmed had no stock taken, so there is nothing to restore
    const items =
      orderData.stockDeducted !== false && Array.isArray(orderData.items) ? orderData.items : [];

    // 2. Gather unique productIds and read ALL of them BEFORE any write
    const uniqueProductIds = [
      ...new Set(items.map((item) => item.productId).filter(Boolean))
    ];

    const productStateMap = new Map();
    for (const pid of uniqueProductIds) {
      const pRef = doc(db, "products", pid);
      const pSnap = await tx.get(pRef);
      if (pSnap.exists()) {
        const pData = pSnap.data();
        productStateMap.set(pid, {
          ref: pRef,
          data: pData,
          workingSizes: { ...(pData.sizes || {}) },
          dirty: false
        });
      }
    }

    // 3. Compute exact size-level restorations & inventory_logs payloads
    const restoredItems = [];
    const skippedItems = [];
    const logWrites = [];

    for (const item of items) {
      const pid = item.productId;
      const sizeLabel = String(item.size || "").trim();
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));

      if (!pid || !sizeLabel || qty <= 0) {
        skippedItems.push({
          title: item.title || "Unknown item",
          size: sizeLabel,
          reason: "Missing product ID, size, or quantity"
        });
        continue;
      }

      const prodState = productStateMap.get(pid);
      if (!prodState) {
        skippedItems.push({
          productId: pid,
          title: item.title || pid,
          size: sizeLabel,
          quantity: qty,
          reason: "Product no longer exists"
        });
        continue;
      }

      const previousStock = Math.max(0, Math.floor(Number(prodState.workingSizes[sizeLabel]) || 0));
      const newStock = previousStock + qty;
      prodState.workingSizes[sizeLabel] = newStock;
      prodState.dirty = true;

      restoredItems.push({
        productId: pid,
        title: prodState.data.title || item.title || "",
        color: prodState.data.color || item.color || "",
        size: sizeLabel,
        quantity: qty,
        previousStock,
        newStock
      });

      logWrites.push({
        ref: doc(collection(db, "inventory_logs")),
        payload: {
          productId: pid,
          productTitle: prodState.data.title || item.title || "",
          color: prodState.data.color || item.color || "",
          styleCode: prodState.data.styleCode || "",
          orderId: orderData.orderId || orderId,
          size: sizeLabel,
          type: "ORDER_RESTOCK",
          previousStock,
          delta: qty,
          newStock,
          reason: `Order cancelled (${orderData.orderId || orderId}): ${cleanReason}`,
          adminUid: user.uid,
          adminEmail: user.email || "",
          timestamp: serverTimestamp()
        }
      });
    }

    // 4. Issue ALL writes atomically
    for (const prodState of productStateMap.values()) {
      if (prodState.dirty) {
        tx.update(prodState.ref, {
          sizes: prodState.workingSizes,
          updatedAt: serverTimestamp()
        });
      }
    }

    for (const lw of logWrites) {
      tx.set(lw.ref, lw.payload);
    }

    tx.update(orderRef, {
      status: "Cancelled",
      restocked: true,
      cancelReason: cleanReason,
      cancelledAt: serverTimestamp(),
      cancelledBy: user.email || user.uid,
      restockSummary: {
        restoredCount: restoredItems.length,
        skippedCount: skippedItems.length
      },
      updatedAt: serverTimestamp()
    });

    return {
      orderId: orderData.orderId || orderId,
      previousStatus: orderData.status || "Pending",
      restoredItems,
      skippedItems
    };
  });

  await logAdminActivity({
    action: "ORDER_CANCELLED_RESTOCKED",
    recordId: orderId,
    metadata: {
      previousStatus: summary.previousStatus,
      reason: cleanReason,
      restoredUnits: summary.restoredItems.reduce((acc, it) => acc + it.quantity, 0),
      skippedProducts: summary.skippedItems.length
    }
  });

  return summary;
}

/**
 * Atomic checkout order creation (used by Phase 9 store/checkout.html).
 * Re-reads live product prices, stock, store settings, and coupon from Firestore inside
 * a single transaction — never trusting browser-supplied totals or cart prices.
 */
export async function createOrderAtomic({
  customerId = "GUEST",
  customerName,
  phone,
  whatsappNumber = "",
  address,
  cartItems,
  couponCode = "",
  paymentMethod = "COD",
  upiTransactionId = "",
  saveAddressToProfile = false
}) {
  if (!Array.isArray(cartItems) || cartItems.length === 0) {
    throw new Error("Your shopping bag is empty.");
  }
  if (!["COD", "UPI"].includes(paymentMethod)) {
    throw new Error("Unsupported payment method selected.");
  }

  const normalizedCode = String(couponCode || "").trim().toUpperCase();
  const cleanPhone = normalizeIndianPhone(phone);
  const cleanWhatsapp = whatsappNumber ? normalizeIndianPhone(whatsappNumber) : cleanPhone;

  // Try up to 3 unique Order IDs in the unlikely event of a collision
  for (let attempt = 0; attempt < 3; attempt++) {
    const candidateOrderId = generateOrderId("STORE");
    const orderRef = doc(db, "orders", candidateOrderId);
    const settingsRef = doc(db, "settings", "store");
    const couponRef = normalizedCode ? doc(db, "coupons", normalizedCode) : null;

    let collision = false;

    const receipt = await runTransaction(db, async (tx) => {
      // 1. ALL READS FIRST
      const existingOrderSnap = await tx.get(orderRef);
      if (existingOrderSnap.exists()) {
        collision = true;
        return null;
      }

      const settingsSnap = await tx.get(settingsRef);
      const settings = settingsSnap.exists()
        ? { ...DEFAULT_STORE_SETTINGS, ...settingsSnap.data() }
        : { ...DEFAULT_STORE_SETTINGS };

      if (paymentMethod === "COD" && settings.codEnabled === false) {
        throw new Error("Cash on Delivery is currently disabled.");
      }
      if (paymentMethod === "UPI" && settings.upiEnabled === false) {
        throw new Error("Manual UPI payment is currently disabled.");
      }

      let couponData = null;
      if (couponRef) {
        const couponSnap = await tx.get(couponRef);
        if (!couponSnap.exists()) {
          throw new Error(`Coupon "${normalizedCode}" does not exist.`);
        }
        couponData = couponSnap.data();
      }

      const uniquePids = [...new Set(cartItems.map((c) => c.productId).filter(Boolean))];
      const productMap = new Map();
      for (const pid of uniquePids) {
        const pRef = doc(db, "products", pid);
        const pSnap = await tx.get(pRef);
        if (!pSnap.exists()) {
          throw new Error("One of the items in your bag is no longer available.");
        }
        const pData = pSnap.data();
        if (!pData.isActive) {
          throw new Error(`"${pData.title || "Product"}" is currently unavailable.`);
        }
        productMap.set(pid, {
          ref: pRef,
          data: pData,
          workingSizes: { ...(pData.sizes || {}) }
        });
      }

      // 2. VALIDATE STOCK & COMPUTE LIVE SUBTOTAL
      const orderItems = [];
      let subtotal = 0;

      for (const line of cartItems) {
        const sizeLabel = String(line.size || "").trim();
        const qty = Math.floor(Number(line.quantity) || 0);
        if (!sizeLabel || qty <= 0) {
          throw new Error("Invalid item size or quantity in your bag.");
        }

        const entry = productMap.get(line.productId);
        const available = Math.max(0, Math.floor(Number(entry.workingSizes[sizeLabel]) || 0));
        if (available < qty) {
          throw new Error(
            `Only ${available} left for "${entry.data.title}" (${entry.data.color}) in size ${sizeLabel}.`
          );
        }

        const unitPrice = Math.max(0, Number(entry.data.price) || 0);
        if (unitPrice <= 0) {
          throw new Error(`Invalid price on "${entry.data.title}".`);
        }

        const nextStock = available - qty;
        entry.workingSizes[sizeLabel] = nextStock;

        subtotal += unitPrice * qty;
        orderItems.push({
          productId: line.productId,
          title: entry.data.title || "",
          color: entry.data.color || "",
          size: sizeLabel,
          price: unitPrice,
          quantity: qty,
          imageUrl: sanitizeUrl(entry.data.imageUrls?.[0] || "")
        });
      }

      // 3. REVALIDATE COUPON LIVE
      let discountAmount = 0;
      let appliedCouponCode = "";

      if (couponData) {
        if (!couponData.isActive) {
          throw new Error(`Coupon "${normalizedCode}" is currently inactive.`);
        }
        const expiry = toDate(couponData.expiresAt);
        if (expiry && expiry < new Date()) {
          throw new Error(`Coupon "${normalizedCode}" has expired.`);
        }
        const usageLimit = Math.max(0, Number(couponData.usageLimit) || 0);
        const usedCount = Math.max(0, Number(couponData.usedCount) || 0);
        if (usageLimit > 0 && usedCount >= usageLimit) {
          throw new Error(`Coupon "${normalizedCode}" has reached its usage limit.`);
        }
        const minOrder = Math.max(0, Number(couponData.minOrderAmount) || 0);
        if (subtotal < minOrder) {
          throw new Error(
            `Minimum order of ${settings.currencySymbol || "₹"}${minOrder} required for coupon "${normalizedCode}".`
          );
        }

        const value = Number(couponData.value) || 0;
        if (couponData.type === "percent") {
          discountAmount = (subtotal * value) / 100;
          const cap = Number(couponData.maxDiscount) || 0;
          if (cap > 0 && discountAmount > cap) discountAmount = cap;
        } else {
          discountAmount = value;
        }
        discountAmount = Math.min(subtotal, Math.max(0, Math.round(discountAmount * 100) / 100));
        appliedCouponCode = normalizedCode;
      }

      // 4. COMPUTE SHIPPING & TOTAL LIVE
      const discountedSubtotal = Math.max(0, subtotal - discountAmount);
      const freeThreshold = Math.max(0, Number(settings.freeShippingThreshold) || 0);
      const flatShipping = Math.max(0, Number(settings.flatShippingFee) || 0);
      const shippingFee = freeThreshold > 0 && discountedSubtotal >= freeThreshold ? 0 : flatShipping;
      const total = Math.round((discountedSubtotal + shippingFee) * 100) / 100;

      if (total <= 0) {
        throw new Error("Order total must be greater than zero.");
      }

      const cleanAddress = {
        street: String(address.street || "").trim(),
        landmark: String(address.landmark || "").trim(),
        city: String(address.city || "").trim(),
        state: String(address.state || "").trim(),
        pinCode: String(address.pinCode || "").trim()
      };

      const orderDocPayload = {
        orderId: candidateOrderId,
        customerId: customerId || "GUEST",
        customerName: String(customerName || "").trim(),
        phone: cleanPhone,
        whatsappNumber: cleanWhatsapp,
        address: cleanAddress,
        items: orderItems,
        subtotal: Math.round(subtotal * 100) / 100,
        couponCode: appliedCouponCode,
        discountAmount,
        shippingFee,
        total,
        paymentMethod,
        upiTransactionId: paymentMethod === "UPI" ? String(upiTransactionId || "").trim() : "",
        paymentVerified: false,
        status: "Pending",
        whatsappConfirmed: false,
        restocked: false,
        stockDeducted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      // 5. ALL WRITES LAST (stock and coupon usage are applied when an admin confirms)
      tx.set(orderRef, orderDocPayload);

      if (saveAddressToProfile && customerId && customerId !== "GUEST" && auth.currentUser?.uid === customerId) {
        const userRef = doc(db, "users", customerId);
        tx.update(userRef, {
          name: String(customerName || "").trim(),
          phone: cleanPhone,
          address: cleanAddress,
          updatedAt: serverTimestamp()
        });
      }

      return {
        ...orderDocPayload,
        createdAtIso: new Date().toISOString()
      };
    });

    if (!collision && receipt) {
      return receipt;
    }
  }

  throw new Error("Could not generate a unique Order ID. Please try again.");
}
