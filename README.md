# 🔐 上海密室遊 2027 · 行程與分帳

2027/04/03（六）– 04/07（三）上海密室之旅的共用網頁。
成員：夏夏、慷、ROSE、Daisy、柚柚（可在網頁右上角 ⚙ 新增或改名）

## 功能

| 頁面 | 內容 |
|---|---|
| ① 行程 | 5 天行程卡片，每天可改主題、新增／編輯／刪除行程（時間、名稱、地點、連結、備註） |
| ② 記帳 | 記下誰先墊錢：日期、消費類別、墊付人、付款方式、項目名稱、金額（人民幣／台幣）、分攤對象 |
| ③ 結算 | 最終轉帳建議（最少轉帳次數）、每人收支、每日每人分攤總覽、每日記帳明細；可「標記已轉帳」、一鍵複製結算文字貼到群組 |

- 多人同時編輯，透過 Firebase Firestore 即時同步
- 人民幣與台幣混記，依設定的匯率換算成結算幣別
- 金額以「分」計算，平均分攤的零頭會分給前面的人，總和不會差一分錢

## 一、啟用多人同步（Firebase，免費）

還沒設定前，網站會是「本機模式」：資料只存在自己的瀏覽器。

1. 到 [Firebase Console](https://console.firebase.google.com) → **新增專案**（Google Analytics 可關閉）
2. 左側 **Build → Firestore Database → 建立資料庫**，地區選 `asia-east1`（台灣），先選「正式版模式」
3. Firestore 的 **規則（Rules）** 分頁，把本倉庫 [`firestore.rules`](firestore.rules) 的內容整個貼上並發布
4. 專案總覽旁的 ⚙ **專案設定 → 一般 → 你的應用程式 → 新增網頁應用程式 `</>`**，複製 `firebaseConfig`
5. 打開 [`firebase-config.js`](firebase-config.js)，把 `FIREBASE_CONFIG = null` 換成剛剛的設定物件，commit 推上來

> Firebase 的網頁設定值不是密碼，放在公開倉庫是正常做法。
> 注意：知道網址的人都能看到並編輯資料，請只把網址分享給旅伴。

## 二、發布網站（GitHub Pages）

倉庫 **Settings → Pages → Build and deployment**
Source 選 `Deploy from a branch`，Branch 選 `main`、資料夾 `/ (root)` → Save。

約一分鐘後網址為：
**https://tina2063919.github.io/Shanghai-Escape-Room/**

## 結算怎麼算的

1. 每筆消費換算成結算幣別，平均分給「分攤對象」
2. 每人淨額 = 墊付總額 − 應分攤金額（正數應收、負數應付）
3. 找出淨額總和為 0 的最多小組，每組 k 人只需 k−1 次轉帳，得到**最少轉帳次數**
4. 按「標記已轉帳」會新增一筆「還款轉帳」紀錄，結算自動更新；記錯了可在「已轉帳紀錄」撤銷

## 檔案

```
index.html          頁面結構
style.css           樣式
app.js              功能與結算邏輯
firebase-config.js  Firebase 設定（需自行填入）
firestore.rules     Firestore 安全規則
```

純靜態網站，不需要安裝或建置。本機預覽：`python -m http.server` 後開 http://localhost:8000
