// shared/services/returnService.js
// Return & Exchange requests for Customer Account (Phase 10) and Admin Returns Studio (Phase 11).
// Supports size-only exchange (same product) OR colourway exchange (separate product doc ID).

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  query,
  where,
  onSnapshot,
  arrayUnion,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "../firebase-config.js";
import { toDate } from "../utils/formatters.js";
import { logAdminActivity } from "./activityLogService.js";

export const RETURN_STATUSES = ["Requested", "Approved", "Rejected", "Completed"];
export const REFUND_STATUSES = ["Not Applicable", "Pending", "Processing", "Refunded"];

/**
 * Customer submits a Return or Exchange request for a delivered order.
 * Firestore rules enforce customerId == request.auth.uid and status == "Requested".
 */
export async function submitReturnRequest({
  orderId,
  customerName = "",
  phone = "",
  requestType = "Exchange", // "Exchange" | "Refund"
  item,
  reason = "",
  notes = "",
  exchangeSize = "",
  exchangeProductId = "",
  exchangeColor = ""
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in to submit a return or exchange request.");

  if (!orderId) throw new Error("Order ID is required.");
  if (!item || !item.title) throw new Error("Please select an item from your order.");

  const cleanReason = String(reason || "").trim();
  if (cleanReason.length < 3) {
    throw new Error("Please choose or enter a return reason.");
  }

  const cleanType = requestType === "Refund" ? "Refund" : "Exchange";
  if (cleanType === "Exchange" && !String(exchangeSize || "").trim() && !String(exchangeProductId || "").trim()) {
    throw new Error("Please specify your preferred exchange size or colourway.");
  }

  const payload = {
    orderId: String(orderId).trim(),
    customerId: user.uid,
    customerName: String(customerName || user.displayName || "Customer").trim(),
    customerEmail: user.email || "",
    phone: String(phone || "").trim(),
    requestType: cleanType,
    item: {
      productId: item.productId || "",
      title: item.title || "",
      color: item.color || "",
      size: item.size || "",
      price: Number(item.price) || 0,
      quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
      imageUrl: item.imageUrl || ""
    },
    reason: cleanReason,
    notes: String(notes || "").trim(),
    exchangeSize: cleanType === "Exchange" ? String(exchangeSize || item.size || "").trim() : "",
    exchangeProductId: cleanType === "Exchange" ? String(exchangeProductId || item.productId || "").trim() : "",
    exchangeColor: cleanType === "Exchange" ? String(exchangeColor || item.color || "").trim() : "",
    refundAmount: 0,
    refundStatus: cleanType === "Refund" ? "Pending" : "Not Applicable",
    status: "Requested",
    adminNote: "",
    history: [
      {
        status: "Requested",
        refundStatus: cleanType === "Refund" ? "Pending" : "Not Applicable",
        note: cleanReason,
        actor: user.email || user.uid,
        at: new Date().toISOString()
      }
    ],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const docRef = await addDoc(collection(db, "returns"), payload);
  return docRef.id;
}

/**
 * Real-time listener for a customer's own return/exchange requests.
 * Sorted newest-first client-side to avoid requiring extra composite indexes.
 */
export function subscribeCustomerReturns(customerUid, onData, onError) {
  if (!customerUid) {
    onData([]);
    return () => {};
  }
  const q = query(collection(db, "returns"), where("customerId", "==", customerUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0));
      onData(list);
    },
    (err) => {
      console.error("subscribeCustomerReturns error:", err);
      if (onError) onError(err);
    }
  );
}

/**
 * Real-time listener for ALL return/refund requests (Admin Studio — Phase 11).
 */
export function subscribeAllReturns(onData, onError) {
  return onSnapshot(
    collection(db, "returns"),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0));
      onData(list);
    },
    (err) => {
      console.error("subscribeAllReturns error:", err);
      if (onError) onError(err);
    }
  );
}

/**
 * Admin update for approving/rejecting returns, recording exchange size/product,
 * and updating auditable refund amounts & statuses (used in Phase 11 admin/returns.html).
 */
export async function updateReturnRecordAdmin(returnId, updates, auditNote = "") {
  const user = auth.currentUser;
  if (!user) throw new Error("Administrator authentication required.");

  const nextStatus = updates.status || "Requested";
  const nextRefundStatus = updates.refundStatus || "Not Applicable";
  const refundAmount = Math.max(0, Number(updates.refundAmount) || 0);

  const historyEntry = {
    status: nextStatus,
    refundStatus: nextRefundStatus,
    refundAmount,
    note: String(auditNote || updates.adminNote || `Updated to ${nextStatus}`).trim(),
    actor: user.email || user.uid,
    at: new Date().toISOString()
  };

  await updateDoc(doc(db, "returns", returnId), {
    status: nextStatus,
    refundStatus: nextRefundStatus,
    refundAmount,
    exchangeSize: String(updates.exchangeSize || "").trim(),
    exchangeProductId: String(updates.exchangeProductId || "").trim(),
    exchangeColor: String(updates.exchangeColor || "").trim(),
    adminNote: String(updates.adminNote || "").trim(),
    history: arrayUnion(historyEntry),
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: "RETURN_RECORD_UPDATED",
    recordId: returnId,
    metadata: {
      orderId: updates.orderId || "",
      status: nextStatus,
      refundStatus: nextRefundStatus,
      refundAmount
    }
  });
}
