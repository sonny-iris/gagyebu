const C='gagyebu-v5';
const SHELL=['./','./index.html','./sync.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
const isPage=r=>r.mode==='navigate'||/\/(index\.html)?$/.test(new URL(r.url).pathname);
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;
 if(isPage(r)){
  // 화면 파일: 인터넷이 되면 항상 새 버전, 4초 안에 안 오면 저장해 둔 화면
  e.respondWith(caches.open(C).then(c=>new Promise(res=>{let done=false;
   const fb=()=>c.match('./index.html').then(h=>{if(!done){done=true;res(h||Response.error())}});
   const t=setTimeout(fb,4000);
   fetch(r,{cache:'no-store'}).then(n=>{clearTimeout(t);if(n&&n.ok){c.put('./index.html',n.clone());if(!done){done=true;res(n)}}else fb()}).catch(()=>{clearTimeout(t);fb()})})));
  return}
 // 나머지(아이콘·글꼴): 저장해 둔 것 먼저, 뒤에서 새로 받아 두기
 e.respondWith(caches.open(C).then(c=>c.match(r,{ignoreSearch:true}).then(hit=>{
  const net=fetch(r).then(n=>{if(n&&(n.ok||n.type==='opaque'))c.put(r,n.clone());return n}).catch(()=>hit);
  return hit||net})))});
