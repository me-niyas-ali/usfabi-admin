// shared/services/categoryService.js
// Categories CRUD, ordering, default seeding, and product-reference deletion protection.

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

export const DEFAULT_CATEGORIES = [
  {
    name: "T-Shirts",
    description: "Everyday cotton crewnecks, oversized fits, and polos.",
    imageUrl: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=800&q=80",
    displayOrder: 1,
    isActive: true
  },
  {
    name: "Shirts",
    description: "Tailored Oxford, linen, and casual overshirts.",
    imageUrl: "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=800&q=80",
    displayOrder: 2,
    isActive: true
  },
  {
    name: "Pants",
    description: "Chinos, tailored trousers, and relaxed utility pants.",
    imageUrl: "https://images.unsplash.com/photo-1473966968600-fa801b869a1a?auto=format&fit=crop&w=800&q=80",
    displayOrder: 3,
    isActive: true
  },
  {
    name: "Jeans",
    description: "Selvedge, straight, and slim-tapered denim.",
    imageUrl: "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=800&q=80",
    displayOrder: 4,
    isActive: true
  },
  {
    name: "Socks",
    description: "Combed cotton crew and no-show everyday socks.",
    imageUrl: "https://images.unsplash.com/photo-1586350977771-b3b0abd50c82?auto=format&fit=crop&w=800&q=80",
    displayOrder: 5,
    isActive: true
  }
];

export function subscribeCategories(onData, onError) {
  const q = query(collection(db, "categories"), orderBy("displayOrder", "asc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(items);
    },
    (err) => {
      console.error("subscribeCategories error:", err);
      if (onError) onError(err);
    }
  );
}

export async function createCategory(data) {
  const payload = {
    name: String(data.name || "").trim(),
    imageUrl: sanitizeUrl(data.imageUrl || ""),
    description: String(data.description || "").trim(),
    displayOrder: Math.max(0, Math.floor(Number(data.displayOrder) || 0)),
    isActive: Boolean(data.isActive),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const ref = await addDoc(collection(db, "categories"), payload);
  await logAdminActivity({
    action: "CATEGORY_CREATED",
    recordId: ref.id,
    metadata: { name: payload.name }
  });
  return ref.id;
}

export async function updateCategory(categoryId, data) {
  const payload = {
    name: String(data.name || "").trim(),
    imageUrl: sanitizeUrl(data.imageUrl || ""),
    description: String(data.description || "").trim(),
    displayOrder: Math.max(0, Math.floor(Number(data.displayOrder) || 0)),
    isActive: Boolean(data.isActive),
    updatedAt: serverTimestamp()
  };

  await updateDoc(doc(db, "categories", categoryId), payload);
  await logAdminActivity({
    action: "CATEGORY_UPDATED",
    recordId: categoryId,
    metadata: { name: payload.name, isActive: payload.isActive }
  });
}

export async function toggleCategoryActive(categoryId, isActive, name = "") {
  await updateDoc(doc(db, "categories", categoryId), {
    isActive: Boolean(isActive),
    updatedAt: serverTimestamp()
  });
  await logAdminActivity({
    action: isActive ? "CATEGORY_ACTIVATED" : "CATEGORY_DEACTIVATED",
    recordId: categoryId,
    metadata: { name }
  });
}

export async function swapCategoryOrder(catA, catB) {
  const batch = writeBatch(db);
  const orderA = Number(catA.displayOrder) || 0;
  const orderB = Number(catB.displayOrder) || 0;
  const nextOrderA = orderA === orderB ? orderB + 1 : orderB;
  const nextOrderB = orderA;

  batch.update(doc(db, "categories", catA.id), {
    displayOrder: nextOrderA,
    updatedAt: serverTimestamp()
  });
  batch.update(doc(db, "categories", catB.id), {
    displayOrder: nextOrderB,
    updatedAt: serverTimestamp()
  });
  await batch.commit();
  await logAdminActivity({
    action: "CATEGORY_REORDERED",
    recordId: catA.id,
    metadata: { swapped: `${catA.name} <-> ${catB.name}` }
  });
}

/**
 * Deletes a category ONLY if no products currently reference its name.
 */
export async function deleteCategorySafe(categoryId, categoryName) {
  const refCheck = await getDocs(
    query(collection(db, "products"), where("category", "==", categoryName))
  );
  if (!refCheck.empty) {
    throw new Error(
      `Cannot delete "${categoryName}" because ${refCheck.size} product(s) currently belong to this category. Reassign or delete those products first.`
    );
  }

  await deleteDoc(doc(db, "categories", categoryId));
  await logAdminActivity({
    action: "CATEGORY_DELETED",
    recordId: categoryId,
    metadata: { name: categoryName }
  });
}

export async function seedDefaultCategories() {
  const batch = writeBatch(db);
  DEFAULT_CATEGORIES.forEach((cat) => {
    const ref = doc(collection(db, "categories"));
    batch.set(ref, {
      ...cat,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  });
  await batch.commit();
  await logAdminActivity({
    action: "CATEGORIES_SEEDED",
    recordId: "defaults",
    metadata: { count: DEFAULT_CATEGORIES.length }
  });
}
