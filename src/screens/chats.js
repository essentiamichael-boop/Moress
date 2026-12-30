import { listMyConversations } from "../lib/messaging.js";
import { loadAvatars } from "../media/store.js";
import { paintOnline, refreshOnline } from "../lib/status.js";
import { getSupabaseClient } from "../lib/supabase.js";
import { hideConversation, isConversationVisible, isMessageVisible } from "../prefs.js";
import { errorText, state } from "../state.js";
import { $, avatar, confirmSheet, esc, html, icon, sheet, toast } from "../ui/dom.js";
import { animate, EASE_SPRING, flip, stagger } from "../ui/motion.js";

export const chatsView = () => `<section class="view" data-view="chats" aria-label="Chats">
  <header class="view-head"><h1>Chats</h1><button class="icon-btn" data-action="new-chat" aria-label="New chat">${icon("plus")}</button></header>
  <div class="scroll">
    <label class="search">${icon("search", 18)}<input id="chat-search" type="search" placeholder="Search" aria-label="Search conversations"></label>
    <div class="quick" aria-label="Recent people"></div>
    <div class="push-card" hidden></div>
    <div class="chat-list"></div>
    <div class="list-empty"></div>
  </div>
</section>`;

// Press and hold a chat to delete it from your list. The person stays under People.
export function wireChatHold(onDeleted) {
  const list = $(".chat-list");
  let timer = null, start = null, held = false;
  const cancel = () => { clearTimeout(timer); timer = null; };
  const menu = row => {
    const id = row.dataset.id;
    const conversation = state.conversations.find(c => c.conversation_id === id);
    if (!conversation || document.querySelector("dialog[open]")) return;
    held = true;
    navigator.vibrate?.(15);
    const s = sheet(`<h2>${esc(conversation.display_name)}</h2>
      <button class="menu warn" data-do="delete"><strong>Delete chat</strong><small>Remove it from your chat list</small></button>
      <button class="btn ghost" data-close>Cancel</button>`, { label: "Chat options" });
    s.node.querySelector("[data-do]").addEventListener("click", async () => {
      await s.close();
      const ok = await confirmSheet({
        title: "Delete this chat?",
        body: `It leaves your chat list and its messages are cleared on this device. ${conversation.display_name.split(" ")[0]} keeps their copy and stays under People.`,
        action: "Delete chat"
      });
      if (!ok) return;
      hideConversation(id, conversation.last_message_at);
      onDeleted(id);
      renderChats();
      toast("Chat deleted.");
    });
  };
  list.addEventListener("pointerdown", event => {
    held = false;
    cancel();
    const row = event.target.closest(".row[data-id]");
    if (!row || event.button > 0) return;
    start = [event.clientX, event.clientY];
    timer = setTimeout(() => menu(row), 500);
  });
  list.addEventListener("pointermove", event => { if (timer && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 10) cancel(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(type => list.addEventListener(type, cancel));
  list.addEventListener("contextmenu", event => {
    const row = event.target.closest(".row[data-id]");
    if (!row) return;
    event.preventDefault();
    cancel();
    menu(row);
  });
  // Letting go after a hold must not also open the chat.
  list.addEventListener("click", event => { if (held) { held = false; event.stopPropagation(); event.preventDefault(); } }, true);
}

export async function refreshConversations() {
  const userId = state.user?.id;
  if (!userId) return;
  const first = !state.loaded;
  try {
    const rows = await listMyConversations(getSupabaseClient());
    if (state.user?.id !== userId) return;
    state.conversations = rows;
    state.listError = "";
    void loadAvatars(rows.map(c => c.other_user_id));
    void refreshTicks();
    void refreshBonds();
  } catch (error) {
    if (state.user?.id !== userId) return;
    state.listError = errorText(error, "Couldn’t load your chats.");
  }
  state.loaded = true;
  renderChats();
  if (first) void refreshOnline();
}

// Ticks beside my own latest message in each chat.
const TICK_LABEL = { sent: "Sent", delivered: "Delivered", read: "Read" };
function paintTicks() {
  document.querySelectorAll(".row .mark.tick").forEach(mark => {
    const id = mark.closest(".row").dataset.id;
    const tick = state.ticks[id];
    const conversation = state.conversations.find(c => c.conversation_id === id);
    // Only when the newest message shown is the one the tick belongs to.
    const current = tick && conversation && Date.parse(tick.sent_at) >= Date.parse(conversation.last_message_at)
      && isMessageVisible(id, conversation.last_message_at);
    mark.hidden = !current;
    if (!current) return;
    const sent = Date.parse(tick.sent_at);
    const value = Date.parse(tick.read_at) >= sent ? "read" : Date.parse(tick.delivered_at) >= sent ? "delivered" : "sent";
    mark.dataset.state = value;
    mark.setAttribute("aria-label", TICK_LABEL[value]);
  });
}
export async function refreshTicks() {
  const userId = state.user?.id;
  if (!userId) return;
  try {
    const { data, error } = await getSupabaseClient().rpc("get_chat_ticks");
    if (error) throw error;
    if (state.user?.id !== userId) return;
    state.ticks = Object.fromEntries((data || []).map(t => [t.conversation_id, t]));
    paintTicks();
  } catch (error) { console.warn("Ticks unavailable", error); }
}

// A small heart marks the chats that have Us mode on.
let bonds = new Set();
const paintBonds = () => document.querySelectorAll(".chat-list .row[data-id]").forEach(row => row.classList.toggle("us", bonds.has(row.dataset.id)));
export async function refreshBonds() {
  const userId = state.user?.id;
  if (!userId) return;
  try {
    const { data, error } = await getSupabaseClient().from("us_bonds").select("conversation_id, accepted_at");
    if (error) throw error;
    if (state.user?.id !== userId) return;
    bonds = new Set((data || []).filter(b => b.accepted_at).map(b => b.conversation_id));
    paintBonds();
  } catch (error) { console.warn("Us mode unavailable", error); }
}

export function renderChats() {
  const list = $(".chat-list");
  if (!list) return;
  const empty = $(".list-empty");
  const quick = $(".quick");
  if (!state.loaded) {
    list.innerHTML = Array.from({ length: 6 }, () => `<div class="row skeleton" data-key="s"><span class="avatar"></span><span class="row-copy"><i></i><i></i></span></div>`).join("");
    return;
  }
  list.querySelectorAll(".skeleton").forEach(n => n.remove());
  const visible = state.conversations.filter(isConversationVisible);
  const query = state.search.trim().toLowerCase();
  const rows = visible.filter(c => `${c.display_name} ${c.username || ""} ${c.last_message_body || ""}`.toLowerCase().includes(query));

  const recent = query ? [] : visible.slice(0, 10);
  const quickKey = recent.map(c => c.conversation_id + c.display_name).join();
  if (quick.dataset.key !== quickKey) {
    quick.dataset.key = quickKey;
    quick.innerHTML = recent.length ? `<button data-action="new-chat"><span class="avatar add">${icon("plus")}</span><span>New</span></button>` +
      recent.map(c => `<button data-action="open-chat" data-id="${esc(c.conversation_id)}">${avatar(c.display_name, "", c.other_user_id)}<span>${esc(c.display_name.split(" ")[0])}</span></button>`).join("") : "";
  }

  const first = !list.children.length;
  const existing = new Map([...list.children].map(n => [n.dataset.key, n]));
  flip(list, () => {
    const nodes = rows.map(c => {
      const hasPreview = c.last_message_body && isMessageVisible(c.conversation_id, c.last_message_at);
      const unread = c.conversation_id === state.openId ? 0 : c.unread_count;
      const signature = JSON.stringify([c.display_name, hasPreview && c.last_message_body, c.last_message_at, unread, state.openId === c.conversation_id]);
      let node = existing.get(c.conversation_id);
      if (node?.dataset.signature === signature) return node;
      const next = html(`<button class="row" data-action="open-chat" data-id="${esc(c.conversation_id)}" data-key="${esc(c.conversation_id)}">
        <span class="avatar-wrap">${avatar(c.display_name, "", c.other_user_id)}${unread ? `<b class="badge">${unread > 99 ? "99+" : Number(unread)}</b>` : ""}</span>
        <span class="row-copy">
          <span class="row-line"><strong>${esc(c.display_name)}</strong></span>
          <span class="row-line"><span class="preview">${hasPreview ? esc(c.last_message_body) : "Say hello"}</span></span>
        </span>
        <span class="row-side"><span class="presence" role="img" aria-label="Offline" data-user="${esc(c.other_user_id)}"></span>
          <span class="mark tick" role="img" hidden><i></i><i></i></span></span></button>`);
      next.dataset.signature = signature;
      next.classList.toggle("selected", state.openId === c.conversation_id);
      next.classList.toggle("unread", Boolean(unread));
      if (node && unread) animate($(".badge", next), [{ transform: "scale(.3)" }, { transform: "none" }], { delay: 60, easing: EASE_SPRING });
      return next;
    });
    list.replaceChildren(...nodes);
  });
  paintOnline();
  paintTicks();
  paintBonds();
  if (first) stagger(list.children);

  empty.innerHTML = rows.length ? ""
    : state.listError ? `<p role="alert">${esc(state.listError)}</p><button class="btn ghost" data-action="retry-list">Try again</button>`
    : query ? `<p>No chats match “${esc(state.search)}”.</p>`
    : `<span class="empty-art">${icon("chat", 34)}</span><h2>No chats yet</h2><p>Find someone by phone number to start talking.</p><button class="btn primary" data-action="new-chat">Find people</button>`;

  const total = visible.reduce((sum, c) => sum + (c.conversation_id === state.openId ? 0 : c.unread_count || 0), 0);
  setBadge("chats", total);
  document.title = total ? `(${total}) Moress` : "Moress";
}

export function setBadge(tab, count) {
  const badge = $(`.nav [data-tab="${tab}"] .badge`);
  if (!badge) return;
  const value = count > 99 ? "99+" : String(count || "");
  if (badge.textContent !== value && count) animate(badge, [{ transform: "scale(.3)" }, { transform: "none" }], { easing: EASE_SPRING });
  badge.textContent = value;
  badge.hidden = !count;
}
