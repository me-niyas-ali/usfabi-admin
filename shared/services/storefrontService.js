// shared/services/storefrontService.js
// Customer Storefront Firestore queries, reviews, stock/price alerts,
// localStorage Cart, Guest-to-Account Wishlist sync, and Recently Viewed helpers.

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "../firebase-config.js";
import { sanitizeUrl, toDate } from "../utils/formatters.js";

const CART_STORAGE_KEY = "fashion_store_cart_v1";
const GUEST_WISHLIST_KEY = "fashion_store_guest_wishlist_v1";
const RECENTLY_VIEWED_KEY = "fashion_store_recent_products_v1";

// =========================================================================
// 1. Product Queries (Always filtered by isActive == true per Firestore rules)
// =========================================================================

/**
 * Streams all active products in real time, sorted newest-first client-side
 * (avoids composite index errors on fresh Firestore projects).
 */
export function subscribeActiveProducts(onData, onError) {
  const q = query(collection(db, "products"), where("isActive", "==", true));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const ta = toDate(a.createdAt)?.getTime() || 0;
          const tb = toDate(b.createdAt)?.getTime() || 0;
          return tb - ta;
        });
      onData(items);
    },
    (err) => {
      console.error("subscribeActiveProducts error:", err);
      if (onError) onError(err);
    }
  );
}

/**
 * Streams a single active product by document ID.
 */
export function subscribeProductById(productId, onData, onError) {
  if (!productId) {
    onData(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, "products", productId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = { id: snap.id, ...snap.data() };
      onData(data.isActive ? data : null);
    },
    (err) => {
      // Permission denied occurs if product is hidden (isActive: false) for public readers
      console.warn("subscribeProductById error:", err);
      if (onError) onError(err);
      onData(null);
    }
  );
}

/**
 * Queries other active colourways sharing the same styleCode ("More Colors").
 * Variations are strictly size-only; each colour is a separate product document.
 */
export function subscribeMoreColors(styleCode, excludeProductId, onData, onError) {
  const cleanCode = String(styleCode || "").trim().toUpperCase();
  if (!cleanCode) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, "products"),
    where("isActive", "==", true),
    where("styleCode", "==", cleanCode)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const siblings = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((p) => p.id !== excludeProductId)
        .sort((a, b) => String(a.color || "").localeCompare(String(b.color || "")));
      onData(siblings);
    },
    (err) => {
      console.error("subscribeMoreColors error:", err);
      if (onError) onError(err);
      onData([]);
    }
  );
}

// =========================================================================
// 2. Product Reviews (Only approved reviews shown publicly; new ones start pending)
// =========================================================================

export function subscribeApprovedReviews(productId, onData, onError) {
  if (!productId) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, "reviews"),
    where("productId", "==", productId),
    where("status", "==", "approved")
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const reviews = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const ta = toDate(a.createdAt)?.getTime() || 0;
          const tb = toDate(b.createdAt)?.getTime() || 0;
          return tb - ta;
        });
      onData(reviews);
    },
    (err) => {
      console.error("subscribeApprovedReviews error:", err);
      if (onError) onError(err);
      onData([]);
    }
  );
}

export async function submitProductReview({
  productId,
  productTitle = "",
  rating,
  title = "",
  comment = "",
  photoUrls = [],
  customerName = ""
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in to submit a product review.");

  const intRating = Math.floor(Number(rating));
  if (Number.isNaN(intRating) || intRating < 1 || intRating > 5) {
    throw new Error("Rating must be between 1 and 5 stars.");
  }

  const cleanComment = String(comment || "").trim();
  if (cleanComment.length < 5) {
    throw new Error("Please write a short review (at least 5 characters).");
  }

  const cleanPhotos = (Array.isArray(photoUrls) ? photoUrls : [])
    .map((u) => sanitizeUrl(u))
    .filter(Boolean)
    .slice(0, 3);

  const docRef = await addDoc(collection(db, "reviews"), {
    productId,
    productTitle: String(productTitle || "").trim(),
    customerId: user.uid,
    customerName: String(customerName || user.displayName || "Verified Shopper").trim(),
    customerEmail: user.email || "",
    rating: intRating,
    title: String(title || "").trim(),
    comment: cleanComment,
    photoUrls: cleanPhotos,
    status: "pending", // Moderated by Admin before public display
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  return docRef.id;
}

// =========================================================================
// 3. Back-in-Stock & Price-Drop Alerts (notifications collection)
// =========================================================================

export async function subscribeProductAlert({
  productId,
  productTitle = "",
  color = "",
  size = "",
  type = "back_in_stock",
  contact = ""
}) {
  if (!["back_in_stock", "price_drop"].includes(type)) {
    throw new Error("Invalid alert type.");
  }
  const cleanContact = String(contact || "").trim();
  if (cleanContact.length < 5) {
    throw new Error("Enter a valid email address or mobile number.");
  }

  const user = auth.currentUser;
  const docRef = await addDoc(collection(db, "notifications"), {
    type,
    status: "subscribed",
    productId,
    productTitle: String(productTitle || "").trim(),
    color: String(color || "").trim(),
    size: String(size || "").trim(),
    contact: cleanContact,
    customerId: user ? user.uid : "GUEST",
    createdAt: serverTimestamp()
  });

  return docRef.id;
}

/**
 * Subscribes to published promotional broadcasts for display on the storefront.
 * Fails silently if Firestore rules have not yet been deployed with public read access.
 */
export function subscribePromotionalNotifications(onData) {
  const q = query(
    collection(db, "notifications"),
    where("type", "==", "promotional"),
    where("status", "==", "sent")
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0));
      onData(items);
    },
    () => {
      // Old rules deny unauthenticated promotional reads; degrade gracefully
      onData([]);
    }
  );
}

// =========================================================================
// 4. LocalStorage Cart, Guest Wishlist Sync & Recently Viewed
// =========================================================================

export function readCartFromStorage() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item && item.productId && item.size && Number(item.quantity) > 0
    );
  } catch {
    return [];
  }
}

export function writeCartToStorage(cart = []) {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch (err) {
    console.warn("Could not persist cart to localStorage:", err);
  }
}

export function readGuestWishlist() {
  try {
    const raw = localStorage.getItem(GUEST_WISHLIST_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? [...new Set(parsed.filter(Boolean))] : [];
  } catch {
    return [];
  }
}

export function writeGuestWishlist(ids = []) {
  try {
    const unique = [...new Set((ids || []).filter(Boolean))];
    localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(unique));
  } catch (err) {
    console.warn("Could not persist guest wishlist:", err);
  }
}

/**
 * Merges guest localStorage wishlist into authenticated user's Firestore wishlist
 * without duplicates, then clears local guest wishlist upon successful write.
 */
export async function mergeGuestWishlistToUser(uid, existingFirestoreWishlist = []) {
  const guestIds = readGuestWishlist();
  const base = Array.isArray(existingFirestoreWishlist) ? existingFirestoreWishlist : [];
  if (guestIds.length === 0) return [...new Set(base.filter(Boolean))];

  const merged = [...new Set([...base, ...guestIds].filter(Boolean))];
  await updateDoc(doc(db, "users", uid), {
    wishlist: merged,
    updatedAt: serverTimestamp()
  });
  writeGuestWishlist([]);
  return merged;
}

export async function saveUserWishlist(uid, ids = []) {
  const unique = [...new Set((ids || []).filter(Boolean))];
  await updateDoc(doc(db, "users", uid), {
    wishlist: unique,
    updatedAt: serverTimestamp()
  });
  return unique;
}

export function readRecentlyViewedIds() {
  try {
    const raw = localStorage.getItem(RECENTLY_VIEWED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function pushRecentlyViewedId(productId) {
  if (!productId) return;
  try {
    const existing = readRecentlyViewedIds().filter((id) => id !== productId);
    const updated = [productId, ...existing].slice(0, 8);
    localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota issues
  }
}
