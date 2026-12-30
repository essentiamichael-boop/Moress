import { listConversationMessages, markConversationRead, MESSAGE_BODY_MAX_LENGTH, sendConversationMessage, subscribeToConversationMessages } from "../lib/messaging.js";
import { getSupabaseClient } from "../lib/supabase.js";
import { clearNotifications } from "../lib/push.js";
import { warmSender, watchPeer, watchReceipts } from "../lib/status.js";
import { playSound, syncAlert } from "../media/sounds.js";
import { attachmentMarkup, stopAudio, wireAttachment } from "../media/bubbles.js";
import { attachSheet, cancelRecording, startRecording } from "../media/compose.js";
import { loadAttachments, sendAttachment } from "../media/files.js";
import { clearChat, hideConversation, isMessageVisible } from "../prefs.js";
import { errorText, state } from "../state.js";
import { $, $$, avatar, confirmSheet, dayLabel, esc, html, icon, LOGO, sheet, shortTime, toast } from "../ui/dom.js";
import { animate, EASE_SPRING, flyFrom } from "../ui/motion.js";
import { heartbeat, heartWords, paintExtras, specialBubble, stopUs, usAction, watchUs, wireHeart, wireMessageMenu, reloadUs } from "../us/us.js";
import { cancelReply, quoteFor, quoteMarkup, stopReplies, takeReply, startReply, watchReplies, wireSwipeReply } from "../ui/reply.js";
import { refreshBonds, refreshConversations, renderChats } from "./chats.js";

let filter = "";
let nodes = new Map();
let connected = false;

const pane = () => $(".thread");
const area = () => $(".messages");
const nearBottom = () => { const a = area(); return !a || a.scrollHeight - a.scrollTop - a.clientHeight < 120; };
const toBottom = (smooth = false) => area()?.scrollTo({ top: area().scrollHeight, behavior: smooth ? "smooth" : "instant" });
// The other person's "delivered up to" and "read up to" times for the open chat.
let receipt = {};
let stopReceipts = null;
let stopPeer = null;
function presenceText(peer) {
  if (!peer) return "";
  if (peer.online) return "Online";
  if (Date.now() - Date.parse(peer.last_seen) < 60000) return "last seen just now";
  const day = dayLabel(peer.last_seen);
  return `last seen ${/^(today|yesterday)$/i.test(day) ? day.toLowerCase() : day} at ${shortTime(peer.last_seen, false)}`;
}
function tickState(m) {
  const sent = Date.parse(m.created_at);
  if (Date.parse(receipt.read_at) >= sent) return "read";
  if (Date.parse(receipt.delivered_at) >= sent) return "delivered";
  return "sent";
}
const TICK_LABEL = { sent: "Sent", delivered: "Delivered", read: "Read" };
function paintTick(node, m) {
  const mark = node.querySelector(".mark.tick");
  if (!mark) return;
  const value = tickState(m);
  if (mark.dataset.state === value) return;
  if (mark.dataset.state) animate(mark, [{ transform: "scale(1.6)" }, { transform: "none" }], { easing: EASE_SPRING });
  mark.dataset.state = value;
  mark.setAttribute("aria-label", TICK_LABEL[value]);
}
const current = () => state.conversations.find(c => c.conversation_id === state.openId);
const keyOf = m => m.key || m.message_id;

export const emptyThread = () => `<div class="thread-empty"><img src="${LOGO}" alt="" width="120" height="120"><h2>Your messages</h2><p>Choose a chat to start reading.</p></div>`;

export function openThread(conversationId) {
  const conversation = state.conversations.find(c => c.conversation_id === conversationId);
  if (!conversation || !state.user) return false;
  closeChannel();
  state.openId = conversationId;
  filter = "";
  nodes = new Map();
  connected = false;
  const name = conversation.display_name;
  pane().innerHTML = `
    <header class="thread-head">
      <button class="icon-btn back" data-action="close-chat" aria-label="Back to chats">${icon("back")}</button>
      <button class="who" data-action="contact-info">${avatar(name, "small", conversation.other_user_id)}<span><strong>${esc(name)}</strong><small class="peer-status">&nbsp;</small></span></button>
      <button class="icon-btn space-btn" data-action="space" aria-label="Shared space">${icon("heart")}</button>
      <button class="icon-btn" data-action="search-thread" aria-label="Search this chat">${icon("search")}</button>
      <button class="icon-btn" data-action="chat-menu" aria-label="Chat options">${icon("more")}</button>
    </header>
    <div class="thread-search" hidden><input type="search" placeholder="Search in this chat" aria-label="Search in this chat"><button class="icon-btn" data-action="search-thread" aria-label="Close search">${icon("close", 18)}</button></div>
    <p class="banner" role="status" hidden></p>
    <div class="us-strip"></div>
    <div class="messages" role="log" aria-label="Messages with ${esc(name)}"></div>
    <button class="jump" data-action="jump" aria-label="Go to newest message">${icon("down", 20)}</button>
    <button type="button" class="heart-fab" aria-label="Hold to send a heartbeat" hidden>${icon("heart", 24)}</button>
    <div class="reply-bar" hidden></div>
    <form class="composer" novalidate>
      <button type="button" class="icon-btn" data-action="emoji" aria-label="Add emoji">${icon("smile")}</button>
      <button type="button" class="icon-btn" data-action="attach" aria-label="Attach a photo or document">${icon("clip")}</button>
      <textarea rows="1" maxlength="${MESSAGE_BODY_MAX_LENGTH}" placeholder="Message" aria-label="Message"></textarea>
      <button class="send mic" type="submit" aria-label="Record a voice message"><span class="i-send">${icon("send")}</span><span class="i-mic">${icon("mic")}</span></button>
    </form>`;
  wire();
  renderMessages();
  watchUs(conversationId, () => {
    if (state.openId !== conversationId) return;
    renderMessages();
    void refreshBonds();
  });
  watchReplies(conversationId, () => { if (state.openId === conversationId) { const stick = nearBottom(); renderMessages(); if (stick) toBottom(); } });
  renderChats();
  void load(conversationId);
  const waiting = conversation.unread_count && heartWords(conversation.last_message_body);
  if (waiting) heartbeat(waiting);
  void clearNotifications(conversationId);
  void syncAlert(conversationId);
  stopReceipts = watchReceipts(conversationId, state.user.id, row => {
    receipt = row;
    if (state.openId === conversationId) renderMessages();
  });
  warmSender();
  stopPeer = watchPeer(conversation.other_user_id, peer => {
    const line = $(".thread .peer-status");
    if (!line || state.openId !== conversationId) return;
    line.textContent = presenceText(peer);
    line.hidden = !line.textContent;
  });
  return true;
}

export function leaveThread() {
  closeChannel();
  state.openId = "";
  renderChats();
}

export function closeChannel() {
  cancelRecording();
  stopAudio();
  void syncAlert();
  stopUs();
  stopReplies();
  $(".thread")?.classList.remove("us");
  stopReceipts?.();
  stopReceipts = null;
  stopPeer?.();
  stopPeer = null;
  receipt = {};
  const channel = state.channel;
  state.channel = null;
  if (channel) void getSupabaseClient().removeChannel(channel).catch(error => console.warn("Channel removal failed", error));
}

function banner(text) {
  const node = $(".banner");
  if (!node) return;
  node.textContent = text;
  node.hidden = !text;
}

function merge(conversationId, incoming) {
  const list = state.messages[conversationId] || [];
  for (const message of incoming) {
    const existing = list.find(m => m.message_id === message.message_id)
      // Our own message can arrive over Realtime before the send call returns.
      || (message.sender_id === state.user.id && list.find(m => m.status === "sending" && m.body === message.body
        && !m.blob && Math.abs(Date.parse(message.created_at) - Date.parse(m.created_at)) < 120000));
    // Our own photo, file or voice note is still being confirmed; deliver() adds it.
    if (!existing && message.sender_id === state.user.id && list.some(m => m.status === "sending" && m.blob && m.body === message.body)) continue;
    if (existing) Object.assign(existing, message, { status: "" });
    else list.push({ ...message });
  }
  list.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  state.messages[conversationId] = list;
}

async function fetchMessages(conversationId, cursor = null) {
  const userId = state.user?.id;
  const rows = await listConversationMessages(getSupabaseClient(), conversationId, cursor);
  if (state.user?.id !== userId) return [];
  merge(conversationId, rows);
  await loadAttachments(state.messages[conversationId]).catch(error => console.warn("Attachments not loaded", error));
  if (cursor || state.hasMore[conversationId] === undefined) state.hasMore[conversationId] = rows.length === 50;
  return rows;
}

async function markRead(conversationId) {
  if (document.visibilityState !== "visible" || state.openId !== conversationId) return;
  await markConversationRead(getSupabaseClient(), conversationId);
  await refreshConversations();
}

// Called on open, on reconnect and when the app comes back to the front.
export async function syncThread() {
  const id = state.openId;
  if (!id) return;
  try {
    const stick = nearBottom();
    await fetchMessages(id);
    if (state.openId !== id) return;
    renderMessages();
    if (stick) toBottom();
    await markRead(id);
  } catch (error) {
    if (state.openId === id) banner(errorText(error));
  }
}

async function load(conversationId) {
  const userId = state.user.id;
  try {
    await fetchMessages(conversationId);
    if (state.openId !== conversationId || state.user?.id !== userId) return;
    connected = true;
    renderMessages();
    toBottom();
    state.channel = subscribeToConversationMessages(getSupabaseClient(), conversationId,
      message => { void receive(message, conversationId); },
      status => {
        if (state.openId !== conversationId) return;
        if (status === "SUBSCRIBED") { banner(""); void syncThread(); }
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") banner("Reconnecting…");
      });
    await markRead(conversationId);
  } catch (error) {
    if (state.openId !== conversationId) return;
    connected = true;
    renderMessages();
    banner(errorText(error, "Couldn’t load messages."));
  }
}

async function receive(message, conversationId) {
  if (!message?.message_id || state.openId !== conversationId) return;
  const stick = nearBottom();
  merge(conversationId, [message]);
  renderMessages({ animateNew: true });
  if (message.sender_id !== state.user.id && document.visibilityState === "visible") {
    playSound();
    const words = heartWords(message.body);
    if (words) heartbeat(words);
  }
  if (/^(💌|💞)/u.test(message.body)) void reloadUs();
  if (stick) toBottom(true);
  loadAttachments(state.messages[conversationId]).then(changed => {
    if (!changed || state.openId !== conversationId) return;
    const follow = nearBottom();
    renderMessages();
    if (follow) toBottom();
  }).catch(error => console.warn("Attachment not loaded", error));
  try {
    if (message.sender_id !== state.user?.id) await markRead(conversationId);
    else await refreshConversations();
  } catch (error) { banner(errorText(error)); }
}

const signature = m => `${m.status || ""}|${m.body}|${m.attachment ? 1 : 0}|${specialBubble(m)?.key || ""}|${JSON.stringify(quoteFor(m))}`;

function bubble(m) {
  const mine = m.sender_id === state.user.id;
  const mark = !mine ? "" : m.status === "sending" ? `<span class="mark" aria-label="Sending">${icon("clock", 12)}</span>`
    : m.status === "failed" ? "" : `<span class="mark tick" role="img"><i></i><i></i></span>`;
  const special = m.attachment ? null : specialBubble(m);
  const node = html(`<div class="msg ${mine ? "mine" : "theirs"}" data-key="${esc(keyOf(m))}">
    <div class="bubble ${quoteFor(m) ? "has-quote " : ""}${m.attachment ? `has-${m.attachment.kind}` : special ? `has-${special.kind}` : ""}">${quoteMarkup(quoteFor(m))}${m.attachment ? attachmentMarkup(m.attachment) : special ? special.markup : `<span class="text">${esc(m.body)}</span>`}<span class="meta"><time>${esc(shortTime(m.created_at, false))}</time>${mark}</span></div>
    ${m.status === "failed" ? `<button class="retry" data-action="retry" data-id="${esc(keyOf(m))}">Not sent. Tap to try again</button>` : ""}
  </div>`);
  node.dataset.signature = signature(m);
  if (m.attachment) wireAttachment($(".bubble", node), m.attachment);
  return node;
}

function renderMessages({ animateNew = false } = {}) {
  const box = area();
  if (!box) return;
  const id = state.openId;
  if (!connected) {
    box.innerHTML = `<div class="ghosts" role="status" aria-label="Loading messages">${[60, 45, 72, 38, 55].map((w, i) => `<i class="${i % 2 ? "mine" : ""}" style="width:${w}%"></i>`).join("")}</div>`;
    return;
  }
  const loaded = state.messages[id] || [];
  const all = loaded.filter(m => m.status || isMessageVisible(id, m.created_at));
  const list = filter ? all.filter(m => m.body.toLowerCase().includes(filter)) : all;
  const output = [];
  if (state.hasMore[id] && !filter && all.length === loaded.length) output.push(box.querySelector(".older") || html(`<button class="older" data-action="older">Load older messages</button>`));
  let day = "";
  let previous = null;
  for (const m of list) {
    const label = dayLabel(m.created_at);
    if (label !== day) { day = label; previous = null; output.push(html(`<div class="day"><span>${esc(label)}</span></div>`)); }
    const key = keyOf(m);
    let node = nodes.get(key);
    if (!node || node.dataset.signature !== signature(m)) {
      const fresh = !node;
      const next = bubble(m);
      nodes.set(key, next);
      if (fresh && animateNew) requestAnimationFrame(() => animate($(".bubble", next),
        [{ opacity: 0, transform: "translateY(12px) scale(.92)" }, { opacity: 1, transform: "none" }], { easing: EASE_SPRING }));
      node = next;
    }
    node.classList.toggle("grouped", previous?.sender_id === m.sender_id);
    paintTick(node, m);
    previous = m;
    output.push(node);
  }
  if (!list.length) output.push(html(`<p class="messages-empty">${filter ? "No messages match your search." : "No messages yet. Say hello."}</p>`));
  box.replaceChildren(...output);
}

async function deliver(message, conversationId) {
  const userId = state.user.id;
  try {
    let saved;
    if (message.blob) {
      saved = await sendAttachment(userId, conversationId, message);
      // The file is sent either way; only the quote would be missing if this failed.
      if (message.reply_to) {
        const { error } = await getSupabaseClient().rpc("link_reply", { p_message_id: saved.message_id, p_reply_to: message.reply_to });
        if (error) console.warn("Reply link not saved", error);
      }
    } else if (message.reply_to) {
      const { data, error } = await getSupabaseClient().rpc("send_reply", { p_conversation_id: conversationId, p_body: message.body, p_reply_to: message.reply_to });
      if (error) throw error;
      if (!data?.[0]?.message_id) throw new Error("The message was not saved. Please try again.");
      saved = data[0];
    } else saved = await sendConversationMessage(getSupabaseClient(), conversationId, message.body);
    if (state.user?.id !== userId) return;
    const list = state.messages[conversationId];
    // Drop a second copy if Realtime already added the saved row.
    state.messages[conversationId] = list.filter(m => m === message || m.message_id !== saved.message_id);
    Object.assign(message, saved, { status: "" });
  } catch (error) {
    if (state.user?.id !== userId) return;
    if (message.status === "sending") { message.status = "failed"; toast(errorText(error, "Message not sent.")); }
  }
  if (state.openId === conversationId) {
    const stick = nearBottom();
    renderMessages();
    if (stick) toBottom();
  }
  await refreshConversations();
}

const LABELS = { image: () => "📷 Photo", voice: () => "🎤 Voice message", file: a => `📄 ${a.name}` };

// Shows the bubble at once, flying out of the composer, then delivers it.
function post(id, body, extra = {}) {
  const origin = $(".composer").getBoundingClientRect();
  const key = `local-${crypto.randomUUID?.() || Date.now()}`;
  const message = { key, message_id: key, sender_id: state.user.id, body, created_at: new Date().toISOString(), status: "sending", ...extra };
  (state.messages[id] ||= []).push(message);
  if (filter) { filter = ""; $(".thread-search").hidden = true; }
  renderMessages();
  toBottom();
  const node = nodes.get(key);
  if (node) flyFrom($(".bubble", node), origin);
  void deliver(message, id);
}

const sendMedia = id => (blob, attachment) => {
  if (state.openId !== id) return;
  post(id, LABELS[attachment.kind](attachment), { blob, attachment, reply_to: takeReply() });
};

function send() {
  const input = $(".composer textarea");
  const id = state.openId;
  const body = input.value.trim();
  if (!body) return void startRecording($(".composer"), sendMedia(id));
  input.value = "";
  state.drafts[id] = "";
  resize(input);
  post(id, body, { reply_to: takeReply() });
  animate($(".composer .i-send svg"), [{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(-150%)", opacity: 0, offset: .45 }, { transform: "translateY(150%)", opacity: 0, offset: .46 }, { transform: "none", opacity: 1 }], { duration: 420 });
  input.focus();
}

function resize(input) {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
  const button = $(".composer > .send");
  const empty = !input.value.trim();
  button.classList.toggle("mic", empty);
  button.setAttribute("aria-label", empty ? "Record a voice message" : "Send");
}

function wire() {
  wireHeart($(".heart-fab"), body => post(state.openId, body));
  const byKey = key => state.messages[state.openId]?.find(m => keyOf(m) === key);
  wireMessageMenu(area(), byKey, startReply);
  wireSwipeReply(area(), byKey);
  const form = $(".composer");
  const input = $("textarea", form);
  input.value = state.drafts[state.openId] || "";
  resize(input);
  input.addEventListener("input", () => { state.drafts[state.openId] = input.value; resize(input); warmSender(); });
  input.addEventListener("keydown", e => {
    // On touch keyboards Enter makes a new line; the button sends.
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(); }
  });
  form.addEventListener("submit", e => { e.preventDefault(); send(); });
  $(".send", form).addEventListener("pointerdown", e => e.preventDefault()); // keeps the keyboard open
  $(".thread-search input").addEventListener("input", e => { filter = e.target.value.trim().toLowerCase(); renderMessages(); });
  area().addEventListener("scroll", () => $(".jump").classList.toggle("show", !nearBottom()), { passive: true });
}

// Tapping a quote goes back to the message it came from, loading older ones if needed.
async function showOriginal(conversationId, messageId) {
  const find = () => state.messages[conversationId]?.find(m => m.message_id === messageId);
  try {
    for (let page = 0; !find() && state.hasMore[conversationId] && page < 8; page++) {
      const oldest = state.messages[conversationId][0];
      await fetchMessages(conversationId, { created_at: oldest.created_at, id: oldest.message_id });
      if (state.openId !== conversationId) return;
    }
  } catch (error) { return toast(errorText(error)); }
  if (filter) { filter = ""; $(".thread-search").hidden = true; }
  renderMessages();
  const message = find();
  const node = message && isMessageVisible(conversationId, message.created_at) && nodes.get(keyOf(message));
  if (!node) return toast("That message isn’t here any more.");
  node.scrollIntoView({ behavior: "smooth", block: "center" });
  animate($(".bubble", node), [{ transform: "scale(1)" }, { transform: "scale(1.06)", boxShadow: "0 0 0 4px var(--accent)" }, { transform: "scale(1)" }], { duration: 750, delay: 300 });
}

export async function threadAction(action, button, closeChat) {
  const id = state.openId;
  if (["space", "letter", "us-accept", "us-decline"].includes(action)) return usAction(action, button);
  const conversation = current();
  if (action === "jump") toBottom(true);
  if (action === "cancel-reply") cancelReply();
  if (action === "quote") await showOriginal(id, button.dataset.id);
  if (action === "attach") attachSheet(sendMedia(id));
  if (action === "search-thread") {
    const bar = $(".thread-search");
    bar.hidden = !bar.hidden;
    if (bar.hidden) { filter = ""; $("input", bar).value = ""; renderMessages(); toBottom(); }
    else { animate(bar, [{ opacity: 0, transform: "translateY(-10px)" }, { opacity: 1, transform: "none" }]); $("input", bar).focus(); }
  }
  if (action === "older") {
    const oldest = state.messages[id]?.[0];
    if (!oldest) return;
    button.disabled = true;
    button.textContent = "Loading…";
    const box = area();
    const height = box.scrollHeight;
    const top = box.scrollTop;
    try {
      await fetchMessages(id, { created_at: oldest.created_at, id: oldest.message_id });
      if (state.openId !== id) return;
      button.remove();
      renderMessages();
      box.scrollTop = top + box.scrollHeight - height;
    } catch (error) {
      button.disabled = false;
      button.textContent = "Load older messages";
      toast(errorText(error));
    }
  }
  if (action === "retry") {
    const message = state.messages[id]?.find(m => keyOf(m) === button.dataset.id);
    if (message?.status !== "failed") return;
    message.status = "sending";
    renderMessages();
    void deliver(message, id);
  }
  if (action === "emoji") {
    const s = sheet(`<div class="emoji-grid">${"😀 😂 🥹 😊 😍 😘 😎 🤔 😴 😭 😅 🙃 👍 👎 👏 🙏 💪 👀 ❤️ 💜 🔥 ✨ 🎉 🌷".split(" ").map(e => `<button>${e}</button>`).join("")}</div>`, { label: "Emoji" });
    $(".emoji-grid", s.node).addEventListener("click", async e => {
      const pick = e.target.closest("button")?.textContent;
      if (!pick) return;
      await s.close();
      const input = $(".composer textarea");
      if (!input) return;
      input.setRangeText(pick, input.selectionStart, input.selectionEnd, "end");
      input.dispatchEvent(new Event("input"));
      input.focus();
    });
  }
  if (action === "contact-info" && conversation) {
    sheet(`<div class="profile-peek">${avatar(conversation.display_name, "huge", conversation.other_user_id)}<h2>${esc(conversation.display_name)}</h2>${conversation.username ? `<p class="soft">@${esc(conversation.username)}</p>` : ""}</div><button class="btn ghost" data-close>Close</button>`, { label: conversation.display_name });
  }
  if (action === "chat-menu") {
    const newest = () => state.messages[id]?.at(-1)?.created_at || conversation?.last_message_at;
    const s = sheet(`<h2>Chat options</h2>
      <button class="menu" data-do="clear"><strong>Clear chat</strong><small>Hide these messages on this device</small></button>
      <button class="menu warn" data-do="delete"><strong>Delete conversation</strong><small>Remove it from your list on this device</small></button>
      <button class="btn ghost" data-close>Cancel</button>`, { label: "Chat options" });
    s.node.addEventListener("click", async e => {
      const choice = e.target.closest("[data-do]")?.dataset.do;
      if (!choice) return;
      await s.close();
      const clear = choice === "clear";
      const ok = await confirmSheet({
        title: clear ? "Clear this chat?" : "Delete this conversation?",
        body: `${clear ? "The messages will be hidden" : "The conversation will leave your list"} on this device. The other person keeps their copy.`,
        action: clear ? "Clear chat" : "Delete conversation"
      });
      if (!ok || state.openId !== id) return;
      if (clear) {
        const bubbles = $$(".msg", area());
        await Promise.all(bubbles.map((n, i) => animate(n, [{ opacity: 1 }, { opacity: 0, transform: "scale(.9)" }], { duration: 220, delay: Math.min(i, 8) * 12, fill: "forwards" })));
        clearChat(id, newest());
        state.messages[id] = [];
        state.hasMore[id] = false;
        renderMessages();
        renderChats();
      } else {
        hideConversation(id, newest());
        closeChat();
        toast("Conversation removed from this device.");
      }
    });
  }
}
