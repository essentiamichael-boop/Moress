// Replying to a particular message: the links, the bar above the typing box
// and the swipe-right gesture.
import { getSupabaseClient } from "../lib/supabase.js";
import { isMessageVisible } from "../prefs.js";
import { state } from "../state.js";
import { $, esc, icon } from "./dom.js";
import { animate, EASE_SPRING } from "./motion.js";

let chat = "";
let links = new Map();      // reply message id -> original message id
let originals = new Map();  // originals that aren't among the loaded messages
let channel = null;
let changed = () => {};
const pending = new Map();  // chat id -> the message being answered

const loaded = id => state.messages[chat]?.find(m => m.message_id === id);
const peer = () => state.conversations.find(c => c.conversation_id === chat)?.display_name.split(" ")[0] || "them";
const who = message => message.sender_id === state.user?.id ? "You" : peer();

async function load() {
  const id = chat;
  if (!id) return;
  try {
    const db = getSupabaseClient();
    const { data, error } = await db.from("message_replies").select("message_id, reply_to")
      .eq("conversation_id", id).order("created_at", { ascending: false }).limit(500);
    if (error) throw error;
    if (chat !== id) return;
    links = new Map((data || []).map(r => [r.message_id, r.reply_to]));
    await fetchMissing(id);
    if (chat === id) changed();
  } catch (error) { console.warn("Replies unavailable", error); }
}
async function fetchMissing(id) {
  const ids = [...new Set(links.values())].filter(m => !loaded(m) && !originals.has(m)).slice(0, 100);
  if (!ids.length) return;
  const { data, error } = await getSupabaseClient().from("messages").select("id, sender_id, body, created_at").in("id", ids);
  if (error) throw error;
  if (chat === id) (data || []).forEach(m => originals.set(m.id, { ...m, message_id: m.id }));
}

export function watchReplies(conversationId, onChange) {
  stopReplies();
  chat = conversationId;
  changed = onChange;
  channel = getSupabaseClient().channel(`replies:${conversationId}:${Date.now()}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_replies", filter: `conversation_id=eq.${conversationId}` }, () => void load())
    .subscribe();
  paintBar();
  void load();
}
export function stopReplies() {
  if (channel) void getSupabaseClient().removeChannel(channel).catch(() => {});
  channel = null;
  chat = "";
  links = new Map();
  originals = new Map();
  changed = () => {};
}

// What to show inside a reply's bubble, or null for an ordinary message.
export function quoteFor(message) {
  const id = message.reply_to || links.get(message.message_id);
  if (!id) return null;
  const original = loaded(id) || originals.get(id);
  const shown = original && isMessageVisible(chat, original.created_at);
  return { id, who: shown ? who(original) : "", text: shown ? original.body.slice(0, 140) : "Earlier message" };
}
export const quoteMarkup = quote => quote
  ? `<button type="button" class="quoted" data-action="quote" data-id="${esc(quote.id)}">${quote.who ? `<strong>${esc(quote.who)}</strong>` : ""}<span>${esc(quote.text)}</span></button>` : "";

function paintBar() {
  const bar = $(".reply-bar");
  if (!bar) return;
  const target = pending.get(chat);
  bar.hidden = !target;
  $(".thread").classList.toggle("replying", Boolean(target));
  bar.innerHTML = target ? `<span><strong>Replying to ${target.sender_id === state.user.id ? "yourself" : esc(peer())}</strong><small>${esc(target.body.slice(0, 140))}</small></span>
    <button type="button" class="icon-btn" data-action="cancel-reply" aria-label="Cancel reply">${icon("close", 18)}</button>` : "";
}
export function startReply(message) {
  if (!message || message.status) return;
  pending.set(chat, { message_id: message.message_id, sender_id: message.sender_id, body: message.body });
  paintBar();
  animate($(".reply-bar"), [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { easing: EASE_SPRING });
  $(".composer textarea")?.focus();
}
export function cancelReply() {
  pending.delete(chat);
  paintBar();
}
// Hands over the message being answered and closes the bar.
export function takeReply() {
  const id = pending.get(chat)?.message_id;
  if (id) cancelReply();
  return id;
}

// Drag a message to the right to answer it.
export function wireSwipeReply(box, find) {
  let node = null, start = null, dx = 0, swiping = false, swiped = false;
  const reset = () => {
    if (node) { node.classList.remove("swiping", "armed"); node.style.removeProperty("--dx"); }
    node = null; swiping = false; dx = 0;
  };
  box.addEventListener("pointerdown", event => {
    swiped = false;
    reset();
    if (event.pointerType === "mouse" || event.clientX < 36 || event.target.closest("input, .wave")) return;
    node = event.target.closest(".msg");
    start = [event.clientX, event.clientY];
  });
  box.addEventListener("pointermove", event => {
    if (!node) return;
    const x = event.clientX - start[0], y = Math.abs(event.clientY - start[1]);
    if (!swiping) {
      if (y > 12 || x < -12) return reset();
      if (x < 12 || x < y * 1.5) return;
      swiping = true;
      node.classList.add("swiping");
    }
    dx = Math.max(0, Math.min(x, 76));
    node.style.setProperty("--dx", `${dx}px`);
    const armed = dx > 52;
    if (armed && !node.classList.contains("armed")) navigator.vibrate?.(12);
    node.classList.toggle("armed", armed);
  });
  box.addEventListener("pointerup", () => {
    const message = swiping && dx > 52 && find(node.dataset.key);
    swiped = swiping;
    reset();
    if (message) startReply(message);
  });
  box.addEventListener("pointercancel", reset);
  // A swipe that began on a photo or button must not also press it.
  box.addEventListener("click", event => { if (swiped) { swiped = false; event.stopPropagation(); event.preventDefault(); } }, true);
}
