// 資料儲存層：本機模式與 Firebase
import { TRIP_ID } from "../firebase-config.js";
import { DEFAULT_SETTINGS, FIREBASE_SDK } from "./constants.js";
import { uid, setStatus } from "./utils.js";

// 兩種後端提供相同介面：subscribe / add / update / remove / saveSettings
export function createLocalStore() {
  const KEY = "sh-escape:" + TRIP_ID;
  const load = () => {
    let d;
    try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { d = {}; }
    d.settings ||= null;
    d.expenses ||= [];
    d.itinerary ||= [];
    d.todos ||= {};
    d.rooms ||= {};
    d.polls ||= {};
    return d;
  };
  let data = load();
  const listeners = [];
  const emit = () => listeners.forEach((f) => f(structuredClone(data)));
  const save = () => { localStorage.setItem(KEY, JSON.stringify(data)); emit(); };
  window.addEventListener("storage", (e) => { if (e.key === KEY) { data = load(); emit(); } });
  return {
    mode: "local",
    subscribe(f) { listeners.push(f); f(structuredClone(data)); },
    async add(coll, obj) { data[coll].push({ ...obj, id: uid() }); save(); },
    async update(coll, id, patch) {
      const item = data[coll].find((x) => x.id === id);
      if (item) Object.assign(item, patch);
      save();
    },
    async remove(coll, id) { data[coll] = data[coll].filter((x) => x.id !== id); save(); },
    async setItem(field, id, obj) { data[field][id] = obj; save(); },
    async patchItem(field, id, patch) { if (data[field][id]) Object.assign(data[field][id], patch); save(); },
    async setIn(field, path, value) {
      const last = path[path.length - 1];
      const parent = path.slice(0, -1).reduce((o, k) => (o[k] ||= {}), data[field]);
      if (value === undefined) delete parent[last];
      else parent[last] = value;
      save();
    },
    async removeItem(field, id) { delete data[field][id]; save(); },
    async saveSettings(patch) {
      data.settings = { ...(data.settings || DEFAULT_SETTINGS), ...patch };
      if (patch.dayTitles) data.settings.dayTitles = { ...(data.settings.dayTitles || {}), ...patch.dayTitles };
      save();
    },
  };
}

export async function createFirebaseStore(cfg) {
  const { initializeApp } = await import(FIREBASE_SDK + "firebase-app.js");
  const fs = await import(FIREBASE_SDK + "firebase-firestore.js");
  const app = initializeApp(cfg);
  const db = fs.getFirestore(app);
  const tripRef = fs.doc(db, "trips", TRIP_ID);
  const data = { settings: null, expenses: [], itinerary: [], todos: {}, rooms: {}, polls: {} };
  const ready = { settings: false, expenses: false, itinerary: false };
  const listeners = [];
  const emit = () => {
    if (Object.values(ready).every(Boolean)) listeners.forEach((f) => f(structuredClone(data)));
  };
  const onErr = (err) => {
    console.error(err);
    setStatus(err.code === "permission-denied" ? "無權限：請檢查 Firestore 規則" : "連線錯誤", "err");
  };

  fs.onSnapshot(tripRef, { includeMetadataChanges: true }, (snap) => {
    if (!snap.exists() && !snap.metadata.fromCache) {
      fs.setDoc(tripRef, { settings: DEFAULT_SETTINGS }, { merge: true }).catch(onErr);
    }
    data.settings = snap.exists() ? snap.data().settings || null : null;
    data.todos = snap.exists() ? snap.data().todos || {} : {};
    data.rooms = snap.exists() ? snap.data().rooms || {} : {};
    data.polls = snap.exists() ? snap.data().polls || {} : {};
    ready.settings = true;
    if (snap.metadata.hasPendingWrites) setStatus("同步中…", "warn");
    else if (snap.metadata.fromCache) setStatus("離線（重新連線後會自動同步）", "warn");
    else setStatus("已即時同步", "ok");
    emit();
  }, onErr);

  for (const coll of ["expenses", "itinerary"]) {
    fs.onSnapshot(fs.collection(tripRef, coll), (snap) => {
      data[coll] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      ready[coll] = true;
      emit();
    }, onErr);
  }

  return {
    mode: "cloud",
    subscribe(f) { listeners.push(f); emit(); },
    add: (coll, obj) => fs.addDoc(fs.collection(tripRef, coll), obj),
    update: (coll, id, patch) => fs.updateDoc(fs.doc(tripRef, coll, id), patch),
    remove: (coll, id) => fs.deleteDoc(fs.doc(tripRef, coll, id)),
    saveSettings: (patch) => fs.setDoc(tripRef, { settings: patch }, { merge: true }),
    // 待辦（todos）、想玩的密室（rooms）與投票（polls）存在旅程文件的 map 欄位，
    // 逐項以欄位路徑更新，多人同時編輯也不會互相覆蓋
    setItem: (field, id, obj) => fs.setDoc(tripRef, { [field]: { [id]: obj } }, { merge: true }),
    patchItem: (field, id, patch) => fs.updateDoc(tripRef, ...Object.entries(patch).flatMap(([k, v]) => [new fs.FieldPath(field, id, k), v])),
    // 寫入 field 底下任意深度的一格；value 為 undefined 代表刪除
    setIn: (field, path, value) => fs.updateDoc(tripRef, new fs.FieldPath(field, ...path), value === undefined ? fs.deleteField() : value),
    removeItem: (field, id) => fs.updateDoc(tripRef, new fs.FieldPath(field, id), fs.deleteField()),
  };
}
