// shared/services/inventoryService.js
// Atomic size-level stock adjustments with negative-stock prevention and audit history.

import {
  collection,
  doc,
  query,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "../firebase-config.js";
import { logAdminActivity } from "./activityLogService.js";

/**
 * Atomically adjusts stock for a single product + size using a Firestore transaction.
 * mode: "STOCK_IN" (adds quantity) | "STOCK_OUT" (subtracts quantity) | "MANUAL_ADJUSTMENT" (sets exact target quantity)
 * Prevents stock from ever dropping below zero and writes an inventory_logs entry in the same transaction.
 */
export async function adjustProductSizeStock({
  productId,
  size,
  mode,
  quantity,
  reason = ""
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Administrator authentication required.");

  const sizeLabel = String(size || "").trim();
  if (!sizeLabel) throw new Error("Size label is required.");

  const qtyInt = Math.floor(Number(quantity));
  if (Number.isNaN(qtyInt)) throw new Error("Quantity must be a valid integer.");

  if ((mode === "STOCK_IN" || mode === "STOCK_OUT") && qtyInt <= 0) {
    throw new Error("Quantity for Stock IN / Stock OUT must be greater than 0.");
  }
  if (mode === "MANUAL_ADJUSTMENT" && qtyInt < 0) {
    throw new Error("Stock cannot be set to a negative number.");
  }

  const productRef = doc(db, "products", productId);
  const logRef = doc(collection(db, "inventory_logs"));

  const result = await runTransaction(db, async (tx) => {
    const snap = await tx.get(productRef);
    if (!snap.exists()) {
      throw new Error("Product no longer exists.");
    }

    const productData = snap.data();
    const currentSizes = { ...(productData.sizes || {}) };
    const previousStock = Math.max(0, Math.floor(Number(currentSizes[sizeLabel]) || 0));

    let newStock = previousStock;
    if (mode === "STOCK_IN") {
      newStock = previousStock + qtyInt;
    } else if (mode === "STOCK_OUT") {
      newStock = previousStock - qtyInt;
    } else if (mode === "MANUAL_ADJUSTMENT") {
      newStock = qtyInt;
    } else {
      throw new Error(`Unsupported adjustment mode: ${mode}`);
    }

    if (newStock < 0) {
      throw new Error(
        `Insufficient stock for size ${sizeLabel}. Available: ${previousStock}, requested removal: ${qtyInt}.`
      );
    }

    const delta = newStock - previousStock;
    if (delta === 0) {
      throw new Error(`Stock for size ${sizeLabel} is already ${previousStock}.`);
    }

    currentSizes[sizeLabel] = newStock;

    tx.update(productRef, {
      sizes: currentSizes,
      updatedAt: serverTimestamp()
    });

    tx.set(logRef, {
      productId,
      productTitle: productData.title || "",
      color: productData.color || "",
      styleCode: productData.styleCode || "",
      size: sizeLabel,
      type: mode,
      previousStock,
      delta,
      newStock,
      reason: String(reason || "").trim() || mode.replace("_", " "),
      adminUid: user.uid,
      adminEmail: user.email || "",
      timestamp: serverTimestamp()
    });

    return {
      productTitle: productData.title || "",
      color: productData.color || "",
      size: sizeLabel,
      previousStock,
      delta,
      newStock
    };
  });

  await logAdminActivity({
    action: `INVENTORY_${mode}`,
    recordId: productId,
    metadata: {
      title: result.productTitle,
      color: result.color,
      size: result.size,
      previousStock: result.previousStock,
      delta: result.delta,
      newStock: result.newStock,
      reason: String(reason || "").trim()
    }
  });

  return result;
}

/**
 * Subscribes to recent inventory movement logs in real time.
 */
export function subscribeInventoryLogs(maxCount = 150, onData, onError) {
  const q = query(
    collection(db, "inventory_logs"),
    orderBy("timestamp", "desc"),
    limit(maxCount)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const logs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(logs);
    },
    (err) => {
      console.error("subscribeInventoryLogs error:", err);
      if (onError) onError(err);
    }
  );
}
