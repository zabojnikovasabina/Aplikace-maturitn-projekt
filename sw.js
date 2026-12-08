// Jednoduchý service worker: nejdřív zkusí internet, bez signálu použije uloženou kopii.
var JMENO = "motodojezd-v1";
var SOUBORY = ["./", "index.html", "style.css", "app.js", "motorky.js", "manifest.json"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(JMENO).then(function (c) { return c.addAll(SOUBORY); }));
  self.skipWaiting();
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (k) {
    return Promise.all(k.filter(function (n) { return n !== JMENO; }).map(function (n) { return caches.delete(n); }));
  }));
  self.clients.claim();
});
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") { return; }
  e.respondWith(
    fetch(e.request).then(function (r) {
      var kopie = r.clone();
      caches.open(JMENO).then(function (c) { c.put(e.request, kopie); });
      return r;
    }).catch(function () { return caches.match(e.request); })
  );
});
