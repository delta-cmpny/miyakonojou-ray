'use strict';
const CACHE='ray-okure-shell-v1';
const FILES=['./','./index.html','./style.css','./app.js','./r.html','./reply.js','./config.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/apple-touch-icon.png'];
const shell=new Set(FILES.map(path => new URL(path,self.registration.scope).href));
self.addEventListener('install',event => {event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));});
self.addEventListener('activate',event => {event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('ray-okure-shell-') && key!==CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));});
self.addEventListener('fetch',event => {
  if(event.request.method!=='GET') return;
  const url=new URL(event.request.url); const clean=url.origin+url.pathname;
  // 同一配下の画面ファイルだけを控える。APIと返事の鍵は保存しない。
  if(!shell.has(clean)) return;
  event.respondWith(fetch(event.request).then(response => {
    if(response.ok) {const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache => cache.put(clean,copy)));}
    return response;
  }).catch(() => caches.match(clean)));
});
