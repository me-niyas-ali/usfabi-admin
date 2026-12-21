// shared/firebase-config.js
// Connects both Customer Storefront and Admin Studio to the same Firebase project via CDN.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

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
export const storage = getStorage(app);
