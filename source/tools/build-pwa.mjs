import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve('dist');
async function files(dir, prefix = '') {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await files(resolve(dir, entry.name), path + '/'));
    else if (entry.name !== 'sw.js') result.push(path);
  }
  return result;
}
const assets = (await files(root)).sort();
if (!assets.includes('index.html')) throw new Error('Cannot build an offline game without index.html');
const hash = createHash('sha256');
// A worker logic update needs its own cache even when asset bytes are identical.
hash.update(await readFile(fileURLToPath(import.meta.url)));
for (const path of assets) hash.update(path + '\0').update(await readFile(resolve(root, path)));
const version = hash.digest('hex').slice(0, 12);
await writeFile(resolve(root, 'sw.js'), `const ROOT=new URL('./',self.location.href);
const PREFIX='starfall-courier-'+encodeURIComponent(ROOT.pathname)+'-';
const CACHE=PREFIX+'${version}';
const ASSETS=${JSON.stringify(assets)};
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
`);
console.log(`PWA ${version}: ${assets.length} local files cached for offline play`);
