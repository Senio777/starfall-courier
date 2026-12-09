const CACHE='starfall-courier-650af074f1b6';
const ROOT=new URL('./',self.location.href);
const ASSETS=["assets/index-C2PpURbE.js","assets/index-Dr94e2jk.css","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/maskable-512.png","index.html","manifest.webmanifest"];
self.addEventListener('install',event=>event.waitUntil((async()=>{
const cache=await caches.open(CACHE);
await cache.addAll(ASSETS.map(path=>new Request(new URL(path,ROOT),{cache:'reload'})));
await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
await Promise.all((await caches.keys()).filter(key=>key.startsWith('starfall-courier-')&&key!==CACHE).map(key=>caches.delete(key)));
await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
const r=event.request,u=new URL(r.url);
if(r.method!=='GET'||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;
if(r.mode==='navigate'&&(u.pathname===ROOT.pathname||u.pathname===new URL('index.html',ROOT).pathname)){
event.respondWith((async()=>await caches.match(new URL('index.html',ROOT))||fetch(r))());
}else if(ASSETS.some(path=>new URL(path,ROOT).href===u.href)){
event.respondWith((async()=>await caches.match(r)||fetch(r))());}
});
