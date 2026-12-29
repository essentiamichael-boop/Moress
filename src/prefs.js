// Choices kept on this device only. Nothing here is sent to Supabase.
const read = (key, fallback) => {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) || "{}") }; }
  catch { return { ...fallback }; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ }
};

export const prefs = read("moress:prefs", { mode: "system", accent: "violet", font: "system", size: 16 });
const darkQuery = matchMedia("(prefers-color-scheme: dark)");

export const isDark = () => prefs.mode === "dark" || (prefs.mode === "system" && darkQuery.matches);

export function applyPrefs() {
  const root = document.documentElement;
  root.dataset.theme = isDark() ? "dark" : "light";
  root.dataset.accent = prefs.accent;
  root.dataset.font = prefs.font;
  root.style.setProperty("--message-size", `${prefs.size / 16}rem`);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = isDark() ? "#170d29" : "#f6f2fc";
}
darkQuery.addEventListener("change", applyPrefs);

export function setPref(key, value) {
  prefs[key] = value;
  write("moress:prefs", prefs);
  applyPrefs();
}

// "Clear chat" and "Delete conversation" hide things on this device for the
// signed-in account. They store the time of the newest message at that moment.
let localKey = "";
let local = { cleared: {}, hidden: {} };
export function loadLocal(userId) {
  localKey = `moress:local:${userId}`;
  local = read(localKey, { cleared: {}, hidden: {} });
}
const after = (time, mark) => !mark || Date.parse(time) > Date.parse(mark);
export const isMessageVisible = (conversationId, createdAt) => after(createdAt, local.cleared[conversationId]);
export const isConversationVisible = c =>
  !local.hidden[c.conversation_id] || Boolean(c.last_message_at && after(c.last_message_at, local.hidden[c.conversation_id]));
export function clearChat(conversationId, newest) {
  local.cleared[conversationId] = newest || new Date().toISOString();
  write(localKey, local);
}
export function hideConversation(conversationId, newest) {
  clearChat(conversationId, newest);
  local.hidden[conversationId] = newest || new Date().toISOString();
  write(localKey, local);
}
export function unhideConversation(conversationId) {
  delete local.hidden[conversationId];
  write(localKey, local);
}
