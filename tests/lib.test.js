import { test } from 'node:test';
import assert from 'node:assert/strict';
import { API_BASE, buildSearchUrl, normalizeStation, CATEGORIES, createStore } from '../lib.js';

const memStorage = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const st = (i) => ({ id: 'id' + i, name: 'Radio ' + i, url: 'https://s/' + i, favicon: '', country: 'Spain', tags: [], codec: 'MP3', bitrate: 128 });

test('buildSearchUrl incluye texto, país, hidebroken y límite', () => {
  const u = new URL(buildSearchUrl({ text: 'cope' }));
  assert.equal(u.origin + u.pathname, API_BASE + '/stations/search');
  assert.equal(u.searchParams.get('name'), 'cope');
  assert.equal(u.searchParams.get('countrycode'), 'ES');
  assert.equal(u.searchParams.get('hidebroken'), 'true');
  assert.equal(u.searchParams.get('limit'), '150');
  assert.equal(u.searchParams.get('order'), 'clickcount');
  assert.equal(u.searchParams.get('reverse'), 'true');
});

test('buildSearchUrl con tag y sin país', () => {
  const u = new URL(buildSearchUrl({ tag: 'news', countrycode: '' }));
  assert.equal(u.searchParams.get('tag'), 'news');
  assert.equal(u.searchParams.has('countrycode'), false);
  assert.equal(u.searchParams.has('name'), false);
});

test('buildSearchUrl codifica símbolos sin romperse', () => {
  const u = new URL(buildSearchUrl({ text: '<b>Música & más</b>' }));
  assert.equal(u.searchParams.get('name'), '<b>Música & más</b>');
});

test('normalizeStation descarta emisoras en otros idiomas', () => {
  assert.equal(normalizeStation({ stationuuid: 'c', name: 'Cat', url_resolved: 'https://x', language: 'catalan', countrycode: 'ES' }), null);
});

test('normalizeStation descarta streams http', () => {
  assert.equal(normalizeStation({ stationuuid: 'a', name: 'X', url_resolved: 'http://x' }), null);
  assert.equal(normalizeStation({ stationuuid: 'a', name: 'X', url_resolved: '' }), null);
});

test('normalizeStation normaliza una emisora https', () => {
  const s = normalizeStation({ stationuuid: 'a1', countrycode: 'ES', name: '  Radio Uno ', url_resolved: 'https://x/stream', favicon: 'https://x/f.png', country: 'Spain', tags: 'news, talk ,,', codec: 'MP3', bitrate: 128 });
  assert.deepEqual(s, { id: 'a1', name: 'Radio Uno', url: 'https://x/stream', favicon: 'https://x/f.png', country: 'Spain', tags: ['news', 'talk'], codec: 'MP3', bitrate: 128 });
});

test('normalizeStation solo acepta favicon https', () => {
  const s = normalizeStation({ stationuuid: 'a1', countrycode: 'ES', name: 'R', url_resolved: 'https://x', favicon: 'http://x/f.png' });
  assert.equal(s.favicon, '');
});

test('CATEGORIES tiene las cinco categorías', () => {
  assert.deepEqual(CATEGORIES.map(c => c.id), ['noticias', 'musica', 'deportes', 'espana', 'mundo']);
  assert.equal(CATEGORIES.find(c => c.id === 'noticias').query.tag, 'news');
  assert.equal(CATEGORIES.find(c => c.id === 'mundo').query.countrycode, '');
});

test('toggleFavorite añade y quita', () => {
  const s = createStore(memStorage());
  assert.equal(s.toggleFavorite(st(1)), true);
  assert.equal(s.isFavorite('id1'), true);
  assert.equal(s.getFavorites().length, 1);
  assert.equal(s.toggleFavorite(st(1)), false);
  assert.equal(s.isFavorite('id1'), false);
});

test('favoritas persisten en el storage', () => {
  const mem = memStorage();
  createStore(mem).toggleFavorite(st(2));
  assert.equal(createStore(mem).isFavorite('id2'), true);
});

test('pushRecent guarda 10 sin repetidos, último primero', () => {
  const s = createStore(memStorage());
  for (let i = 0; i < 12; i++) s.pushRecent(st(i));
  s.pushRecent(st(5));
  const r = s.getRecents();
  assert.equal(r.length, 10);
  assert.equal(r[0].id, 'id5');
  assert.equal(new Set(r.map(x => x.id)).size, 10);
});

test('storage-throws: la tienda no falla si el storage lanza', () => {
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
  const s = createStore(bad);
  assert.deepEqual(s.getFavorites(), []);
  assert.doesNotThrow(() => s.toggleFavorite(st(1)));
  assert.doesNotThrow(() => s.pushRecent(st(1)));
  assert.equal(s.isFavorite('id1'), true);
});

test('storage corrupto se trata como vacío', () => {
  const mem = memStorage(); mem.setItem('ondalibre.favoritas', '{no json');
  assert.deepEqual(createStore(mem).getFavorites(), []);
});

test('fallback: hay varios servidores y buildSearchUrl acepta uno concreto', async () => {
  const { API_BASES } = await import('../lib.js');
  assert.ok(API_BASES.length >= 3);
  assert.equal(API_BASES[0], API_BASE);
  const u = buildSearchUrl({ text: 'x' }, API_BASES[1]);
  assert.ok(u.startsWith(API_BASES[1] + '/stations/search?'));
});

test('MY_STATIONS: Onda Cero Madrid y Canal Fiesta Radio, válidas y https', async () => {
  const { MY_STATIONS } = await import('../lib.js');
  assert.deepEqual(MY_STATIONS.map(s => s.name), ['Onda Cero Madrid', 'Canal Fiesta Radio']);
  for (const s of MY_STATIONS) {
    assert.ok(s.id && s.url.startsWith('https://'), s.name);
    assert.ok(Array.isArray(s.tags));
    assert.ok(s.favicon === '' || s.favicon.startsWith('https://'));
  }
});

test('isHls reconoce listas m3u8', async () => {
  const { isHls } = await import('../lib.js');
  assert.equal(isHls('https://x/live/bitrate_1.m3u8'), true);
  assert.equal(isHls('https://x/a.m3u8?token=1'), true);
  assert.equal(isHls('https://x/cfr.mp3'), false);
});

test('isSpanishStation: acepta variantes de español y rechaza otros idiomas', async () => {
  const { isSpanishStation } = await import('../lib.js');
  for (const language of ['spanish', 'spain', 'Spanish,English', 'castellano. español', 'español internacional', 'espaňol', 'espanish', 'catalan,spanish', 'Español'])
    assert.equal(isSpanishStation({ language, countrycode: 'ES' }), true, language);
  for (const language of ['catalan', 'english', 'basque', 'galician', 'galego', 'dutch', 'portuguese'])
    assert.equal(isSpanishStation({ language, countrycode: 'ES' }), false, language);
});

test('isSpanishStation: sin idioma, solo si el país es hispanohablante', async () => {
  const { isSpanishStation } = await import('../lib.js');
  assert.equal(isSpanishStation({ language: '', countrycode: 'ES' }), true);
  assert.equal(isSpanishStation({ language: '  ', countrycode: 'MX' }), true);
  assert.equal(isSpanishStation({ language: '', countrycode: 'GB' }), false);
  assert.equal(isSpanishStation({ countrycode: 'US' }), false);
  assert.equal(isSpanishStation({}), false);
});

test('buildSearchUrl: pide más resultados para filtrar y, sin país, solo español', () => {
  const es = new URL(buildSearchUrl({}));
  assert.equal(es.searchParams.get('limit'), '150');
  assert.equal(es.searchParams.has('language'), false);
  const mundo = new URL(buildSearchUrl({ countrycode: '' }));
  assert.equal(mundo.searchParams.get('language'), 'spanish');
});

test('ocultas: hide, isHidden, getHidden y unhide', () => {
  const s = createStore(memStorage());
  assert.equal(s.isHidden('id1'), false);
  s.hide(st(1)); s.hide(st(2)); s.hide(st(1));
  assert.equal(s.isHidden('id1'), true);
  assert.deepEqual(s.getHidden().map(x => x.id), ['id2', 'id1']);
  s.unhide('id1');
  assert.equal(s.isHidden('id1'), false);
  assert.deepEqual(s.getHidden().map(x => x.id), ['id2']);
});

test('ocultas: persisten y guardan solo id y nombre', () => {
  const mem = memStorage();
  createStore(mem).hide(st(3));
  const again = createStore(mem);
  assert.equal(again.isHidden('id3'), true);
  assert.deepEqual(again.getHidden(), [{ id: 'id3', name: 'Radio 3' }]);
});

test('ocultas: toleran storage que lanza', () => {
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  const s = createStore(bad);
  assert.doesNotThrow(() => s.hide(st(1)));
  assert.equal(s.isHidden('id1'), true);
  assert.doesNotThrow(() => s.unhide('id1'));
});
