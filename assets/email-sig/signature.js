/* The house Gmail signature, shared by the Email signature tool (tools/email-signature/) and the agent CMS's
   Email signature section (tools/agent-cms/). Dispatch 12, phase 3.

   The template is the "@ All Email Sigs" doc's, centred (Kimani, 2026-12-01): Arial 11pt; the name bold 13pt;
   Casa Blanca Real Estate; a blank line; title; email; phone at 10pt; a blank line; the headshot at 87pt (116px);
   a blank line; then Instagram, casa-blanca.com and LinkedIn as 20pt (27px) icons. The headshot and icons are
   https links, never data: (Gmail drops those from a pasted signature). Inline styles only, which is what
   survives Gmail's signature box.

   window.CBSignature:
     html(f)                 the signature's HTML, f = {name, title, email, phone, photo}
     text(f)                 the plain-text version beside it on the clipboard
     phone(v)                Casa's phone format, 917.388.0550
     copy(f)                 Promise: puts the signature on the clipboard as HTML and plain text
     photo(slug, onStatus)   Promise of the signature photo's https URL, or null: the kept copy, else the roster's
                             headshot cut to 232 × 232 here and kept on the server (/api/email-signatures)
     api(qs, init)           Promise of the /api/email-signatures response, signed in with the Studio's token
*/
(function () {
  if (window.CBSignature) return;
  var ORIGIN = location.origin;   // the icons are this site's own files (assets/email-sig/)
  var ICONS = [
    { href: 'https://www.instagram.com/casablancaliving/', src: ORIGIN + '/assets/email-sig/instagram.png', alt: 'Instagram' },
    { href: 'https://casa-blanca.com', src: ORIGIN + '/assets/email-sig/web.png', alt: 'casa-blanca.com' },
    { href: 'https://www.linkedin.com/company/casablancaapp/', src: ORIGIN + '/assets/email-sig/linkedin.png', alt: 'LinkedIn' }
  ];
  var PHOTO_PX = 116, PHOTO_CUT = 232, ICON_PX = 27;
  var FONT = 'font-family:Arial,Helvetica,sans-serif;';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function phone(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (d.length === 11 && d[0] === '1') d = d.slice(1);
    return d.length === 10 ? d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6) : String(v || '').trim();
  }
  function safeUrl(u) { return /^https?:\/\//.test(String(u || '')) ? String(u) : ''; }

  function html(f) {
    var line = function (inner, extra) {
      return '<div style="' + FONT + 'font-size:11pt;line-height:1.35;color:#000000;text-align:center;' + (extra || '') + '">' + inner + '</div>';
    };
    var gap = line('<br>');
    var out = '';
    out += line(esc(f.name), 'font-size:13pt;font-weight:bold;');
    out += line('Casa Blanca Real Estate');
    out += gap;
    if (f.title) out += line(esc(f.title));
    if (f.email) out += line('<a href="mailto:' + esc(f.email) + '" style="color:#000000;text-decoration:none;">' + esc(f.email) + '</a>');
    if (f.phone) out += line(esc(phone(f.phone)), 'font-size:10pt;');
    var photo = safeUrl(f.photo);
    if (photo) {
      out += gap;
      out += '<div style="text-align:center;"><img src="' + esc(photo) + '" width="' + PHOTO_PX + '" height="' + PHOTO_PX + '" alt="' + esc(f.name) +
        '" style="width:' + PHOTO_PX + 'px;height:' + PHOTO_PX + 'px;border:0;"></div>';
    }
    out += gap;
    out += '<div style="text-align:center;">' + ICONS.map(function (i) {
      return '<a href="' + i.href + '" style="text-decoration:none;"><img src="' + i.src + '" width="' + ICON_PX + '" height="' + ICON_PX +
        '" alt="' + i.alt + '" style="width:' + ICON_PX + 'px;height:' + ICON_PX + 'px;border:0;vertical-align:middle;"></a>';
    }).join('&nbsp;&nbsp;') + '</div>';
    return '<div style="' + FONT + 'color:#000000;text-align:center;">' + out + '</div>';
  }
  function text(f) {
    var lines = [f.name, 'Casa Blanca Real Estate', '', f.title, f.email, phone(f.phone), '', 'instagram.com/casablancaliving · casa-blanca.com'];
    return lines.filter(function (l, i, a) { return l != null && !(l === '' && a[i - 1] === ''); }).join('\n');
  }

  async function copy(f) {
    var h = html(f), t = text(f);
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([h], { type: 'text/html' }), 'text/plain': new Blob([t], { type: 'text/plain' })
      })]);
      return;
    }
    // Older browsers: copy a rendered copy by selection, which carries the formatting too.
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:-9999px;top:0;';
    box.innerHTML = h; document.body.appendChild(box);
    var r = document.createRange(); r.selectNodeContents(box);
    var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    var ok = document.execCommand('copy'); sel.removeAllRanges(); box.remove();
    if (!ok) throw new Error('the browser refused');
  }

  async function api(qs, init) {
    var t = window.CBStudio && await window.CBStudio.token();
    if (!t) throw new Error('Sign in to the Studio first.');
    init = init || {};
    // X-Studio-Token, never Authorization: a large Identity token in Authorization makes Netlify answer 500.
    init.headers = Object.assign({ 'X-Studio-Token': t }, init.headers || {});
    var r = await fetch('/api/email-signatures' + (qs || ''), init);
    if (!r.ok) { var m = ''; try { m = (await r.json()).message; } catch (e) { /* not JSON */ } throw new Error(m || ('HTTP ' + r.status)); }
    return r;
  }

  async function cut(blob) {
    var img = await createImageBitmap(blob);
    var c = document.createElement('canvas'); c.width = c.height = PHOTO_CUT;
    var x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, PHOTO_CUT, PHOTO_CUT);
    var side = Math.min(img.width, img.height);
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, PHOTO_CUT, PHOTO_CUT);
    return new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.9); });
  }
  async function photo(slug, onStatus) {
    var q = '?slug=' + encodeURIComponent(slug);
    var got = await (await api(q)).json();
    if (got.photo || !got.source) return got.photo || null;
    if (onStatus) onStatus('Preparing the headshot…');
    var small = await cut(await (await api(q + '&source=1')).blob());
    got = await (await api(q, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: small })).json();
    return got.photo || null;
  }

  window.CBSignature = { html: html, text: text, phone: phone, copy: copy, photo: photo, api: api, esc: esc };
})();
