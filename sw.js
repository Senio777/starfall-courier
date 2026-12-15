const ROOT=new URL('./',self.location.href);
const PREFIX='starfall-courier-'+encodeURIComponent(ROOT.pathname)+'-';
const CACHE=PREFIX+'3231b84fb3a6';
const ASSETS=["assets/index-Au5ofAae.css","assets/index-rTQ0ucUm.js","assets/phaser-DFK5Ua9d.js","fonts/FONT-NOTICE.txt","fonts/OFL-Noto-Serif-SC.txt","fonts/starfall-serif-sc-c36a0ae95a.woff2","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/maskable-512.png","index.html","manifest.webmanifest"];
const URLS=ASSETS.map(path=>new URL(path,ROOT).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
try{const cache=await caches.open(CACHE);
const previous=await Promise.all((await caches.keys()).filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.open(key)));
const immutable=path=>(path.startsWith('assets/')&&/[-][A-Za-z0-9_-]{8}[.](js|css)$/.test(path))||(path.startsWith('fonts/')&&/[-][0-9a-f]{10}[.]woff2$/.test(path));
const missing=[];
for(let i=0;i<URLS.length;i++){
const url=URLS[i];let reused=false;
if(immutable(ASSETS[i]))for(const old of previous){
const response=await old.match(url);
if(response&&response.ok){await cache.put(url,response);reused=true;break;}
}
if(!reused)missing.push(new Request(url,{cache:'reload'}));
}
await cache.addAll(missing);
}catch(error){await caches.delete(CACHE);throw error;}
await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
await Promise.all((await caches.keys()).filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)));
await self.clients.claim();})()));
self.addEventListener('message',event=>{
if(event.data?.type!=='STARFALL_CACHE_STATUS'||!event.ports?.[0])return;
event.waitUntil((async()=>{
let ready=false;
try{const cache=await caches.open(CACHE);ready=URLS.length>0&&(await Promise.all(URLS.map(url=>cache.match(url)))).every(Boolean);}catch{}
event.ports[0].postMessage({type:'STARFALL_CACHE_STATUS',ready,version:CACHE});
})());
});
self.addEventListener('fetch',event=>{
const r=event.request,u=new URL(r.url);
if(r.method!=='GET'||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;
if(r.mode==='navigate'&&(u.pathname===ROOT.pathname||u.pathname===new URL('index.html',ROOT).pathname)){
event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(new URL('index.html',ROOT))||fetch(r);})());
}else{const asset=URLS.find(url=>new URL(url).pathname===u.pathname);
if(asset)event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(asset)||fetch(r);})());}
});
