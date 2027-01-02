'use strict';
const CACHE_PREFIX='bsara-marshal-shell-';
const CACHE_NAME=CACHE_PREFIX+'v23.1-groups-takeover-3';
const CORE_FILES=[
 './mobile/plan-b-handover.js','./mobile/ss-reset.js','./mobile/plan-b-pin.js',
 './mobile/plan-c-switch.js','./mobile/plan-c-qr.js',
 './mobile/spark-engine.js','./mobile/spark-db.js',
 './mobile/race-operations.js','./mobile/race-operations.css',
 './marshal.html',
 './mobile/marshal-flow.js',
 './mobile/app.css',
 './mobile/app.js',
 './mobile/marshal-premium.css',
 './mobile/marshal-offline-store.js',
 './mobile/marshal-reservations.js',
 './mobile/marshal.webmanifest',
 './bs28-core.js',
 './bs28-scoring.js',
 './bs28-sync.js',
 './firebase-config.js',
 './mobile/marshal-replay.js',
 './mobile/marshal192.png',
 './mobile/marshal512.png',
 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js',
 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth-compat.js',
 'https://www.gstatic.com/firebasejs/10.12.5/firebase-database-compat.js'
];
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE_NAME);
  await cache.addAll(CORE_FILES.map(path=>new Request(new URL(path,self.location.href),{cache:'reload'})));
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE_NAME).map(key=>caches.delete(key)));
  await self.clients.claim();
 })());
});

// Never accept another navigation as the offline shell, even during a scope migration.
const assets=new Set(CORE_FILES.map(p=>new URL(p,self.location.href).href));
const shell=new URL('./marshal.html',self.location.href).href;
self.addEventListener('fetch',event=>{
 const r=event.request;
 if(r.method!=='GET')return;
 const u=new URL(r.url);u.search='';u.hash='';
 if(!assets.has(u.href))return;
 if(r.mode==='navigate'||r.destination==='document'){
   if(u.href!==shell)return;
   event.respondWith(caches.open(CACHE_NAME).then(async c=>(await c.match(shell))||fetch(r)));
   return;
 }
 if(u.href===shell)return;
 event.respondWith(caches.open(CACHE_NAME).then(async c=>(await c.match(u.href))||fetch(r)));
});
