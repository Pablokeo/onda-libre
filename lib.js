// Lógica pura de Emisiones Pablokeo: sin DOM, probada con node --test.

// Servidores espejo del directorio Radio Browser, por orden de preferencia.
export const API_BASES = [
  'https://de1.api.radio-browser.info/json',
  'https://de2.api.radio-browser.info/json',
  'https://fi1.api.radio-browser.info/json',
  'https://all.api.radio-browser.info/json',
];
export const API_BASE = API_BASES[0];

export const CATEGORIES = [
  { id: 'noticias', label: 'Noticias', query: { tag: 'news' } },
  { id: 'musica', label: 'Música', query: { tag: 'music' } },
  { id: 'deportes', label: 'Deportes', query: { tag: 'sports' } },
  { id: 'espana', label: 'España', query: { countrycode: 'ES' } },
  { id: 'mundo', label: 'Mundo', query: { countrycode: '' } },
];

// Cuántas emisoras se muestran y cuántas se piden (de más, para poder filtrar por idioma).
export const SHOW_LIMIT = 40;
const FETCH_LIMIT = 150;

const SPANISH_RE = /spanish|\bspain\b|espa[nñň]ol|castellano/i;
const SPANISH_COUNTRIES = new Set(['ES', 'MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'GT', 'CU', 'BO', 'DO', 'HN', 'PY', 'SV', 'NI', 'CR', 'PA', 'UY', 'PR', 'GQ']);

// En español: marcada como tal (cualquier variante), o sin idioma indicado y de un país hispanohablante.
export function isSpanishStation({ language = '', countrycode = '' } = {}) {
  const lang = String(language ?? '').trim();
  if (lang) return SPANISH_RE.test(lang);
  return SPANISH_COUNTRIES.has(String(countrycode ?? '').toUpperCase());
}

export function buildSearchUrl({ text = '', countrycode = 'ES', tag = '', limit = FETCH_LIMIT } = {}, base = API_BASE) {
  const p = new URLSearchParams();
  if (text.trim()) p.set('name', text.trim());
  if (countrycode) p.set('countrycode', countrycode);
  if (tag) p.set('tag', tag);
  if (!countrycode) p.set('language', 'spanish');
  p.set('hidebroken', 'true');
  p.set('order', 'clickcount');
  p.set('reverse', 'true');
  p.set('limit', String(limit));
  return `${base}/stations/search?${p}`;
}

// Emisoras fijas del usuario: salen siempre arriba, en cualquier dispositivo.
// Datos del directorio Radio Browser (stationuuid = id).
export const MY_STATIONS = [
  {
    id: 'f689bded-29d7-41f4-866d-55e0e18591db',
    name: 'Onda Cero Madrid',
    url: 'https://atres-live.ondacero.es/live/ondacero/bitrate_1.m3u8',
    favicon: 'https://statics.atresmedia.com/ondacero/webapp/static/logotipo.svg',
    country: 'Madrid',
    tags: ['noticias', 'actualidad'],
    codec: 'AAC',
    bitrate: 128,
  },
  {
    id: '040e5997-984b-4fd8-a758-2bb328daa4ed',
    name: 'Canal Fiesta Radio',
    url: 'https://rtva-live-radio.flumotion.com/rtva/cfr.mp3',
    favicon: '',
    country: 'Andalucía',
    tags: ['música', 'Canal Sur'],
    codec: 'MP3',
    bitrate: 320,
  },
];

// Listas de streaming HLS (.m3u8), que Chrome no siempre reproduce solo.
export function isHls(url) {
  try {
    return new URL(url).pathname.toLowerCase().endsWith('.m3u8');
  } catch {
    return false;
  }
}

const isHttps = (u) => typeof u === 'string' && u.startsWith('https://');

export function normalizeStation(raw) {
  if (!raw || !isHttps(raw.url_resolved) || !isSpanishStation(raw)) return null;
  return {
    id: String(raw.stationuuid ?? raw.url_resolved),
    name: String(raw.name ?? '').trim() || 'Emisora sin nombre',
    url: raw.url_resolved,
    favicon: isHttps(raw.favicon) ? raw.favicon : '',
    country: String(raw.country ?? ''),
    tags: String(raw.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean),
    codec: String(raw.codec ?? ''),
    bitrate: Number(raw.bitrate) || 0,
  };
}

const KEYS = { fav: 'ondalibre.favoritas', rec: 'ondalibre.recientes', hidden: 'ondalibre.ocultas' };
const MAX_RECENTS = 10;

export function createStore(storage) {
  const read = (key) => {
    try {
      const v = JSON.parse(storage?.getItem(key) ?? '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };
  const write = (key, list) => {
    try { storage?.setItem(key, JSON.stringify(list)); } catch { /* sin almacenamiento: seguimos en memoria */ }
  };
  let favs = read(KEYS.fav);
  let recents = read(KEYS.rec);
  let hidden = read(KEYS.hidden);

  return {
    getFavorites: () => [...favs],
    isFavorite: (id) => favs.some((s) => s.id === id),
    toggleFavorite(station) {
      const was = favs.some((s) => s.id === station.id);
      favs = was ? favs.filter((s) => s.id !== station.id) : [station, ...favs];
      write(KEYS.fav, favs);
      return !was;
    },
    getRecents: () => [...recents],
    pushRecent(station) {
      recents = [station, ...recents.filter((s) => s.id !== station.id)].slice(0, MAX_RECENTS);
      write(KEYS.rec, recents);
    },
    // Ocultas: se guardan solo id y nombre (para poder recuperarlas).
    getHidden: () => [...hidden],
    isHidden: (id) => hidden.some((s) => s.id === id),
    hide(station) {
      if (hidden.some((s) => s.id === station.id)) return;
      hidden = [{ id: station.id, name: station.name }, ...hidden];
      write(KEYS.hidden, hidden);
    },
    unhide(id) {
      hidden = hidden.filter((s) => s.id !== id);
      write(KEYS.hidden, hidden);
    },
  };
}
