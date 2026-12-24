/* Casa Blanca Studio — the installable app (Kimani, 2026-12-23).

   Puts the Studio on a phone's home screen like an app, no app store: Android's Chrome offers
   "Install app", and an iPhone's Safari (or Chrome, iOS 16.4+) takes it through Share → Add to Home
   Screen. It opens full screen at the dashboard, with the Studio's icon and name.

   This file adds the tags that make a page installable (the manifest, the icons, the iPhone tags)
   and registers the service worker (/sw.js), which caches nothing, so a release reaches the
   installed app on its next load. Loaded by assets/studio-auth.js on every Studio page, and by
   the comp report's app (the sign-in page). The public agent sites never load it. */
(function () {
  if (window.__cbStudioApp) return;
  window.__cbStudioApp = true;
  var head = document.head || document.getElementsByTagName('head')[0];
  if (!head) return;

  function add(tag, attrs, test) {
    if (document.querySelector(test)) return;
    var el = document.createElement(tag);
    for (var k in attrs) el.setAttribute(k, attrs[k]);
    head.appendChild(el);
  }
  add('link', { rel: 'manifest', href: '/manifest.webmanifest' }, 'link[rel="manifest"]');
  add('link', { rel: 'apple-touch-icon', href: '/assets/app/apple-touch-icon.png' }, 'link[rel="apple-touch-icon"]');
  add('meta', { name: 'theme-color', content: '#0f0f0f' }, 'meta[name="theme-color"]');
  add('meta', { name: 'mobile-web-app-capable', content: 'yes' }, 'meta[name="mobile-web-app-capable"]');
  add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }, 'meta[name="apple-mobile-web-app-capable"]');
  add('meta', { name: 'apple-mobile-web-app-title', content: 'Studio' }, 'meta[name="apple-mobile-web-app-title"]');
  add('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black' }, 'meta[name="apple-mobile-web-app-status-bar-style"]');

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () { /* installable or not, the page works the same */ });
    });
  }
})();
