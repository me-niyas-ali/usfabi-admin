// shared/services/activityLogService.js
// Records immutable audit entries in activity_logs for all privileged admin actions.

import {
  collection,
  addDoc,
  query,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "../firebase-config.js";

export async function logAdminActivity({ action, recordId = "", metadata = {} }) {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await addDoc(collection(db, "activity_logs"), {
      adminUid: user.uid,
      adminEmail: user.email || "",
      action,
      recordId: String(recordId || ""),
      metadata,
      timestamp: serverTimestamp()
    });
  } catch (err) {
    // Non-blocking so logging issues never break primary business actions
    console.warn("Activity log write failed:", err);
  }
}

export function subscribeActivityLogs(maxCount = 200, onData, onError) {
  const q = query(
    collection(db, "activity_logs"),
    orderBy("timestamp", "desc"),
    limit(maxCount)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const logs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(logs);
    },
    (err) => {
      console.error("Failed to load activity logs:", err);
      if (onError) onError(err);
    }
  );
}
