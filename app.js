// The app's entry point: sign-in state, navigation and keeping data fresh.
// All server calls go through the same Supabase functions as before.
import { getSupabaseClient } from "./src/lib/supabase.js";
import { registerServiceWorker } from "./src/lib/pwa.js";
import { applyPrefs, loadLocal } from "./src/prefs.js";
import { resetState, state } from "./src/state.js";
import { $, $$, html, icon, LOGO, toast } from "./src/ui/dom.js";
import { animate, EASE_SPRING, stagger } from "./src/ui/motion.js";
import { resetPasswordSheet, welcome } from "./src/screens/auth.js";
import { chatsView, refreshConversations, renderChats } from "./src/screens/chats.js";
import { closeChannel, emptyThread, leaveThread, openThread, syncThread, threadAction } from "./src/screens/thread.js";
import { peopleAction, peopleView, refreshPeople, wirePeople } from "./src/screens/people.js";
import { flipTheme, renderAccount, settingsView, signOut, wireSettings } from "./src/screens/settings.js";

const root = $("#app");
const TABS = [["chats", "Chats", "chat"], ["people", "People", "people"], ["settings", "Settings", "settings"]];
const phone = () => matchMedia("(max-width: 799px)").matches;

function buildShell() {
  root.replaceChildren(html(`<div class="shell">
    <nav class="nav" aria-label="Main"><img class="nav-logo" src="${LOGO}" alt="" width="40" height="40">
      <div class="nav-items" style="--index:0"><i class="nav-glide" aria-hidden="true"></i>
      ${TABS.map(([id, label, glyph]) => `<button data-action="tab" data-tab="${id}" ${id === "chats" ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span><b class="badge" hidden></b></button>`).join("")}</div>
    </nav>
    <div class="views">${chatsView()}${peopleView()}${settingsView()}</div>
    <main class="thread" aria-label="Conversation">${emptyThread()}</main>
  </div>`));
  $("#chat-search").addEventListener("input", e => { state.search = e.target.value; renderChats(); });
  wirePeople();
  wireSettings();
  wireSwipeBack();
  renderChats();
  renderAccount();
  stagger($$(".view-head, .search, .nav"), 50);
}

function setTab(tab) {
  state.tab = tab;
  const index = TABS.findIndex(([id]) => id === tab);
  $(".nav-items").style.setProperty("--index", index);
  animate($(".nav-glide"), [{ scale: "1 1" }, { scale: "1.22 .86", offset: .4 }, { scale: "1 1" }], { duration: 380 });
  $$(".nav [data-tab]").forEach(b => b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  $$(".view").forEach((view, i) => {
    view.style.setProperty("--offset", Math.sign(i - index));
    view.inert = i !== index;
  });
  if (tab === "people") void refreshPeople();
}

// The phone's back button closes the open chat instead of leaving the app.
function openChat(id) {
  const alreadyOpen = Boolean(state.openId);
  if (state.openId === id) return showThread();
  if (!openThread(id)) return;
  if (!alreadyOpen) history.pushState({ moress: "chat" }, "");
  showThread();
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
function closeChat() {
  if (history.state?.moress === "chat") history.back();
  else hideThread();
}
addEventListener("popstate", () => {
  $$("dialog").forEach(d => { d.close(); d.remove(); });
  hideThread();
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
  else if (action === "flip-theme") flipTheme(button);
  else if (action === "sign-out") void signOut();
  else if (["respond", "send-request", "remove-phone", "message-person"].includes(action)) void peopleAction(action, button, id => { setTab("chats"); openChat(id); });
  else void threadAction(action, button, closeChat);
});

async function enter(user) {
  closeChannel();
  resetState();
  state.user = user;
  loadLocal(user.id);
  if (history.state?.moress) history.replaceState(null, "");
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
}

function leave() {
  closeChannel();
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
    if (full) await syncThread();
  } finally { ticking = false; }
}
setInterval(() => void tick(), 20000);
document.addEventListener("visibilitychange", () => void tick(true));
addEventListener("online", () => void tick(true));

void start();
