// Choosing, framing and saving a profile picture.
import { getSupabaseClient } from "../lib/supabase.js";
import { errorText, state } from "../state.js";
import { $, sheet, toast } from "../ui/dom.js";
import { drawJpeg, loadImage } from "./files.js";
import { loadAvatars } from "./store.js";

async function save(path) {
  const supabase = getSupabaseClient();
  const userId = state.user.id;
  const previous = state.profile?.avatar_path;
  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", userId);
  if (error) throw error;
  if (state.profile) state.profile.avatar_path = path;
  if (previous && previous !== path) await supabase.storage.from("avatars").remove([previous]).catch(() => {});
  await loadAvatars([userId], { force: true });
}

export function photoSheet() {
  const s = sheet(`<h2>Profile photo</h2>
    <p class="hint">Visible to you, your people, and anyone with a pending request between you.</p>
    <button type="button" class="btn primary" data-photo="pick">Choose a photo</button>
    ${state.profile?.avatar_path ? `<button type="button" class="btn ghost warn-text" data-photo="remove">Remove photo</button>` : ""}
    <button type="button" class="btn ghost" data-close>Cancel</button>
    <input type="file" accept="image/*" hidden>`, { label: "Profile photo" });
  const input = $("input", s.node);
  s.node.addEventListener("click", async e => {
    const action = e.target.closest("[data-photo]")?.dataset.photo;
    if (action === "pick") input.click();
    if (action === "remove") {
      await s.close();
      try { await save(null); toast("Photo removed."); }
      catch (error) { toast(errorText(error)); }
    }
  });
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    await s.close();
    try { crop(await loadImage(file)); }
    catch (error) { toast(error.message); }
  });
}

// Drag to move, pinch or slide to zoom.
function crop(image) {
  const s = sheet(`<h2>Frame your photo</h2><div class="crop"></div>
    <input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom">
    <button type="button" class="btn primary" data-save><span>Save photo</span></button><button type="button" class="btn ghost" data-close>Cancel</button>`, { label: "Frame your photo" });
  const frame = $(".crop", s.node);
  const slider = $('input[type="range"]', s.node);
  const copy = document.createElement("canvas");
  const shrink = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
  copy.width = Math.round(image.naturalWidth * shrink);
  copy.height = Math.round(image.naturalHeight * shrink);
  copy.getContext("2d").drawImage(image, 0, 0, copy.width, copy.height);
  frame.append(copy);

  const size = frame.clientWidth || 260;
  const base = Math.max(size / copy.width, size / copy.height);
  let zoom = 1, x = 0, y = 0;
  function apply() {
    const w = copy.width * base * zoom, h = copy.height * base * zoom;
    x = Math.max(-(w - size) / 2, Math.min((w - size) / 2, x));
    y = Math.max(-(h - size) / 2, Math.min((h - size) / 2, y));
    copy.style.width = `${w}px`;
    copy.style.height = `${h}px`;
    copy.style.transform = `translate(${(size - w) / 2 + x}px, ${(size - h) / 2 + y}px)`;
  }
  const setZoom = value => { zoom = Math.max(1, Math.min(4, value)); slider.value = zoom; apply(); };
  apply();
  slider.addEventListener("input", () => setZoom(Number(slider.value)));
  const touches = new Map();
  frame.addEventListener("pointerdown", e => { frame.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); });
  frame.addEventListener("pointermove", e => {
    const last = touches.get(e.pointerId);
    if (!last) return;
    const other = [...touches].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const before = Math.hypot(last[0] - other[0], last[1] - other[1]);
      const after = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
      if (before) setZoom(zoom * after / before);
    } else { x += e.clientX - last[0]; y += e.clientY - last[1]; apply(); }
    touches.set(e.pointerId, [e.clientX, e.clientY]);
  });
  ["pointerup", "pointercancel"].forEach(type => frame.addEventListener(type, e => touches.delete(e.pointerId)));
  frame.addEventListener("wheel", e => { e.preventDefault(); setZoom(zoom - e.deltaY / 500); }, { passive: false });

  const button = $("[data-save]", s.node);
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.classList.add("busy");
    try {
      const scale = base * zoom;
      const sx = ((copy.width * scale - size) / 2 - x) / scale;
      const sy = ((copy.height * scale - size) / 2 - y) / scale;
      const blob = await drawJpeg(512, 512, c => c.drawImage(copy, sx, sy, size / scale, size / scale, 0, 0, 512, 512));
      const path = `${state.user.id}/${crypto.randomUUID()}.jpg`;
      const { error } = await getSupabaseClient().storage.from("avatars").upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      await save(path);
      await s.close();
      toast("Photo saved.");
    } catch (error) {
      button.disabled = false;
      button.classList.remove("busy");
      toast(errorText(error, "Couldn’t save your photo."));
    }
  });
}
