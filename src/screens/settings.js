import { getSupabaseClient } from "../lib/supabase.js";
import { isInstalled, isIOS, pushOn, pushSupported, sendTest, subscribe, unsubscribe } from "../lib/push.js";
import { photoSheet } from "../media/photo.js";
import { loadAvatars } from "../media/store.js";
import { chosenSound, playSound, saveSound, SOUNDS, syncAlert } from "../media/sounds.js";
import { canInstall, install, onInstallChange } from "../lib/pwa.js";
import { goOffline } from "../lib/status.js";
import { isDark, prefs, setPref } from "../prefs.js";
import { errorText, state } from "../state.js";
import { $, $$, avatar, confirmSheet, esc, icon, toast } from "../ui/dom.js";
import { reveal } from "../ui/motion.js";

const segmented = (name, options, value) => `<div class="segmented" role="group" data-name="${name}" style="--count:${options.length}; --index:${Math.max(0, options.findIndex(o => o[0] === value))}">
  <i aria-hidden="true"></i>${options.map(([v, label]) => `<button type="button" data-value="${v}" aria-pressed="${v === value}">${label}</button>`).join("")}</div>`;

function selectSegment(group, value) {
  const buttons = $$("button", group);
  group.style.setProperty("--index", Math.max(0, buttons.findIndex(b => b.dataset.value === value)));
  buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.value === value)));
}

export const settingsView = () => `<section class="view" data-view="settings" aria-label="Settings" inert>
  <header class="view-head"><h1>Settings</h1><button class="icon-btn" data-action="flip-theme" aria-label="Switch light or dark">${icon(isDark() ? "sun" : "moon")}</button></header>
  <div class="scroll">
    <form class="card" id="profile-form"><div class="me"></div>
      <label class="field"><span>Name</span><input name="display_name" maxlength="80" autocomplete="name" required></label>
      <label class="field"><span>Username</span><input name="username" maxlength="30" autocapitalize="none" autocomplete="off" placeholder="optional"></label>
      <button class="btn primary small">Save profile</button>
    </form>
    <div class="card" id="notifications"><h2>Notifications</h2>
      <label class="switch"><span>Message notifications</span><input type="checkbox" role="switch" id="push"><i></i></label>
      <label class="switch"><span>Show message text</span><input type="checkbox" role="switch" id="preview"><i></i></label>
      <p class="hint" id="push-note"></p>
      <button type="button" class="btn ghost" id="test-push" hidden>Send test notification</button>
      <p class="label">Sound</p>
      <div class="sounds" role="group" aria-label="Notification sound">${Object.entries(SOUNDS).map(([key, s]) => `<button type="button" data-sound="${key}" aria-pressed="${chosenSound() === key}">${s.label}</button>`).join("")}</div>
      <p class="hint" id="sound-note"></p>
      <button type="button" class="btn ghost" id="save-sound" hidden></button>
      <button type="button" class="btn ghost" id="install" hidden>Install Moress on this device</button>
    </div>
    <div class="card"><h2>Appearance</h2>
      ${segmented("mode", [["system", "Auto"], ["light", "Light"], ["dark", "Dark"]], prefs.mode)}
      <p class="label">Colour</p><div class="colours">${["violet", "plum", "indigo", "ocean", "ember"].map(a => `<button type="button" data-accent="${a}" aria-label="${a}" aria-pressed="${prefs.accent === a}">${icon("tick", 18)}</button>`).join("")}</div>
      <p class="label">Font</p>${segmented("font", [["system", "System"], ["serif", "Serif"], ["rounded", "Rounded"]], prefs.font)}
      <label class="label" for="text-size">Message text size</label><input id="text-size" type="range" min="14" max="22" step="1" value="${prefs.size}">
      <div class="sample msg mine"><div class="bubble"><span class="text">This is how your messages look.</span></div></div>
    </div>
    <div class="card"><h2>Privacy</h2>
      <p class="label">Who can see when you’re online and last seen</p>${segmented("online_status_visibility", [["everyone", "Everyone"], ["my_contacts", "My contacts"], ["nobody", "Nobody"]], "my_contacts")}
      <label class="switch"><span>Read receipts</span><input type="checkbox" role="switch" id="receipts"><i></i></label>
      <p class="hint">Saved to your account.</p>
    </div>
    <button class="btn ghost warn-text" data-action="sign-out">Sign out</button>
  </div>
</section>`;

export function renderPush() {
  const box = $("#push");
  if (!box) return;
  const needsInstall = isIOS() && !isInstalled();
  box.checked = pushOn();
  box.disabled = !pushSupported() || needsInstall;
  $("#preview").checked = prefs.preview !== false;
  $("#test-push").hidden = !pushOn();
  $("#push-note").textContent = needsInstall ? "On iPhone, first tap Share, then Add to Home Screen, and open Moress from that icon."
    : !pushSupported() ? "This browser doesn’t support notifications."
    : Notification.permission === "denied" ? "Notifications are blocked. Allow them for this site in your browser or phone settings."
    : "Alerts you about new messages, even when Moress is closed.";
}

// Must start from a tap, because the browser asks for permission here.
export async function enablePush() {
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return toast("Notifications weren’t allowed.");
    setPref("push", true);
    setPref("pushOff", false);
    await subscribe();
    toast("Notifications are on.");
  } catch (error) {
    setPref("push", false);
    toast(errorText(error, "Couldn’t turn on notifications."));
  } finally { renderPush(); }
}

export function renderAccount() {
  const form = $("#profile-form");
  if (!form) return;
  const name = state.profile?.display_name || "";
  $(".me", form).innerHTML = `<button type="button" class="photo-edit" data-photo-edit aria-label="Change profile photo">${avatar(name || "M", "large", state.user.id)}<b>${icon("camera", 15)}</b></button><span><strong>${esc(name || "Your profile")}</strong><small>${esc(state.user.email)}</small></span>`;
  if (state.profile) {
    form.display_name.value = name;
    form.username.value = state.profile.username || "";
  }
  form.querySelector('button.btn').disabled = !state.profile;
  form.querySelector("[data-photo-edit]").disabled = !state.profile;
  void loadAvatars([state.user.id]);
  renderPush();
  const privacy = $('[data-name="online_status_visibility"]');
  selectSegment(privacy, state.settings?.online_status_visibility || "my_contacts");
  $("#receipts").checked = state.settings?.read_receipts_enabled ?? true;
  $$("button", privacy).forEach(b => { b.disabled = !state.settings; });
  $("#receipts").disabled = !state.settings;
}

// Saves one privacy column on the signed-in person's own settings row.
async function saveSetting(column, value) {
  const previous = state.settings[column];
  state.settings[column] = value;
  const { error } = await getSupabaseClient().from("user_settings").update({ [column]: value }).eq("user_id", state.user.id);
  if (error) { state.settings[column] = previous; renderAccount(); toast(errorText(error, "Couldn’t save that setting.")); }
}

export function wireSettings() {
  const view = $('[data-view="settings"]');
  view.addEventListener("click", event => {
    const option = event.target.closest(".segmented button");
    if (option) {
      const group = option.parentElement;
      const { name } = group.dataset;
      const value = option.dataset.value;
      selectSegment(group, value);
      if (name === "mode") reveal(option, () => { setPref("mode", value); $('[data-action="flip-theme"]').innerHTML = icon(isDark() ? "sun" : "moon"); });
      else if (name === "font") setPref("font", value);
      else void saveSetting(name, value);
    }
    const colour = event.target.closest("[data-accent]");
    if (colour) {
      setPref("accent", colour.dataset.accent);
      $$("[data-accent]", view).forEach(b => b.setAttribute("aria-pressed", String(b === colour)));
    }
  });
  view.addEventListener("click", event => {
    if (event.target.closest("[data-photo-edit]")) photoSheet();
    const sound = event.target.closest("[data-sound]")?.dataset.sound;
    if (sound) {
      setPref("sound", sound);
      $$("[data-sound]", view).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.sound === sound)));
      playSound(sound);
      paintSound();
      void syncAlert();
    }
  });
  const paintSound = () => {
    const name = chosenSound();
    const android = /android/i.test(navigator.userAgent);
    const own = name !== "phone" && name !== "none";
    $("#sound-note").textContent = name === "phone" ? "The same sound plays whether Moress is open or closed."
      : name === "none" ? "Silent while Moress is open. Your phone still decides the sound when it’s closed."
      : android ? "To hear this when Moress is closed too: save it, then in your phone’s settings open Apps, Moress, Notifications, and choose it as the sound."
      : "Plays while Moress is open. When it’s closed, your phone only allows its own sound. Choose Phone sound to match.";
    $("#save-sound").hidden = !(own && android);
    $("#save-sound").textContent = `Save the ${SOUNDS[name].label} sound`;
  };
  paintSound();
  $("#save-sound").addEventListener("click", () => void saveSound(chosenSound()));
  const button = $("#install");
  const showInstall = () => { button.hidden = !canInstall(); };
  onInstallChange(showInstall);
  button.addEventListener("click", () => void install());
  $("#push").addEventListener("change", async e => {
    if (e.target.checked) return enablePush();
    setPref("push", false);
    setPref("pushOff", true);
    await unsubscribe().catch(() => toast("Couldn’t turn notifications off. Try again."));
    renderPush();
  });
  $("#test-push").addEventListener("click", async event => {
    const test = event.currentTarget;
    test.disabled = true;
    try {
      await sendTest();
      toast("Close Moress now. The test arrives in 10 seconds.");
    } catch (error) { toast(errorText(error, "The test couldn’t be sent.")); }
    setTimeout(() => { test.disabled = false; }, 15000);
  });
  $("#preview").addEventListener("change", e => {
    setPref("preview", e.target.checked);
    if (pushOn()) subscribe().catch(error => toast(errorText(error)));
  });
  $("#text-size").addEventListener("input", e => setPref("size", Number(e.target.value)));
  $("#receipts").addEventListener("change", e => void saveSetting("read_receipts_enabled", e.target.checked));
  $("#profile-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.target;
    const display_name = form.display_name.value.trim();
    const username = form.username.value.trim().toLowerCase() || null;
    if (!display_name) return toast("Enter your name.");
    if (username && !/^[a-z0-9_]{3,30}$/.test(username)) return toast("Usernames use 3 to 30 letters, numbers or underscores.");
    const { error } = await getSupabaseClient().from("profiles").update({ display_name, username }).eq("id", state.user.id);
    if (error) return toast(error.code === "23505" ? "That username is taken." : errorText(error));
    state.profile = { ...state.profile, display_name, username };
    renderAccount();
    toast("Profile saved.");
  });
}

export function flipTheme(button) {
  reveal(button, () => {
    setPref("mode", isDark() ? "light" : "dark");
    button.innerHTML = icon(isDark() ? "sun" : "moon");
    selectSegment($('[data-name="mode"]'), prefs.mode);
  });
}

export async function signOut() {
  const ok = await confirmSheet({ title: "Sign out?", body: "You’ll need your email and password to get back in.", action: "Sign out" });
  if (!ok) return;
  // Stop this device receiving this account's notifications.
  await goOffline();
  await unsubscribe().catch(error => console.warn("Unsubscribe failed", error));
  const { error } = await getSupabaseClient().auth.signOut();
  if (error) toast(errorText(error, "Couldn’t sign out."));
}
