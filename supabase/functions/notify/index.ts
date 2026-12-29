// Sends a web push when the database reports a new message.
// Only the database knows the hook secret, so nobody else can trigger sends.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function config() {
  let { data, error } = await db.rpc("push_read_config").single();
  if (error) throw error;
  if (!(data as any).public_key) {
    // First run: make the key pair. It stays in the private schema.
    const keys = webpush.generateVAPIDKeys();
    const init = await db.rpc("push_init_keys", { p_public: keys.publicKey, p_private: keys.privateKey });
    if (init.error) throw init.error;
    ({ data, error } = await db.rpc("push_read_config").single());
    if (error) throw error;
  }
  return data as { public_key: string; private_key: string; hook_secret: string };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  try {
    const keys = await config();
    if (req.headers.get("x-hook-secret") !== keys.hook_secret) return new Response("Forbidden", { status: 403 });
    const { message_id } = await req.json();
    if (!message_id) return Response.json({ ready: true });

    const { data: targets, error } = await db.rpc("push_targets", { p_message_id: message_id });
    if (error) throw error;
    if (!targets?.length) return Response.json({ sent: 0 });

    let icon: string | null = null;
    if (targets[0].avatar_path) {
      const signed = await db.storage.from("avatars").createSignedUrl(targets[0].avatar_path, 86400);
      icon = signed.data?.signedUrl ?? null;
    }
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
    return Response.json({ sent, targets: targets.length });
  } catch (failure) {
    console.error(failure);
    return new Response("Failed", { status: 500 });
  }
});
