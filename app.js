// Interfaz de Emisiones Pablokeo.
import { API_BASES, MY_STATIONS, SHOW_LIMIT, buildSearchUrl, normalizeStation, CATEGORIES, createStore } from './lib.js';
import { createPlayer } from './player.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

let storage = null;
try { storage = window.localStorage; } catch { /* sin almacenamiento */ }
const store = createStore(storage);

const STATUS = {
  loading: 'Conectando…',
  playing: 'En directo',
  paused: 'En pausa',
  error: 'Esta emisora no está disponible ahora',
};
const ICON = { play: 'M8 5v14l11-7z', pause: 'M6 5h4v14H6zm8 0h4v14h-4z' };

// Reproductor de streams HLS (.m3u8) para navegadores sin soporte nativo.
const HLS_SRC = 'https://cdn.jsdelivr.net/npm/hls.js@1.7.4/dist/hls.min.js';
let hlsLib = null;
function loadHlsLib() {
  hlsLib ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = HLS_SRC;
    s.onload = () => (window.Hls ? resolve(window.Hls) : reject(new Error('hls.js no disponible')));
    s.onerror = () => { hlsLib = null; reject(new Error('no se pudo cargar hls.js')); };
    document.head.append(s);
  });
  return hlsLib;
}
async function attachHls(audio, url, onFatal) {
  const Hls = await loadHlsLib();
  if (!Hls.isSupported()) throw new Error('HLS no soportado');
  const hls = new Hls();
  await new Promise((resolve, reject) => {
    hls.on(Hls.Events.MANIFEST_PARSED, resolve);
    hls.on(Hls.Events.ERROR, (_e, data) => {
      if (!data.fatal) return;
      reject(new Error(data.details));
      onFatal();
    });
    hls.loadSource(url);
    hls.attachMedia(audio);
  }).catch((e) => { hls.destroy(); throw e; });
  return hls;
}

const player = createPlayer($('audio'), { onState: renderPlayer, attachHls });
let lastQuery = {};
let activeCat = 'espana';
let controller = null;

function logo(station) {
  const box = el('div', { className: 'logo' });
  box.setAttribute('aria-hidden', 'true');
  const initial = station.name.trim().charAt(0).toUpperCase() || '♪';
  if (station.favicon) {
    const img = el('img', { src: station.favicon, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
    img.onerror = () => { box.textContent = initial; };
    box.append(img);
  } else {
    box.textContent = initial;
  }
  return box;
}

function card(station) {
  const meta = [station.country, ...station.tags.slice(0, 2)].filter(Boolean).join(' · ');
  const listen = el('button', { className: 'listen', type: 'button' },
    logo(station),
    el('span', {}, el('strong', { textContent: station.name }), el('small', { textContent: meta || 'Radio en directo' })));
  listen.setAttribute('aria-label', `Escuchar ${station.name}`);
  listen.onclick = () => listenTo(station);

  const fav = store.isFavorite(station.id);
  const star = el('button', { className: 'star', type: 'button', textContent: fav ? '★' : '☆' });
  star.setAttribute('aria-pressed', String(fav));
  star.setAttribute('aria-label', fav ? `Quitar ${station.name} de favoritas` : `Añadir ${station.name} a favoritas`);
  star.onclick = () => { store.toggleFavorite(station); renderLists(); refreshStars(); };

  const hide = el('button', { className: 'hide', type: 'button', textContent: '🚫' });
  hide.setAttribute('aria-label', `Ocultar ${station.name}`);
  hide.title = 'Ocultar esta emisora';
  hide.onclick = () => { store.hide(station); renderAll(); };

  const c = el('div', { className: 'card' }, listen, star, hide);
  c.dataset.id = station.id;
  if (player.current()?.id === station.id) c.classList.add('on');
  return c;
}

let shown = [];
function refreshStars() { renderResults(shown); }
const visible = (list) => list.filter((s) => !store.isHidden(s.id));
function renderAll() { renderLists(); renderResults(shown); renderHidden(); }

function renderHidden() {
  const list = store.getHidden();
  $('hidden-box').hidden = !list.length;
  $('hidden-box').querySelector('summary').textContent = `Emisoras ocultas (${list.length})`;
  $('hidden-list').replaceChildren(...list.map((s) => {
    const b = el('button', { type: 'button', textContent: 'Mostrar' });
    b.setAttribute('aria-label', `Mostrar ${s.name}`);
    b.onclick = () => { store.unhide(s.id); renderAll(); };
    return el('li', {}, el('span', { textContent: s.name }), b);
  }));
}

function renderResults(stations) {
  shown = stations;
  const box = $('results');
  stations = visible(stations);
  if (!stations.length) {
    box.replaceChildren(el('p', { className: 'msg', textContent: 'Sin resultados. Prueba con otro nombre o categoría.' }));
    return;
  }
  box.replaceChildren(...stations.map(card));
}

function renderLists() {
  const mine = visible(MY_STATIONS);
  $('mine').closest('section').hidden = !mine.length;
  $('mine').replaceChildren(...mine.map(card));
  const favs = visible(store.getFavorites());
  $('favorites').replaceChildren(...(favs.length ? favs.map(card)
    : [el('p', { className: 'hint', textContent: 'Toca ☆ en una emisora para guardarla aquí.' })]));
  const recents = visible(store.getRecents());
  $('rec-section').hidden = !recents.length;
  $('recents').replaceChildren(...recents.map(card));
}

function renderCats() {
  $('cats').replaceChildren(...CATEGORIES.map((c) => {
    const b = el('button', { type: 'button', textContent: c.label });
    b.setAttribute('aria-pressed', String(c.id === activeCat));
    b.onclick = () => { activeCat = c.id; $('q').value = ''; renderCats(); search(c.query); };
    return b;
  }));
}

// Prueba cada servidor espejo hasta que uno responda bien.
async function fetchFromAnyServer(query, signal) {
  let lastError = new Error('sin servidores');
  for (const base of API_BASES) {
    try {
      const res = await fetch(buildSearchUrl(query, base), { signal });
      if (res.ok) return await res.json();
      lastError = new Error(String(res.status));
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      lastError = e;
    }
  }
  throw lastError;
}

async function search(query = {}) {
  lastQuery = query;
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  $('results').replaceChildren(el('p', { className: 'msg', textContent: 'Buscando emisoras…' }));
  try {
    const data = await fetchFromAnyServer(query, signal);
    const seen = new Set();
    const list = (Array.isArray(data) ? data : []).map(normalizeStation)
      .filter((s) => s && !seen.has(s.id) && seen.add(s.id))
      .slice(0, SHOW_LIMIT);
    renderResults(list);
  } catch (e) {
    if (e.name === 'AbortError') return;
    const retry = el('button', { type: 'button', textContent: 'Reintentar' });
    retry.onclick = () => search(lastQuery);
    $('results').replaceChildren(el('div', { className: 'msg' },
      el('p', { textContent: 'No se pudieron cargar las emisoras. Revisa tu conexión.' }), retry));
  }
}

function listenTo(station) {
  store.pushRecent(station);
  player.play(station);
  renderLists();
  renderResults(shown);
}

function renderPlayer(state, station) {
  if (station) {
    $('now-name').textContent = station.name;
    $('now-logo').replaceWith(Object.assign(logo(station), { id: 'now-logo' }));
  }
  $('now-status').textContent = STATUS[state] ?? '';
  const playing = state === 'playing' || state === 'loading';
  const btn = $('play');
  btn.disabled = !station;
  btn.setAttribute('aria-label', playing ? 'Pausar' : 'Reproducir');
  $('play-icon').setAttribute('d', playing ? ICON.pause : ICON.play);
  document.querySelectorAll('.card').forEach((c) => c.classList.toggle('on', c.dataset.id === station?.id));
  if ('mediaSession' in navigator && station) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: station.name, artist: 'Emisiones Pablokeo' });
  }
}

$('play').onclick = () => player.toggle();
$('vol').oninput = (e) => player.setVolume(e.target.value);
$('sleep').onchange = (e) => player.setSleep(Number(e.target.value));
$('search').onsubmit = (e) => {
  e.preventDefault();
  activeCat = '';
  renderCats();
  search({ text: $('q').value, countrycode: '' });
};

if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler?.('play', () => player.toggle());
  navigator.mediaSession.setActionHandler?.('pause', () => player.toggle());
}
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

renderCats();
renderLists();
renderHidden();
search(CATEGORIES.find((c) => c.id === activeCat).query);
