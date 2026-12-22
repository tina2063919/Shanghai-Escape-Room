// ─────────────────────────────────────────────────────────────
// Firebase 設定（多人即時同步用）
//
// 1. 到 https://console.firebase.google.com 建立專案
// 2. 建立 Firestore Database
// 3. 專案設定 → 新增「網頁應用程式」，把拿到的 firebaseConfig 貼到下面
//
// 保持 null 時，網站會以「本機模式」運作（資料只存在自己的瀏覽器）。
// 注意：Firebase 的網頁設定值不是密碼，放在公開倉庫是正常做法；
//      真正的存取控制在 firestore.rules。
// ─────────────────────────────────────────────────────────────

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAD8cYzAAUrwQZVCcxJJy35h69hoFUqIps",
  authDomain: "escaperoom-86c3c.firebaseapp.com",
  databaseURL: "https://escaperoom-86c3c-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "escaperoom-86c3c",
  storageBucket: "escaperoom-86c3c.firebasestorage.app",
  messagingSenderId: "950376813437",
  appId: "1:950376813437:web:7f5497d08ff484cb13b214",
  measurementId: "G-E6KLZYGVK4",
};

// 旅程 ID：同一個 ID 的人會看到同一份資料。如要另開一個旅程，改這個值即可
// （記得 firestore.rules 裡的 ID 也要一起改）。
export const TRIP_ID = "shanghai-escape-2027";
