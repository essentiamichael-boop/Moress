// Us mode (opt-in, for two people) and the shared space every chat has.
import { state, errorText } from "../state.js";
import { getSupabaseClient } from "../lib/supabase.js";
import { $, $$, confirmSheet, dayLabel, esc, html, icon, sheet, shortTime, toast } from "../ui/dom.js";
import { animate, EASE_SPRING } from "../ui/motion.js";

// What the heart button can say. Each is sent as an ordinary message.
const HEARTS = [["💜", "Thinking of you"], ["❤️", "I love you"], ["🥰", "I cherish you"], ["🤗", "I miss you"]];
export const heartWords = body => HEARTS.find(([emoji, words]) => body === `${emoji} ${words}`)?.[1] || "";
const INVITE = "💞 I’d like to start Us mode with you";

const empty = () => ({ id: "", bond: null, letters: [], items: [], ready: false });
let us = empty();
let stop = null;
let changed = () => {};
let spaceRefresh = null;

const db = () => getSupabaseClient();
const mine = userId => userId === state.user?.id;
const peerName = () => state.conversations.find(c => c.conversation_id === us.id)?.display_name.split(" ")[0] || "them";
export const isUs = () => Boolean(us.bond?.accepted_at);

async function run(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}

// ---------- loading ----------
async function load() {
  const id = us.id;
  if (!id) return;
  try {
    const [bonds, letters, items] = await Promise.all([
      run(db().from("us_bonds").select("conversation_id, invited_by, accepted_at").eq("conversation_id", id)),
      run(db().from("letters").select("id, sender_id, message_id, title, open_at, opened_at").eq("conversation_id", id)),
      run(db().from("shared_items").select("id, created_by, kind, title, due_at, done_at, message_id, created_at").eq("conversation_id", id))
    ]);
    if (us.id !== id) return;
    us = { ...us, bond: bonds?.[0] || null, letters: letters || [], items: items || [], ready: true };
    changed();
    paintExtras();
    spaceRefresh?.();
  } catch (error) { console.warn("Shared space unavailable", error); }
}

export function watchUs(conversationId, onChange) {
  stopUs();
  us = { ...empty(), id: conversationId };
  changed = onChange;
  const channel = db().channel(`us:${conversationId}:${Date.now()}`);
  for (const table of ["us_bonds", "letters", "shared_items"]) {
    channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `conversation_id=eq.${conversationId}` }, () => void load());
  }
  channel.subscribe();
  // Keeps countdowns honest and catches anything a live update missed.
  const timer = setInterval(() => { if (document.visibilityState === "visible") { changed(); paintExtras(); void load(); } }, 30000);
  stop = () => { clearInterval(timer); void db().removeChannel(channel).catch(() => {}); };
  void load();
}
export function stopUs() {
  stop?.();
  stop = null;
  us = empty();
  changed = () => {};
}
export const reloadUs = () => load();

// ---------- time ----------
function until(value) {
  const ms = Date.parse(value) - Date.now();
  if (ms <= 0) return "now";
  const minutes = Math.ceil(ms / 60000);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `in ${hours} h ${minutes % 60} min`;
  const days = Math.ceil(ms / 86400000);
  return `in ${days} day${days === 1 ? "" : "s"}`;
}
const startOfDay = value => new Date(value).setHours(0, 0, 0, 0);
const daysFromToday = value => Math.round((startOfDay(value) - startOfDay(Date.now())) / 86400000);
const dateText = value => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
function nextDay() {
  const days = us.items.filter(i => i.kind === "day" && i.due_at);
  const ahead = days.filter(i => daysFromToday(i.due_at) >= 0).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))[0];
  return ahead || days.sort((a, b) => Date.parse(b.due_at) - Date.parse(a.due_at))[0];
}
function dayCount(item) {
  const n = daysFromToday(item.due_at);
  if (n === 0) return { big: "Today", small: item.title };
  return n > 0 ? { big: n, small: `day${n === 1 ? "" : "s"} to ${item.title}` } : { big: -n, small: `day${n === -1 ? "" : "s"} since ${item.title}` };
}

// ---------- the chat screen: look, strip, heart button ----------
export function paintExtras() {
  const pane = $(".thread");
  if (!pane || !us.id || state.openId !== us.id) return;
  pane.classList.toggle("us", isUs());

  const strip = $(".us-strip", pane);
  if (!strip) return;
  const invited = us.bond && !us.bond.accepted_at && !mine(us.bond.invited_by);
  const day = nextDay();
  let markup = "";
  if (invited) {
    markup = `<div class="invite"><span><strong>${esc(peerName())} invited you to Us mode</strong><small>Sealed letters, a heartbeat and your own space</small></span>
      <button class="btn primary small" data-action="us-accept">Accept</button><button class="link" data-action="us-decline">Not now</button></div>`;
  } else if (day) {
    const count = dayCount(day);
    markup = `<button class="count" data-action="space"><b>${esc(count.big)}</b><span>${esc(count.small)}</span></button>`;
  }
  if (strip.dataset.markup !== markup) {
    strip.dataset.markup = markup;
    strip.innerHTML = markup;
    if (markup) animate(strip.firstElementChild, [{ opacity: 0, transform: "translateY(-8px)" }, { opacity: 1, transform: "none" }]);
  }
  const heart = $(".heart-fab", pane);
  if (heart) heart.hidden = !isUs();
}

// ---------- special messages ----------
export function specialBubble(message) {
  const words = heartWords(message.body);
  if (words) {
    return { kind: "heart", markup: `<span class="heart-note"><i aria-hidden="true">${icon("heart", 44)}</i><span>${words}</span></span>`, key: "heart" };
  }
  if (message.body === INVITE) return null;
  const letter = us.letters.find(l => l.message_id === message.message_id);
  if (!letter) return null;
  const sealed = Date.parse(letter.open_at) > Date.now();
  const own = mine(letter.sender_id);
  const line = own
    ? (letter.opened_at ? "Opened" : sealed ? `Opens ${until(letter.open_at)}` : "Ready to be opened")
    : (letter.opened_at ? "Tap to read again" : sealed ? `Opens ${until(letter.open_at)}` : "Ready. Tap to open");
  return {
    kind: "letter",
    key: `${line}`,
    markup: `<button class="envelope ${sealed ? "sealed" : "ready"} ${letter.opened_at ? "opened" : ""}" data-action="letter" data-id="${esc(letter.id)}">
      <span class="flap" aria-hidden="true"></span><span class="wax" aria-hidden="true">${icon("heart", 18)}</span>
      <strong>${esc(letter.title)}</strong><small>${esc(line)}</small></button>`
  };
}

async function openLetter(id) {
  const letter = us.letters.find(l => l.id === id);
  if (!letter) return;
  if (!mine(letter.sender_id) && Date.parse(letter.open_at) > Date.now()) {
    return toast(`Still sealed. It opens ${until(letter.open_at)}.`);
  }
  let body;
  try { body = await run(db().rpc("open_letter", { p_letter_id: id })); }
  catch (error) { return toast(errorText(error, "Couldn’t open the letter.")); }
  const view = html(`<dialog class="letter-view" aria-label="Letter"><div class="letter-stage">
    <div class="letter-env" aria-hidden="true"><span class="flap"></span><span class="wax">${icon("heart", 22)}</span></div>
    <article class="paper"><small>${esc(dateText(letter.open_at))}</small><h2>${esc(letter.title)}</h2><p>${esc(body)}</p></article>
    <button class="btn ghost" data-shut>Close</button></div></dialog>`);
  document.body.append(view);
  view.showModal();
  const shut = () => { view.classList.add("leaving"); animate(view, [{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" }).then(() => { view.close(); view.remove(); }); };
  view.addEventListener("cancel", event => { event.preventDefault(); shut(); });
  $("[data-shut]", view).addEventListener("click", shut);
  navigator.vibrate?.(30);
  // Seal breaks, flap lifts, letter rises.
  animate($(".wax", view), [{ transform: "translate(-50%, -50%) scale(1)", opacity: 1 }, { transform: "translate(-50%, -50%) scale(1.8) rotate(25deg)", opacity: 0 }], { duration: 500, delay: 350, fill: "forwards" });
  animate($(".letter-env .flap", view), [{ transform: "rotateX(0)" }, { transform: "rotateX(180deg)" }], { duration: 550, delay: 650, fill: "forwards" });
  animate($(".letter-env", view), [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(70px) scale(.9)" }], { duration: 450, delay: 1200, fill: "forwards" });
  animate($(".paper", view), [{ opacity: 0, transform: "translateY(120px) scale(.7)" }, { opacity: 1, transform: "none" }], { duration: 700, delay: 1150, fill: "both", easing: EASE_SPRING });
  void load();
}

// ---------- heartbeat ----------
export function heartbeat(words = "") {
  const burst = html(`<div class="heartbeat" aria-hidden="true">${icon("heart", 150)}${words ? `<b>${words}</b>` : ""}${"<i></i>".repeat(10)}</div>`);
  $$("i", burst).forEach((dot, n) => dot.style.setProperty("--angle", `${n * 36}deg`));
  document.body.append(burst);
  navigator.vibrate?.([80, 100, 160, 500, 80, 100, 160]);
  setTimeout(() => burst.remove(), 2300);
}

// The choices that open above the heart button.
let lastHeart = 0;
function heartMenu(button, send) {
  if (document.querySelector("dialog[open]")) return;
  const menu = html(`<dialog class="heart-menu" aria-label="Send a heartbeat">${HEARTS.map(([emoji, words], n) =>
    `<button type="button" data-heart="${n}" style="--n:${HEARTS.length - 1 - n}"><i aria-hidden="true">${emoji}</i>${words}</button>`).join("")}</dialog>`);
  document.body.append(menu);
  menu.showModal();
  const at = button.getBoundingClientRect();
  menu.style.left = `${at.left}px`;
  menu.style.bottom = `${innerHeight - at.top + 12}px`;
  const opened = Date.now();
  const shut = () => { menu.close(); menu.remove(); };
  menu.addEventListener("cancel", event => { event.preventDefault(); shut(); });
  menu.addEventListener("click", event => {
    const pick = event.target.closest("[data-heart]");
    // Lifting the finger that opened it must not choose or close anything.
    if (Date.now() - opened < 250) return;
    if (!pick) return shut();
    shut();
    if (Date.now() - lastHeart < 3000) return toast("Give that one a moment to land.");
    lastHeart = Date.now();
    const [emoji, words] = HEARTS[Number(pick.dataset.heart)];
    heartbeat(words);
    send(`${emoji} ${words}`);
  });
}

// Press and hold the heart to choose what to send.
export function wireHeart(button, send) {
  let timer = null;
  const cancel = () => { clearTimeout(timer); timer = null; button.classList.remove("holding"); };
  const open = () => { cancel(); navigator.vibrate?.(20); heartMenu(button, send); };
  button.addEventListener("pointerdown", event => {
    event.preventDefault();
    button.classList.add("holding");
    timer = setTimeout(open, 450);
  });
  button.addEventListener("pointerup", () => { if (timer) toast("Press and hold to send your heartbeat."); cancel(); });
  button.addEventListener("pointerleave", cancel);
  button.addEventListener("pointercancel", cancel);
  button.addEventListener("contextmenu", event => event.preventDefault());
  button.addEventListener("keydown", event => { if (event.key === "Enter" && !event.repeat) { event.preventDefault(); open(); } });
}

// ---------- hold a message to keep it or make it a promise ----------
async function addItem(row) {
  await run(db().from("shared_items").insert({ conversation_id: us.id, ...row }));
  await load();
}

export function wireMessageMenu(box, find, onReply) {
  let timer = null, start = null;
  const cancel = () => { clearTimeout(timer); timer = null; };
  const menu = node => {
    const message = find(node.dataset.key);
    if (!message || message.status) return;
    const text = message.body.slice(0, 300);
    navigator.vibrate?.(15);
    const s = sheet(`<h2>Message</h2><p class="soft quote">${esc(text)}</p>
      <button class="menu" data-do="reply"><strong>Reply</strong><small>Answer this message</small></button>
      <button class="menu" data-do="keep"><strong>Keep in our box</strong><small>Save it where you both can find it</small></button>
      <button class="menu" data-do="promise"><strong>Make it a promise</strong><small>Tick it off when it’s done</small></button>
      <button class="menu" data-do="copy"><strong>Copy text</strong></button>
      <button class="btn ghost" data-close>Cancel</button>`, { label: "Message options" });
    s.node.addEventListener("click", async event => {
      const pick = event.target.closest("[data-do]")?.dataset.do;
      if (!pick) return;
      await s.close();
      try {
        if (pick === "reply") return onReply(message);
        if (pick === "copy") { await navigator.clipboard.writeText(message.body); return toast("Copied."); }
        await addItem({ kind: pick, title: text, message_id: message.message_id });
        toast(pick === "keep" ? "Kept in your box." : "Added to promises.");
      } catch (error) { toast(errorText(error, "Couldn’t save that.")); }
    });
  };
  box.addEventListener("pointerdown", event => {
    const node = event.target.closest(".msg");
    if (!node || !event.target.closest(".bubble") || event.target.closest("button, a, input")) return;
    start = [event.clientX, event.clientY];
    cancel();
    timer = setTimeout(() => menu(node), 500);
  });
  box.addEventListener("pointermove", event => { if (timer && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 10) cancel(); });
  box.addEventListener("pointerup", cancel);
  box.addEventListener("pointercancel", cancel);
  box.addEventListener("contextmenu", event => {
    const node = event.target.closest(".msg");
    if (!node || !event.target.closest(".bubble")) return;
    event.preventDefault();
    cancel();
    if (!document.querySelector("dialog[open]")) menu(node);
  });
}

// ---------- the shared space ----------
function card(title, hint, rows, add, addLabel) {
  return `<section class="space-card"><header><h3>${title}</h3>${add ? `<button class="chip" data-add="${add}">${addLabel}</button>` : ""}</header>${rows || `<p class="soft">${hint}</p>`}</section>`;
}
const remove = id => `<button class="icon-btn tiny" data-remove="${esc(id)}" aria-label="Remove">${icon("close", 14)}</button>`;

function spaceBody() {
  if (!us.ready) return `<p class="soft">Loading…</p>`;
  const on = isUs();
  const day = nextDay();
  const count = day && dayCount(day);
  const of = kind => us.items.filter(i => i.kind === kind).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const days = of("day").map(i => `<div class="item"><span><strong>${esc(i.title)}</strong><small>${esc(dateText(i.due_at))}</small></span>${remove(i.id)}</div>`).join("");
  const promises = of("promise").sort((a, b) => Boolean(a.done_at) - Boolean(b.done_at)).map(i => {
    const n = i.due_at && !i.done_at ? daysFromToday(i.due_at) : null;
    const due = i.done_at ? "Done" : n === null ? (mine(i.created_by) ? "Added by you" : `Added by ${peerName()}`)
      : n < 0 ? "Overdue" : n === 0 ? "Due today" : `Due ${dateText(i.due_at)}`;
    return `<div class="item ${i.done_at ? "done" : ""} ${n !== null && n < 0 ? "late" : ""}"><button class="check" data-done="${esc(i.id)}" aria-pressed="${Boolean(i.done_at)}" aria-label="Done">${icon("tick", 14)}</button>
      <span><strong>${esc(i.title)}</strong><small>${esc(due)}</small></span>${remove(i.id)}</div>`;
  }).join("");
  const kept = of("keep").map(i => `<div class="item"><span><strong>${esc(i.title)}</strong><small>${esc(dayLabel(i.created_at))} at ${esc(shortTime(i.created_at, false))}</small></span>${remove(i.id)}</div>`).join("");
  const letters = [...us.letters].sort((a, b) => Date.parse(a.open_at) - Date.parse(b.open_at)).map(l => {
    const sealed = Date.parse(l.open_at) > Date.now();
    return `<button class="item letter-row" data-letter="${esc(l.id)}"><i>${icon("heart", 16)}</i><span><strong>${esc(l.title)}</strong><small>${mine(l.sender_id) ? "From you" : `From ${esc(peerName())}`} · ${sealed ? `opens ${esc(until(l.open_at))}` : l.opened_at ? "opened" : "ready"}</small></span></button>`;
  }).join("");

  const invite = on ? "" : !us.bond
    ? `<div class="us-offer"><i>${icon("heart", 30)}</i><h3>Us mode</h3><p>A space for two: sealed letters, a heartbeat you can feel and a chat that looks like yours. Either of you can switch it off.</p><button class="btn primary" data-us="invite">Invite ${esc(peerName())}</button></div>`
    : mine(us.bond.invited_by)
      ? `<div class="us-offer"><i>${icon("heart", 30)}</i><h3>Invitation sent</h3><p>Waiting for ${esc(peerName())} to accept.</p><button class="btn ghost" data-us="leave">Cancel invitation</button></div>`
      : `<div class="us-offer"><i>${icon("heart", 30)}</i><h3>${esc(peerName())} invited you</h3><p>Turn on Us mode for this chat?</p><button class="btn primary" data-us="accept">Accept</button><button class="btn ghost" data-us="decline">Not now</button></div>`;

  return `${invite}
    ${count ? `<div class="hero"><b>${esc(count.big)}</b><span>${esc(count.small)}</span></div>` : ""}
    ${on ? card("Sealed letters", "Write now. It opens when you choose.", letters, "letter", "Write") : ""}
    ${card("Our days", "Birthdays, visits, exams, the day you met.", days, "day", "Add")}
    ${card("Promises", "Things one of you said you’d do.", promises, "promise", "Add")}
    ${card("Our box", "Hold any message to keep it here.", kept)}
    ${on ? `<button class="link warn-text" data-us="leave">Turn off Us mode</button>` : ""}`;
}

export function openSpace() {
  if (!us.id) return;
  const conversationId = us.id;
  const s = sheet(`<h2>${isUs() ? "Our space" : "Shared space"}</h2><div class="space"></div>`, { label: "Shared space", onClose: () => { spaceRefresh = null; } });
  s.node.classList.add("space-sheet");
  const box = $(".space", s.node);
  let shown = "";
  spaceRefresh = () => {
    if (us.id !== conversationId) return void s.close();
    const next = spaceBody();
    if (next !== shown) box.innerHTML = shown = next;
    $("h2", s.node).textContent = isUs() ? "Our space" : "Shared space";
  };
  spaceRefresh();
  void load();

  box.addEventListener("click", async event => {
    const target = event.target.closest("[data-add], [data-remove], [data-done], [data-letter], [data-us]");
    if (!target) return;
    const { add, remove: gone, done, letter, us: choice } = target.dataset;
    try {
      if (add === "letter") return writeLetter();
      if (add) return addForm(add);
      if (letter) return void openLetter(letter);
      if (gone) {
        if (!await confirmSheet({ title: "Remove this?", body: "It will be removed for both of you.", action: "Remove" })) return;
        await run(db().from("shared_items").delete().eq("id", gone));
      }
      if (done) {
        const item = us.items.find(i => i.id === done);
        await run(db().from("shared_items").update({ done_at: item?.done_at ? null : new Date().toISOString() }).eq("id", done));
      }
      if (choice) await bondAction(choice);
      await load();
    } catch (error) { toast(errorText(error, "That didn’t work. Try again.")); }
  });
}

export async function bondAction(choice) {
  const p = { p_conversation_id: us.id };
  if (choice === "invite") await run(db().rpc("us_invite", p));
  if (choice === "accept") { await run(db().rpc("us_respond", { ...p, p_accept: true })); heartbeat(); }
  if (choice === "decline") await run(db().rpc("us_respond", { ...p, p_accept: false }));
  if (choice === "leave") {
    if (isUs() && !await confirmSheet({ title: "Turn off Us mode?", body: "It turns off for you both. Your letters and memories stay.", action: "Turn off" })) return;
    await run(db().rpc("us_leave", p));
  }
  await load();
}

function addForm(kind) {
  const day = kind === "day";
  const s = sheet(`<h2>${day ? "Add a day" : "Add a promise"}</h2><form class="us-form">
    <label class="label" for="item-title">${day ? "What is it?" : "What’s the promise?"}</label>
    <input id="item-title" maxlength="300" required placeholder="${day ? "Her birthday" : "Call you at 9"}">
    <label class="label" for="item-date">${day ? "Date" : "By when (optional)"}</label>
    <input id="item-date" type="date" ${day ? "required" : ""}>
    <button class="btn primary">Save</button></form>`, { label: day ? "Add a day" : "Add a promise" });
  $("form", s.node).addEventListener("submit", async event => {
    event.preventDefault();
    const title = $("#item-title", s.node).value.trim();
    const date = $("#item-date", s.node).value;
    if (!title || (day && !date)) return;
    try {
      await addItem({ kind, title, due_at: date ? new Date(`${date}T12:00:00`).toISOString() : null });
      await s.close();
    } catch (error) { toast(errorText(error, "Couldn’t save that.")); }
  });
}

function writeLetter() {
  const at = (days, hour) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
  const choices = [["In 1 hour", () => new Date(Date.now() + 3600000)], ["Tomorrow morning", () => at(1, 7)], ["In a week", () => at(7, 9)], ["Pick a time", null]];
  const s = sheet(`<h2>Write a sealed letter</h2><form class="us-form">
    <input id="letter-title" maxlength="80" required placeholder="On the envelope: Open when you miss me" aria-label="Title on the envelope">
    <textarea id="letter-body" rows="6" maxlength="4000" required placeholder="Write from the heart…" aria-label="Your letter"></textarea>
    <p class="label">When should it open?</p>
    <div class="chips">${choices.map(([label], n) => `<button type="button" class="chip" data-when="${n}" aria-pressed="${n === 1}">${label}</button>`).join("")}</div>
    <input id="letter-when" type="datetime-local" aria-label="Opening time" hidden>
    <button class="btn primary">Seal and send</button></form>`, { label: "Write a letter" });
  let pick = 1;
  const custom = $("#letter-when", s.node);
  s.node.addEventListener("click", event => {
    const chip = event.target.closest("[data-when]");
    if (!chip) return;
    pick = Number(chip.dataset.when);
    $$("[data-when]", s.node).forEach(c => c.setAttribute("aria-pressed", String(c === chip)));
    custom.hidden = Boolean(choices[pick][1]);
  });
  $("form", s.node).addEventListener("submit", async event => {
    event.preventDefault();
    const title = $("#letter-title", s.node).value.trim();
    const body = $("#letter-body", s.node).value.trim();
    const when = choices[pick][1] ? choices[pick][1]() : new Date(custom.value);
    if (!title || !body) return;
    if (Number.isNaN(when.getTime())) return toast("Choose when it should open.");
    const button = $(".btn", s.node);
    button.disabled = true;
    try {
      await run(db().rpc("seal_letter", { p_conversation_id: us.id, p_title: title, p_body: body, p_open_at: when.toISOString() }));
      await s.close();
      toast("Sealed and sent.");
      await load();
    } catch (error) { button.disabled = false; toast(errorText(error, "Couldn’t send the letter.")); }
  });
}

export const usAction = async (action, button) => {
  if (action === "space") openSpace();
  if (action === "letter") await openLetter(button.dataset.id);
  if (action === "us-accept" || action === "us-decline") {
    try { await bondAction(action.slice(3)); } catch (error) { toast(errorText(error)); }
  }
};
