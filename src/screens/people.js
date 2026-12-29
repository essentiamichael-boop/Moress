import { createOrGetDirectConversation } from "../lib/messaging.js";
import { getSupabaseClient } from "../lib/supabase.js";
import { loadAvatars } from "../media/store.js";
import { unhideConversation } from "../prefs.js";
import { errorText, state } from "../state.js";
import { $, avatar, esc, html, icon, toast } from "../ui/dom.js";
import { stagger } from "../ui/motion.js";
import { refreshConversations, setBadge } from "./chats.js";

let found = null;
let searched = "";

export const peopleView = () => `<section class="view" data-view="people" aria-label="People" inert>
  <header class="view-head"><h1>People</h1></header>
  <div class="scroll">
    <form class="card" id="phone-search"><h2>Find someone</h2>
      <div class="inline"><input name="phone" type="tel" inputmode="tel" autocomplete="off" maxlength="40" placeholder="+2348012345678" aria-label="Their phone number" required><button class="send" aria-label="Search">${icon("search", 20)}</button></div>
      <p class="hint">Type their full number with the country code.</p>
      <div class="search-result" role="status"></div>
    </form>
    <div class="requests"></div>
    <form class="card" id="phone-mine"><h2>Let people find you</h2>
      <div class="inline"><input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="40" placeholder="+2348012345678" aria-label="Your phone number" required><button class="btn primary small">Save</button></div>
      <p class="hint">Optional. Anyone with your exact number can send you a request. It isn’t shown in results or verified, and no text message is sent.</p>
      <button type="button" class="link" data-action="remove-phone" hidden>Remove my number</button>
    </form>
  </div>
</section>`;

export async function refreshPeople() {
  const userId = state.user?.id;
  if (!userId) return;
  try {
    const supabase = getSupabaseClient();
    const [mine, requests] = await Promise.all([supabase.rpc("get_my_phone_discovery"), supabase.rpc("list_phone_contact_requests")]);
    if (mine.error) throw mine.error;
    if (requests.error) throw requests.error;
    if (state.user?.id !== userId) return;
    const phone = mine.data?.[0]?.phone_number || "";
    const input = $("#phone-mine input");
    if (input && (phone !== state.phone || !input.value) && document.activeElement !== input) input.value = phone;
    state.phone = phone;
    state.requests = requests.data || [];
    renderPeople();
    void loadAvatars(state.requests.map(r => r.other_user_id));
  } catch (error) {
    const box = $(".requests");
    if (box && !box.children.length) box.innerHTML = `<p class="hint" role="alert">${esc(errorText(error))}</p>`;
  }
}

function renderPeople() {
  const box = $(".requests");
  if (!box) return;
  $('[data-action="remove-phone"]').hidden = !state.phone;
  const incoming = state.requests.filter(r => r.direction === "incoming" && r.status === "pending");
  const friends = state.requests.filter(r => r.status === "accepted");
  const waiting = state.requests.filter(r => r.direction === "outgoing" && r.status !== "accepted");
  setBadge("people", incoming.length);
  const row = (r, side) => `<div class="person">${avatar(r.display_name, "", r.other_user_id)}<span class="row-copy"><strong>${esc(r.display_name)}</strong><small>${r.username ? `@${esc(r.username)}` : ""}</small></span><span class="actions">${side}</span></div>`;
  const group = (title, list, side) => list.length ? `<h2>${title}</h2>${list.map(r => row(r, side(r))).join("")}` : "";
  const markup =
    group("Requests for you", incoming, r => `<button class="btn ghost small" data-action="respond" data-id="${esc(r.request_id)}" data-accept="false">Decline</button><button class="btn primary small" data-action="respond" data-id="${esc(r.request_id)}" data-accept="true">Accept</button>`) +
    group("Your people", friends, r => `<button class="btn primary small" data-action="message-person" data-user="${esc(r.other_user_id)}">Message</button>`) +
    group("Sent", waiting, r => `<span class="chip">${r.status === "pending" ? "Waiting" : "Declined"}</span>`);
  if (box.dataset.signature === markup) return;
  box.dataset.signature = markup;
  box.innerHTML = markup;
  stagger(box.children);
}

export function wirePeople() {
  found = null;
  $("#phone-search").addEventListener("input", () => { found = null; $(".search-result").innerHTML = ""; });
  $("#phone-search").addEventListener("submit", async event => {
    event.preventDefault();
    const out = $(".search-result");
    const phone = event.target.phone.value.trim();
    if (!phone) return;
    out.innerHTML = `<p class="hint">Searching…</p>`;
    try {
      const { data, error } = await getSupabaseClient().rpc("search_phone_discovery", { p_phone: phone });
      if (error) throw error;
      found = data?.[0] || null;
      searched = phone;
      out.innerHTML = found
        ? `<div class="person">${avatar(found.display_name)}<span class="row-copy"><strong>${esc(found.display_name)}</strong><small>${found.username ? `@${esc(found.username)}` : ""}</small></span><button type="button" class="btn primary small" data-action="send-request">Add</button></div>`
        : `<p class="hint">Nobody discoverable has that number.</p>`;
      if (found) stagger(out.children);
    } catch (error) { out.innerHTML = `<p class="hint" role="alert">${esc(errorText(error))}</p>`; }
  });
  $("#phone-mine").addEventListener("submit", async event => {
    event.preventDefault();
    const phone = event.target.phone.value.trim();
    if (!phone) return;
    const { error } = await getSupabaseClient().rpc("set_my_phone_discovery", { p_phone: phone });
    if (error) return toast(errorText(error));
    document.activeElement?.blur();
    toast("Your number is saved.");
    await refreshPeople();
  });
}

export async function peopleAction(action, button, openChat) {
  const supabase = getSupabaseClient();
  button.disabled = true;
  try {
    if (action === "remove-phone") {
      const { error } = await supabase.rpc("remove_my_phone_discovery");
      if (error) throw error;
      $("#phone-mine input").value = "";
      state.phone = "";
      toast("Your number was removed.");
    }
    if (action === "send-request" && found) {
      const { data, error } = await supabase.rpc("send_phone_contact_request", { p_phone: searched });
      if (error) throw error;
      if (!data?.[0]) throw new Error("The request could not be created.");
      $(".search-result").innerHTML = `<p class="hint">Request sent to ${esc(data[0].display_name)}. You can chat once they accept.</p>`;
      found = null;
    }
    if (action === "respond") {
      const accept = button.dataset.accept === "true";
      const { error } = await supabase.rpc("respond_phone_contact_request", { p_request_id: button.dataset.id, p_accept: accept });
      if (error) throw error;
      toast(accept ? "Request accepted." : "Request declined.");
    }
    if (action === "message-person") {
      const conversation = await createOrGetDirectConversation(supabase, button.dataset.user);
      unhideConversation(conversation.conversation_id);
      await refreshConversations();
      openChat(conversation.conversation_id);
      return;
    }
    await refreshPeople();
  } catch (error) { toast(errorText(error)); }
  finally { button.disabled = false; }
}
