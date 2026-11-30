const C='gagyebu-v15';
const SHELL=['./','./index.html','./sync.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
// 저장해 둘 것: 이 앱 파일, Firebase 프로그램 파일, 글꼴. 그 밖의 통신(로그인·동기화)은 절대 건드리지 않아요.
const SAVE=u=>u.origin===self.location.origin||/^https:\/\/www\.gstatic\.com\/firebasejs\//.test(u.href)||u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com';
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);if(!SAVE(u))return;
 const page=r.mode==='navigate'||(u.origin===self.location.origin&&/\/(index\.html)?$/.test(u.pathname));
 if(page){
  e.respondWith(caches.open(C).then(c=>new Promise(res=>{let done=false;
   const fb=()=>c.match('./index.html').then(h=>{if(!done){done=true;res(h||Response.error())}});
   const t=setTimeout(fb,4000);
   fetch(r,{cache:'no-store'}).then(n=>{clearTimeout(t);if(n&&n.ok){c.put('./index.html',n.clone());if(!done){done=true;res(n)}}else fb()}).catch(()=>{clearTimeout(t);fb()})})));
  return}
 const fresh=u.origin===self.location.origin; // 앱 파일은 새 것 먼저, 외부 파일은 저장본 먼저
 e.respondWith(caches.open(C).then(c=>c.match(r).then(hit=>{
  const net=fetch(r,fresh?{cache:'no-store'}:undefined).then(n=>{if(n&&(n.ok||n.type==='opaque'))c.put(r,n.clone());return n}).catch(()=>hit||Response.error());
  if(fresh)return Promise.race([net,new Promise(ok=>setTimeout(()=>ok(hit||net),3000))]);
  return hit||net})))});
