// shared/services/notificationService.js
// Admin management for promotional messages, back-in-stock alerts, and price-drop subscriptions.

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "../firebase-config.js";
import { toDate, sanitizeUrl } from "../utils/formatters.js";
import { logAdminActivity } from "./activityLogService.js";

/**
 * Streams all notifications sorted newest-first client-side.
 */
export function subscribeAllNotifications(onData, onError) {
  return onSnapshot(
    collection(db, "notifications"),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0));
      onData(list);
    },
    (err) => {
      console.error("subscribeAllNotifications error:", err);
      if (onError) onError(err);
    }
  );
}

/**
 * Admin creates a promotional notification or customer alert record.
 */
export async function createPromotionalNotification({
  title,
  message,
  audience = "All Customers",
  couponCode = "",
  ctaUrl = ""
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Administrator authentication required.");

  const cleanTitle = String(title || "").trim();
  const cleanMessage = String(message || "").trim();
  if (!cleanTitle || !cleanMessage) {
    throw new Error("Both title and message are required.");
  }

  const cleanLink = ctaUrl.trim().startsWith("./")
    ? ctaUrl.trim()
    : sanitizeUrl(ctaUrl || "");

  const ref = await addDoc(collection(db, "notifications"), {
    type: "promotional",
    status: "sent",
    title: cleanTitle,
    message: cleanMessage,
    audience: String(audience || "All Customers").trim(),
    couponCode: String(couponCode || "").trim().toUpperCase(),
    ctaUrl: cleanLink,
    customerId: "BROADCAST",
    createdBy: user.email || user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: "PROMO_NOTIFICATION_CREATED",
    recordId: ref.id,
    metadata: { title: cleanTitle, audience, couponCode: String(couponCode || "").trim().toUpperCase() }
  });

  return ref.id;
}

/**
 * Updates notification status ("subscribed" | "sent" | "resolved" | "dismissed").
 */
export async function updateNotificationStatus(notificationId, nextStatus, meta = {}) {
  await updateDoc(doc(db, "notifications", notificationId), {
    status: nextStatus,
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: "NOTIFICATION_STATUS_UPDATED",
    recordId: notificationId,
    metadata: { type: meta.type || "", status: nextStatus }
  });
}

/**
 * Permanently deletes a notification record.
 */
export async function deleteNotification(notificationId, meta = {}) {
  await deleteDoc(doc(db, "notifications", notificationId));

  await logAdminActivity({
    action: "NOTIFICATION_DELETED",
    recordId: notificationId,
    metadata: { type: meta.type || "", productTitle: meta.productTitle || meta.title || "" }
  });
}
