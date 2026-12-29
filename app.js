import { getSupabaseClient } from "./src/lib/supabase.js";
import { registerServiceWorker } from "./src/lib/pwa.js";
import {
  createOrGetDirectConversation,
  listConversationMessages,
  listMyConversations,
  markConversationRead,
  MESSAGE_BODY_MAX_LENGTH,
  sendConversationMessage,
  subscribeToConversationMessages
} from "./src/lib/messaging.js";

(() => {
  const assetRoot = "assets/Moress_Compact_Logo_Assets_V1";
  const logo = `${assetRoot}/logo/moress-mark-gradient.svg`;
  const $ = (selector, root = document) => root.querySelector(selector);
  const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  const iconPaths = {
    search: '<circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path>',
    more: '<circle cx="5" cy="12" r="1"></circle><circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle>',
    settings: '<circle cx="12" cy="12" r="3"></circle><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a7.5 7.5 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a7.5 7.5 0 0 1-1.5-.9l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.6a7.5 7.5 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a7.5 7.5 0 0 1 1.5.9l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.7Z"></path>',
    chat: '<path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.7 8.7 0 0 1-3.6-.8L4 20l1.3-3.7A7.2 7.2 0 0 1 4 12.5 7.5 7.5 0 0 1 12 5a7.5 7.5 0 0 1 8 6.5Z"></path>',
    send: '<path d="m21 3-7.5 18-3.8-7.7L2 9.5 21 3Z"></path><path d="M9.7 13.3 21 3"></path>',
    smile: '<circle cx="12" cy="12" r="9"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><path d="M9 9h.01M15 9h.01"></path>',
    attach: '<path d="m21.4 11.1-8.9 8.9a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"></path>',
    back: '<path d="m15 18-6-6 6-6"></path>',
    close: '<path d="m18 6-12 12M6 6l12 12"></path>',
    info: '<circle cx="12" cy="12" r="9"></circle><path d="M12 11v5M12 8h.01"></path>',
    arrow: '<path d="M7 17 17 7M7 7h10v10"></path>',
    plus: '<path d="M12 5v14M5 12h14"></path>',
    sun: '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"></path>',
    moon: '<path d="M20.8 13.2A8.7 8.7 0 0 1 10.8 3.2 8.8 8.8 0 1 0 20.8 13.2Z"></path>',
    camera: '<path d="M14 5h-4l-1.5 2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.5L14 5Z"></path><circle cx="12" cy="13" r="3"></circle>',
    check: '<path d="m5 12 4 4L19 6"></path>'
  };
  const avatarMarkup = (contact, extraClass = "") => `<span class="avatar ${contact.avatar} ${extraClass}" aria-hidden="true">${contact.photo ? `<img src="${escapeHtml(contact.photo)}" alt="">` : escapeHtml(contact.initials)}</span>`;
  const themeButton = () => `<button class="icon-button theme-button" data-action="toggle-theme" aria-label="Switch to ${state.theme === "dark" ? "light" : "dark"} theme" title="Switch to ${state.theme === "dark" ? "light" : "dark"} theme">${icon(state.theme === "dark" ? "sun" : "moon")}</button>`;
  const icon = (name, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.info}</svg>`;

  const contacts = [
    { id: "maya", name: "Maya Chen", initials: "MC", avatar: "avatar-maya", handle: "@mayachen", online: true, unread: 0, time: "10:42", preview: "That little bookshop was lovely ✨", typing: true },
    { id: "eli", name: "Eli Navarro", initials: "EN", avatar: "avatar-eli", handle: "@elinav", online: true, unread: 2, time: "10:18", preview: "Sent you the notes from yesterday" },
    { id: "noah", name: "Noah Williams", initials: "NW", avatar: "avatar-noah", handle: "@noahw", online: false, unread: 0, time: "Yesterday", preview: "You: Perfect, see you then" },
    { id: "sora", name: "Sora Kim", initials: "SK", avatar: "avatar-sora", handle: "@sorakim", online: true, unread: 0, time: "9:51", preview: "A little colour for your Monday 🌷" }
  ];
  const messages = {
    maya: [
      { id: "m1", from: "maya", text: "Morning! I found that quiet little bookshop you mentioned ☀️", time: "10:24" },
      { id: "m2", from: "me", text: "The one tucked away on Linden? I've been meaning to go for weeks.", time: "10:27", status: "read" },
      { id: "m3", from: "maya", text: "That's the one. Their window seat is perfect for a slow morning.", time: "10:31" },
      { id: "m4", from: "me", text: "That sounds exactly like my kind of place. Adding it to our list.", time: "10:34", status: "delivered", reaction: "🤍" },
      { id: "m5", from: "maya", text: "That little bookshop was lovely ✨", time: "10:42" }
    ],
    eli: [
      { id: "e1", from: "eli", text: "I pulled together a few notes from the workshop.", time: "10:12" },
      { id: "e2", from: "eli", file: { name: "Studio_notes.docx", type: "DOCX", format: "doc" }, time: "10:18" }
    ],
    noah: [
      { id: "n1", from: "noah", text: "Coffee at the gallery on Saturday?", time: "Yesterday" },
      { id: "n2", from: "me", text: "Perfect, see you then", time: "Yesterday", status: "read" }
    ],
    sora: [
      { id: "s1", from: "sora", text: "A little colour for your Monday 🌷", time: "9:51" },
      { id: "s2", from: "sora", file: { name: "moodboard.pdf", type: "PDF", format: "pdf" }, time: "9:51" }
    ]
  };
  const state = {
    screen: "welcome",
    selected: "maya",
    mobileView: "list",
    chatSearch: "",
    messageSearch: "",
    messageSearchOpen: false,
    messageFilter: "",
    replyTo: null,
    pendingFile: null,
    theme: "dark",
    photoTarget: null,
    modal: null,
    auth: { session: null, user: null, profile: null, settings: null, profileError: false },
    phoneDiscovery: {
      phoneNumber: "",
      phoneDraft: "",
      searchPhone: "",
      searchResult: null,
      requests: [],
      loading: false,
      saving: false,
      searching: false,
      error: "",
      message: ""
    },
    live: {
      conversations: [],
      selectedConversationId: "",
      messages: {},
      hasMore: {},
      loadingConversations: false,
      loadingMessages: false,
      loadingOlder: false,
      sending: false,
      draft: "",
      error: "",
      realtimeStatus: "",
      channel: null
    },
    privacy: { online: "Everyone", readReceipts: true },
    toastTimer: null
  };

  const activeContact = () => contacts.find(contact => contact.id === state.selected);
  const activeMessages = () => messages[state.selected] || (messages[state.selected] = []);
  const timeNow = () => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date());
  const appRedirectUrl = () => {
    const url = new URL(window.location.href);
    url.hash = "";
    return url.toString();
  };
  const latestPreview = contact => {
    const latest = (messages[contact.id] || []).at(-1);
    if (!latest) return "No messages yet";
    return latest.file ? `Document · ${latest.file.name}` : `${latest.from === "me" ? "You: " : ""}${latest.text}`;
  };

  function renderWelcome() {
    return `<div class="app-frame">
      <section class="welcome-screen" aria-labelledby="welcome-title">
        <div class="welcome-copy">
          <div class="welcome-lockup"><img src="${logo}" alt=""><span>moress</span>${themeButton()}</div>
          <span class="eyebrow">A quieter kind of connection</span>
          <h1 id="welcome-title">Make room for the conversations that matter.</h1>
          <p>Thoughtful one-to-one conversations in a space designed to feel a little more like yours.</p>
          <div class="welcome-actions">
            <button class="primary-button" data-action="enter-preview">Explore the preview</button>
            <button class="secondary-button" data-action="auth" data-mode="signin">Sign in</button>
            <button class="secondary-button" data-action="auth" data-mode="register">Create account</button>
          </div>
          <p class="form-hint welcome-note">Sign in for your account, or explore the local sample preview. Sample data is separate from real accounts.</p>
        </div>
        <div class="welcome-art" aria-hidden="true"><img src="${logo}" alt=""><span class="art-caption">A little more present. A little more Moress.</span></div>
      </section>
    </div>${renderModal()}`;
  }

  function renderAuthenticated() {
    return renderAuthenticatedApp();
  }

  function renderPhoneDiscovery() {
    const phone = state.phoneDiscovery;
    const result = phone.searchResult;
    const requests = phone.requests.length
      ? phone.requests.map(request => {
        const incoming = request.direction === "incoming";
        const label = request.username ? `@${request.username}` : "";
        const status = request.status === "pending"
          ? (incoming ? "Wants to connect" : "Request sent")
          : request.status === "accepted"
            ? "Accepted · ready to chat"
            : "Declined";
        return `<article class="phone-request-row">
          <div><strong>${escapeHtml(request.display_name)}</strong>${label ? `<span>${escapeHtml(label)}</span>` : ""}<small>${escapeHtml(status)}</small></div>
          ${incoming && request.status === "pending" ? `<div class="phone-request-actions"><button class="secondary-button" data-action="respond-phone-request" data-id="${escapeHtml(request.request_id)}" data-accept="false">Decline</button><button class="primary-button" data-action="respond-phone-request" data-id="${escapeHtml(request.request_id)}" data-accept="true">Accept</button></div>` : ""}
          ${request.status === "accepted" ? `<div class="phone-request-actions"><button class="primary-button" data-action="start-phone-conversation" data-other-user-id="${escapeHtml(request.other_user_id)}">Open chat</button></div>` : ""}
        </article>`;
      }).join("")
      : `<p class="form-hint">No contact requests yet.</p>`;

    return `<section class="phone-discovery" aria-labelledby="phone-discovery-title">
      <h2 id="phone-discovery-title">Find people by phone</h2>
      <p class="phone-discovery-copy">Email remains your sign-in. Phone numbers are optional, unverified, and never shown in search results. No SMS is sent.</p>
      ${phone.error ? `<p class="form-hint" role="alert">${escapeHtml(phone.error)}</p>` : ""}
      <form id="phone-discovery-form">
        <div class="form-field"><label for="phone-discovery-number">Your phone number</label><input id="phone-discovery-number" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+15551234567" maxlength="40" value="${escapeHtml(phone.phoneDraft)}" ${phone.saving || phone.loading ? "disabled" : ""} required></div>
        <p class="form-hint">Include your country code (for example, +1). Saving opts you in to exact-number search. This number is not verified.</p>
        <div class="phone-discovery-actions"><button class="primary-button" type="submit" ${phone.saving || phone.loading ? "disabled" : ""}>${phone.saving ? "Saving…" : phone.phoneNumber ? "Update discoverable number" : "Save and opt in"}</button>${phone.phoneNumber ? `<button class="secondary-button" type="button" data-action="remove-phone-discovery" ${phone.saving || phone.loading ? "disabled" : ""}>Remove number</button>` : ""}</div>
      </form>
      <form id="phone-search-form">
        <div class="form-field"><label for="phone-search-number">Search an exact phone number</label><input id="phone-search-number" name="phone" type="tel" inputmode="tel" autocomplete="off" placeholder="+15551234567" maxlength="40" value="${escapeHtml(phone.searchPhone)}" ${phone.searching || phone.loading ? "disabled" : ""} required></div>
        <div class="phone-discovery-actions"><button class="secondary-button" type="submit" ${phone.searching || phone.loading ? "disabled" : ""}>${phone.searching ? "Searching…" : "Search"}</button></div>
      </form>
      ${phone.message ? `<p class="form-hint" role="status">${escapeHtml(phone.message)}</p>` : ""}
      ${result ? `<div class="phone-search-result"><div><strong>${escapeHtml(result.display_name)}</strong>${result.username ? `<span>@${escapeHtml(result.username)}</span>` : ""}</div><button class="primary-button" data-action="send-phone-request" ${phone.searching ? "disabled" : ""}>Send request</button></div>` : ""}
      <div class="phone-requests"><h3>Contact requests</h3>${requests}</div>
    </section>`;
  }

  function liveInitials(name = "") {
    return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || "").join("").toUpperCase() || "M";
  }

  function liveAvatar(name, extraClass = "") {
    return `<span class="avatar avatar-live ${extraClass}" aria-hidden="true">${escapeHtml(liveInitials(name))}</span>`;
  }

  function formatLiveTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const now = new Date();
    if (date.toDateString() === now.toDateString()) {
      return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
    }
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
  }

  function renderLiveChatRows() {
    const search = state.chatSearch.toLowerCase();
    const filtered = state.live.conversations.filter(conversation =>
      `${conversation.display_name} ${conversation.last_message_body || ""}`.toLowerCase().includes(search)
    );

    if (state.live.loadingConversations) {
      return `<div class="empty-state" role="status">Loading your conversations…</div>`;
    }
    if (state.live.error && !state.live.conversations.length) {
      return `<div class="empty-state" role="alert">${escapeHtml(state.live.error)}</div>`;
    }
    if (!state.live.conversations.length) {
      return `<div class="empty-state">No conversations yet. Open Account &amp; discovery to find someone.</div>`;
    }
    if (!filtered.length) {
      return `<div class="empty-state">No conversations match “${escapeHtml(state.chatSearch)}”.</div>`;
    }

    return filtered.map(conversation => {
      const selected = conversation.conversation_id === state.live.selectedConversationId;
      const preview = conversation.last_message_body || "No messages yet";
      return `<button class="chat-row ${selected ? "selected" : ""}" data-action="select-live-chat" data-id="${escapeHtml(conversation.conversation_id)}" aria-current="${selected ? "true" : "false"}">
        ${liveAvatar(conversation.display_name)}
        <span class="chat-copy">
          <span class="chat-meta"><span class="chat-name">${escapeHtml(conversation.display_name)}</span><span class="chat-time">${escapeHtml(formatLiveTime(conversation.last_message_at))}</span></span>
          <span class="chat-meta"><span class="chat-preview">${escapeHtml(preview)}</span>${conversation.unread_count ? `<span class="chat-unread">${escapeHtml(conversation.unread_count)}</span>` : ""}</span>
        </span>
      </button>`;
    }).join("");
  }

  function renderLiveChatsPanel() {
    return `<aside class="chats-panel panel" aria-label="Chats">
      <header class="chats-top">
        <div class="chats-brand-row"><div class="brand-lockup"><img src="${logo}" alt=""><span class="wordmark">moress</span></div><span class="eyebrow">Private</span></div>
        <div class="chats-title-row"><h1>Chats</h1><div class="header-actions">
          <button class="icon-button" data-action="show-account" aria-label="Account and discovery" title="Account and discovery">${icon("settings")}</button>
          <button class="icon-button" data-action="focus-chat-search" aria-label="Search conversations" title="Search conversations">${icon("search")}</button>
          ${themeButton()}
        </div></div>
      </header>
      <div class="demo-note live-note"><span class="demo-dot"></span><span>Private one-to-one conversations</span></div>
      <div class="chat-search-wrap"><label class="search-field">${icon("search")}<input id="chat-search" type="search" value="${escapeHtml(state.chatSearch)}" placeholder="Search conversations" aria-label="Search conversations"></label></div>
      <div class="chat-list" aria-label="Conversation list">${renderLiveChatRows()}</div>
      <footer class="chats-footer">${escapeHtml(state.auth.profile?.display_name || "Your account")}</footer>
    </aside>`;
  }

  function renderLiveMessage(message) {
    const outgoing = message.sender_id === state.auth.user?.id;
    return `<article class="message-row ${outgoing ? "outgoing" : "incoming"}" data-message-id="${escapeHtml(message.message_id)}">
      <div class="message-bubble"><p>${escapeHtml(message.body)}</p><div class="message-time-row"><span>${escapeHtml(formatLiveTime(message.created_at))}</span></div></div>
    </article>`;
  }

  function renderLiveConversation() {
    const conversation = state.live.conversations.find(item => item.conversation_id === state.live.selectedConversationId);
    if (!conversation) {
      return `<section class="conversation-panel panel" aria-label="Conversation"><div class="empty-state">${state.live.loadingConversations ? "Loading your conversations…" : "Choose a conversation or find someone from Account &amp; discovery."}</div></section>`;
    }

    const messages = state.live.messages[conversation.conversation_id] || [];
    const filtered = state.messageFilter.trim()
      ? messages.filter(message => message.body.toLowerCase().includes(state.messageFilter.toLowerCase()))
      : messages;
    const liveStatus = state.live.realtimeStatus === "connected"
      ? "Live updates connected"
      : state.live.realtimeStatus === "connecting"
        ? "Connecting to live updates…"
        : "Private conversation";

    return `<section class="conversation-panel panel" aria-label="Conversation with ${escapeHtml(conversation.display_name)}">
      <header class="conversation-header">
        <button class="icon-button mobile-back" data-action="mobile-back" aria-label="Back to chats">${icon("back")}</button>
        <div class="contact-heading">
          ${liveAvatar(conversation.display_name)}
          <div><div class="contact-name-line"><h2>${escapeHtml(conversation.display_name)}</h2></div><span class="live-status">${escapeHtml(liveStatus)}</span></div>
        </div>
        <div class="header-actions">
          <button class="icon-button" data-action="search-messages" aria-label="Search this conversation" title="Search this conversation">${icon("search")}</button>
          ${themeButton()}
        </div>
      </header>
      <div class="conversation-search ${state.messageSearchOpen ? "visible" : ""}">
        <label class="search-field">${icon("search")}<input id="message-search" type="search" value="${escapeHtml(state.messageFilter)}" placeholder="Search in this conversation" aria-label="Search in this conversation"></label>
      </div>
      ${state.live.error ? `<p class="live-error" role="alert">${escapeHtml(state.live.error)}</p>` : ""}
      <div class="message-area" id="message-area" role="log" aria-live="polite" aria-relevant="additions text" aria-label="Messages">
        ${state.live.hasMore[conversation.conversation_id] ? `<button class="link-button load-older" data-action="load-older-messages" ${state.live.loadingOlder ? "disabled" : ""}>${state.live.loadingOlder ? "Loading…" : "Load older messages"}</button>` : ""}
        ${state.live.loadingMessages && !messages.length ? `<div class="empty-state" role="status">Loading messages…</div>` : ""}
        ${filtered.length ? filtered.map(renderLiveMessage).join("") : `<div class="empty-state">${state.messageFilter ? "No messages match your search." : messages.length ? "No messages in this view." : "This is the beginning of your conversation. Say hello."}</div>`}
      </div>
      <div class="composer-area">
        <form class="composer" id="composer-form">
          <textarea id="composer-input" rows="1" maxlength="${MESSAGE_BODY_MAX_LENGTH}" placeholder="Write a message…" aria-label="Write a message" ${state.live.sending ? "disabled" : ""}>${escapeHtml(state.live.draft)}</textarea>
          <button type="button" class="icon-button" data-action="emoji" aria-label="Choose emoji" title="Choose emoji">${icon("smile")}</button>
          <button type="submit" class="send-button" aria-label="Send message" title="Send message" ${state.live.sending ? "disabled" : ""}>${icon("send", 17)}</button>
        </form>
        <p class="composer-footnote">Messages sync to your account and are visible only to conversation participants.</p>
      </div>
    </section>`;
  }

  function renderLiveDetails() {
    const conversation = state.live.conversations.find(item => item.conversation_id === state.live.selectedConversationId);
    if (!conversation) return `<aside class="details-panel panel" aria-label="Contact details"></aside>`;
    return `<aside class="details-panel panel" aria-label="Contact details">
      <div class="details-heading"><span>Contact details</span></div>
      <div class="profile-card">
        ${liveAvatar(conversation.display_name, "large")}
        <h2>${escapeHtml(conversation.display_name)}</h2>
        ${conversation.username ? `<span class="profile-handle">@${escapeHtml(conversation.username)}</span>` : ""}
        <span class="profile-status">Moress contact</span>
      </div>
      <section class="detail-section"><h3>About</h3>
        <div class="detail-line"><span>Conversation</span><span>Private · one-to-one</span></div>
        <div class="detail-line"><span>Messages</span><span>Synced to your account</span></div>
      </section>
      <section class="detail-section"><h3>Privacy</h3><button class="link-button" data-action="show-account">Account &amp; discovery</button></section>
    </aside>`;
  }

  function renderLiveSettings() {
    const user = state.auth.user;
    const displayName = state.auth.profile?.display_name || user?.user_metadata?.display_name || "Moress user";
    return `<section class="settings-view panel" aria-labelledby="account-title">
      <header class="settings-header">
        <div><span class="eyebrow">Your account</span><h1 id="account-title">Account &amp; discovery</h1><p class="settings-description">Signed in as ${escapeHtml(displayName)} · ${escapeHtml(user?.email || "")}</p></div>
        <div class="settings-actions">${themeButton()}<button class="icon-button mobile-settings-back" data-action="mobile-settings-back" aria-label="Back to chats">${icon("back")}</button></div>
      </header>
      ${user?.email_confirmed_at ? `<p class="form-hint">Your email is verified.</p>` : `<p class="form-hint">Check your inbox to verify your email address.</p>`}
      ${state.auth.profileError ? `<p class="form-hint" role="alert">Account details could not be loaded. Refresh and try again.</p>` : ""}
      ${state.live.error ? `<p class="form-hint" role="alert">${escapeHtml(state.live.error)}</p>` : ""}
      ${renderPhoneDiscovery()}
      <div class="settings-actions"><button class="secondary-button" data-action="sign-out">Sign out</button></div>
    </section>`;
  }

  function renderAuthenticatedApp() {
    const mobileClass = state.mobileView === "chat" ? "mobile-chat-open" : state.mobileView === "settings" ? "mobile-settings-open" : "";
    const initials = liveInitials(state.auth.profile?.display_name || state.auth.user?.email || "");
    return `<div class="app-frame"><div class="workspace ${mobileClass}">
      <aside class="nav-rail panel" aria-label="Main navigation">
        <button class="brand-button" data-action="show-chats" aria-label="Moress chats" title="Chats"><img src="${logo}" alt=""></button>
        <nav class="rail-nav" aria-label="Navigation">
          <button class="nav-button ${state.screen === "app" ? "is-active" : ""}" data-action="show-chats" aria-label="Chats" title="Chats">${icon("chat")}</button>
          <button class="nav-button ${state.screen === "privacy" ? "is-active" : ""}" data-action="show-account" aria-label="Account and discovery" title="Account and discovery">${icon("settings")}</button>
          ${themeButton()}
        </nav>
        <span class="rail-spacer"></span><button class="avatar rail-profile" data-action="show-account" aria-label="Open your account">${escapeHtml(initials)}</button>
      </aside>
      ${renderLiveChatsPanel()}
      ${state.screen === "privacy" ? renderLiveSettings() : `${renderLiveConversation()}${renderLiveDetails()}`}
    </div></div>${renderModal()}`;
  }

  function renderChatRows() {
    const filtered = contacts.filter(contact => {
      const haystack = `${contact.name} ${latestPreview(contact)}`.toLowerCase();
      return haystack.includes(state.chatSearch.toLowerCase());
    }).sort((a, b) => (b.activity || 0) - (a.activity || 0));
    if (!contacts.length) return `<div class="empty-state">No conversations yet. Contact discovery is not available in this release.</div>`;
    if (!filtered.length) return `<div class="empty-state">No conversations match “${escapeHtml(state.chatSearch)}”.</div>`;
    return filtered.map(contact => `<button class="chat-row ${contact.id === state.selected ? "selected" : ""}" data-action="select-chat" data-id="${contact.id}" aria-current="${contact.id === state.selected ? "true" : "false"}">
      ${avatarMarkup(contact)}
      <span class="chat-copy">
        <span class="chat-meta"><span class="chat-name">${escapeHtml(contact.name)}</span><span class="chat-time">${escapeHtml(contact.time)}</span></span>
        <span class="chat-meta"><span class="chat-preview">${escapeHtml(latestPreview(contact))}</span>${contact.unread ? `<span class="chat-unread">${contact.unread}</span>` : ""}</span>
      </span>
      <span class="presence ${contact.online ? "" : "offline"}" title="Sample ${contact.online ? "online" : "offline"} status — preview only" aria-label="Sample ${contact.online ? "online" : "offline"} status"></span>
    </button>`).join("");
  }

  function renderChatsPanel() {
    return `<aside class="chats-panel panel" aria-label="Chats">
      <header class="chats-top">
        <div class="chats-brand-row"><div class="brand-lockup"><img src="${logo}" alt=""><span class="wordmark">moress</span></div><span class="eyebrow">Preview</span></div>
        <div class="chats-title-row"><h1>Chats</h1><div class="header-actions">
          <button class="icon-button" data-action="show-privacy" aria-label="Privacy settings" title="Privacy settings">${icon("settings")}</button>
          <button class="icon-button" data-action="focus-chat-search" aria-label="Search conversations" title="Search conversations">${icon("search")}</button>
          ${themeButton()}
        </div></div>
      </header>
      <div class="demo-note"><span class="demo-dot"></span><span>Preview only · try a chat, message actions, or privacy settings. Nothing is sent.</span></div>
      <div class="chat-search-wrap"><label class="search-field">${icon("search")}<input id="chat-search" type="search" value="${escapeHtml(state.chatSearch)}" placeholder="Search conversations" aria-label="Search conversations"></label></div>
      <div class="chat-list" aria-label="Conversation list">${renderChatRows()}</div>
      <footer class="chats-footer"><span class="presence"></span> Sample online status · demo only</footer>
    </aside>`;
  }

  function renderMessage(message) {
    const outgoing = message.from === "me";
    const contact = activeContact();
    const body = message.file
      ? `<button class="attachment-card" data-action="attachment-info" type="button" aria-label="Open sample preview for ${escapeHtml(message.file.name)}"><span class="file-type ${message.file.format === "doc" ? "doc" : ""}">${escapeHtml(message.file.type)}</span><span class="attachment-copy"><span class="attachment-name">${escapeHtml(message.file.name)}</span><span class="attachment-hint">Open sample preview · local only</span></span>${icon("arrow", 13)}</button>`
      : `<p>${escapeHtml(message.text)}</p>`;
    const quote = message.replyTo ? `<div class="reply-quote">${escapeHtml(message.replyTo)}</div>` : "";
    const reaction = message.reaction ? `<span class="reaction-chip">${escapeHtml(message.reaction)}</span>` : "";
    const receipt = outgoing ? `<span class="receipt ${message.status === "read" && state.privacy.readReceipts ? "read" : ""}" aria-label="Sample ${message.status || "sent"} status" title="Sample ${message.status || "sent"} status — preview only"><i></i><i></i></span>` : "";
    return `<article class="message-row ${outgoing ? "outgoing" : "incoming"}" data-message-id="${message.id}">
      ${outgoing ? `<div class="message-tools"><button class="icon-button" data-action="message-menu" data-id="${message.id}" aria-label="Actions for this message">${icon("more")}</button></div>` : ""}
      <div class="message-bubble">${quote}${body}<div class="message-time-row"><span>${escapeHtml(message.edited ? `${message.time} · edited` : message.time)}</span>${receipt}</div>${reaction}</div>
      ${!outgoing ? `<div class="message-tools"><button class="icon-button" data-action="message-menu" data-id="${message.id}" aria-label="Actions for this message">${icon("more")}</button></div>` : ""}
    </article>`;
  }

  function renderConversation() {
    const contact = activeContact();
    if (!contact) return `<section class="conversation-panel panel"><div class="empty-state">No conversation selected.</div></section>`;
    const messagesToShow = activeMessages().filter(message => {
      if (!state.messageFilter.trim()) return true;
      return `${message.text || ""} ${message.file?.name || ""}`.toLowerCase().includes(state.messageFilter.toLowerCase());
    });
    const latestContactMessage = activeMessages().filter(message => message.from === contact.id).at(-1);
    return `<section class="conversation-panel panel" aria-label="Conversation with ${escapeHtml(contact.name)}">
      <header class="conversation-header">
        <button class="icon-button mobile-back" data-action="mobile-back" aria-label="Back to chats">${icon("back")}</button>
        <div class="contact-heading">
            ${avatarMarkup(contact)}
            <div><div class="contact-name-line"><h2>${escapeHtml(contact.name)}</h2></div><span class="online-label">${contact.online ? "Online · sample" : "Offline · sample"}</span></div>
        </div>
        <div class="header-actions">
          <button class="icon-button" data-action="search-messages" aria-label="Search this conversation" title="Search this conversation">${icon("search")}</button>
          <button class="icon-button" data-action="contact-details" aria-label="Open contact details" title="Contact details">${icon("info")}</button>
          <button class="icon-button" data-action="chat-management" aria-label="Conversation management" title="Conversation management">${icon("more")}</button>
          ${themeButton()}
          ${contact.online ? `<span class="header-presence" title="Sample online status — preview only" aria-label="Sample online status"></span>` : ""}
        </div>
      </header>
      <div class="conversation-search ${state.messageSearchOpen ? "visible" : ""}">
        <label class="search-field">${icon("search")}<input id="message-search" type="search" value="${escapeHtml(state.messageFilter)}" placeholder="Search in this conversation" aria-label="Search in this conversation"></label>
      </div>
      <div class="message-area" id="message-area" role="log" aria-live="polite" aria-relevant="additions text" aria-label="Messages">
        <div class="date-divider">Today</div>
        <div class="sample-label">Sample conversation · not connected to a messaging service</div>
        ${messagesToShow.length ? messagesToShow.map(renderMessage).join("") : `<div class="empty-state">${state.messageFilter ? "No messages match your search." : "This conversation is clear in your local preview."}</div>`}
        ${contact.typing && activeMessages().length ? `<div class="typing-preview" aria-label="Sample typing indicator"><span class="typing-dots"><i></i><i></i><i></i></span> Sample typing indicator · preview only</div>` : ""}
      </div>
      <div class="reply-preview ${state.replyTo ? "visible" : ""}"><span><strong>Replying to ${escapeHtml(contact.name)}</strong>${escapeHtml(state.replyTo?.text || "")}</span><button class="icon-button" data-action="cancel-reply" aria-label="Cancel reply">${icon("close", 15)}</button></div>
      <div class="composer-area">
        ${state.pendingFile ? `<div class="reply-preview visible"><span><strong>Attached for local preview only</strong>${escapeHtml(state.pendingFile.name)}</span><button class="icon-button" data-action="remove-file" aria-label="Remove attachment">${icon("close", 15)}</button></div>` : ""}
        <form class="composer" id="composer-form">
          <button type="button" class="icon-button file-action" data-action="attach" aria-label="Attach a PDF or Word document" title="Attach PDF or Word document">${icon("attach")}</button>
          <textarea id="composer-input" rows="1" placeholder="Write a message…" aria-label="Write a message"></textarea>
          <button type="button" class="icon-button" data-action="emoji" aria-label="Choose emoji" title="Choose emoji">${icon("smile")}</button>
          <button type="submit" class="send-button" aria-label="Send in local preview" title="Add message to this local preview">${icon("send", 17)}</button>
        </form>
        <p class="composer-footnote">Messages and attachments stay in this browser preview only.</p>
      </div>
    </section>`;
  }

  function renderDetails() {
    const contact = activeContact();
    if (!contact) return `<aside class="details-panel panel" aria-label="Contact details"></aside>`;
    const docs = activeMessages().filter(message => message.file).slice(-2);
    return `<aside class="details-panel panel" aria-label="Contact details">
      <div class="details-heading"><span>Contact details</span></div>
      <div class="profile-card">
        <button class="avatar-picker" data-action="choose-photo" aria-label="Change ${escapeHtml(contact.name)} sample photo">
          ${avatarMarkup(contact, "large")}
          <span class="avatar-edit-icon">${icon("camera", 14)}</span>
        </button>
        <h2>${escapeHtml(contact.name)}</h2><span class="profile-handle">${escapeHtml(contact.handle)}</span>
        <span class="profile-status">${contact.online ? `<span class="presence" title="Sample online status — preview only"></span>Online · sample` : "Offline · sample"}</span>
        <span class="photo-local-note">Sample photo only · not uploaded</span>
      </div>
      <section class="detail-section"><h3>About</h3>
        <div class="detail-line"><span>Availability</span><span>Sample data</span></div>
      </section>
      <section class="detail-section"><h3>Shared documents</h3>
        ${docs.length ? docs.map(message => `<button class="shared-doc" data-action="attachment-info"><span class="file-type ${message.file.format === "doc" ? "doc" : ""}">${escapeHtml(message.file.type)}</span><span class="shared-doc-name">${escapeHtml(message.file.name)}</span></button>`).join("") : `<div class="detail-line"><span>No shared documents</span></div>`}
      </section>
      <section class="detail-section"><h3>Preview controls</h3><button class="link-button" data-action="show-privacy">Privacy settings</button></section>
    </aside>`;
  }

  function renderSettings() {
    const settingRow = (key, label, help) => `<div class="setting-row"><div><div class="setting-label">${label}</div><div class="setting-help">${help}</div></div><select class="setting-select" data-setting="${key}" aria-label="${label}">
      ${["Everyone", "My Contacts", "Nobody"].map(option => `<option ${state.privacy[key] === option ? "selected" : ""}>${option}</option>`).join("")}
    </select></div>`;
    return `<section class="settings-view panel" aria-labelledby="privacy-title">
      <header class="settings-header">
        <div><span class="eyebrow">Preview preferences</span><h1 id="privacy-title">Privacy</h1><p class="settings-description">Explore the privacy options planned for Moress. Changes are temporary and do not affect the sample conversations.</p></div>
        <div class="settings-actions">${themeButton()}<button class="icon-button mobile-settings-back" data-action="mobile-settings-back" aria-label="Back to chats">${icon("back")}</button></div>
      </header>
      <section class="settings-card"><h2>Who can see your status</h2><p>Choose who may see your Online Status.</p>
        ${settingRow("online", "Online Status", "Controls the online indicator others may see.")}
      </section>
      <section class="settings-card"><h2>Read receipts</h2><p>Turn read receipts off independently. Delivery status remains separate.</p>
        <div class="setting-row"><div><div class="setting-label">Send read receipts</div><div class="setting-help">Preview display only; no real receipts are sent.</div></div><button class="toggle" role="switch" aria-checked="${state.privacy.readReceipts}" data-action="toggle-receipts" aria-label="Send read receipts"></button></div>
      </section>
      <p class="settings-local-note">These controls demonstrate the options only. Changes are temporary and do not affect sample contacts or connect to a messaging service.</p>
    </section>`;
  }

  function renderModal() {
    if (!state.modal) return "";
    const modal = state.modal;
    let content = "";
    if (modal.type === "auth") {
      const register = modal.mode === "register";
      content = `<div class="modal-head"><div><span class="eyebrow">Email account</span><h2>${register ? "Create an account" : "Sign in"}</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div>
        <form id="auth-form" data-mode="${modal.mode}">
          ${register ? `<div class="form-field"><label for="auth-name">Display name</label><input id="auth-name" name="displayName" type="text" autocomplete="name" placeholder="Your name" maxlength="80" required></div>` : ""}
          <div class="form-field"><label for="auth-email">Email address</label><input id="auth-email" name="email" type="email" autocomplete="email" placeholder="you@example.com" required></div>
          <div class="form-field"><label for="auth-password">Password</label><input id="auth-password" name="password" type="password" autocomplete="${register ? "new-password" : "current-password"}" placeholder="Password" ${register ? 'minlength="12"' : ""} required></div>
          ${register ? `<p class="form-hint">Use at least 12 characters. We’ll send a verification email before your account can sign in.</p>` : `<button type="button" class="link-button" data-action="auth-forgot">Forgot password?</button>`}
          <p id="auth-error" class="form-hint" role="alert" hidden></p>
          <div class="modal-actions"><button type="button" class="secondary-button" data-action="close-modal">Cancel</button><button class="primary-button" type="submit">${register ? "Create account" : "Sign in"}</button></div>
        </form>`;
    } else if (modal.type === "forgot-password") {
      content = `<div class="modal-head"><div><span class="eyebrow">Account recovery</span><h2>Reset your password</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div>
        <p class="modal-copy">Enter your email and, if an account can be recovered, we’ll send a secure reset link.</p>
        <form id="forgot-password-form"><div class="form-field"><label for="recovery-email">Email address</label><input id="recovery-email" name="email" type="email" autocomplete="email" required></div><p id="auth-error" class="form-hint" role="alert" hidden></p><div class="modal-actions"><button type="button" class="secondary-button" data-action="close-modal">Cancel</button><button class="primary-button" type="submit">Send reset link</button></div></form>`;
    } else if (modal.type === "reset-password") {
      content = `<div class="modal-head"><div><span class="eyebrow">Account recovery</span><h2>Choose a new password</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div>
        <form id="reset-password-form"><div class="form-field"><label for="new-password">New password</label><input id="new-password" name="password" type="password" autocomplete="new-password" minlength="12" required></div><p class="form-hint">Use at least 12 characters.</p><p id="auth-error" class="form-hint" role="alert" hidden></p><div class="modal-actions"><button class="primary-button" type="submit">Update password</button></div></form>`;
    } else if (modal.type === "auth-result") {
      content = `<div class="modal-head"><div><span class="eyebrow">Account update</span><h2>${escapeHtml(modal.title)}</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div><p class="modal-copy">${escapeHtml(modal.copy)}</p><div class="modal-actions"><button class="primary-button" data-action="close-modal">Done</button></div>`;
    } else if (modal.type === "message-menu") {
      const message = findMessage(modal.messageId);
      if (!message) return "";
      const outgoing = message.from === "me";
      content = `<div class="modal-head"><div><span class="eyebrow">Message actions</span><h2>${outgoing ? "Your message" : `Message from ${escapeHtml(activeContact().name)}`}</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div>
        <div class="menu-list">
          <button class="menu-item" data-action="reply-message" data-id="${message.id}">↩ <span>Reply</span></button>
          ${outgoing && !message.file ? `<button class="menu-item" data-action="edit-message" data-id="${message.id}">✎ <span>Edit message</span></button>` : ""}
          <button class="menu-item" data-action="react-message" data-id="${message.id}">♡ <span>React with emoji</span></button>
          <button class="menu-item" data-action="forward-message" data-id="${message.id}">↗ <span>Forward</span></button>
          <button class="menu-item" data-action="message-info" data-id="${message.id}">ⓘ <span>Message info</span></button>
          ${outgoing ? `<button class="menu-item danger" data-action="delete-message" data-id="${message.id}">⌫ <span>Delete for everyone</span></button>` : ""}
        </div>`;
    } else if (modal.type === "confirm") {
      content = `<div class="modal-head"><div><span class="eyebrow">Please confirm</span><h2>${escapeHtml(modal.title)}</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div>
        <p class="modal-copy">${escapeHtml(modal.copy)}</p>
        <div class="modal-actions"><button class="secondary-button" data-action="close-modal">Cancel</button><button class="primary-button danger-button" data-action="confirm-operation" data-operation="${modal.operation}" ${modal.messageId ? `data-id="${modal.messageId}"` : ""}>${escapeHtml(modal.confirmLabel || "Confirm")}</button></div>`;
    } else if (modal.type === "info") {
      const message = findMessage(modal.messageId);
      const outgoing = message?.from === "me";
      content = `<div class="modal-head"><div><span class="eyebrow">Local preview</span><h2>Message info</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div>
        <p class="modal-copy">${message?.file ? escapeHtml(message.file.name) : escapeHtml(message?.text || "")}</p>
        <div class="info-list"><div class="info-row"><span>Added to preview</span><strong>${escapeHtml(message?.time || "—")}</strong></div><div class="info-row"><span>Direction</span><strong>${outgoing ? "Sent" : "Received"} · sample</strong></div><div class="info-row"><span>Delivery</span><strong>${outgoing ? escapeHtml(message.status || "Local only") : "Sample only"}</strong></div><div class="info-row"><span>Read status</span><strong>${outgoing && state.privacy.readReceipts ? "Sample status only" : "Not available"}</strong></div></div>
        <p class="form-hint">No delivery or read receipt was sent to or received from a service.</p>`;
    } else if (modal.type === "emoji") {
      content = `<div class="modal-head"><div><span class="eyebrow">A little expression</span><h2>Choose an emoji</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div><div class="emoji-grid">${["🤍","✨","😊","😂","🌷","❤️","🙌","👍","🥹","☀️","🎉","💜"].map(emoji => `<button class="emoji-choice" data-action="choose-emoji" data-emoji="${emoji}" aria-label="${emoji}">${emoji}</button>`).join("")}</div>`;
    } else if (modal.type === "forward") {
      const message = findMessage(modal.messageId);
      content = `<div class="modal-head"><div><span class="eyebrow">Local preview</span><h2>Forward message</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div><p class="modal-copy">Choose a sample conversation. Forwarding only adds a copy to this browser preview.</p><div class="menu-list">${contacts.filter(contact => contact.id !== state.selected).map(contact => `<button class="menu-item" data-action="confirm-forward" data-id="${contact.id}" data-message="${escapeHtml(message?.id || "")}"><span class="avatar tiny ${contact.avatar}">${contact.initials}</span>${escapeHtml(contact.name)}</button>`).join("")}</div>`;
    } else if (modal.type === "attachment") {
      content = `<div class="modal-head"><div><span class="eyebrow">Sample document</span><h2>Attachment preview</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div><p class="modal-copy">This is a sample file reference. It is not stored remotely and no upload or download service is connected.</p><div class="info-row"><span>Supported demo formats</span><strong>PDF · Word</strong></div>`;
    } else if (modal.type === "info-contact") {
      const contact = contacts.find(item => item.id === modal.contactId);
      if (!contact) return "";
      content = `<div class="modal-head"><div><span class="eyebrow">Sample profile</span><h2>${escapeHtml(contact.name)}</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div>
        <div class="profile-card"><button class="avatar-picker" data-action="choose-photo" aria-label="Change ${escapeHtml(contact.name)} sample photo">${avatarMarkup(contact, "large")}<span class="avatar-edit-icon">${icon("camera", 14)}</span></button><span class="profile-handle">${escapeHtml(contact.handle)}</span><span class="profile-status">${contact.online ? `<span class="presence" title="Sample online status — preview only"></span>Online · sample` : "Offline · sample"}</span><span class="photo-local-note">Sample photo only · not uploaded</span></div>
        <div class="info-list"><div class="info-row"><span>Presence</span><strong>Sample data · preview only</strong></div></div>
        <p class="form-hint">Profile details and photo are illustrative sample data, not live contact information.</p>`;
    } else if (modal.type === "chat-management") {
      content = `<div class="modal-head"><div><span class="eyebrow">This conversation</span><h2>Manage chat</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div>
        <p class="modal-copy">These actions affect this local preview only. They do not change another participant’s copy.</p>
        <div class="menu-list">
          <button class="menu-item" data-action="ask-clear-chat">⌫ <span>Clear Chat</span></button>
          <button class="menu-item danger" data-action="ask-delete-conversation">× <span>Delete Conversation</span></button>
        </div>`;
    } else if (modal.type === "welcome") {
      content = `<div class="modal-head"><div><span class="eyebrow">Local preview</span><h2>Return to welcome?</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div><p class="modal-copy">Your sample conversations are only held in this browser session. Leaving the preview does not sign you out of a real account.</p><div class="modal-actions"><button class="secondary-button" data-action="close-modal">Stay here</button><button class="primary-button" data-action="go-welcome">Return to welcome</button></div>`;
    } else if (modal.type === "edit") {
      const message = findMessage(modal.messageId);
      content = `<div class="modal-head"><div><span class="eyebrow">Your message</span><h2>Edit message</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div>
        <form id="edit-form"><div class="form-field"><label for="edit-text">Message</label><textarea id="edit-text" required>${escapeHtml(message?.text || "")}</textarea></div><p class="form-hint">Only the latest version will be shown. This edit applies to this local preview only.</p><div class="modal-actions"><button type="button" class="secondary-button" data-action="close-modal">Cancel</button><button class="primary-button" type="submit">Save edit</button></div></form>`;
    }
    content = content.replace("<h2", '<h2 id="modal-title"');
    return `<div class="modal-backdrop" data-action="backdrop-close"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">${content}</section></div>`;
  }

  function renderApp() {
    const mobileClass = state.mobileView === "chat" ? "mobile-chat-open" : state.mobileView === "settings" ? "mobile-settings-open" : "";
    return `<div class="app-frame"><div class="workspace ${mobileClass}">
      <aside class="nav-rail panel" aria-label="Main navigation">
        <button class="brand-button" data-action="welcome" aria-label="Moress welcome" title="Welcome">${`<img src="${logo}" alt="">`}</button>
        <nav class="rail-nav" aria-label="Navigation">
          <button class="nav-button ${state.screen === "app" ? "is-active" : ""}" data-action="show-chats" aria-label="Chats" title="Chats">${icon("chat")}</button>
          <button class="nav-button ${state.screen === "privacy" ? "is-active" : ""}" data-action="show-privacy" aria-label="Privacy settings" title="Privacy settings">${icon("settings")}</button>
          ${themeButton()}
        </nav>
        <span class="rail-spacer"></span><button class="avatar rail-profile" data-action="show-privacy" aria-label="Open preview settings">ME</button>
      </aside>
      ${renderChatsPanel()}
      ${state.screen === "privacy" ? renderSettings() : `${renderConversation()}${renderDetails()}`}
    </div></div>${renderModal()}`;
  }

  function render() {
    document.documentElement.dataset.theme = state.theme;
    const themeMeta = $('meta[name="theme-color"]');
    if (themeMeta) themeMeta.content = state.theme === "dark" ? "#170d29" : "#f5f2f9";
    $("#app").innerHTML = state.auth.user
      ? renderAuthenticated()
      : state.screen === "welcome" ? renderWelcome() : renderApp();
    if (state.modal) {
      requestAnimationFrame(() => {
        const target = $(".modal input:not([type=hidden]), .modal textarea, .modal [data-action]:not([data-action=close-modal])") || $(".modal [data-action=close-modal]");
        target?.focus();
      });
    }
  }
  function showToast(message) {
    $(".toast")?.remove();
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.textContent = message;
    document.body.append(toast);
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.remove(), 3000);
  }
  function findMessage(id) { return activeMessages().find(message => message.id === id); }
  function closeModal() { state.modal = null; render(); }
  function focusComposer() {
    render();
    $("#composer-input")?.focus();
  }
  function updateConversationList() {
    const scroll = $("#message-area");
    const atBottom = !scroll || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80;
    render();
    if (atBottom) {
      const next = $("#message-area");
      if (next) next.scrollTop = next.scrollHeight;
    }
  }

  function messagingErrorMessage(error) {
    if (error?.code === "PGRST202" || error?.code === "42883") {
      return "Messaging is not set up yet. Apply the direct messaging database migration, then refresh.";
    }
    return error instanceof Error && error.message
      ? error.message
      : "Messaging could not be completed. Try again.";
  }

  function removeLiveChannel() {
    const channel = state.live.channel;
    state.live.channel = null;
    if (!channel) return;
    void getSupabaseClient().removeChannel(channel).then(status => {
      if (status !== "ok") console.warn("Supabase Realtime channel removal returned:", status);
    }).catch(error => {
      console.error("Could not remove the Supabase Realtime channel.", error);
    });
  }

  function mergeLiveMessages(conversationId, incomingMessages) {
    const current = state.live.messages[conversationId] || [];
    const messagesById = new Map(current.map(message => [message.message_id, message]));
    incomingMessages.forEach(message => messagesById.set(message.message_id, message));
    state.live.messages[conversationId] = [...messagesById.values()].sort((a, b) => {
      const timeDifference = Date.parse(a.created_at) - Date.parse(b.created_at);
      return timeDifference || a.message_id.localeCompare(b.message_id);
    });
  }

  async function refreshLiveConversations(userId = state.auth.user?.id, showLoading = false) {
    if (!userId) return;
    if (showLoading) state.live.loadingConversations = true;
    try {
      const conversations = await listMyConversations(getSupabaseClient());
      if (state.auth.user?.id !== userId) return;
      state.live.conversations = conversations;
      if (state.live.selectedConversationId && !conversations.some(item => item.conversation_id === state.live.selectedConversationId)) {
        state.live.selectedConversationId = "";
        state.live.messages = {};
        removeLiveChannel();
      }
      state.live.error = "";
      state.live.loadingConversations = false;
    } catch (error) {
      if (state.auth.user?.id !== userId) return;
      state.live.error = messagingErrorMessage(error);
      state.live.loadingConversations = false;
      throw error;
    }
  }

  async function fetchLiveMessages(conversationId, userId, cursor = null) {
    const messages = await listConversationMessages(getSupabaseClient(), conversationId, cursor);
    if (state.auth.user?.id !== userId || state.live.selectedConversationId !== conversationId) return [];
    mergeLiveMessages(conversationId, messages);
    state.live.hasMore[conversationId] = messages.length === 50;
    return messages;
  }

  async function handleLiveMessage(message, conversationId, userId) {
    if (
      !message?.message_id
      || state.auth.user?.id !== userId
      || state.live.selectedConversationId !== conversationId
    ) return;

    const scroll = $("#message-area");
    const atBottom = !scroll || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80;
    mergeLiveMessages(conversationId, [message]);
    render();
    if (atBottom) {
      const next = $("#message-area");
      if (next) next.scrollTop = next.scrollHeight;
    }

    try {
      if (message.sender_id !== userId) {
        await markConversationRead(getSupabaseClient(), conversationId);
      }
      await refreshLiveConversations(userId);
      render();
    } catch (error) {
      state.live.error = messagingErrorMessage(error);
      render();
    }
  }

  function subscribeToLiveConversation(conversationId, userId) {
    const channel = subscribeToConversationMessages(
      getSupabaseClient(),
      conversationId,
      message => { void handleLiveMessage(message, conversationId, userId); },
      (status, error) => {
        if (
          state.auth.user?.id !== userId
          || state.live.selectedConversationId !== conversationId
        ) return;
        if (status === "SUBSCRIBED") {
          state.live.realtimeStatus = "connected";
          void (async () => {
            try {
              await fetchLiveMessages(conversationId, userId);
              await markConversationRead(getSupabaseClient(), conversationId);
              await refreshLiveConversations(userId);
              render();
            } catch (loadError) {
              state.live.error = messagingErrorMessage(loadError);
              render();
            }
          })();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          state.live.realtimeStatus = "disconnected";
          state.live.error = error?.message || "Live updates disconnected. Reopen the chat to reconnect.";
          render();
        }
      }
    );
    state.live.channel = channel;
  }

  async function openLiveConversation(conversationId) {
    if (!state.live.conversations.some(item => item.conversation_id === conversationId)) return;
    const userId = state.auth.user?.id;
    if (!userId) return;

    removeLiveChannel();
    state.live.selectedConversationId = conversationId;
    state.live.loadingMessages = true;
    state.live.realtimeStatus = "connecting";
    state.live.error = "";
    state.live.draft = "";
    state.screen = "app";
    state.mobileView = "chat";
    state.messageFilter = "";
    state.messageSearchOpen = false;
    render();

    try {
      await fetchLiveMessages(conversationId, userId);
      if (state.auth.user?.id !== userId || state.live.selectedConversationId !== conversationId) return;
      state.live.loadingMessages = false;
      subscribeToLiveConversation(conversationId, userId);
      await markConversationRead(getSupabaseClient(), conversationId);
      await refreshLiveConversations(userId);
    } catch (error) {
      if (state.auth.user?.id === userId && state.live.selectedConversationId === conversationId) {
        state.live.error = messagingErrorMessage(error);
        state.live.loadingMessages = false;
        state.live.realtimeStatus = "disconnected";
      }
    }
    render();
    const area = $("#message-area");
    if (area) area.scrollTop = area.scrollHeight;
  }

  async function startConversationFromRequest(otherUserId) {
    const userId = state.auth.user?.id;
    if (!userId || !otherUserId) return;
    state.live.error = "";
    try {
      const conversation = await createOrGetDirectConversation(getSupabaseClient(), otherUserId);
      await refreshLiveConversations(userId);
      state.screen = "app";
      await openLiveConversation(conversation.conversation_id);
    } catch (error) {
      state.live.error = messagingErrorMessage(error);
      render();
    }
  }

  async function loadOlderLiveMessages() {
    const conversationId = state.live.selectedConversationId;
    const userId = state.auth.user?.id;
    const messages = state.live.messages[conversationId] || [];
    const oldest = messages[0];
    if (!conversationId || !userId || !oldest || state.live.loadingOlder) return;

    const scroll = $("#message-area");
    const previousHeight = scroll?.scrollHeight || 0;
    const previousTop = scroll?.scrollTop || 0;
    state.live.loadingOlder = true;
    render();
    try {
      await fetchLiveMessages(conversationId, userId, {
        created_at: oldest.created_at,
        id: oldest.message_id
      });
      state.live.loadingOlder = false;
      render();
      const next = $("#message-area");
      if (next) next.scrollTop = previousTop + next.scrollHeight - previousHeight;
    } catch (error) {
      state.live.loadingOlder = false;
      state.live.error = messagingErrorMessage(error);
      render();
    }
  }

  async function sendLiveMessage(draft = state.live.draft) {
    const conversationId = state.live.selectedConversationId;
    const userId = state.auth.user?.id;
    const body = draft.trim();
    if (!conversationId || !userId || !body || state.live.sending) return;
    if (body.length > MESSAGE_BODY_MAX_LENGTH) {
      state.live.error = `Messages can be up to ${MESSAGE_BODY_MAX_LENGTH} characters.`;
      render();
      return;
    }

    state.live.sending = true;
    state.live.error = "";
    render();
    try {
      const message = await sendConversationMessage(getSupabaseClient(), conversationId, body);
      if (state.auth.user?.id !== userId || state.live.selectedConversationId !== conversationId) return;
      mergeLiveMessages(conversationId, [message]);
      state.live.draft = "";
      state.live.sending = false;
      render();
      const area = $("#message-area");
      if (area) area.scrollTop = area.scrollHeight;
      $("#composer-input")?.focus();
      try {
        await refreshLiveConversations(userId);
        render();
      } catch {
        state.live.error = "Your message was sent, but the conversation list could not refresh.";
        render();
      }
    } catch (error) {
      state.live.error = messagingErrorMessage(error);
      state.live.sending = false;
      render();
      $("#composer-input")?.focus();
    }
  }

  function nextMessageId() { return `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`; }

  function setAuthError(message) {
    const error = $("#auth-error");
    if (!error) {
      showToast(message);
      return;
    }
    error.textContent = message;
    error.hidden = false;
  }

  function phoneDiscoveryErrorMessage(error) {
    if (error?.code === "PGRST202" || error?.code === "42883") {
      return "Phone discovery is not available until its database migration is applied.";
    }
    return error instanceof Error && error.message
      ? error.message
      : "Phone discovery could not be completed. Try again.";
  }

  async function refreshPhoneDiscovery(userId) {
    const supabase = getSupabaseClient();
    const [phoneResult, requestResult] = await Promise.all([
      supabase.rpc("get_my_phone_discovery"),
      supabase.rpc("list_phone_contact_requests")
    ]);
    if (phoneResult.error) throw phoneResult.error;
    if (requestResult.error) throw requestResult.error;
    if (state.auth.user?.id !== userId) return;

    const savedPhone = phoneResult.data?.[0]?.phone_number || "";
    state.phoneDiscovery.phoneNumber = savedPhone;
    state.phoneDiscovery.phoneDraft = savedPhone;
    state.phoneDiscovery.requests = requestResult.data || [];
    state.phoneDiscovery.loading = false;
    state.phoneDiscovery.error = "";
  }

  async function loadAuthenticatedProfile(session) {
    const userId = session?.user?.id;
    removeLiveChannel();
    state.auth.session = session;
    state.auth.user = session?.user || null;
    state.auth.profile = null;
    state.auth.settings = null;
    state.auth.profileError = false;
    state.live = {
      conversations: [],
      selectedConversationId: "",
      messages: {},
      hasMore: {},
      loadingConversations: Boolean(userId),
      loadingMessages: false,
      loadingOlder: false,
      sending: false,
      draft: "",
      error: "",
      realtimeStatus: "",
      channel: null
    };
    state.phoneDiscovery = {
      phoneNumber: "",
      phoneDraft: "",
      searchPhone: "",
      searchResult: null,
      requests: [],
      loading: Boolean(userId),
      saving: false,
      searching: false,
      error: "",
      message: ""
    };

    if (!userId) {
      state.screen = "welcome";
      state.modal = null;
      state.replyTo = null;
      state.pendingFile = null;
      render();
      return;
    }

    state.screen = "app";
    render();

    try {
      const supabase = getSupabaseClient();
      const [profileResult, settingsResult] = await Promise.all([
        supabase.from("profiles").select("display_name, username, avatar_path").eq("id", userId).single(),
        supabase.from("user_settings").select("online_status_visibility, read_receipts_enabled").eq("user_id", userId).single()
      ]);
      if (profileResult.error) throw profileResult.error;
      if (settingsResult.error) throw settingsResult.error;
      if (state.auth.user?.id !== userId) return;
      state.auth.profile = profileResult.data;
      state.auth.settings = settingsResult.data;
    } catch {
      if (state.auth.user?.id !== userId) return;
      state.auth.profileError = true;
    }

    try {
      await refreshPhoneDiscovery(userId);
    } catch (error) {
      if (state.auth.user?.id !== userId) return;
      state.phoneDiscovery.loading = false;
      state.phoneDiscovery.error = phoneDiscoveryErrorMessage(error);
    }

    try {
      await refreshLiveConversations(userId, true);
    } catch (error) {
      if (state.auth.user?.id !== userId) return;
      state.live.error = messagingErrorMessage(error);
    }
    render();
  }

  async function initializeAuth() {
    try {
      const supabase = getSupabaseClient();
      supabase.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY") {
          state.auth.session = session;
          state.auth.user = session?.user || null;
          state.screen = "welcome";
          state.modal = { type: "reset-password" };
          render();
        } else if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
          setTimeout(() => { void loadAuthenticatedProfile(session); }, 0);
        }
      });

      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      await loadAuthenticatedProfile(data.session);
      if (new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") {
        state.modal = { type: "reset-password" };
        render();
      }
    } catch {
      showToast("Could not initialize Supabase. Check the development project URL, publishable key, and network connection.");
    }
  }

  async function savePhoneDiscovery(form) {
    const phoneNumber = String(new FormData(form).get("phone") || "").trim();
    if (!phoneNumber) {
      state.phoneDiscovery.error = "Enter a phone number with its country code.";
      render();
      return;
    }

    state.phoneDiscovery.phoneDraft = phoneNumber;
    state.phoneDiscovery.saving = true;
    state.phoneDiscovery.error = "";
    state.phoneDiscovery.message = "";
    render();

    try {
      const { error } = await getSupabaseClient().rpc("set_my_phone_discovery", {
        p_phone: phoneNumber
      });
      if (error) throw error;
      const normalizedPhone = phoneNumber.replace(/[\s().-]/g, "");
      state.phoneDiscovery.phoneNumber = normalizedPhone;
      state.phoneDiscovery.phoneDraft = normalizedPhone;
      state.phoneDiscovery.message = "Your number is now discoverable by exact match. It is unverified; no SMS was sent.";
    } catch (error) {
      state.phoneDiscovery.error = phoneDiscoveryErrorMessage(error);
    } finally {
      state.phoneDiscovery.saving = false;
      render();
    }
  }

  async function removePhoneDiscovery() {
    state.phoneDiscovery.saving = true;
    state.phoneDiscovery.error = "";
    state.phoneDiscovery.message = "";
    render();

    try {
      const { error } = await getSupabaseClient().rpc("remove_my_phone_discovery");
      if (error) throw error;
      state.phoneDiscovery.phoneNumber = "";
      state.phoneDiscovery.phoneDraft = "";
      state.phoneDiscovery.message = "Your number was removed from phone discovery.";
    } catch (error) {
      state.phoneDiscovery.error = phoneDiscoveryErrorMessage(error);
    } finally {
      state.phoneDiscovery.saving = false;
      render();
    }
  }

  async function searchPhoneDiscovery(form) {
    const phoneNumber = String(new FormData(form).get("phone") || "").trim();
    if (!phoneNumber) {
      state.phoneDiscovery.error = "Enter the full phone number, including its country code.";
      render();
      return;
    }

    state.phoneDiscovery.searchPhone = phoneNumber;
    state.phoneDiscovery.searching = true;
    state.phoneDiscovery.searchResult = null;
    state.phoneDiscovery.error = "";
    state.phoneDiscovery.message = "";
    render();

    try {
      const { data, error } = await getSupabaseClient().rpc("search_phone_discovery", {
        p_phone: phoneNumber
      });
      if (error) throw error;
      state.phoneDiscovery.searchResult = data?.[0] || null;
      if (!state.phoneDiscovery.searchResult) {
        state.phoneDiscovery.message = "No discoverable account was found for that number.";
      }
    } catch (error) {
      state.phoneDiscovery.error = phoneDiscoveryErrorMessage(error);
    } finally {
      state.phoneDiscovery.searching = false;
      render();
    }
  }

  async function sendPhoneContactRequest() {
    const phoneNumber = state.phoneDiscovery.searchPhone.trim();
    if (!phoneNumber || !state.phoneDiscovery.searchResult) return;
    const userId = state.auth.user?.id;
    state.phoneDiscovery.searching = true;
    state.phoneDiscovery.error = "";
    state.phoneDiscovery.message = "";
    render();

    try {
      const { data, error } = await getSupabaseClient().rpc("send_phone_contact_request", {
        p_phone: phoneNumber
      });
      if (error) throw error;
      const recipient = data?.[0];
      if (!recipient) throw new Error("The contact request could not be created.");
      state.phoneDiscovery.searchResult = null;
      state.phoneDiscovery.message = `Request sent to ${recipient.display_name}. They must accept before a conversation can start.`;
      await refreshPhoneDiscovery(userId);
    } catch (error) {
      state.phoneDiscovery.error = phoneDiscoveryErrorMessage(error);
    } finally {
      state.phoneDiscovery.searching = false;
      render();
    }
  }

  async function respondToPhoneRequest(requestId, accept) {
    state.phoneDiscovery.saving = true;
    state.phoneDiscovery.error = "";
    state.phoneDiscovery.message = "";
    render();

    try {
      const { error } = await getSupabaseClient().rpc("respond_phone_contact_request", {
        p_request_id: requestId,
        p_accept: accept
      });
      if (error) throw error;
      await refreshPhoneDiscovery(state.auth.user?.id);
      state.phoneDiscovery.message = accept
        ? "Request accepted. You can now open a private conversation."
        : "Request declined.";
    } catch (error) {
      state.phoneDiscovery.error = phoneDiscoveryErrorMessage(error);
    } finally {
      state.phoneDiscovery.saving = false;
      render();
    }
  }

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    const id = button.dataset.id;
    if (action === "backdrop-close" && event.target === button) { closeModal(); return; }
    if (action === "close-modal") { closeModal(); return; }
    if (state.auth.user) {
      if (action === "show-chats") {
        state.screen = "app"; state.mobileView = "list"; render(); return;
      }
      if (action === "show-account" || action === "show-privacy") {
        state.screen = "privacy"; state.mobileView = "settings"; render(); return;
      }
      if (action === "mobile-settings-back") {
        state.screen = "app"; state.mobileView = "list"; render(); return;
      }
      if (action === "mobile-back") { state.mobileView = "list"; render(); return; }
      if (action === "select-live-chat") { void openLiveConversation(id); return; }
      if (action === "start-phone-conversation") {
        void startConversationFromRequest(button.dataset.otherUserId);
        return;
      }
      if (action === "load-older-messages") { void loadOlderLiveMessages(); return; }
      if (action === "remove-phone-discovery") { void removePhoneDiscovery(); return; }
      if (action === "send-phone-request") { void sendPhoneContactRequest(); return; }
      if (action === "respond-phone-request") {
        void respondToPhoneRequest(id, button.dataset.accept === "true");
        return;
      }
      if (action === "focus-chat-search") { $("#chat-search")?.focus(); return; }
      if (action === "search-messages") {
        state.messageSearchOpen = !state.messageSearchOpen;
        state.messageFilter = "";
        render();
        $("#message-search")?.focus();
        return;
      }
      if (action === "emoji") { state.modal = { type: "emoji" }; render(); return; }
      if (action === "choose-emoji") {
        state.modal = null;
        render();
        const input = $("#composer-input");
        if (input) {
          input.value += button.dataset.emoji;
          state.live.draft = input.value;
          input.focus();
        }
        return;
      }
      if (action === "toggle-theme") {
        state.theme = state.theme === "dark" ? "light" : "dark";
        render();
        return;
      }
      if (action === "sign-out") {
        void getSupabaseClient().auth.signOut().then(({ error }) => {
          if (error) throw error;
          removeLiveChannel();
          state.auth.session = null;
          state.auth.user = null;
          state.auth.profile = null;
          state.auth.settings = null;
          state.live = {
            conversations: [], selectedConversationId: "", messages: {}, hasMore: {},
            loadingConversations: false, loadingMessages: false, loadingOlder: false,
            sending: false, draft: "", error: "", realtimeStatus: "", channel: null
          };
          state.screen = "welcome";
          state.modal = null;
          render();
        }).catch(error => showToast(error?.message || "Could not sign out. Please try again."));
        return;
      }
      return;
    }
    if (action === "enter-preview") { state.modal = null; state.screen = "app"; state.mobileView = "list"; render(); return; }
    if (action === "auth") { state.modal = { type: "auth", mode: button.dataset.mode }; render(); return; }
    if (action === "auth-forgot") { state.modal = { type: "forgot-password" }; render(); return; }
    if (action === "remove-phone-discovery") { void removePhoneDiscovery(); return; }
    if (action === "send-phone-request") { void sendPhoneContactRequest(); return; }
    if (action === "respond-phone-request") {
      void respondToPhoneRequest(id, button.dataset.accept === "true");
      return;
    }
    if (action === "sign-out") {
      void getSupabaseClient().auth.signOut().then(({ error }) => {
        if (error) throw error;
        state.auth.session = null;
        state.auth.user = null;
        state.auth.profile = null;
        state.auth.settings = null;
        state.screen = "welcome";
        state.modal = null;
        render();
      }).catch(() => showToast("Could not sign out. Please try again."));
      return;
    }
    if (action === "welcome") { state.modal = { type: "welcome" }; render(); return; }
    if (action === "go-welcome") { state.modal = null; state.screen = "welcome"; render(); return; }
    if (action === "show-chats") { state.screen = "app"; state.mobileView = "list"; render(); return; }
    if (action === "show-privacy") { state.screen = "privacy"; state.mobileView = "settings"; render(); return; }
    if (action === "mobile-settings-back") { state.screen = "app"; state.mobileView = "list"; render(); return; }
    if (action === "toggle-receipts") {
      state.privacy.readReceipts = !state.privacy.readReceipts;
      render();
      return;
    }
    if (action === "toggle-theme") {
      state.theme = state.theme === "dark" ? "light" : "dark";
      render();
      return;
    }
    if (action === "choose-photo") {
      state.photoTarget = activeContact()?.id || null;
      $("#contact-photo-input")?.click();
      return;
    }
    if (action === "select-chat") {
      state.selected = id;
      const contact = activeContact();
      if (contact) contact.unread = 0;
      state.screen = "app"; state.mobileView = "chat"; state.messageFilter = ""; state.messageSearchOpen = false; state.replyTo = null; state.pendingFile = null; render(); return;
    }
    if (action === "mobile-back") { state.mobileView = "list"; render(); return; }
    if (action === "focus-chat-search") { $("#chat-search")?.focus(); return; }
    if (action === "contact-details") {
      const contact = activeContact();
      state.modal = { type: "info-contact", contactId: contact?.id };
      render();
      return;
    }
    if (action === "search-messages") { state.messageSearchOpen = !state.messageSearchOpen; state.messageFilter = ""; render(); $("#message-search")?.focus(); return; }
    if (action === "message-menu") { state.modal = { type: "message-menu", messageId: id }; render(); return; }
    if (action === "reply-message") {
      const message = findMessage(id);
      state.replyTo = message ? { id, text: message.file?.name || message.text } : null;
      state.modal = null; render(); $("#composer-input")?.focus(); return;
    }
    if (action === "cancel-reply") { state.replyTo = null; render(); return; }
    if (action === "edit-message") { state.modal = { type: "edit", messageId: id }; render(); $("#edit-text")?.focus(); return; }
    if (action === "react-message") { state.modal = { type: "emoji", messageId: id, reaction: true }; render(); return; }
    if (action === "choose-emoji") {
      const emoji = button.dataset.emoji;
      if (state.modal?.reaction) {
        const message = findMessage(state.modal.messageId);
        if (message) message.reaction = emoji;
        closeModal(); updateConversationList();
      } else {
        state.modal = null; render();
        const input = $("#composer-input");
        if (input) { input.value += emoji; input.focus(); }
      }
      return;
    }
    if (action === "forward-message") { state.modal = { type: "forward", messageId: id }; render(); return; }
    if (action === "confirm-forward") {
      const source = findMessage(button.dataset.message);
      if (source) {
        const destination = button.dataset.id;
        const copy = { ...source, id: nextMessageId(), from: "me", time: timeNow(), status: "local", forwarded: true };
        if (source.text) copy.text = `Forwarded: ${source.text}`;
        messages[destination] ||= [];
        messages[destination].push(copy);
        const recipient = contacts.find(contact => contact.id === destination);
        if (recipient) { recipient.time = copy.time; recipient.activity = Date.now(); }
      }
      state.modal = null; showToast("Added a copy to the selected local preview."); render(); return;
    }
    if (action === "message-info") { state.modal = { type: "info", messageId: id }; render(); return; }
    if (action === "delete-message") { state.modal = { type: "confirm", title: "Delete for everyone", copy: "Remove this message from the local sample conversation? No other participant or messaging service is affected.", operation: "delete-message", messageId: id, confirmLabel: "Delete message" }; render(); return; }
    if (action === "ask-clear-chat") {
      state.modal = { type: "confirm", title: "Clear Chat", copy: "Remove the messages and media from this local preview only? This does not affect another participant’s copy.", operation: "clear-chat", confirmLabel: "Clear Chat" };
      render(); return;
    }
    if (action === "ask-delete-conversation") {
      state.modal = { type: "confirm", title: "Delete Conversation", copy: "Remove this conversation from your local preview chat list? This does not affect another participant’s copy.", operation: "delete-conversation", confirmLabel: "Delete Conversation" };
      render(); return;
    }
    if (action === "confirm-operation") {
      const operation = button.dataset.operation;
      if (operation === "delete-message") {
        messages[state.selected] = activeMessages().filter(message => message.id !== id);
        state.modal = null; updateConversationList(); showToast("Removed from this local preview.");
      } else if (operation === "clear-chat") {
        messages[state.selected] = [];
        state.modal = null; state.replyTo = null; updateConversationList(); showToast("Cleared from this local preview only.");
      } else if (operation === "delete-conversation") {
        const deletedId = state.selected;
        const index = contacts.findIndex(contact => contact.id === deletedId);
        if (index >= 0 && contacts[index].photo) URL.revokeObjectURL(contacts[index].photo);
        if (index >= 0) contacts.splice(index, 1);
        delete messages[deletedId];
        state.selected = contacts[0]?.id || "";
        state.modal = null; state.mobileView = "list"; render(); showToast("Removed from this local chat list only.");
      }
      return;
    }
    if (action === "emoji") { state.modal = { type: "emoji" }; render(); return; }
    if (action === "attach") { $("#attachment-input")?.click(); return; }
    if (action === "remove-file") { state.pendingFile = null; render(); return; }
    if (action === "attachment-info") { state.modal = { type: "attachment" }; render(); return; }
    if (action === "chat-management") {
      state.modal = { type: "chat-management" };
      render();
      return;
    }
  });

  document.addEventListener("input", event => {
    if (event.target.id === "phone-discovery-number") {
      state.phoneDiscovery.phoneDraft = event.target.value;
    } else if (event.target.id === "phone-search-number") {
      state.phoneDiscovery.searchPhone = event.target.value;
      state.phoneDiscovery.searchResult = null;
      state.phoneDiscovery.message = "";
    } else if (event.target.id === "chat-search") {
      const cursor = event.target.selectionStart;
      state.chatSearch = event.target.value;
      const list = $(".chat-list");
      if (list) list.innerHTML = state.auth.user ? renderLiveChatRows() : renderChatRows();
      const next = $("#chat-search");
      next?.focus();
      next?.setSelectionRange(cursor, cursor);
    } else if (event.target.id === "message-search") {
      state.messageFilter = event.target.value;
      const area = $("#message-area");
      const scrollTop = area?.scrollTop || 0;
      if (area) {
        if (state.auth.user) {
          const messages = state.live.messages[state.live.selectedConversationId] || [];
          const matches = messages.filter(message => message.body.toLowerCase().includes(state.messageFilter.toLowerCase()));
          area.innerHTML = `${state.live.hasMore[state.live.selectedConversationId] ? `<button class="link-button load-older" data-action="load-older-messages">Load older messages</button>` : ""}${matches.length ? matches.map(renderLiveMessage).join("") : `<div class="empty-state">${state.messageFilter ? "No messages match your search." : "This is the beginning of your conversation. Say hello."}</div>`}`;
        } else {
          const matches = activeMessages().filter(message => `${message.text || ""} ${message.file?.name || ""}`.toLowerCase().includes(state.messageFilter.toLowerCase()));
          area.innerHTML = `<div class="date-divider">Today</div><div class="sample-label">Sample conversation · not connected to a messaging service</div>${matches.length ? matches.map(renderMessage).join("") : `<div class="empty-state">No messages match your search.</div>`}`;
        }
        area.scrollTop = scrollTop;
      }
    } else if (event.target.id === "composer-input" && state.auth.user) {
      state.live.draft = event.target.value;
    }
  });

  document.addEventListener("change", event => {
    if (event.target.matches("[data-setting]")) {
      state.privacy[event.target.dataset.setting] = event.target.value;
      showToast("Online Status preference updated in this preview.");
    }
    if (event.target.id === "attachment-input") {
      const file = event.target.files?.[0];
      if (!file) return;
      const ext = file.name.split(".").pop().toLowerCase();
      if (!["pdf", "doc", "docx"].includes(ext)) {
        showToast("Only PDF and Word documents are supported in this preview.");
        event.target.value = "";
        return;
      }
      state.pendingFile = { name: file.name, type: ext === "pdf" ? "PDF" : "DOC", format: ext === "pdf" ? "pdf" : "doc" };
      render();
      event.target.value = "";
    }
    if (event.target.id === "contact-photo-input") {
      const file = event.target.files?.[0];
      const contact = contacts.find(item => item.id === state.photoTarget);
      if (!file || !contact) return;
      if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) || file.size > 5 * 1024 * 1024) {
        showToast("Choose a JPG, PNG, WebP, or GIF image under 5 MB.");
        event.target.value = "";
        state.photoTarget = null;
        return;
      }
      if (contact.photo) URL.revokeObjectURL(contact.photo);
      contact.photo = URL.createObjectURL(file);
      state.photoTarget = null;
      event.target.value = "";
      render();
      showToast("Sample photo changed in this preview only.");
    }
  });

  document.addEventListener("submit", event => {
    if (event.target.id === "auth-form") {
      event.preventDefault();
      const form = event.target;
      const submit = form.querySelector('button[type="submit"]');
      const formData = new FormData(form);
      const email = String(formData.get("email") || "").trim();
      const password = String(formData.get("password") || "");
      const displayName = String(formData.get("displayName") || "").trim();
      if (!email || !password || (form.dataset.mode === "register" && !displayName)) {
        setAuthError("Enter the required account details.");
        return;
      }

      submit.disabled = true;
      void (async () => {
        try {
          const supabase = getSupabaseClient();
          if (form.dataset.mode === "register") {
            const { data, error } = await supabase.auth.signUp({
              email,
              password,
              options: {
                data: { display_name: displayName },
                emailRedirectTo: appRedirectUrl()
              }
            });
            if (error) throw error;
            if (data.session) {
              state.modal = null;
              await loadAuthenticatedProfile(data.session);
            } else {
              state.modal = {
                type: "auth-result",
                title: "Check your email",
                copy: "If this address can register, a verification email has been sent. Follow its link to verify your account, then sign in."
              };
              render();
            }
          } else {
            const { data, error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) throw error;
            state.modal = null;
            await loadAuthenticatedProfile(data.session);
          }
        } catch (error) {
          const fallback = form.dataset.mode === "register"
            ? "We couldn’t create the account. Check your details and try again."
            : "Sign-in failed. Check your email and password, then try again.";
          setAuthError(error instanceof Error && error.message ? error.message : fallback);
          if (submit.isConnected) submit.disabled = false;
        }
      })();
    } else if (event.target.id === "phone-discovery-form") {
      event.preventDefault();
      void savePhoneDiscovery(event.target);
    } else if (event.target.id === "phone-search-form") {
      event.preventDefault();
      void searchPhoneDiscovery(event.target);
    } else if (event.target.id === "forgot-password-form") {
      event.preventDefault();
      const form = event.target;
      const submit = form.querySelector('button[type="submit"]');
      const email = String(new FormData(form).get("email") || "").trim();
      submit.disabled = true;
      void (async () => {
        try {
          const { error } = await getSupabaseClient().auth.resetPasswordForEmail(email, {
            redirectTo: appRedirectUrl()
          });
          if (error) throw error;
          state.modal = {
            type: "auth-result",
            title: "Check your email",
            copy: "If an account can be recovered with that address, a secure password reset link has been sent."
          };
          render();
        } catch {
          setAuthError("We couldn’t request a reset link. Check your connection and try again.");
          if (submit.isConnected) submit.disabled = false;
        }
      })();
    } else if (event.target.id === "reset-password-form") {
      event.preventDefault();
      const form = event.target;
      const submit = form.querySelector('button[type="submit"]');
      const password = String(new FormData(form).get("password") || "");
      submit.disabled = true;
      void (async () => {
        try {
          const { error } = await getSupabaseClient().auth.updateUser({ password });
          if (error) throw error;
          state.modal = {
            type: "auth-result",
            title: "Password updated",
            copy: "Your password has been updated. Your Moress account is ready."
          };
          render();
        } catch {
          setAuthError("We couldn’t update your password. Use at least 12 characters and try again.");
          if (submit.isConnected) submit.disabled = false;
        }
      })();
    } else if (event.target.id === "composer-form") {
      event.preventDefault();
      const input = $("#composer-input");
      if (state.auth.user) {
        state.live.draft = input?.value || state.live.draft;
        void sendLiveMessage(state.live.draft);
        return;
      }
      const text = input?.value.trim() || "";
      if (!text && !state.pendingFile) return;
      const message = { id: nextMessageId(), from: "me", time: timeNow(), status: "local" };
      if (text) message.text = text;
      if (state.pendingFile) message.file = { ...state.pendingFile };
      if (state.replyTo) message.replyTo = state.replyTo.text;
      activeMessages().push(message);
      const contact = activeContact();
      if (contact) { contact.time = message.time; contact.activity = Date.now(); }
      state.pendingFile = null; state.replyTo = null;
      updateConversationList();
      $("#composer-input")?.focus();
    } else if (event.target.id === "edit-form") {
      event.preventDefault();
      const message = findMessage(state.modal?.messageId);
      const text = $("#edit-text")?.value.trim();
      if (!message || !text) return;
      message.text = text;
      message.edited = true;
      state.modal = null;
      updateConversationList();
      showToast("Updated this message in the local preview.");
    }
  });

  render();
  registerServiceWorker();
  void initializeAuth();

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && state.modal) { closeModal(); return; }
    if (event.key === "Tab" && state.modal) {
      const focusable = [...($(".modal")?.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])') || [])];
      if (!focusable.length) { event.preventDefault(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      return;
    }
    if (event.target.id === "composer-input" && event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("#composer-form")?.requestSubmit();
    }
  });

  document.addEventListener("click", event => {
    const row = event.target.closest(".chat-row");
    if (row && window.matchMedia("(max-width: 760px)").matches && row.dataset.id === state.selected) {
      state.mobileView = "chat";
      render();
    }
  }, true);

})();
