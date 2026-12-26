// Keeps a copy of the whole app on the device, so it opens instantly and works with no internet.
//
// VERSION and FILES are filled in by tools/offline-list.mjs. When any file changes, VERSION changes too, and
// that's how the browser knows there's something new. The new copy is downloaded in full before it takes over,
// so old and new files never get mixed.

const VERSION = "cea46b0e8f";
const FILES = ["./","fonts/archivo.woff2","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable.png","icons/icon.svg","js/brightspace.js","js/calendarFile.js","js/calendarOut.js","js/check.js","js/columns.js","js/cutText.js","js/days.js","js/drawnTables.js","js/files.js","js/findDates.js","js/grades.js","js/labels.js","js/list.js","js/loneDays.js","js/match.js","js/pdfLayout.js","js/plan.js","js/quickAdd.js","js/readText.js","js/review.js","js/sample.js","js/state.js","js/things.js","js/titles.js","js/types.js","js/ui/add.js","js/ui/app.js","js/ui/check.js","js/ui/classes.js","js/ui/due.js","js/ui/exams.js","js/ui/files.js","js/ui/grades.js","js/ui/install.js","js/ui/parts.js","js/ui/store.js","js/ui/task.js","js/ui/weeks.js","js/undated.js","js/weekNumbers.js","js/weeks.js","js/weights.js","js/whichTerm.js","manifest.webmanifest","style.css","vendor/pdf.js","vendor/pdf.worker.js","vendor/preact.js"];

const NAME = `due-north-${VERSION}`;

self.addEventListener("install", (e) => {
  // The version on the end of each address gets past any cache along the way that still holds the old files.
  const fetchNew = async (cache, file) => {
    const answer = await fetch(`${file}?${VERSION}`, { cache: "reload" });
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    await cache.put(file, answer);
  };
  e.waitUntil(caches.open(NAME).then((cache) => Promise.all(FILES.map((f) => fetchNew(cache, f)))));
});
self.addEventListener("activate", (e) => {
  // Other pages on this address keep copies of their own. Only touch ours.
  e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith("due-north-") && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  const wanted = e.request.mode === "navigate" && /\/(index\.html)?$/.test(new URL(e.request.url).pathname) ? "./" : e.request;
  e.respondWith(caches.open(NAME).then((cache) => cache.match(wanted, { ignoreSearch: true })).then((copy) => copy ?? fetch(e.request)));
});
self.addEventListener("message", (e) => { if (e.data === "use it now") self.skipWaiting(); });
