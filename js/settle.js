// ③ 結算頁
import { TRIP_DAYS, REPAY } from "./constants.js";
import { $, esc, todayISO, dayLabel, fmtCents, fmtAmount, toast } from "./utils.js";
import { store, state } from "./state.js";
import { memberLabel, memberText, memberLabels } from "./members.js";
import { toBaseCents, splitCents, computeBalances, minTransfers, sortExpenses } from "./calc.js";
import { requireAdmin } from "./auth.js";

let lastTransfers = [];
export function renderSettle() {
  const s = state.settings;
  const cur = s.baseCurrency;
  const b = computeBalances(s, state.expenses);
  const transfers = minTransfers(b.net);
  lastTransfers = transfers;

  $("#settleCurrencyHint").textContent =
    `所有金額換算為${cur === "CNY" ? "人民幣" : "台幣"}結算（匯率 1 人民幣 = ${s.rate} 台幣，可在右上角 ⚙ 修改）。`;

  $("#transferList").innerHTML = !state.expenses.length
    ? `<div class="empty">還沒有帳目</div>`
    : transfers.length
      ? transfers.map((t, i) => `
        <div class="transfer">
          <span class="who">${memberLabel(t.from)}</span><span class="arrow">→ 轉給 →</span><span class="who">${memberLabel(t.to)}</span>
          <span class="amt">${fmtCents(t.cents, cur)}</span>
          <button class="btn small" data-settle="${i}">標記已轉帳</button>
        </div>`).join("")
      : `<div class="done-msg">🎉 大家都結清了！</div>`;

  const sum = (o) => b.people.reduce((t, p) => t + o[p], 0);
  const hasRepay = b.people.some((p) => b.sent[p] || b.received[p]);
  $("#balanceTable").innerHTML = `
    <thead><tr><th>成員</th><th>墊付總額</th><th>應分攤</th>${hasRepay ? "<th>已轉出</th><th>已收到</th>" : ""}<th>結算</th></tr></thead>
    <tbody>${b.people.map((p) => {
      const n = b.net[p];
      return `<tr>
        <td>${memberLabel(p)}</td>
        <td>${fmtCents(b.paid[p], cur)}</td>
        <td>${fmtCents(b.share[p], cur)}</td>
        ${hasRepay ? `<td>${fmtCents(b.sent[p], cur)}</td><td>${fmtCents(b.received[p], cur)}</td>` : ""}
        <td class="${n > 0 ? "pos" : n < 0 ? "neg" : ""}">${n > 0 ? "應收 " : n < 0 ? "應付 " : ""}${fmtCents(Math.abs(n), cur)}</td>
      </tr>`;
    }).join("")}</tbody>
    <tfoot><tr><td>合計</td><td>${fmtCents(sum(b.paid), cur)}</td><td>${fmtCents(sum(b.share), cur)}</td>${hasRepay ? `<td>${fmtCents(sum(b.sent), cur)}</td><td>${fmtCents(sum(b.received), cur)}</td>` : ""}<td></td></tr></tfoot>`;

  // 每日明細（不含還款）
  const spends = state.expenses.filter((e) => e.category !== REPAY);
  const dates = [...new Set(spends.map((e) => e.date))].sort();
  const byDate = Object.fromEntries(dates.map((d) => [d, spends.filter((e) => e.date === d)]));
  const dayShare = (list) => {
    const o = Object.fromEntries(b.people.map((p) => [p, 0]));
    for (const e of list) splitCents(toBaseCents(e, s), e.splitWith || []).forEach(([p, c]) => (o[p] += c));
    return o;
  };

  if (!dates.length) {
    $("#dailyMatrix").innerHTML = `<tbody><tr><td class="empty">還沒有消費</td></tr></tbody>`;
    $("#dailyDetail").innerHTML = `<div class="empty">還沒有消費</div>`;
  } else {
    const shares = Object.fromEntries(dates.map((d) => [d, dayShare(byDate[d])]));
    const total = (d) => byDate[d].reduce((t, e) => t + toBaseCents(e, s), 0);
    $("#dailyMatrix").innerHTML = `
      <thead><tr><th>日期</th>${b.people.map((p) => `<th>${memberLabel(p)}</th>`).join("")}<th>當日合計</th></tr></thead>
      <tbody>${dates.map((d) => `<tr><td>${dayLabel(d)}</td>${b.people.map((p) => `<td>${shares[d][p] ? fmtCents(shares[d][p], cur) : "–"}</td>`).join("")}<td><b>${fmtCents(total(d), cur)}</b></td></tr>`).join("")}</tbody>
      <tfoot><tr><td>總計</td>${b.people.map((p) => `<td>${fmtCents(b.share[p], cur)}</td>`).join("")}<td>${fmtCents(sum(b.share), cur)}</td></tr></tfoot>`;

    $("#dailyDetail").innerHTML = dates.map((d) => {
      const list = byDate[d].sort((a, b2) => (a.createdAt || 0) - (b2.createdAt || 0));
      const cats = {};
      list.forEach((e) => (cats[e.category] = (cats[e.category] || 0) + toBaseCents(e, s)));
      const idx = TRIP_DAYS.indexOf(d);
      return `
        <details class="daycard" open>
          <summary>
            <b>${idx >= 0 ? "Day " + (idx + 1) + " · " : ""}${dayLabel(d)}</b>
            <span class="muted">${esc(s.dayTitles[d] || "")} ${list.length} 筆</span>
            <span class="total">${fmtCents(total(d), cur)}</span>
          </summary>
          <div class="inner">
            <div class="cat-chips">${Object.entries(cats).map(([c, v]) => `<span class="tag">${esc(c)} ${fmtCents(v, cur)}</span>`).join("")}</div>
            <div class="table-wrap"><table class="table">
              <thead><tr><th>項目</th><th class="left">類別</th><th class="left">墊付人</th><th class="left">付款方式</th><th>金額</th><th class="left">分攤對象</th></tr></thead>
              <tbody>${list.map((e) => `<tr>
                <td class="left">${esc(e.name)}${e.note ? `<div class="muted">${esc(e.note)}</div>` : ""}</td>
                <td class="left">${esc(e.category)}</td>
                <td class="left">${memberLabel(e.payer)}</td>
                <td class="left">${esc(e.method)}</td>
                <td>${fmtAmount(e.amount, e.currency || "CNY")}${(e.currency || "CNY") !== cur ? `<div class="muted">≈ ${fmtCents(toBaseCents(e, s), cur)}</div>` : ""}</td>
                <td class="left">${memberLabels(e.splitWith || [])}</td>
              </tr>`).join("")}</tbody>
            </table></div>
          </div>
        </details>`;
    }).join("");
  }

  const repays = sortExpenses(state.expenses.filter((e) => e.category === REPAY));
  $("#repayCard").hidden = !repays.length;
  $("#repayList").innerHTML = repays.map((e) => `
    <div class="transfer">
      <span class="muted">${dayLabel(e.date)}</span>
      <span class="who">${memberLabel(e.payer)}</span><span class="arrow">→</span><span class="who">${memberLabels(e.splitWith || [])}</span>
      <span class="amt">${fmtAmount(e.amount, e.currency || "CNY")}</span>
      <button class="btn small danger" data-unsettle="${esc(e.id)}">撤銷</button>
    </div>`).join("");
}

function settleText() {
  const s = state.settings;
  const cur = s.baseCurrency;
  const b = computeBalances(s, state.expenses);
  const lines = ["【上海密室遊 2027 分帳結算】", ""];
  if (!lastTransfers.length) lines.push("大家都結清了 🎉");
  else lastTransfers.forEach((t) => lines.push(`${memberText(t.from)} → ${memberText(t.to)}：${fmtCents(t.cents, cur)}`));
  lines.push("", "— 每人收支 —");
  b.people.forEach((p) => {
    const n = b.net[p];
    lines.push(`${memberText(p)}：墊付 ${fmtCents(b.paid[p], cur)}／分攤 ${fmtCents(b.share[p], cur)}／${n > 0 ? "應收" : n < 0 ? "應付" : "結清"} ${n ? fmtCents(Math.abs(n), cur) : ""}`.trim());
  });
  if (cur === "CNY" || state.expenses.some((e) => (e.currency || "CNY") !== cur)) lines.push("", `匯率：1 人民幣 = ${s.rate} 台幣`);
  lines.push(location.href.split("#")[0]);
  return lines.join("\n");
}

export function bindSettle() {
  $("#transferList").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-settle]");
    if (!btn) return;
    const t = lastTransfers[Number(btn.dataset.settle)];
    if (!t) return;
    const cur = state.settings.baseCurrency;
    if (!confirm(`確認 ${t.from} 已轉 ${fmtCents(t.cents, cur)} 給 ${t.to}？\n（會新增一筆「還款轉帳」紀錄）`)) return;
    await store.add("expenses", {
      date: todayISO(),
      category: REPAY,
      payer: t.from,
      method: "銀行轉帳",
      name: `${t.from} → ${t.to} 結算轉帳`,
      amount: t.cents / 100,
      currency: cur,
      splitWith: [t.to],
      note: "",
      createdAt: Date.now(),
    });
    toast("已標記轉帳");
  });
  $("#repayList").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-unsettle]");
    if (!btn) return;
    requireAdmin(async () => {
      if (!confirm("撤銷這筆轉帳紀錄？")) return;
      await store.remove("expenses", btn.dataset.unsettle);
      toast("已撤銷");
    });
  });
  $("#copySettle").addEventListener("click", async () => {
    const text = settleText();
    try { await navigator.clipboard.writeText(text); toast("已複製，可直接貼到群組"); }
    catch { prompt("複製以下文字：", text); }
  });
}
