import { getSupabaseClient } from "../lib/supabase.js";
import { $, $$, esc, html, icon, LOGO, sheet, toast } from "../ui/dom.js";
import { animate, EASE_SPRING, stagger } from "../ui/motion.js";

const redirectUrl = () => {
  const url = new URL(window.location.href);
  url.hash = "";
  return url.toString();
};

const slides = [
  { title: "Talk one to one", copy: "Just you and the person you’re writing to.", art: `<span class="demo in">Are you free this evening?</span><span class="demo out">Yes, give me an hour</span><span class="demo in">Perfect 💜</span>` },
  { title: "Find your people", copy: "Look someone up by their exact phone number. You chat only after they accept.", art: `<span class="orbit"><i class="tone-1">AO</i><i class="tone-3">KM</i><i class="tone-4">TJ</i><i class="tone-2">EN</i></span><img src="${LOGO}" alt="">` },
  { title: "Make it yours", copy: "Pick a colour, a light or dark look and a text size that suits you.", art: `<span class="swatches"><i></i><i></i><i></i><i></i><i></i></span><span class="demo out">This one’s nice</span>` }
];

// ---------- waiting for the verification email ----------
const LINK_MS = 5 * 60 * 1000;
const RESEND_WAIT_MS = 60 * 1000; // the server allows one email a minute per address
const PENDING = "moress:verify";
const pending = () => { try { return JSON.parse(localStorage.getItem(PENDING)); } catch { return null; } };
const remember = value => {
  try { value ? localStorage.setItem(PENDING, JSON.stringify(value)) : localStorage.removeItem(PENDING); }
  catch { /* storage blocked */ }
};

function verify(root, email, sentAt) {
  remember({ email, sentAt });
  const screen = html(`<main class="gate auth"><div class="done">
    <img src="${LOGO}" alt="" width="96" height="96"><h1>Check your email</h1>
    <p class="soft">We sent a confirmation link to <strong>${esc(email)}</strong>. Open it, then sign in. Look in spam too.</p>
    <div class="countdown" role="timer"><b></b><span></span></div>
    <p class="form-error" role="alert" hidden></p>
    <button type="button" class="btn ghost" data-resend><span>Resend email</span></button>
    <button type="button" class="btn primary" data-signin>Go to sign in</button>
    <button type="button" class="link" data-change>Use a different email</button></div></main>`);
  root.replaceChildren(screen);
  const resend = $("[data-resend]", screen);
  const label = $("span", resend);
  let timer;
  const paint = () => {
    if (!screen.isConnected) return clearInterval(timer);
    const left = Math.max(0, sentAt + LINK_MS - Date.now());
    const wait = Math.max(0, sentAt + RESEND_WAIT_MS - Date.now());
    const seconds = Math.ceil(left / 1000);
    $(".countdown", screen).classList.toggle("expired", !left);
    $(".countdown b", screen).textContent = left ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "Expired";
    $(".countdown span", screen).textContent = left ? "until the link expires" : "Resend to get a new link";
    if (!resend.classList.contains("busy")) {
      resend.disabled = wait > 0;
      label.textContent = wait ? `Resend email in ${Math.ceil(wait / 1000)}s` : "Resend email";
    }
  };
  paint();
  timer = setInterval(paint, 500);
  resend.addEventListener("click", () => void busy(resend, async () => {
    try {
      const { error } = await getSupabaseClient().auth.resend({ type: "signup", email, options: { emailRedirectTo: redirectUrl() } });
      if (error) throw error;
      sentAt = Date.now();
      remember({ email, sentAt });
      $(".form-error", screen).hidden = true;
      toast("A new email is on its way.");
    } catch (error) {
      formError(screen, /rate limit|security purposes/i.test(error?.message) ? "Too many emails just now. Wait a while, then try again." : error?.message || "Couldn’t resend. Check your connection.");
    }
  }).then(paint));
  $("[data-signin]", screen).addEventListener("click", () => form(root, "signin", email));
  $("[data-change]", screen).addEventListener("click", () => { remember(null); form(root, "register"); });
  stagger($(".done", screen).children, 60);
}

export function welcome(root) {
  // A used or expired email link comes back with the reason in the address.
  const problem = new URLSearchParams(location.hash.slice(1)).get("error_code");
  const waiting = pending();
  if (problem) {
    history.replaceState(null, "", location.pathname + location.search);
    if (waiting?.email) return verify(root, waiting.email, 0);
    form(root, "signin");
    return toast("That email link has expired. Sign in to get a new one.");
  }
  if (waiting?.email && Date.now() - waiting.sentAt < LINK_MS) return verify(root, waiting.email, waiting.sentAt);
  intro(root);
}

function intro(root) {
  const screen = html(`<main class="gate welcome">
    <header class="brand"><img src="${LOGO}" alt="" width="36" height="36"><span>Moress</span></header>
    <div class="slides" tabindex="0" aria-label="About Moress">${slides.map(s => `<section class="slide"><div class="art" aria-hidden="true">${s.art}</div><h1>${s.title}</h1><p>${s.copy}</p></section>`).join("")}</div>
    <div class="dots" aria-hidden="true">${slides.map(() => "<i></i>").join("")}<b></b></div>
    <div class="gate-actions">
      <button class="btn primary" data-go="register">Create account</button>
      <button class="btn ghost" data-go="signin">I already have an account</button>
    </div>
  </main>`);
  root.replaceChildren(screen);
  const track = $(".slides", screen);
  const pill = $(".dots b", screen);
  track.addEventListener("scroll", () => {
    pill.style.transform = `translateX(${(track.scrollLeft / track.clientWidth) * 16}px)`;
  }, { passive: true });
  // Move on by itself until the person touches the slides.
  let auto = setInterval(() => {
    if (!screen.isConnected) return clearInterval(auto);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const next = (Math.round(track.scrollLeft / track.clientWidth) + 1) % slides.length;
    track.scrollTo({ left: next * track.clientWidth, behavior: "smooth" });
  }, 4200);
  ["pointerdown", "wheel", "keydown"].forEach(type => track.addEventListener(type, () => clearInterval(auto), { passive: true }));
  screen.addEventListener("click", e => {
    const mode = e.target.closest("[data-go]")?.dataset.go;
    if (mode) form(root, mode);
  });
  stagger(screen.children, 60);
}

export function passwordField(label, { id, autocomplete, create }) {
  return `<label class="field" for="${id}"><span>${label}</span>
    <span class="input-wrap"><input id="${id}" name="password" type="password" autocomplete="${autocomplete}" ${create ? 'minlength="12"' : ""} required>
    <button type="button" class="reveal" data-reveal aria-label="Show password" aria-pressed="false">${icon("eye", 20)}</button></span></label>
    ${create ? `<ul class="rules" aria-label="Password needs">
      <li data-rule=".{12,}">12 or more characters</li><li data-rule="(?=.*[a-z])(?=.*[A-Z])">Upper and lower case</li>
      <li data-rule="\\d">A number</li><li data-rule="[^A-Za-z0-9]">A symbol</li></ul>` : ""}`;
}

export function wirePassword(scope) {
  $$("[data-reveal]", scope).forEach(button => {
    button.addEventListener("click", () => {
      const input = button.previousElementSibling;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.innerHTML = icon(show ? "eyeOff" : "eye", 20);
      button.setAttribute("aria-label", show ? "Hide password" : "Show password");
      button.setAttribute("aria-pressed", String(show));
      animate(button.firstElementChild, [{ transform: "scale(.5)" }, { transform: "none" }], { easing: EASE_SPRING });
    });
  });
  const rules = $$("[data-rule]", scope);
  if (rules.length) $('input[name="password"]', scope).addEventListener("input", e => {
    rules.forEach(li => li.classList.toggle("met", new RegExp(li.dataset.rule).test(e.target.value)));
  });
}

export function formError(formNode, message) {
  const node = $(".form-error", formNode);
  node.textContent = message;
  node.hidden = false;
  animate(node, [{ transform: "translateX(-8px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-3px)" }, { transform: "none" }]);
}

async function busy(button, task) {
  button.disabled = true;
  button.classList.add("busy");
  try { await task(); }
  finally { button.disabled = false; button.classList.remove("busy"); }
}

function form(root, mode, email = "") {
  const register = mode === "register";
  const forgot = mode === "forgot";
  const title = register ? "Create your account" : forgot ? "Reset your password" : "Welcome back";
  const screen = html(`<main class="gate auth">
    <button class="icon-btn" data-back aria-label="Back">${icon("back")}</button>
    <form novalidate>
      <img src="${LOGO}" alt="" width="72" height="72">
      <h1>${title}</h1>
      <p class="soft">${register ? "We’ll email you a link to confirm it’s you." : forgot ? "Enter your email and we’ll send a reset link." : "Sign in once and you’ll stay signed in on this device."}</p>
      ${register ? `<label class="field" for="auth-name"><span>Your name</span><input id="auth-name" name="displayName" autocomplete="name" maxlength="80" required></label>` : ""}
      <label class="field" for="auth-email"><span>Email</span><input id="auth-email" name="email" type="email" autocomplete="email" autocapitalize="none" value="${esc(email)}" required></label>
      ${forgot ? "" : passwordField("Password", { id: "auth-password", autocomplete: register ? "new-password" : "current-password", create: register })}
      ${mode === "signin" ? `<button type="button" class="link end" data-mode="forgot">Forgot password?</button>` : ""}
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary" type="submit"><span>${register ? "Create account" : forgot ? "Send reset link" : "Sign in"}</span></button>
      <button type="button" class="link" data-mode="${register ? "signin" : forgot ? "signin" : "register"}">${register ? "Already have an account? Sign in" : forgot ? "Back to sign in" : "New here? Create an account"}</button>
    </form>
  </main>`);
  root.replaceChildren(screen);
  wirePassword(screen);
  stagger($("form", screen).children, 40);
  const formNode = $("form", screen);
  screen.addEventListener("click", e => {
    if (e.target.closest("[data-back]")) return intro(root);
    const next = e.target.closest("[data-mode]")?.dataset.mode;
    if (next) form(root, next, $("#auth-email", screen).value);
  });
  formNode.addEventListener("submit", event => {
    event.preventDefault();
    const data = new FormData(formNode);
    const mail = String(data.get("email") || "").trim();
    const password = String(data.get("password") || "");
    const displayName = String(data.get("displayName") || "").trim();
    if (!mail || (!forgot && !password) || (register && !displayName)) return formError(formNode, "Fill in every field to continue.");
    if (!$("#auth-email", formNode).checkValidity()) return formError(formNode, "That email address doesn’t look right.");
    if (register && password.length < 12) return formError(formNode, "Use at least 12 characters for your password.");
    $(".form-error", formNode).hidden = true;
    void busy($('button[type="submit"]', formNode), async () => {
      try {
        const supabase = getSupabaseClient();
        if (forgot) {
          const { error } = await supabase.auth.resetPasswordForEmail(mail, { redirectTo: redirectUrl() });
          if (error) throw error;
          sent(root, "If an account can be recovered with that address, a reset link is on its way.");
        } else if (register) {
          const { data: result, error } = await supabase.auth.signUp({ email: mail, password, options: { data: { display_name: displayName }, emailRedirectTo: redirectUrl() } });
          if (error) throw error;
          if (!result.session) verify(root, mail, Date.now());
        } else {
          const { error } = await supabase.auth.signInWithPassword({ email: mail, password });
          // Not confirmed yet: offer to send the email again.
          if (error?.code === "email_not_confirmed" || /not confirmed/i.test(error?.message || "")) {
            const last = pending();
            return verify(root, mail, last?.email === mail ? last.sentAt : 0);
          }
          if (error) throw error;
          remember(null);
        }
        // A successful sign-in is picked up by the auth listener in app.js.
      } catch (error) {
        formError(formNode, error?.message || "That didn’t work. Check your connection and try again.");
      }
    });
  });
}

function sent(root, copy) {
  const screen = html(`<main class="gate auth"><div class="done"><img src="${LOGO}" alt="" width="96" height="96"><h1>Check your email</h1><p class="soft">${esc(copy)}</p><button class="btn primary">Go to sign in</button></div></main>`);
  root.replaceChildren(screen);
  $("button", screen).addEventListener("click", () => form(root, "signin"));
  stagger($(".done", screen).children, 80);
}

export function resetPasswordSheet() {
  if ($("#new-password")) return;
  const s = sheet(`<form novalidate><h2>Choose a new password</h2>${passwordField("New password", { id: "new-password", autocomplete: "new-password", create: true })}
    <p class="form-error" role="alert" hidden></p><button class="btn primary" type="submit"><span>Update password</span></button></form>`, { label: "New password" });
  const formNode = $("form", s.node);
  wirePassword(formNode);
  formNode.addEventListener("submit", event => {
    event.preventDefault();
    const password = $("#new-password", formNode).value;
    if (password.length < 12) return formError(formNode, "Use at least 12 characters.");
    void busy($('button[type="submit"]', formNode), async () => {
      const { error } = await getSupabaseClient().auth.updateUser({ password });
      if (error) return formError(formNode, error.message);
      formNode.innerHTML = `<h2>Password updated</h2><p class="soft">You’re all set.</p><button type="button" class="btn primary" data-close>Continue</button>`;
    });
  });
}
