// Private files are read through short-lived signed links, cached here.
import { getSupabaseClient } from "../lib/supabase.js";

const HOUR = 3600;
const links = new Map(); // "bucket/path" -> { url, expires }
const people = new Map(); // userId -> { path, url, checked }

export function resetMedia() { links.clear(); people.clear(); }

export async function signedUrls(bucket, paths) {
  const now = Date.now();
  const missing = [...new Set(paths)].filter(p => !(links.get(`${bucket}/${p}`)?.expires > now));
  if (missing.length) {
    const { data, error } = await getSupabaseClient().storage.from(bucket).createSignedUrls(missing, HOUR);
    if (error) throw error;
    for (const item of data || []) {
      if (item.signedUrl) links.set(`${bucket}/${item.path}`, { url: item.signedUrl, expires: now + (HOUR - 120) * 1000 });
    }
  }
  return paths.map(p => links.get(`${bucket}/${p}`)?.url || "");
}

function paint(node) {
  const entry = people.get(node.dataset.user);
  let img = node.querySelector("img");
  if (!entry?.url) { img?.remove(); return; }
  if (img?.getAttribute("src") === entry.url) return;
  if (!img) { img = document.createElement("img"); img.alt = ""; node.append(img); }
  img.onerror = () => img.remove();
  img.src = entry.url;
}
const paintAll = root => {
  if (root.matches?.(".avatar[data-user]")) paint(root);
  root.querySelectorAll?.(".avatar[data-user]").forEach(paint);
};
// Any avatar added to the page later gets its photo too.
new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(n => n.nodeType === 1 && paintAll(n))))
  .observe(document.documentElement, { childList: true, subtree: true });

export const photoUrl = userId => people.get(userId)?.url || "";

export async function loadAvatars(userIds, { force = false } = {}) {
  const now = Date.now();
  const wanted = [...new Set(userIds.filter(Boolean))].filter(id => force || !(now - people.get(id)?.checked < 60000));
  if (!wanted.length) return;
  try {
    const { data, error } = await getSupabaseClient().rpc("get_profile_avatars", { p_user_ids: wanted });
    if (error) throw error;
    const paths = new Map((data || []).map(r => [r.user_id, r.avatar_path]));
    const list = [...paths.values()].filter(Boolean);
    const urls = list.length ? await signedUrls("avatars", list) : [];
    for (const id of wanted) {
      const path = paths.get(id) || "";
      people.set(id, { path, url: path ? urls[list.indexOf(path)] : "", checked: now });
    }
    paintAll(document.documentElement);
  } catch (error) {
    console.warn("Profile photos could not be loaded", error);
  }
}
