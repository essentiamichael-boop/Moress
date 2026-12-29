# Moress

Moress is a private, one-to-one messaging app. The static frontend is built with Vite; Supabase provides authentication, PostgreSQL, and Realtime.

## Implemented

- Email/password registration, verification, sign-in, recovery, and persistent sessions.
- Optional exact-match phone discovery. Numbers are private and unverified; no SMS is sent.
- Contact requests must be accepted before either user can open a conversation.
- Private one-to-one conversations, persistent text messages, inbox previews, unread counts, paginated history, and Realtime message updates.
- Row Level Security protects conversations and messages. Message sends and conversation creation use authenticated database functions.
- A local sample preview remains separate from authenticated account data.

Groups, file attachments, push notifications, and online-presence indicators are not part of this MVP. Message bodies are limited to 4,000 characters.

## Install on mobile

Moress is a Progressive Web App. On Android, open the site in Chrome and choose **Install app** or **Add to Home screen** from the browser menu. On iPhone, open it in Safari, tap **Share**, then **Add to Home Screen**.

The service worker caches only the static app shell and assets. Sign-in, conversations, and messages still require an internet connection; private chat data is not cached for offline use.

## Local development

Use Node.js 22.12 or later:

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`. The anon/publishable key is intended for browser use; RLS protects user data. Never put a service-role key, database password, or provider secret in a `VITE_` variable.

## Supabase

The migrations create email-auth profiles/settings, private phone discovery and requests, and the one-to-one messaging schema. Apply them only to the intended Moress project. Email remains the only sign-in method; phone numbers are optional, unverified, and never sent by SMS.

For a local app, allow `http://localhost:5173/**` in Supabase Auth redirect URLs. For the GitHub Pages site, allow `https://essentiamichael-boop.github.io/Moress/**` and set the matching Site URL in Supabase Auth. Email confirmation and password recovery redirect back to the app path.

Local Supabase and pgTAP execution require Docker Desktop:

```powershell
npm exec -- supabase start
npm exec -- supabase test db
```

## Free GitHub Pages deployment

GitHub Pages serves the frontend; Supabase remains the backend. This repository must remain public for free GitHub Pages. The included Actions workflow builds and deploys `dist` on pushes to `main`.

1. In GitHub, open **Settings → Pages** and select **GitHub Actions** as the build/deployment source.
2. Under **Settings → Secrets and variables → Actions → Variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Confirm the Supabase Auth Site URL and redirect allowlist include `https://essentiamichael-boop.github.io/Moress/`.
4. Push to `main` or run the **Deploy to GitHub Pages** workflow manually.

The Supabase anon key is public configuration, not a service-role secret. Do not add payment details or upgrade either service. Free tiers have usage limits and may restrict service availability; the workflow does not enable billing.
