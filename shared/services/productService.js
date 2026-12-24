// shared/services/productService.js
// Product CRUD & real-time sync. Enforces size-only variations (one document per colourway).

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "../firebase-config.js";
import { sanitizeUrl, getDefaultSizesForCategory } from "../utils/formatters.js";
import { logAdminActivity } from "./activityLogService.js";

/**
 * Normalizes product payload before writing to Firestore.
 * Guarantees clean integer size-only stock maps and valid HTTPS image URLs.
 */
export function normalizeProductPayload(raw) {
  const cleanUrls = (Array.isArray(raw.imageUrls) ? raw.imageUrls : [])
    .map((u) => sanitizeUrl(u))
    .filter(Boolean);

  const cleanSizes = {};
  if (raw.sizes && typeof raw.sizes === "object") {
    for (const [sizeKey, qty] of Object.entries(raw.sizes)) {
      const label = String(sizeKey || "").trim();
      if (!label) continue;
      cleanSizes[label] = Math.max(0, Math.floor(Number(qty) || 0));
    }
  }

  return {
    title: String(raw.title || "").trim(),
    category: String(raw.category || "").trim(),
    brand: String(raw.brand || "").trim(),
    price: Math.max(0, Number(raw.price) || 0),
    color: String(raw.color || "").trim(),
    styleCode: String(raw.styleCode || "").trim().toUpperCase(),
    description: String(raw.description || "").trim(),
    fabric: String(raw.fabric || "").trim(),
    fit: String(raw.fit || "").trim(),
    imageUrls: cleanUrls,
    sizes: cleanSizes,
    isActive: Boolean(raw.isActive),
    isFeatured: Boolean(raw.isFeatured)
  };
}

/**
 * Real-time listener for all products (Admin view).
 */
export function subscribeAllProducts(onData, onError) {
  const q = query(collection(db, "products"), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(items);
    },
    (err) => {
      console.error("subscribeAllProducts error:", err);
      if (onError) onError(err);
    }
  );
}

/**
 * Creates a new product document (one colourway, size-only stock map).
 */
export async function createProduct(rawProduct) {
  const payload = normalizeProductPayload(rawProduct);
  const docRef = await addDoc(collection(db, "products"), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: "PRODUCT_CREATED",
    recordId: docRef.id,
    metadata: {
      title: payload.title,
      color: payload.color,
      styleCode: payload.styleCode,
      price: payload.price
    }
  });

  return docRef.id;
}

/**
 * Updates an existing product document.
 */
export async function updateProduct(productId, rawProduct) {
  const payload = normalizeProductPayload(rawProduct);
  await updateDoc(doc(db, "products", productId), {
    ...payload,
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: "PRODUCT_UPDATED",
    recordId: productId,
    metadata: {
      title: payload.title,
      color: payload.color,
      styleCode: payload.styleCode,
      price: payload.price
    }
  });
}

/**
 * Toggles product visibility (Publish / Hide).
 */
export async function toggleProductActive(productId, nextIsActive, productTitle = "") {
  await updateDoc(doc(db, "products", productId), {
    isActive: Boolean(nextIsActive),
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: nextIsActive ? "PRODUCT_PUBLISHED" : "PRODUCT_HIDDEN",
    recordId: productId,
    metadata: { title: productTitle, isActive: Boolean(nextIsActive) }
  });
}

/**
 * Toggles product featured / Trending Now status.
 */
export async function toggleProductFeatured(productId, nextIsFeatured, productTitle = "") {
  await updateDoc(doc(db, "products", productId), {
    isFeatured: Boolean(nextIsFeatured),
    updatedAt: serverTimestamp()
  });

  await logAdminActivity({
    action: nextIsFeatured ? "PRODUCT_FEATURED" : "PRODUCT_UNFEATURED",
    recordId: productId,
    metadata: { title: productTitle, isFeatured: Boolean(nextIsFeatured) }
  });
}

/**
 * Deletes a product document permanently.
 */
export async function deleteProduct(productId, productTitle = "") {
  await deleteDoc(doc(db, "products", productId));

  await logAdminActivity({
    action: "PRODUCT_DELETED",
    recordId: productId,
    metadata: { title: productTitle }
  });
}

/**
 * Exports products array to RFC-4180 CSV string.
 * Sizes are encoded as "S:5|M:10|L:8" and imageUrls as pipe-separated URLs.
 */
export function buildProductsCsv(products = []) {
  const headers = [
    "title",
    "category",
    "brand",
    "price",
    "color",
    "styleCode",
    "description",
    "fabric",
    "fit",
    "imageUrls",
    "sizes",
    "isActive",
    "isFeatured"
  ];

  const escapeCell = (val) => {
    const str = String(val ?? "");
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = products.map((p) => {
    const sizePairs = Object.entries(p.sizes || {})
      .map(([k, v]) => `${k}:${Number(v) || 0}`)
      .join("|");
    const urls = (p.imageUrls || []).join("|");
    return [
      p.title || "",
      p.category || "",
      p.brand || "",
      Number(p.price) || 0,
      p.color || "",
      p.styleCode || "",
      p.description || "",
      p.fabric || "",
      p.fit || "",
      urls,
      sizePairs,
      p.isActive ? "true" : "false",
      p.isFeatured ? "true" : "false"
    ]
      .map(escapeCell)
      .join(",");
  });

  return [headers.join(","), ...rows].join("\n");
}

/**
 * Parses an RFC-4180 CSV string into product objects ready for validation & import.
 */
export function parseProductsCsv(csvText = "") {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, ""); // Strip UTF-8 BOM
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cell);
        cell = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  const nonEmptyRows = rows.filter((r) => r.some((c) => String(c).trim() !== ""));
  if (nonEmptyRows.length < 2) {
    throw new Error("CSV must contain a header row and at least one product row.");
  }

  const headers = nonEmptyRows[0].map((h) => String(h).trim().toLowerCase());
  const getCol = (r, name) => {
    const idx = headers.indexOf(name.toLowerCase());
    return idx >= 0 ? String(r[idx] || "").trim() : "";
  };

  return nonEmptyRows.slice(1).map((r) => {
    const rawSizes = getCol(r, "sizes");
    const sizes = {};
    if (rawSizes) {
      rawSizes.split("|").forEach((pair) => {
        const [k, v] = pair.split(":");
        if (k && k.trim()) {
          sizes[k.trim()] = Math.max(0, Math.floor(Number(v) || 0));
        }
      });
    }

    const rawUrls = getCol(r, "imageUrls");
    const imageUrls = rawUrls
      ? rawUrls.split("|").map((u) => sanitizeUrl(u)).filter(Boolean)
      : [];

    const isActiveStr = getCol(r, "isActive").toLowerCase();
    const isFeaturedStr = getCol(r, "isFeatured").toLowerCase();

    const category = getCol(r, "category") || "T-Shirts";
    const defaultSizeObj = {};
    if (Object.keys(sizes).length === 0) {
      getDefaultSizesForCategory(category).forEach((s) => { defaultSizeObj[s] = 0; });
    }

    return {
      title: getCol(r, "title"),
      category,
      brand: getCol(r, "brand"),
      price: Number(getCol(r, "price")) || 0,
      color: getCol(r, "color"),
      styleCode: getCol(r, "styleCode").toUpperCase(),
      description: getCol(r, "description"),
      fabric: getCol(r, "fabric"),
      fit: getCol(r, "fit"),
      imageUrls,
      sizes: Object.keys(sizes).length > 0 ? sizes : defaultSizeObj,
      isActive: isActiveStr === "" ? true : isActiveStr === "true" || isActiveStr === "1",
      isFeatured: isFeaturedStr === "true" || isFeaturedStr === "1"
    };
  });
}
