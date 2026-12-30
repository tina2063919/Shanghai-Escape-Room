// 成員 icon 與名字的顯示
import { esc } from "./utils.js";
import { state } from "./state.js";

export const memberIcon = (name) => String(state.settings.memberIcons?.[name] || "").trim();
// 回傳已跳脫的「icon + 名字」HTML
export const memberLabel = (name, cls = "m-ico") => {
  const ico = memberIcon(name);
  return (ico ? `<span class="${cls}">${esc(ico)}</span>` : "") + esc(name);
};
// 純文字版（給 <option>、複製文字用，未跳脫）
export const memberText = (name) => (memberIcon(name) ? `${memberIcon(name)} ${name}` : name);
export const memberLabels = (names) => names.map((n) => memberLabel(n)).join("、");
