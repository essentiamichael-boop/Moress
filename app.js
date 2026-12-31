// The app's entry point: sign-in state, navigation and keeping data fresh.
// All server calls go through the same Supabase functions as before.
import { getSupabaseClient } from "./src/lib/supabase.js";
import { registerServiceWorker } from "./src/lib/pwa.js";
import { isInstalled, isIOS, pushOn, pushProblem, pushSupported, subscribe, unsubscribe } from "./src/lib/push.js";
import { loadAvatars, resetMedia } from "./src/media/store.js";
import { setupBack, syncBack } from "./src/ui/back.js";
import { createDock, dockMarkup } from "./src/ui/dock.js";
import { markDelivered, startPresence, stopPresence } from "./src/lib/status.js";
import { playSound, syncAlert } from "./src/media/sounds.js";
import { dismissBanner, showBanner } from "./src/ui/banner.js";
import { applyPrefs, loadLocal, prefs, setPref } from "./src/prefs.js";
import { resetState, state } from "./src/state.js";
import { $, $$, html, icon, LOGO, toast } from "./src/ui/dom.js";
import { animate, EASE_SPRING, stagger } from "./src/ui/motion.js";
import { resetPasswordSheet, welcome } from "./src/screens/auth.js";
import { chatsView, refreshConversations, refreshTicks, renderChats, wireChatHold } from "./src/screens/chats.js";
import { closeChannel, emptyThread, leaveThread, openThread, syncThread, threadAction } from "./src/screens/thread.js";
import { peopleAction, peopleView, refreshPeople, wirePeople } from "./src/screens/people.js";
import { enablePush, flipTheme, renderAccount, renderPush, settingsView, signOut, wireSettings } from "./src/screens/settings.js";

const root = $("#app");
const TABS = [["chats", "Chats", "chat"], ["people", "People", "people"], ["settings", "Settings", "settings"]];
let dock = null;
const phone = () => matchMedia("(max-width: 799px)").matches;

// Comes back until notifications are on. "Not now" rests it for three days.
const PUSH_CARDS = {
  off: ["Don’t miss a message", "Turn on notifications", "Turn on"],
  retry: ["Notifications need another try", "This phone didn’t finish registering.", "Try again"],
  blocked: ["Notifications are blocked", "Allow them for Moress in your phone or browser settings, then come back."],
  install: ["Get messages when Moress is closed", "Tap Share, then Add to Home Screen, and open Moress from that icon."],
  unsupported: ["This browser can’t notify you", "Open Moress in Chrome on Android, or Safari on iPhone."]
};
function renderPushCard() {
  const card = $(".push-card");
  if (!card) return;
  const found = !prefs.pushOff && !(Date.now() < prefs.pushSnooze) && PUSH_CARDS[pushProblem()];
  card.hidden = !found;
  if (!found) return void (card.innerHTML = "");
  const [title, body, action] = found;
  card.innerHTML = `<span class="push-icon">${icon("bell")}</span><span class="row-copy"><strong>${title}</strong><small>${body}</small></span>
    <button class="btn ghost small" data-action="push-later">Not now</button>${action ? `<button class="btn primary small" data-action="push-on">${action}</button>` : ""}`;
}
// Someone may have just changed their phone's settings.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && state.user) { renderPushCard(); renderPush(); } });

// Messages for chats that aren't open drop in as a banner and update the list.
let inbox = null, inboxTicks = null;
function watchInbox() {
  const supabase = getSupabaseClient();
  inbox = supabase.channel("inbox")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, async ({ new: message }) => {
      if (!state.user || message.sender_id === state.user.id) return;
      // Announce it straight away; the list catches up just after.
      const known = state.conversations.find(c => c.conversation_id === message.conversation_id);
      const announce = from => {
        if (!from || message.conversation_id === state.openId || document.visibilityState !== "visible") return;
        showBanner({ userId: from.other_user_id, name: from.display_name, body: message.body }, () => { setTab("chats"); openChat(from.conversation_id); });
        playSound();
      };
      announce(known);
      await refreshConversations();
      markDelivered();
      if (!known) announce(state.conversations.find(c => c.conversation_id === message.conversation_id));
    })
    .subscribe();
  // Keeps the ticks on the chat list up to date.
  inboxTicks = supabase.channel("inbox-receipts")
    .on("postgres_changes", { event: "*", schema: "public", table: "message_receipts" }, () => void refreshTicks())
    .subscribe();
}
function stopInbox() {
  if (inboxTicks) void getSupabaseClient().removeChannel(inboxTicks).catch(() => {});
  inboxTicks = null;
  if (inbox) void getSupabaseClient().removeChannel(inbox).catch(() => {});
  inbox = null;
  dismissBanner();
}

// A tapped notification says which chat to open.
let wanted = new URLSearchParams(location.hash.slice(1)).get("chat") || "";
function openWanted() {
  if (!wanted || !state.user || !state.conversations.some(c => c.conversation_id === wanted)) return;
  const id = wanted;
  wanted = "";
  $$("dialog").forEach(d => { d.close(); d.remove(); });
  setTab("chats");
  openChat(id);
}
navigator.serviceWorker?.addEventListener("message", async event => {
  // A reply or "mark as read" was done from a notification.
  if (event.data?.type === "refresh") return void tick(true);
  if (event.data?.type !== "open-chat") return;
  wanted = event.data.id;
  await refreshConversations();
  openWanted();
});

function buildShell() {
  root.replaceChildren(html(`<div class="shell">
    <nav class="nav" aria-label="Main"><img class="nav-logo" src="${LOGO}" alt="" width="40" height="40">
      <div class="nav-items">${dockMarkup()}
      ${TABS.map(([id, label, glyph]) => `<button data-action="tab" data-tab="${id}" ${id === "chats" ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span><b class="badge" hidden></b></button>`).join("")}</div>
    </nav>
    <div class="views">${chatsView()}${peopleView()}${settingsView()}</div>
    <main class="thread" aria-label="Conversation">${emptyThread()}</main>
  </div>`));
  $("#chat-search").addEventListener("input", e => { state.search = e.target.value; renderChats(); });
  wirePeople();
  wireChatHold(id => { if (state.openId === id) closeChat(); });
  wireSettings();
  wireSwipeBack();
  renderChats();
  renderAccount();
  dock = createDock($(".nav-items"), TABS.length);
  stagger($$(".view-head, .search, .nav"), 50);
}

function setTab(tab) {
  state.tab = tab;
  const index = TABS.findIndex(([id]) => id === tab);
  dock.move(index);
  if (state.user) renderPushCard();
  $$(".nav [data-tab]").forEach(b => b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  $$(".view").forEach((view, i) => {
    view.style.setProperty("--offset", Math.sign(i - index));
    view.inert = i !== index;
  });
  if (tab === "people") void refreshPeople();
}

function openChat(id) {
  if (state.openId === id) return showThread();
  if (!openThread(id)) return;
  showThread();
  syncBack();
  if (!phone()) animate($(".thread"), [{ opacity: .3, transform: "translateX(14px)" }, { opacity: 1, transform: "none" }]);
}
function showThread() {
  $(".shell").classList.add("in-chat");
}
function hideThread() {
  const shell = $(".shell");
  if (!shell || !state.openId) return;
  shell.classList.remove("in-chat");
  const closing = state.openId;
  leaveThread();
  setTimeout(() => { if (!state.openId && closing) $(".thread").innerHTML = emptyThread(); }, phone() ? 380 : 0);
}
const closeChat = hideThread;

// What Back closes, topmost first.
setupBack(() => {
  const layers = [];
  const click = node => () => node.click();
  $$("dialog[open]:not(.leaving)").reverse().forEach(d => layers.push(() => d.dispatchEvent(new Event("cancel", { cancelable: true }))));
  const recording = $('[data-rec="cancel"]');
  if (recording) layers.push(click(recording));
  const reply = $('.reply-bar:not([hidden]) [data-action="cancel-reply"]');
  if (reply) layers.push(click(reply));
  const search = $('.thread-search:not([hidden]) [data-action="search-thread"]');
  if (search) layers.push(click(search));
  if (state.user) {
    if (state.openId) layers.push(hideThread);
    if (state.tab !== "chats") layers.push(() => setTab("chats"));
  } else {
    const previous = $(".gate.auth [data-back], .gate.auth [data-signin]");
    if (previous) layers.push(click(previous));
  }
  return layers;
});

// Drag from the left edge to go back, following the finger.
function wireSwipeBack() {
  const thread = $(".thread");
  let startX = 0, startY = 0, dx = 0, active = false;
  thread.addEventListener("pointerdown", e => {
    active = phone() && e.pointerType === "touch" && e.clientX < 36;
    startX = e.clientX; startY = e.clientY; dx = 0;
  });
  thread.addEventListener("pointermove", e => {
    if (!active) return;
    dx = Math.max(0, e.clientX - startX);
    if (dx < 12 && Math.abs(e.clientY - startY) > 12) { active = false; return; }
    thread.style.transition = "none";
    thread.style.transform = `translateX(${dx}px)`;
  });
  const end = () => {
    if (!active) return;
    active = false;
    thread.style.transition = "";
    thread.style.transform = "";
    if (dx > 90) closeChat();
  };
  thread.addEventListener("pointerup", end);
  thread.addEventListener("pointercancel", end);
}

document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button || !state.user) return;
  const { action } = button.dataset;
  if (action === "tab") setTab(button.dataset.tab);
  else if (action === "new-chat") setTab("people");
  else if (action === "open-chat") openChat(button.dataset.id);
  else if (action === "close-chat") closeChat();
  else if (action === "retry-list") void refreshConversations();
  else if (action === "push-on") void enablePush().then(renderPushCard);
  else if (action === "push-later") { setPref("pushSnooze", Date.now() + 3 * 86400000); renderPushCard(); }
  else if (action === "flip-theme") flipTheme(button);
  else if (action === "sign-out") void signOut();
  else if (["respond", "send-request", "remove-phone", "message-person"].includes(action)) void peopleAction(action, button, id => { setTab("chats"); openChat(id); });
  else void threadAction(action, button, closeChat);
});

async function enter(user) {
  closeChannel();
  stopInbox();
  stopPresence();
  resetMedia();
  resetState();
  state.user = user;
  loadLocal(user.id);
  if (location.hash.startsWith("#chat=")) history.replaceState(history.state, "", location.pathname + location.search);
  buildShell();
  const supabase = getSupabaseClient();
  try {
    const [profile, settings] = await Promise.all([
      supabase.from("profiles").select("display_name, username, avatar_path").eq("id", user.id).single(),
      supabase.from("user_settings").select("online_status_visibility, read_receipts_enabled").eq("user_id", user.id).single()
    ]);
    if (state.user?.id !== user.id) return;
    state.profile = profile.data;
    state.settings = settings.data;
    renderAccount();
    if (profile.error || settings.error) toast("Couldn’t load your profile.");
  } catch {
    toast("Couldn’t load your profile.");
  }
  await Promise.all([refreshConversations(), refreshPeople()]);
  if (state.user?.id !== user.id) return;
  void loadAvatars([user.id]);
  renderPushCard();
  openWanted();
  watchInbox();
  markDelivered();
  startPresence();
  void syncAlert();
  if (pushOn()) subscribe().catch(error => { console.warn("Notifications not refreshed", error); renderPushCard(); });
}

function leave() {
  closeChannel();
  stopInbox();
  stopPresence();
  resetMedia();
  // An expired session must not keep receiving notifications here.
  void unsubscribe({ tellServer: false }).catch(() => {});
  resetState();
  $$("dialog").forEach(d => d.remove());
  document.title = "Moress";
  welcome(root);
}

// Only react when the person actually changes. Supabase also reports
// "signed in" whenever the tab regains focus, which must not reset the screen.
let shownUser; // undefined until the saved session has been checked
function show(session) {
  const id = session?.user?.id || null;
  if (id === shownUser) {
    if (session) state.user = session.user;
    return;
  }
  shownUser = id;
  if (session) void enter(session.user);
  else leave();
}

async function start() {
  applyPrefs();
  registerServiceWorker();
  try {
    const supabase = getSupabaseClient();
    let recovering = new URLSearchParams(location.hash.slice(1)).get("type") === "recovery";
    supabase.auth.onAuthStateChange((event, session) => {
      // Deferred so no Supabase call runs inside its own auth callback.
      setTimeout(() => {
        if (event === "PASSWORD_RECOVERY") { recovering = false; show(session); resetPasswordSheet(); }
        else if (["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) show(session);
      }, 0);
    });
    // The session is saved on the device, so people stay signed in between visits.
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    show(data.session);
    setTimeout(() => { if (recovering && data.session) resetPasswordSheet(); }, 50);
  } catch (error) {
    console.error(error);
    welcome(root);
    toast("Couldn’t reach the server. Check your connection and reload.");
  }
}

// Keep the list, requests and open chat up to date while the app is on screen.
let ticking = false;
async function tick(full = false) {
  if (!state.user || ticking || document.visibilityState !== "visible") return;
  ticking = true;
  try {
    await Promise.all([refreshConversations(), refreshPeople()]);
    markDelivered();
    if (full) await syncThread();
  } finally { ticking = false; }
}
setInterval(() => void tick(), 20000);
document.addEventListener("visibilitychange", () => void tick(true));
addEventListener("online", () => void tick(true));

void start();
