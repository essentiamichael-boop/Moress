// Who is online, what has been delivered or read, and keeping the sender awake.
import { state } from "../state.js";
import { getSupabaseClient } from "./supabase.js";

// ---------- online ----------
let online = new Set();
let beat, poll;

export function paintOnline() {
  document.querySelectorAll(".presence[data-user]").forEach(dot => {
    const on = online.has(dot.dataset.user);
    dot.classList.toggle("on", on);
    dot.setAttribute("aria-label", on ? "Online" : "Offline");
  });
}
export const isOnline = userId => online.has(userId);

async function call(name, args) {
  const { data, error } = await getSupabaseClient().rpc(name, args);
  if (error) throw error;
  return data;
}
const visible = () => document.visibilityState === "visible";
const announce = () => { if (state.user) void call("set_presence", { p_online: visible() }).catch(() => {}); };

export async function refreshOnline() {
  if (!state.user || !visible()) return;
  const ids = state.conversations.map(c => c.other_user_id);
  if (!ids.length) return;
  try {
    const rows = await call("get_online", { p_user_ids: ids });
    online = new Set((rows || []).map(r => r.user_id));
    paintOnline();
  } catch (error) { console.warn("Online status unavailable", error); }
}

function changed() {
  announce();
  if (visible()) void refreshOnline();
}
export function startPresence() {
  stopPresence();
  announce();
  void refreshOnline();
  beat = setInterval(() => { if (visible()) announce(); }, 15000);
  poll = setInterval(() => void refreshOnline(), 8000);
  document.addEventListener("visibilitychange", changed);
  addEventListener("pagehide", announce);
}
export function stopPresence() {
  clearInterval(beat);
  clearInterval(poll);
  document.removeEventListener("visibilitychange", changed);
  removeEventListener("pagehide", announce);
  online = new Set();
}
export const goOffline = () => call("set_presence", { p_online: false }).catch(() => {});

// Online or last seen for the person whose chat is open. Returns a stop function.
export function watchPeer(userId, apply) {
  let stopped = false;
  const load = async () => {
    if (!visible()) return;
    try {
      const rows = await call("get_presence", { p_user_id: userId });
      if (!stopped) apply(rows?.[0] || null);
    } catch (error) { console.warn("Last seen unavailable", error); }
  };
  void load();
  const timer = setInterval(() => void load(), 8000);
  const back = () => void load();
  document.addEventListener("visibilitychange", back);
  return () => {
    stopped = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", back);
  };
}

// ---------- delivered and read ----------
export function markDelivered() {
  if (state.user && state.conversations.some(c => c.unread_count)) void call("mark_delivered").catch(() => {});
}

// Follows the other person's receipt for the open chat. Returns a stop function.
export function watchReceipts(conversationId, userId, apply) {
  const supabase = getSupabaseClient();
  let stopped = false;
  const take = row => { if (!stopped && row && row.user_id && row.user_id !== userId) apply(row); };
  const load = async () => {
    const { data, error } = await supabase.from("message_receipts")
      .select("user_id, delivered_at, read_at").eq("conversation_id", conversationId);
    if (!error) (data || []).forEach(take);
  };
  const channel = supabase.channel(`receipts:${conversationId}:${Date.now()}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "message_receipts", filter: `conversation_id=eq.${conversationId}` },
      payload => take(payload.new))
    .subscribe(status => { if (status === "SUBSCRIBED") void load().catch(() => {}); });
  void load().catch(() => {});
  // A slow check in case a live update is missed.
  const timer = setInterval(() => { if (visible()) void load().catch(() => {}); }, 15000);
  return () => {
    stopped = true;
    clearInterval(timer);
    void supabase.removeChannel(channel).catch(() => {});
  };
}

// ---------- quick sending ----------
// The notification sender sleeps when idle. Waking it while someone types saves a second or two.
let warmed = 0;
export function warmSender() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  if (!url || Date.now() - warmed < 40000) return;
  warmed = Date.now();
  void fetch(`${url.replace(/\/$/, "")}/functions/v1/notify`, { mode: "no-cors" }).catch(() => {});
}
