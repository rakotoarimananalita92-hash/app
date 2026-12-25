// Offline support, and PDFs shared from other apps. Raise VERSION when any file changes.
const VERSION = 'v1';
const fonts = ['FoxitDingbats', 'FoxitFixed', 'FoxitFixedBold', 'FoxitFixedBoldItalic', 'FoxitFixedItalic', 'FoxitSerif',
  'FoxitSerifBold', 'FoxitSerifBoldItalic', 'FoxitSerifItalic', 'FoxitSymbol'].map(f => f + '.pfb')
  .concat(['Bold', 'BoldItalic', 'Italic', 'Regular'].map(f => `LiberationSans-${f}.ttf`));
const SHELL = ['./', 'app.js', 'store.js', 'style.css', 'manifest.webmanifest', 'icons/icon-192.png',
  ...['pdf.min.mjs', 'pdf.worker.min.mjs', 'pdf_viewer.mjs', 'pdf_viewer.css', 'wasm/openjpeg.wasm', 'wasm/jbig2.wasm',
    'wasm/qcms_bg.wasm', ...fonts.map(f => 'standard_fonts/' + f)].map(f => 'vendor/pdfjs/' + f)];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION)
    .then(c => c.addAll(SHELL.map(url => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== 'shared').map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

async function receive(request) {
  const file = (await request.formData()).get('pdf');
  if (file instanceof File) {
    const cache = await caches.open('shared');
    await cache.put('shared.pdf', new Response(file, { headers: { 'x-name': encodeURIComponent(file.name) } }));
  }
  return Response.redirect('./?shared', 303);
}

async function serve(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request.mode === 'navigate' ? './' : request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) e.respondWith(receive(e.request));
  else if (e.request.method === 'GET') e.respondWith(serve(e.request));
});
