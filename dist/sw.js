const CACHE='shike-shell-5.4.0'
const shell=['/','/app.js','/core.js','/style.css','/app.webmanifest','/icon180.png','/icon192.png','/icon512.png']
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(shell))))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('shike-shell-')&&key!==CACHE)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url)
 if(req.method!=='GET'||url.origin!==self.location.origin||!shell.includes(url.pathname)||url.search)return
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE)
  try{
   const response=await fetch(req)
   if(response.ok)return response
   return await cache.match(url.pathname)||response
  }catch{
   return await cache.match(url.pathname)||Response.error()
  }
 })())
})
