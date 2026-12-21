// shared/services/settingsService.js
// Manages dynamic store branding (settings/store) and homepage content (settings/homepage).

import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "../firebase-config.js";

export const DEFAULT_STORE_SETTINGS = {
  storeName: "Men's Editorial Store",
  logoUrl: "",
  tagline: "Modern Menswear, Crafted for Everyday Confidence",
  description: "Curated contemporary menswear delivered across India.",
  whatsappNumber: "",
  contactEmail: "",
  contactPhone: "",
  currency: "INR",
  currencySymbol: "₹",
  upiId: "",
  upiAccountName: "",
  codEnabled: true,
  upiEnabled: true,
  freeShippingThreshold: 1499,
  flatShippingFee: 99,
  storeAddress: ""
};

export const DEFAULT_HOMEPAGE_CONTENT = {
  announcements: [
    "Complimentary Shipping on Prepaid & COD Orders",
    "Cash on Delivery & UPI Available Across India"
  ],
  hero: {
    eyebrow: "NEW SEASON COLLECTION",
    headline: "Refined Essentials for the Modern Wardrobe",
    subheadline: "Elevated cuts, breathable fabrics, and timeless menswear silhouettes.",
    imageUrl: "https://images.unsplash.com/photo-1490578474895-699cd4e2cf59?auto=format&fit=crop&w=1600&q=80",
    primaryCtaText: "Shop Collection",
    primaryCtaLink: "./shop.html",
    secondaryCtaText: "Trending Now",
    secondaryCtaLink: "#trending-section"
  },
  promoBanner: {
    enabled: true,
    eyebrow: "LIMITED DROP",
    title: "Crafted Cotton Tees & Tailored Shirts",
    description: "Discover effortless fits designed to move from weekday meetings to weekend getaways.",
    ctaText: "Explore All Styles",
    ctaLink: "./shop.html",
    imageUrl: "https://images.unsplash.com/photo-1617137984095-74e4e5e3613f?auto=format&fit=crop&w=1200&q=80"
  },
  featuredCategories: ["T-Shirts", "Shirts", "Pants", "Jeans", "Socks"],
  showNewArrivals: true,
  showBestSellers: true
};

const STORE_DOC_REF = () => doc(db, "settings", "store");
const HOMEPAGE_DOC_REF = () => doc(db, "settings", "homepage");

export function subscribeStoreSettings(onData, onError) {
  return onSnapshot(
    STORE_DOC_REF(),
    (snap) => {
      const data = snap.exists()
        ? { ...DEFAULT_STORE_SETTINGS, ...snap.data() }
        : { ...DEFAULT_STORE_SETTINGS };
      onData(data);
    },
    (err) => {
      console.error("Failed to subscribe to settings/store:", err);
      if (onError) onError(err);
      onData({ ...DEFAULT_STORE_SETTINGS });
    }
  );
}

export async function getStoreSettingsOnce() {
  const snap = await getDoc(STORE_DOC_REF());
  return snap.exists()
    ? { ...DEFAULT_STORE_SETTINGS, ...snap.data() }
    : { ...DEFAULT_STORE_SETTINGS };
}

export async function updateStoreSettings(payload) {
  await setDoc(
    STORE_DOC_REF(),
    {
      ...payload,
      freeShippingThreshold: Number(payload.freeShippingThreshold) || 0,
      flatShippingFee: Number(payload.flatShippingFee) || 0,
      codEnabled: Boolean(payload.codEnabled),
      upiEnabled: Boolean(payload.upiEnabled),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

export function subscribeHomepageContent(onData, onError) {
  return onSnapshot(
    HOMEPAGE_DOC_REF(),
    (snap) => {
      const data = snap.exists()
        ? {
            ...DEFAULT_HOMEPAGE_CONTENT,
            ...snap.data(),
            hero: { ...DEFAULT_HOMEPAGE_CONTENT.hero, ...(snap.data().hero || {}) },
            promoBanner: {
              ...DEFAULT_HOMEPAGE_CONTENT.promoBanner,
              ...(snap.data().promoBanner || {})
            }
          }
        : { ...DEFAULT_HOMEPAGE_CONTENT };
      onData(data);
    },
    (err) => {
      console.error("Failed to subscribe to settings/homepage:", err);
      if (onError) onError(err);
      onData({ ...DEFAULT_HOMEPAGE_CONTENT });
    }
  );
}

export async function updateHomepageContent(payload) {
  await setDoc(
    HOMEPAGE_DOC_REF(),
    {
      ...payload,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

/**
 * Updates browser document title dynamically whenever settings/store changes.
 */
export function applyBrandingToDocument(settings, pageTitle = "") {
  const storeName = settings?.storeName || DEFAULT_STORE_SETTINGS.storeName;
  document.title = pageTitle ? `${pageTitle} | ${storeName}` : storeName;
}
