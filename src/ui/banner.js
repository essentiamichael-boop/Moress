// The in-app notification that drops from the top while Moress is open.
import { prefs } from "../prefs.js";
import { avatar, esc, html } from "./dom.js";
import { animate, EASE_SPRING } from "./motion.js";

let current = null;
let timer;

export function dismissBanner(direction = -1) {
  const node = current;
  current = null;
  clearTimeout(timer);
  if (!node) return;
  animate(node, [{ transform: node.style.transform || "none", opacity: 1 }, { transform: `translateY(${direction * 130}%) scale(.94)`, opacity: 0 }], { duration: 240, fill: "forwards" })
    .then(() => node.remove());
}

export function showBanner({ userId, name, body }, open) {
  current?.remove();
  clearTimeout(timer);
  const node = html(`<button type="button" class="notice" aria-live="polite">${avatar(name, "small", userId)}
    <span class="notice-copy"><span><strong>${esc(name)}</strong><small>now</small></span><span>${esc(prefs.preview === false ? "New message" : body)}</span></span><i aria-hidden="true"></i></button>`);
  current = node;
  document.body.append(node);
  animate(node, [{ transform: "translateY(-140%) scale(.9)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 480, easing: EASE_SPRING });
  navigator.vibrate?.(30);
  // Tap to open, swipe up to dismiss.
  let start = null, moved = 0;
  node.addEventListener("pointerdown", e => { start = e.clientY; moved = 0; node.setPointerCapture(e.pointerId); });
  node.addEventListener("pointermove", e => {
    if (start === null) return;
    moved = Math.min(0, e.clientY - start);
    node.style.transform = `translateY(${moved}px)`;
  });
  node.addEventListener("pointerup", () => {
    start = null;
    if (moved < -20) return dismissBanner();
    node.style.transform = "";
  });
  node.addEventListener("click", () => { if (moved < -5) return; dismissBanner(); open(); });
  timer = setTimeout(dismissBanner, 5000);
}
