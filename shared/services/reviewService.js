// shared/services/reviewService.js
// Admin moderation for customer product reviews (approve / hide / delete).

import {
  collection,
  doc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "../firebase-config.js";
import { toDate } from "../utils/formatters.js";
import { logAdminActivity } from "./activityLogService.js";

/**
 * Streams ALL reviews for Admin Studio, sorted newest-first client-side.
 */
export function subscribeAllReviews(onData, onError) {
  return onSnapshot(
    collection(db, "reviews"),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0));
      onData(list);
    },
    (err) => {
      console.error("subscribeAllReviews error:", err);
      if (onError) onError(err);
    }
  );
}

/**
 * Sets review moderation status: "approved" | "hidden" | "pending"
 * Only "approved" reviews are publicly readable on store/product.html per Firestore rules.
 */
export async function setReviewStatus(reviewId, nextStatus, reviewMeta = {}) {
  if (!["approved", "hidden", "pending"].includes(nextStatus)) {
    throw new Error(`Invalid review status: ${nextStatus}`);
  }

  await updateDoc(doc(db, "reviews", reviewId), {
    status: nextStatus,
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: `REVIEW_${nextStatus.toUpperCase()}`,
    recordId: reviewId,
    metadata: {
      productId: reviewMeta.productId || "",
      productTitle: reviewMeta.productTitle || "",
      rating: Number(reviewMeta.rating) || 0,
      customerName: reviewMeta.customerName || ""
    }
  });
}

/**
 * Permanently deletes a review document.
 */
export async function deleteReview(reviewId, reviewMeta = {}) {
  await deleteDoc(doc(db, "reviews", reviewId));

  await logAdminActivity({
    action: "REVIEW_DELETED",
    recordId: reviewId,
    metadata: {
      productTitle: reviewMeta.productTitle || "",
      customerName: reviewMeta.customerName || "",
      rating: Number(reviewMeta.rating) || 0
    }
  });
}
