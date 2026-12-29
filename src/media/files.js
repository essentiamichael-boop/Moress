import { getSupabaseClient } from "../lib/supabase.js";
import { signedUrls } from "./store.js";

export const MAX_BYTES = 10 * 1024 * 1024;
const DOCS = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
};
const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "audio/mp4": "m4a", "audio/webm": "webm", "audio/ogg": "ogg" };

export const fileSize = bytes => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
export const documentType = name => DOCS[String(name).split(".").pop().toLowerCase()] || "";

export async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    throw new Error("That photo format isn’t supported. Try a JPG or PNG.");
  } finally { URL.revokeObjectURL(url); }
}

const toJpeg = canvas => new Promise((resolve, reject) =>
  canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("The photo could not be prepared.")), "image/jpeg", .85));

export function drawJpeg(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  draw(context);
  return toJpeg(canvas);
}

// Photos are shrunk before upload. Redrawing also removes location data.
export async function preparePhoto(file) {
  const image = await loadImage(file);
  const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  if (file.type === "image/gif" && file.size <= MAX_BYTES) return { blob: file, width, height, mime: "image/gif" };
  const blob = await drawJpeg(width, height, c => c.drawImage(image, 0, 0, width, height));
  return { blob, width, height, mime: "image/jpeg" };
}

// Uploads once, then records the message. A retry skips the finished upload.
export async function sendAttachment(userId, conversationId, message) {
  const supabase = getSupabaseClient();
  const file = message.attachment;
  if (!message.path) {
    const extension = EXTENSIONS[file.mime] || file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
    const path = `${conversationId}/${userId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from("attachments")
      .upload(path, new Blob([message.blob], { type: file.mime }), { contentType: file.mime, cacheControl: "3600" });
    if (error) throw error;
    message.path = path;
  }
  const { data, error } = await supabase.rpc("send_attachment", {
    p_conversation_id: conversationId, p_path: message.path, p_kind: file.kind, p_name: file.name,
    p_duration_ms: file.duration_ms ?? null, p_width: file.width ?? null, p_height: file.height ?? null, p_peaks: file.peaks ?? null
  });
  if (error) throw error;
  if (!data?.[0]?.message_id) throw new Error("The message was not saved. Please try again.");
  file.path = message.path;
  return data[0];
}

const LABELLED = /^(📷|📄|🎤)/u;
// Adds attachment details to the messages that carry one.
export async function loadAttachments(messages) {
  const wanted = messages.filter(m => !m.attachment && !m.status && LABELLED.test(m.body));
  if (!wanted.length) return false;
  const { data, error } = await getSupabaseClient().from("message_attachments")
    .select("message_id, kind, path, name, mime, size_bytes, duration_ms, width, height, peaks")
    .in("message_id", wanted.map(m => m.message_id));
  if (error) throw error;
  if (!data?.length) return false;
  await signedUrls("attachments", data.map(a => a.path));
  for (const attachment of data) {
    const message = wanted.find(m => m.message_id === attachment.message_id);
    if (message) message.attachment = attachment;
  }
  return true;
}
