// shared/services/settingsService.js
// Manages dynamic store branding (settings/store) and homepage content (settings/homepage).
// Updates stream live via Firestore onSnapshot() without source changes or redeployment.

import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "../firebase-config.js";
import { normalizeIndianPhone, sanitizeUrl } from "../utils/formatters.js";
import { logAdminActivity } from "./activityLogService.js";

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
    "Complimentary Shipping on Orders Above Free-Shipping Threshold",
    "Cash on Delivery & Manual UPI Available Across India"
  ],
  includeDynamicShippingAnnouncement: true,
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
  showTrendingNow: true,
  trendingTitle: "Trending Now",
  showNewArrivals: true,
  newArrivalsTitle: "New Arrivals",
  showBestSellers: true,
  bestSellersTitle: "Best Sellers"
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

export async function updateStoreSettings(rawPayload) {
  const cleanPayload = {
    storeName: String(rawPayload.storeName || "").trim() || DEFAULT_STORE_SETTINGS.storeName,
    logoUrl: sanitizeUrl(rawPayload.logoUrl || ""),
    tagline: String(rawPayload.tagline || "").trim(),
    description: String(rawPayload.description || "").trim(),
    whatsappNumber: rawPayload.whatsappNumber
      ? normalizeIndianPhone(rawPayload.whatsappNumber)
      : "",
    contactEmail: String(rawPayload.contactEmail || "").trim(),
    contactPhone: String(rawPayload.contactPhone || "").trim(),
    currency: String(rawPayload.currency || "INR").trim().toUpperCase() || "INR",
    currencySymbol: String(rawPayload.currencySymbol || "₹").trim() || "₹",
    upiId: String(rawPayload.upiId || "").trim(),
    upiAccountName: String(rawPayload.upiAccountName || "").trim(),
    codEnabled: Boolean(rawPayload.codEnabled),
    upiEnabled: Boolean(rawPayload.upiEnabled),
    freeShippingThreshold: Math.max(0, Number(rawPayload.freeShippingThreshold) || 0),
    flatShippingFee: Math.max(0, Number(rawPayload.flatShippingFee) || 0),
    storeAddress: String(rawPayload.storeAddress || "").trim(),
    updatedAt: serverTimestamp()
  };

  await setDoc(STORE_DOC_REF(), cleanPayload, { merge: true });

  await logAdminActivity({
    action: "STORE_SETTINGS_UPDATED",
    recordId: "settings/store",
    metadata: {
      storeName: cleanPayload.storeName,
      currency: cleanPayload.currency,
      codEnabled: cleanPayload.codEnabled,
      upiEnabled: cleanPayload.upiEnabled,
      freeShippingThreshold: cleanPayload.freeShippingThreshold,
      flatShippingFee: cleanPayload.flatShippingFee
    }
  });

  return cleanPayload;
}

export function subscribeHomepageContent(onData, onError) {
  return onSnapshot(
    HOMEPAGE_DOC_REF(),
    (snap) => {
      if (!snap.exists()) {
        onData({ ...DEFAULT_HOMEPAGE_CONTENT });
        return;
      }
      const raw = snap.data();
      const merged = {
        ...DEFAULT_HOMEPAGE_CONTENT,
        ...raw,
        announcements: Array.isArray(raw.announcements)
          ? raw.announcements
          : DEFAULT_HOMEPAGE_CONTENT.announcements,
        featuredCategories: Array.isArray(raw.featuredCategories)
          ? raw.featuredCategories
          : DEFAULT_HOMEPAGE_CONTENT.featuredCategories,
        hero: {
          ...DEFAULT_HOMEPAGE_CONTENT.hero,
          ...(raw.hero || {})
        },
        promoBanner: {
          ...DEFAULT_HOMEPAGE_CONTENT.promoBanner,
          ...(raw.promoBanner || {})
        }
      };
      onData(merged);
    },
    (err) => {
      console.error("Failed to subscribe to settings/homepage:", err);
      if (onError) onError(err);
      onData({ ...DEFAULT_HOMEPAGE_CONTENT });
    }
  );
}

/**
 * Sanitizes internal relative links (./shop.html, #trending-section) or safe https:// URLs.
 */
function sanitizeCtaLink(link = "", fallback = "./shop.html") {
  const trimmed = String(link || "").trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith("./") || trimmed.startsWith("#") || trimmed.startsWith("/")) {
    return trimmed;
  }
  return sanitizeUrl(trimmed) || fallback;
}

export async function updateHomepageContent(rawPayload) {
  const heroRaw = rawPayload.hero || {};
  const promoRaw = rawPayload.promoBanner || {};

  const cleanAnnouncements = (Array.isArray(rawPayload.announcements) ? rawPayload.announcements : [])
    .map((msg) => String(msg || "").trim())
    .filter(Boolean);

  const cleanFeaturedCategories = [
    ...new Set(
      (Array.isArray(rawPayload.featuredCategories) ? rawPayload.featuredCategories : [])
        .map((c) => String(c || "").trim())
        .filter(Boolean)
    )
  ];

  const cleanPayload = {
    announcements: cleanAnnouncements,
    includeDynamicShippingAnnouncement: Boolean(rawPayload.includeDynamicShippingAnnouncement),
    hero: {
      eyebrow: String(heroRaw.eyebrow || "").trim(),
      headline: String(heroRaw.headline || "").trim() || DEFAULT_HOMEPAGE_CONTENT.hero.headline,
      subheadline: String(heroRaw.subheadline || "").trim(),
      imageUrl: sanitizeUrl(heroRaw.imageUrl || "") || DEFAULT_HOMEPAGE_CONTENT.hero.imageUrl,
      primaryCtaText: String(heroRaw.primaryCtaText || "").trim() || "Shop Collection",
      primaryCtaLink: sanitizeCtaLink(heroRaw.primaryCtaLink, "./shop.html"),
      secondaryCtaText: String(heroRaw.secondaryCtaText || "").trim(),
      secondaryCtaLink: sanitizeCtaLink(heroRaw.secondaryCtaLink, "#trending-section")
    },
    promoBanner: {
      enabled: Boolean(promoRaw.enabled),
      eyebrow: String(promoRaw.eyebrow || "").trim(),
      title: String(promoRaw.title || "").trim(),
      description: String(promoRaw.description || "").trim(),
      ctaText: String(promoRaw.ctaText || "").trim() || "Explore Now",
      ctaLink: sanitizeCtaLink(promoRaw.ctaLink, "./shop.html"),
      imageUrl: sanitizeUrl(promoRaw.imageUrl || "")
    },
    featuredCategories: cleanFeaturedCategories,
    showTrendingNow: Boolean(rawPayload.showTrendingNow),
    trendingTitle: String(rawPayload.trendingTitle || "").trim() || "Trending Now",
    showNewArrivals: Boolean(rawPayload.showNewArrivals),
    newArrivalsTitle: String(rawPayload.newArrivalsTitle || "").trim() || "New Arrivals",
    showBestSellers: Boolean(rawPayload.showBestSellers),
    bestSellersTitle: String(rawPayload.bestSellersTitle || "").trim() || "Best Sellers",
    updatedAt: serverTimestamp()
  };

  await setDoc(HOMEPAGE_DOC_REF(), cleanPayload, { merge: true });

  await logAdminActivity({
    action: "HOMEPAGE_CONTENT_UPDATED",
    recordId: "settings/homepage",
    metadata: {
      announcementsCount: cleanAnnouncements.length,
      heroHeadline: cleanPayload.hero.headline,
      promoEnabled: cleanPayload.promoBanner.enabled,
      featuredCategoriesCount: cleanFeaturedCategories.length
    }
  });

  return cleanPayload;
}

/**
 * Updates browser document title dynamically whenever settings/store changes.
 */
export function applyBrandingToDocument(settings, pageTitle = "") {
  const storeName = settings?.storeName || DEFAULT_STORE_SETTINGS.storeName;
  document.title = pageTitle ? `${pageTitle} | ${storeName}` : storeName;
}
