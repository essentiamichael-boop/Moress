import { animate, EASE_SPRING } from "./motion.js";

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const esc = (value = "") => String(value ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export function html(markup) {
  const template = document.createElement("template");
  template.innerHTML = markup.trim();
  return template.content.firstElementChild;
}
export const asset = name => `${import.meta.env.BASE_URL}brand/${name}`;
export const LOGO = asset("moress-chat-bubble-compact.svg");

const paths = {
  heart: '<path d="M12 20.500C6.500 16.600 3.500 13.300 3.500 9.500a4.600 4.600 0 0 1 8.500-2.400 4.600 4.600 0 0 1 8.500 2.400c0 3.800-3 7.100-8.500 11Z"/>',
  chat: '<path d="M12 4c-5 0-8.500 3.200-8.500 7.600 0 2.200.9 4.100 2.400 5.500L5 21l4.3-2.100c.9.200 1.700.3 2.700.3 5 0 8.500-3.200 8.500-7.600S17 4 12 4Z"/>',
  people: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c.5-3.700 3-5.500 6.500-5.500s6 1.800 6.500 5.500M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.800c2.100.7 3.200 2.500 3.500 5.200"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.500"/><circle cx="8" cy="17" r="2.500"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m20 20-4.200-4.200"/>',
  back: '<path d="M14.500 5.500 8 12l6.500 6.500"/>',
  send: '<path d="M12 19V5M5.500 11.500 12 5l6.500 6.500"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<path d="M12 5.500h.01M12 12h.01M12 18.500h.01"/>',
  smile: '<circle cx="12" cy="12" r="8.500"/><path d="M8.500 14.500s1.200 1.700 3.500 1.700 3.500-1.700 3.500-1.700M9 9.800h.01M15 9.800h.01"/>',
  eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M4 4l16 16M9.500 5.800a9 9 0 0 1 2.5-.3c6 0 9.500 6.500 9.500 6.500a17 17 0 0 1-2.800 3.500M6.200 7.400A16 16 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 4-1M10 10a3 3 0 0 0 4 4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400"/>',
  moon: '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500Z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  tick: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  play: '<path d="M8 5.5v13l11-6.5Z" fill="currentColor"/>',
  pause: '<path d="M8.500 5.500v13M15.500 5.500v13"/>',
  stop: '<rect x="6.500" y="6.500" width="11" height="11" rx="2.500" fill="currentColor"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
  clip: '<path d="m20 11.500-7.800 7.800a5 5 0 0 1-7-7l8.200-8.200a3.300 3.300 0 0 1 4.700 4.700l-8.200 8.200a1.700 1.700 0 0 1-2.400-2.400L15 7.200"/>',
  image: '<rect x="3.500" y="4.500" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.500"/><path d="m4 18 5.500-5 4 3.500 3-2.500 4 3.500"/>',
  file: '<path d="M7 3.500h7l4.500 4.500v12a1 1 0 0 1-1 1H7a1.500 1.500 0 0 1-1.500-1.500V5A1.500 1.500 0 0 1 7 3.500ZM14 3.500V8h4.500M8.500 13h7M8.500 16.500h5"/>',
  trash: '<path d="M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13"/>',
  download: '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>',
  camera: '<path d="M4 8.500h3l1.500-2.500h7L17 8.500h3v11H4Z"/><circle cx="12" cy="13.500" r="3.300"/>',
  bell: '<path d="M6 10a6 6 0 0 1 12 0c0 4 1.500 5.500 2 6.500H4c.5-1 2-2.500 2-6.500ZM10 20a2.200 2.200 0 0 0 4 0"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>'
};
export const icon = (name, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === "more" ? 3 : 1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;

export function avatar(name = "", extra = "", userId = "") {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(p => [...p][0] || "").join("").toUpperCase() || "M";
  const tone = [...name].reduce((sum, c) => sum + c.codePointAt(0), 0) % 6;
  return `<span class="avatar tone-${tone} ${extra}"${userId ? ` data-user="${esc(userId)}"` : ""} aria-hidden="true">${esc(initials)}</span>`;
}

export function shortTime(value, withDay = true) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
  if (!withDay || date.toDateString() === new Date().toDateString()) return time;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
}
export function dayLabel(value) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 864e5);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" }).format(date);
}

export function toast(message) {
  const node = html(`<div class="toast">${esc(message)}</div>`);
  $("#toasts").replaceChildren(node);
  animate(node, [{ opacity: 0, transform: "translateY(-14px) scale(.95)" }, { opacity: 1, transform: "none" }], { easing: EASE_SPRING });
  setTimeout(() => animate(node, [{ opacity: 1 }, { opacity: 0 }], { fill: "forwards" }).then(() => node.remove()), 3200);
}

// A bottom sheet on phones, a centred dialog on larger screens.
export function sheet(markup, { onClose, label } = {}) {
  const dialog = html(`<dialog class="sheet" aria-label="${esc(label || "Options")}"><div class="sheet-card"><span class="grabber" aria-hidden="true"></span>${markup}</div></dialog>`);
  document.body.append(dialog);
  const card = dialog.firstElementChild;
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    dialog.classList.add("leaving");
    const to = matchMedia("(min-width: 800px)").matches ? "scale(.95) translateY(10px)" : "translateY(100%)";
    await animate(card, [{ transform: card.style.transform || "none", opacity: 1 }, { transform: to, opacity: .4 }], { duration: 240, fill: "forwards" });
    dialog.close();
    dialog.remove();
    onClose?.();
  }
  dialog.addEventListener("cancel", event => { event.preventDefault(); void close(); });
  dialog.addEventListener("click", event => {
    if (event.target === dialog || event.target.closest("[data-close]")) void close();
  });
  // Drag the sheet down to dismiss it.
  let start = null;
  const grabber = card.firstElementChild;
  grabber.addEventListener("pointerdown", e => { start = e.clientY; grabber.setPointerCapture(e.pointerId); });
  grabber.addEventListener("pointermove", e => { if (start !== null) card.style.transform = `translateY(${Math.max(0, e.clientY - start)}px)`; });
  grabber.addEventListener("pointerup", e => {
    if (e.clientY - start > 90) void close(); else card.style.transform = "";
    start = null;
  });
  dialog.showModal();
  const from = matchMedia("(min-width: 800px)").matches ? "scale(.92) translateY(16px)" : "translateY(100%)";
  animate(card, [{ transform: from, opacity: .5 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.25, 1.12, .4, 1)" });
  return { node: dialog, close };
}

export function confirmSheet({ title, body, action }) {
  return new Promise(resolve => {
    let answer = false;
    const s = sheet(`<h2>${esc(title)}</h2><p class="soft">${esc(body)}</p>
      <button class="btn danger" data-yes>${esc(action)}</button><button class="btn ghost" data-close>Cancel</button>`,
      { label: title, onClose: () => resolve(answer) });
    $("[data-yes]", s.node).addEventListener("click", () => { answer = true; void s.close(); });
  });
}
