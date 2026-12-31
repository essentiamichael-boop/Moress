// Sends a web push for a new message, and carries out the notification buttons.
// The database proves itself with the hook secret. A device proves itself with a
// signed, expiring token that arrived inside its own notification.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
type Config = { public_key: string; private_key: string; hook_secret: string };

let cached: Config | null = null;
async function config(): Promise<Config> {
  if (cached) return cached;
  let { data, error } = await db.rpc("push_read_config").single();
  if (error) throw error;
  if (!(data as Config).public_key) {
    // First run: make the key pair. It stays in the private schema.
    const keys = webpush.generateVAPIDKeys();
    const init = await db.rpc("push_init_keys", { p_public: keys.publicKey, p_private: keys.privateKey });
    if (init.error) throw init.error;
    ({ data, error } = await db.rpc("push_read_config").single());
    if (error) throw error;
  }
  return cached = data as Config;
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const encoder = new TextEncoder();
const hmacKey = (secret: string) =>
  crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

async function md5(text: string) {
  const { createHash } = await import("node:crypto");
  return createHash("md5").update(text).digest("hex");
}
async function sign(secret: string, claims: unknown) {
  const body = b64(encoder.encode(JSON.stringify(claims)));
  const mac = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(body));
  return `${body}.${b64(new Uint8Array(mac))}`;
}
async function verify(secret: string, token: string) {
  const [body, mac] = String(token).split(".");
  if (!body || !mac) return null;
  if (!await crypto.subtle.verify("HMAC", await hmacKey(secret), unb64(mac), encoder.encode(body))) return null;
  const claims = JSON.parse(new TextDecoder().decode(unb64(body)));
  return claims.x > Date.now() ? claims as { u: string; e: string; c: string; x: number } : null;
}

// Reusing one signed link per photo lets phones cache it, so notices appear sooner.
const icons = new Map<string, { url: string; until: number }>();
async function iconFor(path: string | null) {
  if (!path) return null;
  const hit = icons.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data } = await db.storage.from("avatars").createSignedUrl(path, 172800);
  if (data?.signedUrl) icons.set(path, { url: data.signedUrl, until: Date.now() + 86400000 });
  return data?.signedUrl ?? null;
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization",
  "Access-Control-Max-Age": "86400",
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

// "Send test notification": only to a device the signed-in person registered themselves.
const lastTest = new Map<string, number>();
async function sendTest(req: Request, endpoint: string, keys: Config) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer /i, "");
  const { data: who } = await db.auth.getUser(jwt);
  if (!who?.user) return reply({ error: "Sign in again" }, 401);
  const { data: device, error } = await db.rpc("push_test_target", { p_user: who.user.id, p_endpoint: endpoint }).maybeSingle();
  if (error) throw error;
  if (!device) return reply({ error: "This phone isn't registered" }, 404);
  if (Date.now() - (lastTest.get(who.user.id) || 0) < 15000) return reply({ error: "Wait a moment" }, 429);
  lastTest.set(who.user.id, Date.now());
  const { p256dh, auth } = device as { p256dh: string; auth: string };
  // The pause gives the person time to close the app first.
  EdgeRuntime.waitUntil(new Promise((done) => setTimeout(done, 10000)).then(() =>
    webpush.sendNotification({ endpoint, keys: { p256dh, auth } },
      JSON.stringify({ test: true, title: "Moress", body: "Notifications are working on this phone." }),
      { vapidDetails: { subject: "https://essentiamichael-boop.github.io/Moress/", publicKey: keys.public_key, privateKey: keys.private_key }, TTL: 600, urgency: "high" })
  ).catch((failure: any) => console.warn("test push failed", failure?.statusCode, failure?.body)));
  return reply({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  try {
    // A wake-up call from the app while someone is typing, so sending is quick.
    if (req.method === "GET") { await config(); return new Response(null, { status: 204, headers: cors }); }
    if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
    const keys = await config();
    const input = await req.json();

    if (typeof input.test === "string") return await sendTest(req, input.test, keys);

    if (input.token) {
      const claims = await verify(keys.hook_secret, input.token);
      if (!claims) return reply({ error: "Expired" }, 403);
      const text = typeof input.text === "string" ? input.text.slice(0, 4000) : null;
      const { error } = await db.rpc("push_act", {
        p_user: claims.u, p_endpoint_hash: claims.e, p_op: input.op, p_conversation: claims.c, p_text: text,
      });
      if (error) { console.warn("action failed", error.message); return reply({ error: "Not done" }, 400); }
      return reply({ ok: true });
    }

    if (req.headers.get("x-hook-secret") !== keys.hook_secret) return reply({ error: "Forbidden" }, 403);
    if (!input.message_id) return reply({ ready: true });

    const { data: targets, error } = await db.rpc("push_targets_v2", { p_message_id: input.message_id });
    if (error) throw error;
    if (!targets?.length) return reply({ sent: 0 });

    const icon = await iconFor(targets[0].avatar_path);
    const vapidDetails = {
      subject: "https://essentiamichael-boop.github.io/Moress/",
      publicKey: keys.public_key,
      privateKey: keys.private_key,
    };
    let sent = 0;
    await Promise.all(targets.map(async (t: any) => {
      const payload = JSON.stringify({
        title: t.sender_name,
        body: t.show_preview ? t.body : "New message",
        conversationId: t.conversation_id,
        icon,
        api: `${Deno.env.get("SUPABASE_URL")}/functions/v1/notify`,
        token: await sign(keys.hook_secret, { u: t.user_id, e: await md5(t.endpoint), c: t.conversation_id, x: Date.now() + 86400000 }),
      });
      try {
        await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } },
          payload, { vapidDetails, TTL: 86400, urgency: "high" });
        sent++;
      } catch (failure: any) {
        console.warn("push failed", failure?.statusCode, failure?.body);
        // The device unsubscribed or the app was removed.
        if ([404, 410].includes(failure?.statusCode)) await db.rpc("push_drop_endpoint", { p_endpoint: t.endpoint });
      }
    }));
    return reply({ sent, targets: targets.length });
  } catch (failure) {
    console.error(failure);
    return reply({ error: "Failed" }, 500);
  }
});
