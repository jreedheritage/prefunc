/* Works offline: newest copy when online, saved copy when not. Only touches its own cache. */
const V='ticket-3',FILES=['./','logo.png','pdf.js','pdf-lib.min.js','ticket.pdf','manifest.json','icon-180.png','icon-192.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('ticket-')&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||!(u.origin===location.origin||/^(fonts\.(googleapis|gstatic)\.com|(www\.)?heritagemechanical-llc\.com)$/.test(u.hostname)))return;
  e.respondWith((async()=>{const c=await caches.open(V),c0=new AbortController(),k=setTimeout(()=>c0.abort(),6000);
    try{const r=await fetch(e.request,{signal:c0.signal,cache:u.origin===location.origin?'no-cache':'default'});if(r.ok||r.type==='opaque')c.put(e.request,r.clone());return r}
    catch(x){const m=await c.match(e.request,{ignoreSearch:true})||(e.request.mode==='navigate'&&await c.match('./'));if(m)return m;throw x}finally{clearTimeout(k)}})())});
