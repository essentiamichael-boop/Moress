// Notification sounds, made in the browser so there is nothing to download.
import { prefs } from "../prefs.js";

// Each note: [frequency, start, length, wave, loudness, slide-to frequency]
export const SOUNDS = {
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

export function playSound(name = prefs.sound || "moress") {
  const sound = SOUNDS[name] || SOUNDS.moress;
  if (!sound.notes.length) return;
  const engine = audio();
  if (!engine) return;
  const now = engine.currentTime + .02;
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
