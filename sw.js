/* Casa Blanca Studio — the installed app's service worker (manifest.webmanifest).

   It's here so Android (and desktop Chrome) offers "Install app", and so the installed app shows a
   plain "You're offline" page instead of the browser's error. It caches nothing: every page, script
   and API call goes to the network exactly as in a browser tab, so a release is picked up on the
   next load and nobody is ever left on an old version. Only page loads pass through it, and only to
   catch a failed one. Registered by assets/studio-auth.js and the sign-in page. */

const OFFLINE = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="theme-color" content="#0f0f0f">
<title>Offline — Casa Blanca Studio</title><style>
html,body{margin:0;height:100%;background:#0f0f0f;color:#e9e7e2;font-family:'Helvetica Neue',Arial,sans-serif}
main{min-height:100%;display:flex;flex-direction:column;justify-content:center;padding:0 28px;max-width:560px;margin:0 auto}
.l{font-size:10px;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:#9d97b3}
h1{font-weight:800;font-size:clamp(36px,9vw,64px);line-height:.95;letter-spacing:-.04em;text-transform:uppercase;margin:.3em 0 .5em}
p{color:#9d97b3;font-size:15px;line-height:1.5;margin:0 0 24px}
button{align-self:flex-start;font:inherit;font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;background:#aaa3cf;color:#1e1a2e;border:0;border-radius:999px;padding:12px 22px;cursor:pointer}
</style></head><body><main><div class="l">Casa Blanca Studio</div><h1>You're<br>offline.</h1>
<p>The Studio needs a connection. Check your Wi-Fi or data, then try again.</p>
<button onclick="location.reload()">Try again</button></main></body></html>`;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return; // everything else: straight to the network, untouched
  event.respondWith((async () => {
    try {
      return (await event.preloadResponse) || (await fetch(event.request));
    } catch {
      return new Response(OFFLINE, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    }
  })());
});
