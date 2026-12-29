// Installing gives notifications the Moress name instead of the website address.
let prompt = null;
const listeners = new Set();
const changed = () => listeners.forEach(run => run());
addEventListener("beforeinstallprompt", event => { event.preventDefault(); prompt = event; changed(); });
addEventListener("appinstalled", () => { prompt = null; changed(); });
export const canInstall = () => Boolean(prompt);
export function onInstallChange(run) { listeners.clear(); listeners.add(run); run(); }
export async function install() {
  const event = prompt;
  if (!event) return;
  prompt = null;
  await event.prompt();
  changed();
}

export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
    scope: import.meta.env.BASE_URL
  }).catch(error => {
    console.error("Could not register the Moress offline app shell.", error);
  });
}
