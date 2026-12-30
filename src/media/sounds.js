// Moress uses the phone's own notification sound, open or closed. The chime
// below only plays when notifications are off, so a message isn't silent.
import { pushOn } from "../lib/push.js";

// Each note: [frequency, start, length, wave, loudness]
const CHIME = [[659, 0, .18, "sine", .5], [988, .09, .2, "sine", .45], [1319, .18, .38, "sine", .35]];

let context;
function audio() {
  const Engine = window.AudioContext || window.webkitAudioContext;
  if (!Engine) return null;
  context ||= new Engine();
  if (context.state !== "running") void context.resume().catch(() => {});
  return context;
}
// Browsers only allow sound after a first touch.
["pointerdown", "keydown"].forEach(type => addEventListener(type, () => audio(), { once: true, capture: true }));

export function playSound() {
  // With notifications on, the system notification makes the sound.
  if (pushOn()) return;
  const engine = audio();
  if (!engine) return;
  const now = engine.currentTime + .02;
  for (const [frequency, start, length, type, loudness] of CHIME) {
    const tone = engine.createOscillator();
    const volume = engine.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(frequency, now + start);
    volume.gain.setValueAtTime(.0001, now + start);
    volume.gain.exponentialRampToValueAtTime(loudness, now + start + .02);
    volume.gain.exponentialRampToValueAtTime(.0001, now + start + length);
    tone.connect(volume).connect(engine.destination);
    tone.start(now + start);
    tone.stop(now + start + length + .02);
  }
}

// Tells the service worker which chat is on screen, so it stays quiet for that one.
export async function syncAlert(openId = "") {
  try {
    const cache = await caches.open("moress-alerts");
    await cache.put(new URL(`${import.meta.env.BASE_URL}alert-choice`, location.href), new Response(JSON.stringify({ open: openId })));
  } catch { /* no cache storage */ }
}
