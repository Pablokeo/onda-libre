// Prueba de extremo a extremo de Emisiones Pablokeo con la API y el audio simulados.
// Uso: node tests/e2e.mjs [--shot ruta.png]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

const server = http.createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(ROOT, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'text/html' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

function silentWav(seconds = 30) {
  const rate = 8000, n = rate * seconds, b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); b.fill(128, 44);
  return b;
}
const WAV = silentWav();

const STATIONS = [
  { stationuuid: 'u1', name: 'Radio Prueba Uno', countrycode: 'ES', language: 'spanish', url_resolved: 'https://stream.test/ok1', favicon: '', country: 'Spain', tags: 'news,talk', codec: 'MP3', bitrate: 128 },
  { stationuuid: 'u2', name: '<b>Test</b>', countrycode: 'ES', language: 'spanish', url_resolved: 'https://stream.test/ok2', favicon: '', country: 'Spain', tags: 'music', codec: 'MP3', bitrate: 128 },
  { stationuuid: 'u3', name: 'Radio Rota', countrycode: 'ES', language: 'spanish', url_resolved: 'https://stream.test/bad', favicon: '', country: 'Spain', tags: '', codec: 'MP3', bitrate: 64 },
  { stationuuid: 'u5', name: 'Radio Anglesa', url_resolved: 'https://stream.test/ok5', favicon: '', country: 'Spain', countrycode: 'ES', language: 'english', tags: '', codec: 'MP3', bitrate: 128 },
  { stationuuid: 'u4', name: 'Radio Insegura', url_resolved: 'http://stream.test/http', favicon: '', country: 'Spain', tags: '', codec: 'MP3', bitrate: 64 },
];

const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ serviceWorkers: 'block' });
let apiMode = 'ok';
await ctx.route('**/json/stations/search**', (route) =>
  apiMode === 'ok'
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATIONS) })
    : route.fulfill({ status: 500, body: 'down' }));
await ctx.route('https://stream.test/**', (route) =>
  route.request().url().endsWith('/bad')
    ? route.fulfill({ status: 404, body: '' })
    : route.fulfill({ status: 200, contentType: 'audio/wav', body: WAV }));

const page = await ctx.newPage();
page.setDefaultTimeout(10000);
setTimeout(() => { console.log('TIEMPO AGOTADO'); process.exit(2); }, 100000).unref();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); } catch (e) { results.push(['FALLA', name, e.message.split('\n')[0]]); }
}
const cards = () => page.locator('#results .card');

await page.goto(BASE);

await check('nombre: Emisiones Pablokeo en título, cabecera y manifest', async () => {
  assert.equal(await page.title(), 'Emisiones Pablokeo');
  assert.equal(await page.locator('h1').textContent(), 'Emisiones Pablokeo');
  const m = JSON.parse(await readFile(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.name, 'Emisiones Pablokeo');
  assert.ok(m.short_name.length <= 12, m.short_name);
});

await check('Mis emisoras: Onda Cero Madrid y Canal Fiesta Radio arriba', async () => {
  await page.locator('#mine .card', { hasText: 'Onda Cero Madrid' }).waitFor({ timeout: 5000 });
  await page.locator('#mine .card', { hasText: 'Canal Fiesta Radio' }).waitFor({ timeout: 2000 });
  const ids = await page.$$eval('main section', (els) => els.map((e) => e.querySelector('h2')?.textContent));
  assert.equal(ids[0], 'Mis emisoras');
});

await check('carga y muestra 3 tarjetas (descarta la http)', async () => {
  await cards().first().waitFor({ timeout: 5000 });
  assert.equal(await cards().count(), 3);
});

await check('idioma: no muestra emisoras en otros idiomas', async () => {
  assert.equal(await cards().filter({ hasText: 'Radio Anglesa' }).count(), 0);
});

await check('escapes-names: el nombre con <b> se muestra literal', async () => {
  const card = cards().filter({ hasText: '<b>Test</b>' });
  assert.equal(await card.count(), 1);
  assert.equal(await card.locator('b').count(), 0);
});

await check('favorita: aparece en Favoritas y sobrevive a recarga', async () => {
  await cards().filter({ hasText: 'Radio Prueba Uno' }).getByRole('button', { name: /favoritas/i }).click();
  await page.locator('#favorites .card', { hasText: 'Radio Prueba Uno' }).waitFor({ timeout: 3000 });
  await page.reload();
  await page.locator('#favorites .card', { hasText: 'Radio Prueba Uno' }).waitFor({ timeout: 5000 });
});

await check('ocultar: desaparece de resultados y favoritas, y se puede recuperar', async () => {
  await cards().filter({ hasText: 'Radio Prueba Uno' }).getByRole('button', { name: /^Ocultar/ }).click();
  assert.equal(await cards().filter({ hasText: 'Radio Prueba Uno' }).count(), 0);
  assert.equal(await page.locator('#favorites .card', { hasText: 'Radio Prueba Uno' }).count(), 0);
  await page.locator('#hidden-box summary', { hasText: '(1)' }).waitFor({ timeout: 2000 });
  await page.reload();
  await cards().first().waitFor({ timeout: 5000 });
  assert.equal(await cards().filter({ hasText: 'Radio Prueba Uno' }).count(), 0);
  await page.locator('#hidden-box summary').click();
  await page.getByRole('button', { name: 'Mostrar Radio Prueba Uno' }).click();
  await cards().filter({ hasText: 'Radio Prueba Uno' }).waitFor({ timeout: 3000 });
  await page.locator('#favorites .card', { hasText: 'Radio Prueba Uno' }).waitFor({ timeout: 2000 });
  assert.equal(await page.locator('#hidden-box').isHidden(), true);
});

await check('ocultar: también funciona en Mis emisoras', async () => {
  await page.locator('#mine .card', { hasText: 'Canal Fiesta Radio' }).getByRole('button', { name: /^Ocultar/ }).click();
  assert.equal(await page.locator('#mine .card', { hasText: 'Canal Fiesta Radio' }).count(), 0);
  await page.$eval('#hidden-box', (d) => { d.open = true; });
  await page.getByRole('button', { name: 'Mostrar Canal Fiesta Radio' }).click();
  await page.locator('#mine .card', { hasText: 'Canal Fiesta Radio' }).waitFor({ timeout: 2000 });
});

await check('reproducir: la barra muestra la emisora y estado En directo', async () => {
  await cards().filter({ hasText: 'Radio Prueba Uno' }).getByRole('button', { name: /escuchar/i }).click();
  await page.locator('#now-name', { hasText: 'Radio Prueba Uno' }).waitFor({ timeout: 3000 });
  await page.locator('#now-status', { hasText: 'En directo' }).waitFor({ timeout: 8000 });
  await page.locator('#recents .card', { hasText: 'Radio Prueba Uno' }).waitFor({ timeout: 3000 });
});

await check('stream-error: aviso de no disponible y sin colgarse', async () => {
  await cards().filter({ hasText: 'Radio Rota' }).getByRole('button', { name: /escuchar/i }).click();
  await page.locator('#now-status', { hasText: 'no está disponible' }).waitFor({ timeout: 8000 });
  assert.equal(await page.locator('#play').getAttribute('aria-label'), 'Reproducir');
});

await check('búsqueda sin resultados muestra "Sin resultados"', async () => {
  await ctx.unroute('**/json/stations/search**');
  await ctx.route('**/json/stations/search**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.fill('#q', 'zzzz');
  await page.press('#q', 'Enter');
  await page.locator('#results', { hasText: 'Sin resultados' }).waitFor({ timeout: 5000 });
});

await check('api-down: aviso + Reintentar y favoritas visibles', async () => {
  await ctx.unroute('**/json/stations/search**');
  await ctx.route('**/json/stations/search**', (r) => r.fulfill({ status: 500, body: 'down' }));
  await page.reload();
  await page.locator('#results', { hasText: 'No se pudieron cargar las emisoras' }).waitFor({ timeout: 8000 });
  await page.getByRole('button', { name: 'Reintentar' }).waitFor({ timeout: 2000 });
  await page.locator('#favorites .card', { hasText: 'Radio Prueba Uno' }).waitFor({ timeout: 2000 });
});

await check('fallback: si el primer servidor cae, usa otro', async () => {
  await ctx.unroute('**/json/stations/search**');
  await ctx.route('**/json/stations/search**', (r) => r.request().url().includes('de1.api.')
    ? r.fulfill({ status: 503, body: 'down' })
    : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATIONS) }));
  await page.reload();
  await cards().first().waitFor({ timeout: 8000 });
  assert.equal(await cards().count(), 3);
});

await check('buscador: no promete buscar por ciudad', async () => {
  const ph = await page.getAttribute('#q', 'placeholder');
  assert.ok(!/ciudad/i.test(ph), ph);
});

await check('sin errores de JavaScript', async () => assert.deepEqual(errors, []));

const shotIdx = process.argv.indexOf('--shot');
if (shotIdx > 0) {
  await ctx.unroute('**/json/stations/search**');
  await ctx.route('**/json/stations/search**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATIONS) }));
  for (const [w, h, suffix] of [[1280, 860, ''], [390, 844, '-movil']]) {
    await page.setViewportSize({ width: w, height: h });
    await page.reload();
    await cards().first().waitFor({ timeout: 5000 });
    await cards().filter({ hasText: 'Radio Prueba Uno' }).getByRole('button', { name: /escuchar/i }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: process.argv[shotIdx + 1].replace(/\.png$/, `${suffix}.png`) });
  }
}

await browser.close();
server.close();
for (const r of results) console.log(r.join(' — '));
const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`${results.length - failed}/${results.length} pruebas e2e correctas`);
process.exit(failed ? 1 : 0);
