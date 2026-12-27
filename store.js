/* ============================================================
   The mock "service layer".
   Screens never touch localStorage or demo data directly; they
   call the functions here. When the backend arrives, replace the
   inside of these functions with real requests.
   ============================================================ */
import { demoConversations, demoUser } from './data.js';

const PREFS_KEY = 'moress.prefs';
const DATA_KEY = 'moress.data.v1';

const defaultPrefs = {
  mode: document.documentElement.dataset.mode,
  theme: 'violet',
  font: 'system',
  textSize: 16,
  onlineStatus: 'everyone',
  lastSeen: 'contacts',
  readReceipts: true,
};

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window: keep in memory */ }
}

export const prefs = { ...defaultPrefs, ...read(PREFS_KEY, {}) };

let data = read(DATA_KEY, null) ?? { signedIn: false, user: { ...demoUser }, conversations: demoConversations() };
// A message still "sending" when the page closed is shown as delivered next time.
data.conversations.forEach(c => c.messages.forEach(m => { if (m.status === 'sending') m.status = 'delivered'; }));

const listeners = new Set();
export const onChange = fn => (listeners.add(fn), () => listeners.delete(fn));
function save() { write(DATA_KEY, data); listeners.forEach(fn => fn()); }

export function applyPrefs() {
  const root = document.documentElement;
  Object.assign(root.dataset, { mode: prefs.mode, theme: prefs.theme, font: prefs.font });
  root.style.setProperty('--msg-size', prefs.textSize + 'px');
  document.querySelector('meta[name="theme-color"]').content = prefs.mode === 'dark' ? '#120A21' : '#F4F0FB';
}
export function setPref(key, value) {
  prefs[key] = value;
  write(PREFS_KEY, prefs);
  applyPrefs();
  listeners.forEach(fn => fn());
}

/* What the screen should show: with read receipts off, "read" is never revealed. */
export const visibleStatus = status => (status === 'read' && !prefs.readReceipts ? 'delivered' : status);

export const session = {
  get signedIn() { return data.signedIn; },
  get user() { return data.user; },
  signIn(details = {}) { data.signedIn = true; Object.assign(data.user, details); save(); },
  signOut() { data.signedIn = false; save(); },
  rename(name) { data.user.name = name; save(); },
};

const lastAt = c => c.messages.at(-1)?.at ?? 0;
export const listConversations = () => [...data.conversations].sort((a, b) => lastAt(b) - lastAt(a));
export const getConversation = id => data.conversations.find(c => c.id === id);

export function markOpened(id) {
  const c = getConversation(id);
  if (c?.unread) { c.unread = 0; save(); }
}

/* Mock delivery: sending → delivered → read. Nothing leaves this device. */
export function sendMessage(id, content) {
  const c = getConversation(id);
  const message = { id: 'm' + Date.now() + Math.random().toString(36).slice(2, 6), from: 'me', at: Date.now(), status: 'sending', ...content };
  c.messages.push(message);
  save();
  const advance = (status, delay) => setTimeout(() => {
    if (!c.messages.includes(message)) return;   // cleared or deleted meanwhile
    message.status = status;
    save();
  }, delay);
  advance('delivered', 900);
  advance('read', 2600);
  return message;
}

export function clearChat(id) {
  const c = getConversation(id);
  c.messages = [];
  c.unread = 0;
  save();
}
export function deleteConversation(id) {
  data.conversations = data.conversations.filter(c => c.id !== id);
  save();
}
export function restoreDemo() {
  data.conversations = demoConversations();
  save();
}
