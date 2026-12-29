// How photos, documents and voice notes look and behave inside a bubble.
import { $, esc, html, icon, toast } from "../ui/dom.js";
import { animate } from "../ui/motion.js";
import { fileSize } from "./files.js";
import { signedUrls } from "./store.js";

const audio = new Audio();
let playing = ""; // key of the voice note that is loaded
let speed = 1;
export const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
export const waveform = peaks => (peaks?.length ? peaks : Array(32).fill(30))
  .map(p => `<i style="--h:${Math.max(8, Math.min(100, p))}%"></i>`).join("");

export function attachmentMarkup(a) {
  const key = esc(a.path || a.localUrl);
  if (a.kind === "image") {
    const ratio = a.width && a.height ? Math.max(.6, Math.min(1.8, a.width / a.height)) : 1;
    return `<button type="button" class="photo" style="--ratio:${ratio}" data-media="view" data-key="${key}" aria-label="Open photo"><img alt="Photo" decoding="async"></button>`;
  }
  if (a.kind === "voice") {
    return `<div class="voice" data-key="${key}">
      <button type="button" class="play" data-media="play" aria-label="Play voice message">${icon("play", 18)}</button>
      <span class="wave" data-media="seek" aria-hidden="true">${waveform(a.peaks)}</span>
      <span class="voice-time">${clock(a.duration_ms || 0)}</span>
      <button type="button" class="speed" data-media="speed" aria-label="Playback speed" hidden>${speed}×</button></div>`;
  }
  return `<button type="button" class="doc" data-media="download" data-key="${key}">
    <span class="doc-icon">${icon("file", 22)}</span>
    <span class="doc-copy"><strong>${esc(a.name)}</strong><small>${esc(a.name.split(".").pop().toUpperCase())} · ${fileSize(a.size_bytes)}</small></span></button>`;
}

const sourceOf = async a => a.localUrl || (await signedUrls("attachments", [a.path]))[0];

// Called after a bubble is built; fills in sources and listeners.
export function wireAttachment(node, a) {
  if (a.kind === "image") {
    const img = $("img", node);
    img.onload = () => img.classList.add("loaded");
    sourceOf(a).then(url => { if (url) img.src = url; }).catch(() => {});
  }
  if (a.kind === "voice") paintVoice(node, a);
  node.addEventListener("click", event => {
    const target = event.target.closest("[data-media]");
    if (!target) return;
    const action = target.dataset.media;
    if (action === "view") void viewPhoto(a, $("img", node));
    if (action === "download") void download(a);
    if (action === "play") void toggle(a);
    if (action === "speed") {
      speed = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
      audio.playbackRate = speed;
      target.textContent = `${speed}×`;
    }
    if (action === "seek" && playing === (a.path || a.localUrl) && a.duration_ms) {
      const box = target.getBoundingClientRect();
      audio.currentTime = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * a.duration_ms / 1000;
    }
  });
}

function paintVoice(scope, a) {
  const root = scope.matches(".voice") ? scope : $(".voice", scope);
  if (!root) return;
  const active = playing && root.dataset.key === playing;
  const total = a?.duration_ms || Number(root.dataset.total) || 0;
  if (a) root.dataset.total = total;
  const progress = active && total ? audio.currentTime * 1000 / total : 0;
  const bars = root.querySelectorAll(".wave i");
  bars.forEach((bar, i) => bar.classList.toggle("on", i / bars.length < progress));
  const on = active && !audio.paused;
  if (root.dataset.state !== String(on)) {
    root.dataset.state = String(on);
    const button = $(".play", root);
    button.innerHTML = icon(on ? "pause" : "play", 18);
    button.setAttribute("aria-label", on ? "Pause voice message" : "Play voice message");
  }
  $(".voice-time", root).textContent = clock(active && audio.currentTime ? audio.currentTime * 1000 : total);
  $(".speed", root).hidden = !active;
}
const repaint = () => document.querySelectorAll(".msg .voice").forEach(v => paintVoice(v));
["play", "pause", "timeupdate"].forEach(type => audio.addEventListener(type, repaint));
audio.addEventListener("ended", () => { playing = ""; repaint(); });
export function stopAudio() { audio.pause(); audio.removeAttribute("src"); playing = ""; repaint(); }

async function toggle(a) {
  const key = a.path || a.localUrl;
  try {
    if (playing !== key) {
      audio.pause();
      playing = key;
      audio.src = await sourceOf(a);
      audio.playbackRate = speed;
    }
    if (audio.paused) await audio.play(); else audio.pause();
  } catch {
    playing = "";
    repaint();
    toast("This voice message can’t be played on this device.");
  }
}

async function download(a) {
  try {
    const url = await sourceOf(a);
    const blob = await (await fetch(url)).blob();
    const link = html(`<a hidden></a>`);
    link.href = URL.createObjectURL(blob);
    link.download = a.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch { toast("Couldn’t download that file. Check your connection."); }
}

// The photo grows out of its bubble into a full-screen view, and shrinks back.
export async function viewPhoto(a, thumb) {
  let url;
  try { url = await sourceOf(a); } catch { return toast("Couldn’t open that photo."); }
  const dialog = html(`<dialog class="viewer" aria-label="Photo">
    <img alt="Photo"><div class="viewer-bar"><button type="button" class="icon-btn" data-viewer="close" aria-label="Close">${icon("close")}</button>
    <button type="button" class="icon-btn" data-viewer="save" aria-label="Download">${icon("download")}</button></div></dialog>`);
  const img = $("img", dialog);
  img.src = url;
  document.body.append(dialog);
  dialog.showModal();
  await img.decode().catch(() => {});
  const fromThumb = () => {
    if (!thumb?.isConnected) return "scale(.85)";
    const a1 = thumb.getBoundingClientRect(), b = img.getBoundingClientRect();
    if (!b.width) return "scale(.85)";
    return `translate(${a1.left + a1.width / 2 - b.left - b.width / 2}px, ${a1.top + a1.height / 2 - b.top - b.height / 2}px) scale(${a1.width / b.width}, ${a1.height / b.height})`;
  };
  animate(img, [{ transform: fromThumb() }, { transform: "none" }], { duration: 380 });
  async function close() {
    dialog.classList.add("leaving");
    await animate(img, [{ transform: "none", opacity: 1 }, { transform: fromThumb(), opacity: .4 }], { duration: 260, fill: "forwards" });
    dialog.close();
    dialog.remove();
  }
  dialog.addEventListener("cancel", e => { e.preventDefault(); void close(); });
  dialog.addEventListener("click", e => {
    const action = e.target.closest("[data-viewer]")?.dataset.viewer;
    if (action === "save") void download(a);
    else if (action === "close" || e.target === dialog) void close();
  });
}
