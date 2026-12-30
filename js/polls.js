// 投票頁：先選擇自己是誰，再發起投票或投票（不需登入；刪除需登入）
import { $, $$, esc, uid, toast } from "./utils.js";
import { store, state } from "./state.js";
import { memberLabel, memberLabels } from "./members.js";
import { isAdmin, requireAdmin } from "./auth.js";

const ME_KEY = "sh-escape:me";
const MAX_OPTIONS = 10;

/* ── 我是誰：只記在這台裝置，方便下次投票 ── */
let me = localStorage.getItem(ME_KEY) || "";
const currentMe = () => (state.settings.members.includes(me) ? me : "");
function setMe(name) {
  me = name;
  localStorage.setItem(ME_KEY, name);
}

// 還沒選身分時提醒並捲到選擇區，回傳空字串
function needMe() {
  const who = currentMe();
  if (!who) {
    toast("請先選擇你是誰");
    $("#pollMeCard").scrollIntoView({ behavior: "smooth", block: "center" });
  }
  return who;
}

function renderMe() {
  const who = currentMe();
  const hadFocus = $("#pollMe").contains(document.activeElement);
  $("#pollMe").innerHTML = state.settings.members.map((m) => `
    <label class="chip-check"><input type="radio" name="pollMe" value="${esc(m)}" ${m === who ? "checked" : ""} /><span>${memberLabel(m)}</span></label>`).join("");
  if (hadFocus) $("#pollMe input:checked")?.focus();
  $("#pollMeHint").innerHTML = who ? `目前以 <b>${memberLabel(who)}</b> 的身分投票，換人投票時請先切換。` : "請先選擇你是誰，才能投票或發起投票。";
  $("#pollMeCard").classList.toggle("need", !who);
}

/* ── 投票卡片 ── */
const votesOf = (poll, name) => {
  const ids = new Set(poll.options.map((o) => o.id));
  return (poll.votes?.[name] || []).filter((id) => ids.has(id));
};
const canManage = (poll) => isAdmin || (!!currentMe() && poll.by === currentMe());

function pollCard(p) {
  const who = currentMe();
  const order = state.settings.members;
  const voters = Object.keys(p.votes || {}).filter((n) => votesOf(p, n).length)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const mine = who ? votesOf(p, who) : [];
  const byOption = p.options.map((o) => voters.filter((n) => votesOf(p, n).includes(o.id)));
  const top = Math.max(0, ...byOption.map((v) => v.length));
  const waiting = order.filter((m) => !voters.includes(m));
  const optionHtml = (o, i) => {
    const v = byOption[i];
    const on = mine.includes(o.id);
    return `
      <button type="button" class="poll-option ${on ? "mine" : ""} ${top && v.length === top ? "top" : ""}" data-vote="${esc(o.id)}" aria-pressed="${on}" ${p.closed ? "disabled" : ""}>
        <span class="poll-bar" style="width:${voters.length ? (v.length / voters.length) * 100 : 0}%"></span>
        <span class="poll-text">${on ? "✓ " : ""}${esc(o.text)}</span>
        <span class="poll-num">${v.length} 票</span>
        ${v.length ? `<span class="poll-voters">${memberLabels(v)}</span>` : ""}
      </button>`;
  };
  return `
    <article class="card poll ${p.closed ? "closed" : ""}" data-id="${esc(p.id)}">
      <div class="poll-head">
        <h3>${esc(p.question)}</h3>
        <span class="tag">${p.multi ? "可複選" : "單選"}</span>
        ${p.closed ? `<span class="tag repay">已結束</span>` : ""}
      </div>
      <p class="hint">${memberLabel(p.by || "")} 發起 · ${voters.length} 人已投票</p>
      <div class="poll-options">${p.options.map(optionHtml).join("")}</div>
      ${!p.closed && waiting.length ? `<p class="hint">還沒投票：${memberLabels(waiting)}</p>` : ""}
      <div class="form-actions">
        <span class="spacer"></span>
        ${canManage(p) ? `<button type="button" class="btn small" data-poll-close>${p.closed ? "重新開放" : "結束投票"}</button>` : ""}
        <button type="button" class="btn small danger" data-poll-del>刪除</button>
      </div>
    </article>`;
}

export function renderPolls() {
  renderMe();
  const list = $("#pollList");
  // 重畫後把鍵盤焦點放回原本的選項
  const focused = document.activeElement?.closest("#pollList [data-vote]");
  const back = focused && [focused.closest(".poll").dataset.id, focused.dataset.vote];
  const polls = [...state.polls].sort((a, b) => (!!a.closed - !!b.closed) || (b.createdAt || 0) - (a.createdAt || 0));
  list.innerHTML = polls.length ? polls.map(pollCard).join("") : `<div class="card empty">還沒有投票，發起第一個吧！</div>`;
  if (back) $(`.poll[data-id="${CSS.escape(back[0])}"] [data-vote="${CSS.escape(back[1])}"]`, list)?.focus({ preventScroll: true });
}

/* ── 發起投票表單 ── */
function addOptionInput() {
  const box = $("#pollOptionInputs");
  const n = box.children.length + 1;
  if (n > MAX_OPTIONS) return;
  const input = document.createElement("input");
  Object.assign(input, { type: "text", maxLength: 60, placeholder: `選項 ${n}` });
  input.setAttribute("aria-label", `選項 ${n}`);
  box.append(input);
  $("#pollAddOption").hidden = n >= MAX_OPTIONS;
  return input;
}

function resetPollForm() {
  $("#pollForm").reset();
  $("#pollOptionInputs").innerHTML = "";
  addOptionInput();
  addOptionInput();
}

async function createPoll(e) {
  e.preventDefault();
  const f = e.target.elements;
  const question = f.question.value.trim();
  const texts = $$("#pollOptionInputs input").map((i) => i.value.trim()).filter(Boolean);
  if (!question) return toast("請輸入投票主題");
  if (texts.length < 2) return toast("請至少填兩個選項");
  if (new Set(texts).size !== texts.length) return toast("選項不能重複");
  const by = needMe();
  if (!by) return;
  try {
    await store.setItem("polls", uid(), {
      question, by, multi: f.multi.checked, closed: false,
      options: texts.map((text) => ({ id: uid(), text })),
      votes: {}, createdAt: Date.now(),
    });
    resetPollForm();
    $("#pollCreate").open = false;
    toast("已發起投票");
  } catch (err) { console.error(err); toast("發起失敗：" + err.message); }
}

async function vote(poll, optionId) {
  const who = needMe();
  if (!who || poll.closed) return;
  const mine = votesOf(poll, who);
  // 再點一次已選的選項＝取消
  const next = mine.includes(optionId) ? mine.filter((id) => id !== optionId)
    : poll.multi ? [...mine, optionId] : [optionId];
  try {
    // 只寫自己的那一格，多人同時投票不會互相覆蓋
    await store.setIn("polls", [poll.id, "votes", who], next);
  } catch (err) { console.error(err); toast("投票失敗：" + err.message); }
}

export function bindPolls() {
  resetPollForm();
  $("#pollMe").addEventListener("change", (e) => { setMe(e.target.value); renderPolls(); });
  $("#pollAddOption").addEventListener("click", () => addOptionInput()?.focus());
  $("#pollForm").addEventListener("submit", createPoll);
  $("#pollList").addEventListener("click", (e) => {
    const id = e.target.closest(".poll")?.dataset.id;
    const poll = state.polls.find((p) => p.id === id);
    if (!poll) return;
    const option = e.target.closest("[data-vote]");
    if (option) return vote(poll, option.dataset.vote);
    if (e.target.closest("[data-poll-close]") && canManage(poll)) {
      return store.patchItem("polls", id, { closed: !poll.closed });
    }
    if (e.target.closest("[data-poll-del]")) {
      requireAdmin(async () => {
        if (!confirm(`確定刪除投票「${poll.question}」？所有票數會一起刪除。`)) return;
        await store.removeItem("polls", id);
        toast("已刪除");
      });
    }
  });
}

/* ── 成員改名／移除時同步（newName 為空字串代表移除） ── */
export async function syncPollMember(oldName, newName) {
  if (newName && me === oldName) setMe(newName);
  const jobs = [];
  for (const p of state.polls) {
    if (newName && p.by === oldName) jobs.push(store.patchItem("polls", p.id, { by: newName }));
    const votes = p.votes?.[oldName];
    if (!votes) continue;
    if (newName) jobs.push(store.setIn("polls", [p.id, "votes", newName], votes));
    jobs.push(store.setIn("polls", [p.id, "votes", oldName], undefined));
  }
  await Promise.all(jobs);
}
