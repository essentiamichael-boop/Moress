# Moress

A one-to-one messaging app. This is the **V1 frontend preview**: every screen is clickable, but there is no backend. Messages, accounts and files never leave your device.

## Run it on your computer

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm run dev
```

Open the address it prints (usually http://localhost:3000). Opening `index.html` by double-clicking will **not** work, because browsers block JavaScript modules loaded from a file.

There is nothing to install and **no build step**. The files you see are the files that go live, so there is no `npm install` and no `npm run build`.

## Put it on GitHub

**In the browser (easiest)**
1. On github.com choose **New repository**, name it `moress`, and create it.
2. Click **uploading an existing file**.
3. Drag in all the files from this folder (not the folder itself), so `index.html` sits at the top level.
4. Click **Commit changes**.

**Or with Git**
```bash
git init
git add .
git commit -m "Moress V1 frontend preview"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/moress.git
git push -u origin main
```

## Deploy on Vercel

1. Sign in at vercel.com with your GitHub account.
2. **Add New → Project**, then **Import** the `moress` repository.
3. Use these settings:

| Setting | Value |
|---|---|
| Framework Preset | Other |
| Root Directory | `./` |
| Build Command | leave empty |
| Output Directory | leave empty (serves the top level) |
| Install Command | leave empty |
| Environment Variables | none |

4. Click **Deploy**. Every later push to GitHub redeploys automatically.

## What each file does

| File | Job |
|---|---|
| `index.html` | The single page; applies your saved theme before anything paints |
| `tokens.css` | Colours, light/dark, the five personal gradients, fonts |
| `base.css` | Glass, buttons, inputs, avatars, status marks, sheets |
| `screens.css` | Layout of each screen, phone first, then tablet and desktop |
| `app.js` | Chooses which screen to show; runs the floating navigation |
| `motion.js` | The flying message and the flowing glass selection |
| `store.js` | Mock service layer: **the place a backend plugs in** |
| `data.js` | Fictional demo people and messages |
| `ui.js` | Shared pieces (icons, avatar, marks, dialogs) |
| `auth.js`, `chats.js`, `conversation.js`, `settings.js` | The screens |
| `logo.svg`, icons, `manifest.webmanifest` | Brand assets |

To tune the animations, edit `motion.js`: the message flight is `300` ms and the navigation glide is `320` ms.

## What works

- Welcome, create account and sign in, with inline errors
- Chat list with search, unread state, loading, no-results and empty states
- One-to-one conversation: send, flying bubble, sending → delivered → read
- PDF and Word attachments (only the name and size are kept), plus a sample file
- Clear chat and Delete conversation, each confirmed
- Profile: edit name, restore demo chats, sign out
- Light/dark, five gradients, three fonts, message text size
- Online status and Last seen (Everyone / My Contacts / Nobody), read receipts
- Choices and demo chats are saved in the browser

## Waiting for the backend

Real accounts, real delivery and read events, file upload and download, enforcing privacy settings, contacts and starting a new chat, presence, notifications, syncing between devices.

## Decisions I made that you should check

1. **Status marks.** No approved artwork was supplied, so: one faint slash = sending, two close grey slashes = delivered, the same two slashes, bolder and coloured = read. The latest message also says the word.
2. **Read receipts off** shows "Delivered" in place of "Read" everywhere. Still to decide: should turning yours off also stop you seeing other people's?
3. **Navigation** has three items only: Chats, Profile, Settings.
4. **Logo.** The app uses the exported files in the asset pack. The pack's reference picture has a pointed tail and a glossier finish, which the exports do not.
5. **Maskable icon** was filled edge to edge with Midnight so Android does not show see-through corners.
6. **Email and password** are placeholders for the form only. No sign-in method has been chosen.
7. There is **no way to start a new chat** yet, since contact discovery was not specified.
