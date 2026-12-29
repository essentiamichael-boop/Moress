// Notification sounds, made in the browser so there is nothing to download.
import { pushOn } from "../lib/push.js";
import { prefs } from "../prefs.js";

// Each note: [frequency, start, length, wave, loudness, slide-to frequency]
export const SOUNDS = {
  phone: { label: "Phone sound", notes: [] },
  moress: { label: "Moress", notes: [[659, 0, .18, "sine", .5], [988, .09, .2, "sine", .45], [1319, .18, .38, "sine", .35]] },
  chime: { label: "Chime", notes: [[1047, 0, .5, "sine", .4], [1568, .14, .6, "sine", .3]] },
  pop: { label: "Pop", notes: [[320, 0, .11, "sine", .7, 880]] },
  bell: { label: "Bell", notes: [[880, 0, .9, "triangle", .4], [2217, 0, .5, "sine", .14], [1760, 0, .7, "sine", .12]] },
  marimba: { label: "Marimba", notes: [[523, 0, .16, "triangle", .6], [659, .1, .16, "triangle", .55], [784, .2, .28, "triangle", .55]] },
  drop: { label: "Drop", notes: [[1200, 0, .22, "sine", .55, 420]] },
  beep: { label: "Double beep", notes: [[988, 0, .09, "square", .16], [988, .15, .09, "square", .16]] },
  none: { label: "Silent", notes: [] }
};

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

export const chosenSound = () => SOUNDS[prefs.sound] ? prefs.sound : "phone";

function schedule(engine, sound, now) {
  for (const [frequency, start, length, type, loudness, slide] of sound.notes) {
    const tone = engine.createOscillator();
    const volume = engine.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(frequency, now + start);
    if (slide) tone.frequency.exponentialRampToValueAtTime(slide, now + start + length);
    volume.gain.setValueAtTime(.0001, now + start);
    volume.gain.exponentialRampToValueAtTime(loudness, now + start + .012);
    volume.gain.exponentialRampToValueAtTime(.0001, now + start + length);
    tone.connect(volume).connect(engine.destination);
    tone.start(now + start);
    tone.stop(now + start + length + .02);
  }
}

export function playSound(name = chosenSound()) {
  // "Phone sound" is played by the system notification. Without notifications, use the Moress chime.
  if (name === "phone" && !pushOn()) name = "moress";
  const sound = SOUNDS[name];
  if (!sound?.notes.length) return;
  const engine = audio();
  if (engine) schedule(engine, sound, engine.currentTime + .02);
}

// Tells the service worker whether to use the phone's sound while Moress is on screen.
export async function syncAlert(openId = "") {
  try {
    const cache = await caches.open("moress-alerts");
    await cache.put(new URL(`${import.meta.env.BASE_URL}alert-choice`, location.href), new Response(JSON.stringify({ phone: chosenSound() === "phone", open: openId })));
  } catch { /* no cache storage */ }
}

// Saves a sound as a file, to be chosen as Moress's notification sound in Android settings.
export async function saveSound(name) {
  const sound = SOUNDS[name];
  const rate = 44100;
  const length = Math.max(...sound.notes.map(n => n[1] + n[2])) + .15;
  const engine = new OfflineAudioContext(1, Math.ceil(rate * length), rate);
  schedule(engine, sound, 0);
  const data = (await engine.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + data.length * 2));
  const text = (at, value) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, 36 + data.length * 2, true); text(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, data.length * 2, true);
  data.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([view], { type: "audio/wav" }));
  link.download = `Moress ${sound.label}.wav`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
