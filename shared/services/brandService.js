// shared/services/brandService.js
// Brands CRUD, ordering, and product-reference deletion protection.

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  getDocs,
  where,
  writeBatch,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "../firebase-config.js";
import { sanitizeUrl } from "../utils/formatters.js";
import { logAdminActivity } from "./activityLogService.js";

export function subscribeBrands(onData, onError) {
  const q = query(collection(db, "brands"), orderBy("displayOrder", "asc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(items);
    },
    (err) => {
      console.error("subscribeBrands error:", err);
      if (onError) onError(err);
    }
  );
}

export async function createBrand(data) {
  const payload = {
    name: String(data.name || "").trim(),
    logoUrl: sanitizeUrl(data.logoUrl || ""),
    description: String(data.description || "").trim(),
    displayOrder: Math.max(0, Math.floor(Number(data.displayOrder) || 0)),
    isActive: Boolean(data.isActive),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const ref = await addDoc(collection(db, "brands"), payload);
  await logAdminActivity({
    action: "BRAND_CREATED",
    recordId: ref.id,
    metadata: { name: payload.name }
  });
  return ref.id;
}

export async function updateBrand(brandId, data) {
  const payload = {
    name: String(data.name || "").trim(),
    logoUrl: sanitizeUrl(data.logoUrl || ""),
    description: String(data.description || "").trim(),
    displayOrder: Math.max(0, Math.floor(Number(data.displayOrder) || 0)),
    isActive: Boolean(data.isActive),
    updatedAt: serverTimestamp()
  };

  await updateDoc(doc(db, "brands", brandId), payload);
  await logAdminActivity({
    action: "BRAND_UPDATED",
    recordId: brandId,
    metadata: { name: payload.name, isActive: payload.isActive }
  });
}

export async function toggleBrandActive(brandId, isActive, name = "") {
  await updateDoc(doc(db, "brands", brandId), {
    isActive: Boolean(isActive),
    updatedAt: serverTimestamp()
  });
  await logAdminActivity({
    action: isActive ? "BRAND_ACTIVATED" : "BRAND_DEACTIVATED",
    recordId: brandId,
    metadata: { name }
  });
}

export async function swapBrandOrder(brandA, brandB) {
  const batch = writeBatch(db);
  const orderA = Number(brandA.displayOrder) || 0;
  const orderB = Number(brandB.displayOrder) || 0;
  const nextOrderA = orderA === orderB ? orderB + 1 : orderB;
  const nextOrderB = orderA;

  batch.update(doc(db, "brands", brandA.id), {
    displayOrder: nextOrderA,
    updatedAt: serverTimestamp()
  });
  batch.update(doc(db, "brands", brandB.id), {
    displayOrder: nextOrderB,
    updatedAt: serverTimestamp()
  });
  await batch.commit();
  await logAdminActivity({
    action: "BRAND_REORDERED",
    recordId: brandA.id,
    metadata: { swapped: `${brandA.name} <-> ${brandB.name}` }
  });
}

/**
 * Deletes a brand ONLY if no products currently reference its name.
 */
export async function deleteBrandSafe(brandId, brandName) {
  const refCheck = await getDocs(
    query(collection(db, "products"), where("brand", "==", brandName))
  );
  if (!refCheck.empty) {
    throw new Error(
      `Cannot delete "${brandName}" because ${refCheck.size} product(s) currently reference this brand. Update those products first.`
    );
  }

  await deleteDoc(doc(db, "brands", brandId));
  await logAdminActivity({
    action: "BRAND_DELETED",
    recordId: brandId,
    metadata: { name: brandName }
  });
}
