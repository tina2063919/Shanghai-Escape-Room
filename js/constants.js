// 常數與選項（日期、類別、付款方式、管理員密碼雜湊…）
export const TRIP_DAYS = ["2027-04-03", "2027-04-04", "2027-04-05", "2027-04-06", "2027-04-07"];
export const DEFAULT_SETTINGS = {
  members: ["夏夏", "慷", "ROSE", "Daisy", "柚柚"],
  baseCurrency: "CNY",
  rate: 4.5, // 1 CNY = ? TWD
  dayTitles: {},
  // 同行夥伴 icon（成員名稱 → emoji；空字串代表不顯示）
  memberIcons: { "夏夏": "🩵", "慷": "🦊", "ROSE": "🌹", "Daisy": "🌼", "柚柚": "🍐" },
};
export const CATEGORIES = ["密室門票", "餐飲", "交通", "住宿", "景點娛樂", "購物", "其他"];
export const METHODS = ["現金", "信用卡", "支付寶", "微信支付", "銀行轉帳", "其他"];
export const REPAY = "還款轉帳";
export const SYMBOL = { CNY: "¥", TWD: "NT$" };
export const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
// 管理員密碼的 SHA-256（只有登入後才能編輯／刪除；新增不需登入）
export const ADMIN_HASH = "577fba0b80d791636e583ebc868cf72baf53b9c32e18d501355f2a4fca8820cd";
export const ADMIN_KEY = "sh-escape:admin";
export const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
