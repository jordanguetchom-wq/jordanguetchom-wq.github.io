// Putting the app on a home screen, and picking up new versions of it.
import { h, Fragment, useEffect, useState } from "../../vendor/preact.js";
import { phone } from "./phone.js";
let question = null;
let update = null;
const listeners = new Set();
const tell = () => listeners.forEach((l) => l());
const useNews = () => { const [, bump] = useState(0); useEffect(() => { const l = () => bump((n) => n + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []); };
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); question = e; tell(); });
addEventListener("appinstalled", () => { question = null; tell(); });
const isInstalled = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
/** Not where the page is shown inside another one, like the private preview. */
export const canInstall = () => !!document.querySelector('link[rel="manifest"]');
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** On an iPhone this matters before anything is added: the home screen app keeps its own data, and Safari can clear a site after a week. */
export function InstallTip({ always }) {
    useNews();
    if (phone || !canInstall())
        return null;
    if (isInstalled())
        return always ? h("p", null, "It's already there.") : null;
    if (isApple())
        return always
            ? h(Fragment, null,
                h("p", null, "In Safari, press Share, then Add to Home Screen."),
                h("p", { class: "grey" }, "That app keeps its own data, so save a backup here and open it there. Safari can clear a website's data if you don't visit for a week."))
            : h("p", { class: "notice" },
                h("span", null,
                    h("b", null, "On an iPhone, do this first:"),
                    " press Share, then Add to Home Screen. Safari forgets websites after a week."));
    if (question)
        return h("p", null,
            h("button", { onClick: () => { void question?.prompt(); } }, "Install it as an app"));
    return always ? h("p", null, "In your browser's menu, choose Install app or Add to Home screen. It opens like any other app and works with no internet.") : null;
}
export function UpdateBar() {
    useNews();
    return update ? h("p", { class: "notice" },
        h("span", null, "There's a new version."),
        " ",
        h("button", { onClick: () => update.postMessage("use it now") }, "Reload")) : null;
}
/** sw.js keeps a copy of the app on the device. When the site changes, it fetches the new version in the background. */
export function watchForUpdates() {
    if (phone || !("serviceWorker" in navigator) || !canInstall())
        return;
    let hadOne = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").then((site) => {
        const ready = () => { if (site.waiting && navigator.serviceWorker.controller) {
            update = site.waiting;
            tell();
        } };
        ready();
        site.addEventListener("updatefound", () => site.installing?.addEventListener("statechange", ready));
        document.addEventListener("visibilitychange", () => { if (!document.hidden)
            void site.update().catch(() => { }); });
    }).catch(() => { });
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadOne)
        location.reload(); hadOne = true; });
}
