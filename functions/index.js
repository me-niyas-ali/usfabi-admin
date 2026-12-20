const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

admin.initializeApp();

const db = admin.firestore();
const { FieldValue } = admin.firestore;

/**
 * Verifies the caller is authenticated and holds role === "admin" in Firestore.
 */
async function assertAdmin(auth) {
  if (!auth) {
    throw new HttpsError("unauthenticated", "Authentication required.");
  }
  const userSnap = await db.collection("users").doc(auth.uid).get();
  if (!userSnap.exists || userSnap.data().role !== "admin") {
    throw new HttpsError("permission-denied", "Administrator privileges required.");
  }
  return {
    uid: auth.uid,
    email: auth.token.email || userSnap.data().email || ""
  };
}

/**
 * Phase 1 Health Check
 */
exports.healthCheck = onCall({ cors: true }, async (request) => {
  return {
    status: "ok",
    timestamp: new Date().toISOString(),
    authenticated: Boolean(request.auth),
    uid: request.auth ? request.auth.uid : null
  };
});

/**
 * Phase 5: Atomic Order Cancellation & Single-Execution Inventory Restock
 * - Verifies admin authorization.
 * - Rejects duplicate cancellations or already-restocked orders.
 * - Reads all referenced products first inside the transaction (Firestore rule).
 * - Restores size-level stock atomically, skipping deleted products gracefully.
 * - Marks order status = "Cancelled" and restocked = true.
 * - Writes immutable inventory_logs and activity_logs atomically.
 */
exports.cancelOrder = onCall({ cors: true }, async (request) => {
  const adminUser = await assertAdmin(request.auth);
  const { orderDocId, reason = "" } = request.data || {};

  if (!orderDocId || typeof orderDocId !== "string") {
    throw new HttpsError("invalid-argument", "A valid orderDocId is required.");
  }

  const cleanReason = String(reason || "").trim().slice(0, 300);
  const orderRef = db.collection("orders").doc(orderDocId);

  const result = await db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpsError("not-found", "Order not found.");
    }

    const order = orderSnap.data();

    // Prevent duplicate cancellation or double restocking
    if (order.status === "Cancelled" || order.restocked === true) {
      throw new HttpsError(
        "failed-precondition",
        "This order has already been cancelled and restocked."
      );
    }

    const items = Array.isArray(order.items) ? order.items : [];
    const uniqueProductIds = [
      ...new Set(items.map((item) => item.productId).filter((id) => typeof id === "string" && id.trim().length > 0))
    ];

    // 1. Read all product documents before performing any writes
    const productSnaps = new Map();
    for (const productId of uniqueProductIds) {
      const prodRef = db.collection("products").doc(productId);
      const prodSnap = await tx.get(prodRef);
      productSnaps.set(productId, { ref: prodRef, snap: prodSnap });
    }

    // 2. Compute aggregated size restorations per product
    const updatedProducts = new Map();
    const inventoryLogEntries = [];
    const skippedItems = [];
    let restoredUnits = 0;

    for (const item of items) {
      const productId = item.productId;
      const size = String(item.size || "").trim();
      const qty = Math.max(0, parseInt(item.quantity, 10) || 0);

      if (!productId || !size || qty <= 0) {
        skippedItems.push({ productId: productId || "", title: item.title || "", reason: "Invalid item data" });
        continue;
      }

      const entry = productSnaps.get(productId);
      if (!entry || !entry.snap.exists) {
        // Gracefully skip products deleted after the order was placed
        skippedItems.push({ productId, title: item.title || "", size, qty, reason: "Product deleted" });
        continue;
      }

      const prodData = entry.snap.data();
      if (!updatedProducts.has(productId)) {
        updatedProducts.set(productId, {
          ref: entry.ref,
          title: prodData.title || item.title || "",
          color: prodData.color || "",
          sizes: { ...(prodData.sizes || {}) }
        });
      }

      const prodState = updatedProducts.get(productId);
      const prevQty = Math.max(0, parseInt(prodState.sizes[size], 10) || 0);
      const newQty = prevQty + qty;
      prodState.sizes[size] = newQty;
      restoredUnits += qty;

      inventoryLogEntries.push({
        productId,
        productTitle: prodState.title,
        color: prodState.color,
        size,
        type: "RESTOCK",
        delta: qty,
        previousQty: prevQty,
        newQty,
        reason: `Order cancelled (${order.orderId || orderDocId})${cleanReason ? `: ${cleanReason}` : ""}`,
        orderId: order.orderId || orderDocId,
        adminUid: adminUser.uid,
        adminEmail: adminUser.email,
        createdAt: FieldValue.serverTimestamp()
      });
    }

    // 3. Apply all product updates atomically
    for (const [, prodState] of updatedProducts.entries()) {
      tx.update(prodState.ref, {
        sizes: prodState.sizes,
        updatedAt: FieldValue.serverTimestamp()
      });
    }

    // 4. Mark order cancelled and permanently flagged restocked: true
    tx.update(orderRef, {
      status: "Cancelled",
      restocked: true,
      cancelledAt: FieldValue.serverTimestamp(),
      cancelledBy: adminUser.uid,
      cancellationReason: cleanReason,
      updatedAt: FieldValue.serverTimestamp()
    });

    // 5. Record immutable inventory logs
    for (const logEntry of inventoryLogEntries) {
      const logRef = db.collection("inventory_logs").doc();
      tx.set(logRef, logEntry);
    }

    // 6. Record admin activity log
    const activityRef = db.collection("activity_logs").doc();
    tx.set(activityRef, {
      adminUid: adminUser.uid,
      adminEmail: adminUser.email,
      action: "order_cancelled_and_restocked",
      recordId: orderDocId,
      metadata: {
        orderId: order.orderId || orderDocId,
        restoredUnits,
        skippedCount: skippedItems.length,
        reason: cleanReason
      },
      createdAt: FieldValue.serverTimestamp()
    });

    return {
      success: true,
      orderId: order.orderId || orderDocId,
      restoredUnits,
      skippedCount: skippedItems.length
    };
  });

  return result;
});

/**
 * Phase 5: Trusted Manual UPI Payment Verification
 * Ensures submitted UTR numbers remain pending until explicitly verified by an admin.
 */
exports.verifyUpiPayment = onCall({ cors: true }, async (request) => {
  const adminUser = await assertAdmin(request.auth);
  const { orderDocId, verified = true, note = "" } = request.data || {};

  if (!orderDocId || typeof orderDocId !== "string") {
    throw new HttpsError("invalid-argument", "A valid orderDocId is required.");
  }

  const cleanNote = String(note || "").trim().slice(0, 200);
  const orderRef = db.collection("orders").doc(orderDocId);

  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpsError("not-found", "Order not found.");
    }

    const order = orderSnap.data();
    if (order.paymentMethod !== "UPI") {
      throw new HttpsError("failed-precondition", "Payment verification applies only to UPI orders.");
    }
    if (order.status === "Cancelled") {
      throw new HttpsError("failed-precondition", "Cannot modify payment verification on a cancelled order.");
    }

    const isVerified = Boolean(verified);

    tx.update(orderRef, {
      paymentVerified: isVerified,
      paymentStatus: isVerified ? "Verified" : "Pending Verification",
      paymentVerifiedAt: isVerified ? FieldValue.serverTimestamp() : null,
      paymentVerifiedBy: isVerified ? adminUser.uid : null,
      paymentVerificationNote: cleanNote,
      updatedAt: FieldValue.serverTimestamp()
    });

    const activityRef = db.collection("activity_logs").doc();
    tx.set(activityRef, {
      adminUid: adminUser.uid,
      adminEmail: adminUser.email,
      action: isVerified ? "upi_payment_verified" : "upi_payment_unverified",
      recordId: orderDocId,
      metadata: {
        orderId: order.orderId || orderDocId,
        upiTransactionId: order.upiTransactionId || "",
        note: cleanNote
      },
      createdAt: FieldValue.serverTimestamp()
    });

    return {
      success: true,
      orderId: order.orderId || orderDocId,
      paymentVerified: isVerified
    };
  });
});

exports._internals = { db, assertAdmin };
