// 分帳計算（純函式，不碰畫面）
import { REPAY } from "./constants.js";

export function toBaseCents(exp, s) {
  let amt = Number(exp.amount) || 0;
  const cur = exp.currency || "CNY";
  if (cur !== s.baseCurrency) amt = cur === "CNY" ? amt * s.rate : amt / s.rate;
  return Math.round(amt * 100);
}

// 平均分攤，分不完的「分」依序分配給前面的人，確保總和完全相等
export function splitCents(total, people) {
  const n = people.length;
  if (!n) return [];
  const base = Math.floor(total / n);
  const rem = total - base * n;
  return people.map((p, i) => [p, base + (i < rem ? 1 : 0)]);
}

export function allPeople(s, expenses) {
  const set = new Set(s.members);
  for (const e of expenses) {
    if (e.payer) set.add(e.payer);
    (e.splitWith || []).forEach((p) => set.add(p));
  }
  return [...set];
}

export function computeBalances(s, expenses) {
  const people = allPeople(s, expenses);
  const z = () => Object.fromEntries(people.map((p) => [p, 0]));
  const paid = z(), share = z(), sent = z(), received = z();
  for (const e of expenses) {
    const cents = toBaseCents(e, s);
    const split = splitCents(cents, e.splitWith || []);
    if (!split.length) continue;
    if (e.category === REPAY) {
      sent[e.payer] += cents;
      split.forEach(([p, c]) => (received[p] += c));
    } else {
      paid[e.payer] += cents;
      split.forEach(([p, c]) => (share[p] += c));
    }
  }
  const net = Object.fromEntries(people.map((p) => [p, paid[p] - share[p] + sent[p] - received[p]]));
  return { people, paid, share, sent, received, net };
}

// 最少轉帳次數：把人分成「淨額總和為 0」的最多組，每組 k 人只需 k-1 筆轉帳。
export function minTransfers(net) {
  const entries = Object.entries(net).filter(([, v]) => v !== 0);
  const n = entries.length;
  if (!n) return [];
  const greedy = (group) => {
    const cred = group.filter(([, v]) => v > 0).map(([p, v]) => ({ p, v })).sort((a, b) => b.v - a.v);
    const debt = group.filter(([, v]) => v < 0).map(([p, v]) => ({ p, v: -v })).sort((a, b) => b.v - a.v);
    const out = [];
    let i = 0, j = 0;
    while (i < cred.length && j < debt.length) {
      const amt = Math.min(cred[i].v, debt[j].v);
      if (amt > 0) out.push({ from: debt[j].p, to: cred[i].p, cents: amt });
      cred[i].v -= amt; debt[j].v -= amt;
      if (cred[i].v === 0) i++;
      if (debt[j].v === 0) j++;
    }
    return out;
  };
  if (n > 14) return greedy(entries);

  const full = (1 << n) - 1;
  const sum = new Array(full + 1).fill(0);
  for (let m = 1; m <= full; m++) {
    const low = m & -m;
    sum[m] = sum[m ^ low] + entries[31 - Math.clz32(low)][1];
  }
  // best[m] = m 能切成「總和為 0 的子集合」的最多組數；choice 記錄取哪一組
  const best = new Array(full + 1).fill(-1);
  const choice = new Array(full + 1).fill(0);
  best[0] = 0;
  for (let m = 1; m <= full; m++) {
    if (sum[m] !== 0) continue;
    const low = m & -m;
    const rest = m ^ low;
    // 列舉包含最低位元的子集合 sub
    for (let r = rest; ; r = (r - 1) & rest) {
      const sub = r | low;
      if (sum[sub] === 0 && best[m ^ sub] >= 0 && best[m ^ sub] + 1 > best[m]) {
        best[m] = best[m ^ sub] + 1;
        choice[m] = sub;
      }
      if (r === 0) break;
    }
  }
  const out = [];
  let m = full;
  while (m) {
    const sub = choice[m];
    out.push(...greedy(entries.filter((_, i) => sub & (1 << i))));
    m ^= sub;
  }
  return out;
}

export function sortExpenses(list) {
  return [...list].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}
