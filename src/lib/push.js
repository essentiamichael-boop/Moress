// Turning push notifications on and off for this device.
import { prefs } from "../prefs.js";
import { getSupabaseClient } from "./supabase.js";

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isInstalled = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const pushOn = () => pushSupported() && Notification.permission === "granted" && prefs.push !== false;

const bytes = text => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=")), c => c.charCodeAt(0));

async function registration() {
  const ready = navigator.serviceWorker.ready;
  return Promise.race([ready, new Promise((_, reject) => setTimeout(() => reject(new Error("Notifications aren’t ready yet. Reload and try again.")), 8000))]);
}

// Saves this device's address so the server can reach it.
export async function subscribe() {
  const supabase = getSupabaseClient();
  const worker = await registration();
  let subscription = await worker.pushManager.getSubscription();
  if (!subscription) {
    const { data: key, error } = await supabase.rpc("get_push_public_key");
    if (error || !key) throw error || new Error("Notifications aren’t set up on the server yet.");
    subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  }
  const json = subscription.toJSON();
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: json.endpoint, p_p256dh: json.keys.p256dh, p_auth: json.keys.auth, p_show_preview: prefs.preview !== false
  });
  if (error) throw error;
}

export async function unsubscribe({ tellServer = true } = {}) {
  if (!pushSupported()) return;
  const worker = await navigator.serviceWorker.getRegistration();
  const subscription = await worker?.pushManager.getSubscription();
  if (!subscription) return;
  if (tellServer) await getSupabaseClient().rpc("remove_push_subscription", { p_endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}

export async function clearNotifications(conversationId) {
  if (!pushSupported()) return;
  const worker = await navigator.serviceWorker.getRegistration();
  const shown = await worker?.getNotifications?.({ tag: conversationId });
  shown?.forEach(n => n.close());
}
