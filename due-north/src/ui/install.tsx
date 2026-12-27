// Putting the app on a home screen, and picking up new versions of it.

import { h, Fragment, useEffect, useState } from "../../vendor/preact.js";
import { phone } from "./phone.js";

/** Chrome's "install this app" question, held back until the person asks for it. */
type InstallQuestion = Event & { prompt: () => Promise<void> };
let question: InstallQuestion | null = null;
let update: ServiceWorker | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const useNews = () => { const [, bump] = useState(0); useEffect(() => { const l = () => bump((n) => n + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []); };

addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); question = e as InstallQuestion; tell(); });
addEventListener("appinstalled", () => { question = null; tell(); });

const isInstalled = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
/** Not where the page is shown inside another one, like the private preview. */
export const canInstall = () => !!document.querySelector('link[rel="manifest"]');
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** On an iPhone this matters before anything is added: the home screen app keeps its own data, and Safari can clear a site after a week. */
export function InstallTip({ always }: { always?: boolean }) {
  useNews();
  if (phone || !canInstall()) return null;
  if (isInstalled()) return always ? <p>It's already there.</p> : null;
  if (isApple()) return always
    ? <><p>In Safari, press Share, then Add to Home Screen.</p><p class="grey">That app keeps its own data, so save a backup here and open it there. Safari can clear a website's data if you don't visit for a week.</p></>
    : <p class="notice"><span><b>On an iPhone, do this first:</b> press Share, then Add to Home Screen. Safari forgets websites after a week.</span></p>;
  if (question) return <p><button onClick={() => { void question?.prompt(); }}>Install it as an app</button></p>;
  return always ? <p>In your browser's menu, choose Install app or Add to Home screen. It opens like any other app and works with no internet.</p> : null;
}

export function UpdateBar() {
  useNews();
  return update ? <p class="notice"><span>There's a new version.</span> <button onClick={() => update!.postMessage("use it now")}>Reload</button></p> : null;
}

/** sw.js keeps a copy of the app on the device. When the site changes, it fetches the new version in the background. */
export function watchForUpdates(): void {
  if (phone || !("serviceWorker" in navigator) || !canInstall()) return;
  let hadOne = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").then((site) => {
    const ready = () => { if (site.waiting && navigator.serviceWorker.controller) { update = site.waiting; tell(); } };
    ready();
    site.addEventListener("updatefound", () => site.installing?.addEventListener("statechange", ready));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void site.update().catch(() => { /* offline */ }); });
  }).catch(() => { /* It still works, just not offline. */ });
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadOne) location.reload(); hadOne = true; });
}
