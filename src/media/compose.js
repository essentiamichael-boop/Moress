// Choosing photos and documents, and recording voice notes.
import { $, esc, html, icon, sheet, toast } from "../ui/dom.js";
import { animate, EASE_SPRING } from "../ui/motion.js";
import { clock, waveform } from "./bubbles.js";
import { documentType, fileSize, MAX_BYTES, preparePhoto } from "./files.js";

const MAX_VOICE_MS = 5 * 60 * 1000;
let recorder = null;

export function attachSheet(send) {
  const s = sheet(`<h2>Send something</h2>
    <div class="attach-grid">
      <button type="button" data-pick="photo"><span class="tone-0">${icon("image", 26)}</span>Photo</button>
      <button type="button" data-pick="doc"><span class="tone-2">${icon("file", 26)}</span>Document</button>
    </div>
    <p class="hint">Photos, PDF and Word files, up to 10 MB.</p>
    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-input="photo" hidden>
    <input type="file" accept=".pdf,.doc,.docx" data-input="doc" hidden>
    <button class="btn ghost" data-close>Cancel</button>`, { label: "Attach" });
  s.node.addEventListener("click", e => {
    const kind = e.target.closest("[data-pick]")?.dataset.pick;
    if (kind) $(`[data-input="${kind}"]`, s.node).click();
  });
  s.node.addEventListener("change", async e => {
    const kind = e.target.dataset.input;
    const file = e.target.files?.[0];
    if (!file) return;
    await s.close();
    try {
      if (kind === "photo") await previewPhoto(file, send);
      else previewDocument(file, send);
    } catch (error) { toast(error.message); }
  });
}

function preview(body, onSend, onClose) {
  const s = sheet(`${body}<button type="button" class="btn primary" data-send>Send</button><button type="button" class="btn ghost" data-close>Cancel</button>`, { label: "Send", onClose });
  $("[data-send]", s.node).addEventListener("click", () => { onSend(); void s.close(); }, { once: true });
}

async function previewPhoto(file, send) {
  const photo = await preparePhoto(file);
  if (photo.blob.size > MAX_BYTES) throw new Error("That photo is larger than 10 MB.");
  const url = URL.createObjectURL(photo.blob);
  let sent = false;
  preview(`<img class="preview-photo" src="${url}" alt="Photo to send">`, () => {
    sent = true;
    send(photo.blob, { kind: "image", name: file.name, mime: photo.mime, size_bytes: photo.blob.size, width: photo.width, height: photo.height, localUrl: url });
  }, () => { if (!sent) URL.revokeObjectURL(url); });
}

function previewDocument(file, send) {
  const mime = documentType(file.name);
  if (!mime) throw new Error("Choose a PDF or Word file.");
  if (!file.size) throw new Error("That file is empty.");
  if (file.size > MAX_BYTES) throw new Error("That file is larger than 10 MB.");
  preview(`<div class="doc preview-doc"><span class="doc-icon">${icon("file", 28)}</span><span class="doc-copy"><strong>${esc(file.name)}</strong><small>${fileSize(file.size)}</small></span></div>`,
    () => send(file, { kind: "file", name: file.name, mime, size_bytes: file.size, localUrl: URL.createObjectURL(file) }));
}

export const cancelRecording = () => recorder?.cancel();

export async function startRecording(composer, send) {
  if (recorder) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast("This browser can’t record voice messages.");
  const pending = { cancel: () => { pending.cancelled = true; recorder = null; } };
  recorder = pending;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch {
    recorder = null;
    return toast("Allow microphone access to record voice messages.");
  }
  if (pending.cancelled || !composer.isConnected) return stream.getTracks().forEach(t => t.stop());

  // AAC in MP4 plays everywhere; WebM is the fallback for browsers that can't record it.
  const type = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(t => MediaRecorder.isTypeSupported(t));
  let media, context, analyser;
  try {
    media = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 });
    media.start(250);
  } catch {
    stream.getTracks().forEach(t => t.stop());
    recorder = null;
    return toast("Recording couldn’t start on this device.");
  }
  try {
    context = new AudioContext();
    void context.resume?.().catch(() => {}); // iPhones can start it paused
    analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
  } catch { analyser = null; }

  const chunks = [];
  const levels = [];
  const started = Date.now();
  let duration = 0, timer, blob, url, player, sendWhenReady = false;
  const bar = html(`<div class="recorder" role="group" aria-label="Voice recording">
    <button type="button" class="icon-btn warn-text" data-rec="cancel" aria-label="Delete recording">${icon("trash")}</button>
    <button type="button" class="icon-btn" data-rec="play" aria-label="Play recording" hidden>${icon("play", 18)}</button>
    <span class="rec-dot" aria-hidden="true"></span><time>0:00</time><span class="wave live" aria-hidden="true"></span>
    <button type="button" class="icon-btn" data-rec="stop" aria-label="Stop and listen">${icon("stop", 18)}</button>
    <button type="button" class="send" data-rec="send" aria-label="Send voice message">${icon("send")}</button></div>`);
  composer.classList.add("recording");
  composer.append(bar);
  animate(bar, [{ opacity: 0, transform: "translateX(24px)" }, { opacity: 1, transform: "none" }], { easing: EASE_SPRING });

  function release() {
    clearInterval(timer);
    stream.getTracks().forEach(t => t.stop());
    void context?.close().catch(() => {});
    context = null;
  }
  function close() {
    release();
    player?.pause();
    bar.remove();
    composer.classList.remove("recording");
    recorder = null;
  }
  function stop() {
    if (media.state === "inactive") return;
    duration = Date.now() - started;
    media.stop();
  }
  // Up to 48 bars that summarise how loud the recording was.
  const peaks = () => {
    const count = Math.min(48, Math.max(1, levels.length));
    return Array.from({ length: count }, (_, i) => {
      const part = levels.slice(Math.floor(i * levels.length / count), Math.floor((i + 1) * levels.length / count));
      return Math.round(Math.max(8, ...part));
    });
  };
  function deliver() {
    const mime = (media.mimeType || type || "audio/webm").split(";")[0];
    const result = [blob, { kind: "voice", name: "Voice message", mime, size_bytes: blob.size, duration_ms: Math.round(duration), peaks: peaks(), localUrl: url }];
    close();
    send(...result);
  }

  media.ondataavailable = e => e.data.size && chunks.push(e.data);
  media.onstop = () => {
    release();
    if (recorder !== handle) return;
    blob = new Blob(chunks, { type: (media.mimeType || type || "audio/webm").split(";")[0] });
    if (duration < 700 || !blob.size) { close(); return toast("Hold on a little longer to record."); }
    url = URL.createObjectURL(blob);
    if (sendWhenReady) return deliver();
    bar.classList.add("review");
    $(".rec-dot", bar).hidden = true;
    $('[data-rec="stop"]', bar).hidden = true;
    $('[data-rec="play"]', bar).hidden = false;
    $(".wave", bar).classList.remove("live");
    $(".wave", bar).innerHTML = waveform(peaks());
    $("time", bar).textContent = clock(duration);
  };

  const samples = new Uint8Array(512);
  timer = setInterval(() => {
    if (!composer.isConnected) return handle.cancel();
    let level = 30;
    if (analyser) {
      analyser.getByteTimeDomainData(samples);
      level = Math.min(100, Math.sqrt(samples.reduce((sum, v) => sum + (v - 128) ** 2, 0) / samples.length) * 4);
    }
    levels.push(level);
    $("time", bar).textContent = clock(Date.now() - started);
    $(".wave", bar).innerHTML = waveform(levels.slice(-28));
    if (Date.now() - started >= MAX_VOICE_MS) stop();
  }, 100);

  const handle = {
    cancel() {
      recorder = null;
      if (media.state !== "inactive") media.stop();
      if (url) URL.revokeObjectURL(url);
      close();
    }
  };
  recorder = handle;

  bar.addEventListener("click", e => {
    const action = e.target.closest("[data-rec]")?.dataset.rec;
    if (action === "cancel") handle.cancel();
    if (action === "stop") stop();
    if (action === "send") {
      if (blob) deliver();
      else { sendWhenReady = true; stop(); }
    }
    if (action === "play") {
      const button = $('[data-rec="play"]', bar);
      if (!player) {
        player = new Audio(url);
        player.onpause = player.onended = () => { button.innerHTML = icon("play", 18); };
        player.onplay = () => { button.innerHTML = icon("pause", 18); };
      }
      if (player.paused) void player.play(); else player.pause();
    }
  });
}
