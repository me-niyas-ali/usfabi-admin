// shared/firebase-config.js
// Connects Storefront and Admin Studio to the shared Firebase project (us-fabi-store).
// Removed unused firebase-storage import to keep initial page loads lean.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAV7EED0T_6Ss7GBub3LcdTUjTKBOZ2uio",
  authDomain: "us-fabi-store.firebaseapp.com",
  projectId: "us-fabi-store",
  storageBucket: "us-fabi-store.firebasestorage.app",
  messagingSenderId: "558884106591",
  appId: "1:558884106591:web:5dcaea4c8ffe71d2e106ea"
};

export const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
export const db = getFirestore(app);
