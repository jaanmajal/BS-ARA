/* BS-ARA Marshal service worker v1
   Caches only the Marshal app shell and first-party static assets.
   Firebase/CDN/API requests are deliberately network-only.
*/
'use strict';
const CACHE_PREFIX='bsara-marshal-shell-';
const CACHE_NAME=CACHE_PREFIX+'v2';
const CORE_FILES=[
 './marshal.html',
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
 './logo.png',
 './mobile/marshal192.png',
 './mobile/marshal512.png',
 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js',
 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth-compat.js',
 'https://www.gstatic.com/firebasejs/10.12.5/firebase-database-compat.js'
];
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE_NAME);
  await cache.addAll(CORE_FILES.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})));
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
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET')return;
 const url=new URL(request.url);
 const scope=new URL(self.registration.scope);
 const firebaseSdk=url.origin==='https://www.gstatic.com'&&url.pathname.startsWith('/firebasejs/10.12.5/');
 if(!firebaseSdk&&(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)))return;
 const isDocument=request.mode==='navigate'||request.destination==='document';
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE_NAME);
  if(isDocument){
   try{
    const fresh=await fetch(request);
    if(fresh.ok)await cache.put(new URL('marshal.html',scope),fresh.clone());
    return fresh;
   }catch(error){
    const cached=await cache.match(request)||await cache.match(new URL('marshal.html',scope));
    if(cached)return cached;
    throw error;
   }
  }
  const cached=await cache.match(request);
  if(cached)return cached;
  const response=await fetch(request);
  if(response.ok&&response.type==='basic')await cache.put(request,response.clone());
  return response;
 })());
});
