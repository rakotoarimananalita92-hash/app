import * as pdfjsLib from './vendor/pdfjs/pdf.min.mjs';
import * as viewerLib from './vendor/pdfjs/pdf_viewer.mjs';
import * as store from './store.js';

const $ = id => document.getElementById(id);
const vendor = new URL('vendor/pdfjs/', document.baseURI).href;
pdfjsLib.GlobalWorkerOptions.workerSrc = vendor + 'pdf.worker.min.mjs';

const container = $('viewerContainer');
const eventBus = new viewerLib.EventBus();
const linkService = new viewerLib.PDFLinkService({ eventBus, externalLinkTarget: viewerLib.LinkTarget.BLANK });
const findController = new viewerLib.PDFFindController({ eventBus, linkService });
const viewer = new viewerLib.PDFViewer({ container, viewer: $('viewer'), eventBus, linkService, findController });
linkService.setViewer(viewer);

let task = null;   // the pdf.js loading task of the open document
let book = null;   // its entry on the shelf

function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { $('toast').hidden = true; }, 5000);
}

/* ---------- Shelf ---------- */

async function showShelf() {
  const books = await store.list();
  $('empty').hidden = books.length > 0;
  $('shelf').replaceChildren(...books.map(b => {
    const li = document.createElement('li');
    const open = document.createElement('button');
    open.className = 'open';
    const cover = document.createElement('div');
    cover.className = 'cover';
    if (b.cover) {
      const img = new Image();
      img.src = b.cover;
      img.alt = '';
      cover.append(img);
    }
    const name = document.createElement('b');
    name.textContent = b.name;
    const where = document.createElement('small');
    where.textContent = `Pejy ${b.page} / ${b.pages}`;
    const bar = document.createElement('progress');
    bar.max = b.pages;
    bar.value = b.page;
    bar.setAttribute('aria-hidden', 'true');
    open.append(cover, name, where, bar);
    open.onclick = async () => {
      const file = await store.file(b.id);
      if (file) openFile(file, b.name);
      else toast('Tsy hita intsony ilay rakitra. Safidio indray azafady.');
    };
    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = '×';
    del.setAttribute('aria-label', `Hanala an'i ${b.name} amin'ny lisitra`);
    del.onclick = async () => { await store.remove(b.id); showShelf(); };
    li.append(open, del);
    return li;
  }));
}

async function makeCover(pdf) {
  const page = await pdf.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(280 / base.width, 380 / base.height) });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvas, viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.8);
}

/* ---------- Open and close ---------- */

function askPassword(wrong) {
  $('pwdMsg').textContent = wrong ? 'Diso ilay tenimiafina. Andramo indray.' : 'Ampidiro ny tenimiafina hanokafana azy.';
  $('pwdInput').value = '';
  const dialog = $('pwd');
  dialog.returnValue = 'cancel';
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => {
    const value = $('pwdInput').value;
    $('pwdInput').value = '';
    resolve(dialog.returnValue === 'ok' ? value : null);
  }, { once: true }));
}

$('pwdCancel').onclick = () => $('pwd').close('cancel');

async function openFile(file, name = file.name || 'PDF') {
  await closeBook();
  toast('Eo am-panokafana…');
  let cancelled = false;
  let mine;
  try {
    const data = await file.arrayBuffer();
    mine = task = pdfjsLib.getDocument({
      data,
      cMapUrl: vendor + 'cmaps/',
      standardFontDataUrl: vendor + 'standard_fonts/',
      wasmUrl: vendor + 'wasm/',
    });
    mine.onPassword = async (submit, reason) => {
      const value = await askPassword(reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD);
      if (value === null) { cancelled = true; mine.destroy(); } else submit(value);
    };
    const pdf = await mine.promise;
    if (mine !== task) return;   // another file was opened meanwhile

    const id = pdf.fingerprints[0];
    const known = await store.get(id);
    book = { id, name: name.replace(/\.pdf$/i, ''), pages: pdf.numPages, page: 1, ...known, opened: Date.now() };
    $('home').hidden = true;
    $('reader').hidden = false;
    $('title').textContent = document.title = book.name;
    $('pages').textContent = pdf.numPages;
    $('toast').hidden = true;
    history.pushState({ reading: true }, '');
    linkService.setDocument(pdf);
    viewer.setDocument(pdf);
    container.focus();
    showOutline(pdf);

    const current = book;
    if (!known) current.cover = await makeCover(pdf).catch(() => null);
    if (!await store.save(current, file)) toast('Feno ny toerana ka tsy voatahiry ao amin\'ny lisitra ity PDF ity.');
  } catch (error) {
    if (mine && mine !== task) return;
    task = null;
    if (cancelled) { $('toast').hidden = true; return; }
    console.error(error);
    toast('Tsy voasokatra ilay rakitra. Mety tsy PDF izy io, na simba.');
  }
}

async function closeBook() {
  const old = task;
  task = null;
  if (book) {
    await savePage();
    book = null;
    toggleFind(false);
    toggleToc(false);
    viewer.setDocument(null);
    linkService.setDocument(null);
  }
  await old?.destroy();
}

function savePage() {
  clearTimeout(savePage.timer);
  return book && store.save(book);
}

addEventListener('popstate', async () => {
  if (!book) return;
  await closeBook();
  $('reader').hidden = true;
  $('home').hidden = false;
  document.title = 'Mpamaky PDF';
  showShelf();
});
$('back').onclick = () => history.back();

/* ---------- Pages and zoom ---------- */

function showPage() {
  const n = viewer.currentPageNumber;
  $('page').value = n;
  $('prev').disabled = n <= 1;
  $('next').disabled = n >= viewer.pagesCount;
}
const isFit = () => viewer.currentScaleValue === 'page-width';

eventBus.on('pagesinit', () => {
  viewer.currentScaleValue = 'page-width';
  viewer.currentPageNumber = Math.min(book.page, viewer.pagesCount);
  showPage();
});
eventBus.on('pagechanging', ({ pageNumber }) => {
  showPage();
  if (!book) return;
  book.page = pageNumber;
  clearTimeout(savePage.timer);
  savePage.timer = setTimeout(savePage, 600);
});
eventBus.on('scalechanging', ({ scale }) => { $('fit').textContent = Math.round(scale * 100) + '%'; });
addEventListener('visibilitychange', () => { if (document.hidden) savePage(); });

$('prev').onclick = () => viewer.previousPage();
$('next').onclick = () => viewer.nextPage();
$('in').onclick = () => viewer.increaseScale();
$('out').onclick = () => viewer.decreaseScale();
$('fit').onclick = () => { viewer.currentScaleValue = isFit() ? 'page-fit' : 'page-width'; };
$('page').onfocus = e => e.target.select();
$('page').onchange = e => {
  const n = parseInt(e.target.value, 10);
  if (n >= 1 && n <= viewer.pagesCount) viewer.currentPageNumber = n;
  showPage();
};
$('page').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };

new ResizeObserver(() => {
  if (book && /^page-/.test(viewer.currentScaleValue)) viewer.currentScaleValue = viewer.currentScaleValue;
}).observe(container);

// Pinch on touch screens, Ctrl + wheel elsewhere
let pinch = 0;
const spread = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
function zoomBy(scaleFactor, x, y) {
  viewer.updateScale({ scaleFactor, origin: [x, y], drawingDelay: 300 });
}
container.addEventListener('touchstart', e => { pinch = e.touches.length === 2 ? spread(e.touches) : 0; }, { passive: true });
container.addEventListener('touchmove', e => {
  if (e.touches.length !== 2 || !pinch) return;
  e.preventDefault();
  const now = spread(e.touches);
  const factor = now / pinch;
  if (Math.abs(factor - 1) < 0.03) return;
  const [a, b] = e.touches;
  zoomBy(factor, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
  pinch = now;
}, { passive: false });
container.addEventListener('touchend', () => { pinch = 0; });
container.addEventListener('wheel', e => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  zoomBy(Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) / 200), e.clientX, e.clientY);
}, { passive: false });

/* ---------- Search ---------- */

function find(type, findPrevious = false) {
  eventBus.dispatch('find', {
    source: window, type, query: $('query').value, findPrevious,
    caseSensitive: false, entireWord: false, highlightAll: true, matchDiacritics: false,
  });
}
function toggleFind(on) {
  $('findbar').hidden = !on;
  $('findBtn').setAttribute('aria-expanded', on);
  if (on) { $('query').focus(); $('query').select(); if ($('query').value) find(''); }
  else { eventBus.dispatch('findbarclose', { source: window }); $('hits').textContent = ''; }
}
function showHits({ current, total }) {
  if (!$('findbar').hidden) $('hits').textContent = !$('query').value ? '' : total ? `${current} / ${total}` : 'Tsy hita';
}
eventBus.on('updatefindmatchescount', e => showHits(e.matchesCount));
eventBus.on('updatefindcontrolstate', e => {
  if (e.state !== viewerLib.FindState.PENDING) showHits(e.matchesCount);
});
$('findBtn').onclick = () => toggleFind($('findbar').hidden);
$('query').oninput = () => find('');
$('findbar').onsubmit = e => { e.preventDefault(); find('again'); };
$('prevHit').onclick = () => find('again', true);

/* ---------- Table of contents ---------- */

function toggleToc(on) {
  $('toc').hidden = !on;
  $('tocBtn').setAttribute('aria-expanded', on);
}
async function showOutline(pdf) {
  $('tocBtn').hidden = true;
  const outline = await pdf.getOutline().catch(() => null);
  if (!outline?.length || linkService.pdfDocument !== pdf) return;
  const build = items => {
    const ul = document.createElement('ul');
    for (const item of items) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.textContent = item.title;
      button.onclick = () => { if (item.dest) linkService.goToDestination(item.dest); toggleToc(false); };
      li.append(button);
      if (item.items.length) li.append(build(item.items));
      ul.append(li);
    }
    return ul;
  };
  $('toc').replaceChildren(build(outline));
  $('tocBtn').hidden = false;
}
$('tocBtn').onclick = () => toggleToc($('toc').hidden);
container.addEventListener('click', () => toggleToc(false));

/* ---------- Night mode ---------- */

function setNight(on) {
  $('reader').classList.toggle('night', on);
  $('night').setAttribute('aria-pressed', on);
  try { localStorage.setItem('night', on ? '1' : ''); } catch { /* storage blocked */ }
}
$('night').onclick = () => setNight(!$('reader').classList.contains('night'));
try { setNight(!!localStorage.getItem('night')); } catch { /* storage blocked */ }

/* ---------- Keyboard ---------- */

addEventListener('keydown', e => {
  if (!book || $('pwd').open) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFind(true); return; }
  if (e.key === 'Escape') { toggleFind(false); toggleToc(false); container.focus(); return; }
  if (e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowRight') viewer.nextPage();
  else if (e.key === 'ArrowLeft') viewer.previousPage();
  else if (e.key === '+' || e.key === '=') viewer.increaseScale();
  else if (e.key === '-') viewer.decreaseScale();
});

/* ---------- Ways in: picker, drop, "Open with", share ---------- */

$('file').onchange = e => {
  const [file] = e.target.files;
  if (file) openFile(file);
  e.target.value = '';
};
let depth = 0;
const hasFile = e => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', e => { if (hasFile(e)) { depth++; document.body.classList.add('drop'); } });
addEventListener('dragleave', e => { if (hasFile(e) && --depth <= 0) { depth = 0; document.body.classList.remove('drop'); } });
addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); });
addEventListener('drop', e => {
  if (!hasFile(e)) return;
  e.preventDefault();
  depth = 0;
  document.body.classList.remove('drop');
  if (e.dataTransfer.files[0]) openFile(e.dataTransfer.files[0]);
});
window.launchQueue?.setConsumer(async ({ files }) => { if (files?.length) openFile(await files[0].getFile()); });

async function openShared() {
  if (!new URLSearchParams(location.search).has('shared')) return;
  history.replaceState(null, '', location.pathname);
  const cache = await caches.open('shared');
  const response = await cache.match('shared.pdf');
  if (!response) return;
  await cache.delete('shared.pdf');
  openFile(await response.blob(), decodeURIComponent(response.headers.get('x-name') || 'PDF'));
}

if (isSecureContext) navigator.serviceWorker?.register('sw.js').catch(() => { /* works online without it */ });
showShelf();
openShared().catch(console.error);
