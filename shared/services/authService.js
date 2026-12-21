// shared/services/authService.js
// Shared authentication and role verification for Customer Storefront & Admin Studio.

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  updateProfile
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "../firebase-config.js";
import { normalizeIndianPhone } from "../utils/formatters.js";

export function subscribeAuthState(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function getUserProfile(uid) {
  if (!uid) return null;
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? { uid: snap.id, ...snap.data() } : null;
}

/**
 * Verifies admin authorization against Firestore users/{uid}.role === "admin".
 */
export async function verifyAdminRole(uid) {
  const profile = await getUserProfile(uid);
  return Boolean(profile && profile.role === "admin");
}

/**
 * Customer Registration — always forces role: "customer".
 */
export async function registerCustomer({ name, email, password, phone = "" }) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = name.trim();
  await updateProfile(cred.user, { displayName: cleanName });

  const userDoc = {
    name: cleanName,
    email: email.trim().toLowerCase(),
    phone: phone ? normalizeIndianPhone(phone) : "",
    role: "customer",
    wishlist: [],
    address: {
      street: "",
      landmark: "",
      city: "",
      state: "",
      pinCode: ""
    },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  await setDoc(doc(db, "users", cred.user.uid), userDoc);
  return { user: cred.user, profile: { uid: cred.user.uid, ...userDoc } };
}

export async function loginWithEmail(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function logoutUser() {
  await signOut(auth);
}

export async function requestPasswordReset(email) {
  await sendPasswordResetEmail(auth, email.trim());
}

/**
 * Updates allowed customer profile fields (role cannot be modified here or in rules).
 */
export async function updateCustomerProfile(uid, updates) {
  const allowed = {};
  if (typeof updates.name === "string") allowed.name = updates.name.trim();
  if (typeof updates.phone === "string") {
    allowed.phone = updates.phone ? normalizeIndianPhone(updates.phone) : "";
  }
  if (updates.address && typeof updates.address === "object") {
    allowed.address = {
      street: String(updates.address.street || "").trim(),
      landmark: String(updates.address.landmark || "").trim(),
      city: String(updates.address.city || "").trim(),
      state: String(updates.address.state || "").trim(),
      pinCode: String(updates.address.pinCode || "").trim()
    };
  }
  if (Array.isArray(updates.wishlist)) {
    allowed.wishlist = [...new Set(updates.wishlist.filter(Boolean))];
  }
  allowed.updatedAt = serverTimestamp();

  await updateDoc(doc(db, "users", uid), allowed);
}
