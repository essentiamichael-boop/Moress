export const MESSAGE_BODY_MAX_LENGTH = 4000;

async function rpcRows(client, name, args = {}) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  return data || [];
}

export async function listMyConversations(client) {
  return rpcRows(client, "list_my_conversations");
}

export async function createOrGetDirectConversation(client, otherUserId) {
  const rows = await rpcRows(client, "get_or_create_direct_conversation", {
    p_other_user_id: otherUserId
  });
  if (!rows[0]?.conversation_id) {
    throw new Error("The conversation could not be opened.");
  }
  return rows[0];
}

export async function listConversationMessages(client, conversationId, cursor = null) {
  return rpcRows(client, "list_conversation_messages", {
    p_conversation_id: conversationId,
    p_before_created_at: cursor?.created_at || null,
    p_before_message_id: cursor?.id || null,
    p_limit: 50
  });
}

export async function sendConversationMessage(client, conversationId, body) {
  const rows = await rpcRows(client, "send_message", {
    p_conversation_id: conversationId,
    p_body: body
  });
  if (!rows[0]?.message_id) {
    throw new Error("The message was not saved. Please try again.");
  }
  return rows[0];
}

export async function markConversationRead(client, conversationId) {
  const { error } = await client.rpc("mark_conversation_read", {
    p_conversation_id: conversationId
  });
  if (error) throw error;
}

export function subscribeToConversationMessages(client, conversationId, onMessage, onStatus) {
  return client
    .channel(`conversation:${conversationId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${conversationId}`
      },
      payload => onMessage({ ...payload.new, message_id: payload.new.id })
    )
    .subscribe((status, error) => onStatus(status, error));
}
