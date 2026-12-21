import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer } from '../player.js';

function fakeAudio({ failPlay = false } = {}) {
  const h = {};
  return {
    src: '', volume: 1, paused: true, calls: [],
    addEventListener(t, f) { (h[t] ||= []).push(f); },
    emit(t) { (h[t] || []).forEach(f => f()); },
    play() { this.calls.push('play'); this.paused = false; return failPlay ? Promise.reject(new Error('blocked')) : Promise.resolve(); },
    pause() { this.calls.push('pause'); this.paused = true; },
    removeAttribute(a) { if (a === 'src') this.src = ''; },
    load() {},
  };
}
function fakeTimers() {
  const t = { pending: new Map(), next: 1, last: null };
  t.set = (fn, ms) => { const id = t.next++; t.pending.set(id, { fn, ms }); t.last = ms; return id; };
  t.clear = (id) => t.pending.delete(id);
  t.fire = () => { for (const [id, { fn }] of [...t.pending]) { t.pending.delete(id); fn(); } };
  return t;
}
const st = (n) => ({ id: 'id' + n, name: 'Radio ' + n, url: 'https://s/' + n });

test('play pone la fuente y pasa por loading → playing', async () => {
  const a = fakeAudio(); const states = [];
  const p = createPlayer(a, { onState: (s) => states.push(s) });
  await p.play(st(1));
  assert.equal(a.src, 'https://s/1');
  a.emit('playing');
  assert.deepEqual(states, ['loading', 'playing']);
  assert.equal(p.current().id, 'id1');
});

test('evento error → estado error', async () => {
  const a = fakeAudio(); const states = [];
  const p = createPlayer(a, { onState: (s) => states.push(s) });
  await p.play(st(1)); a.emit('error');
  assert.equal(states.at(-1), 'error');
});

test('play rechazado por el navegador → error', async () => {
  const a = fakeAudio({ failPlay: true }); const states = [];
  const p = createPlayer(a, { onState: (s) => states.push(s) });
  await p.play(st(1));
  assert.equal(states.at(-1), 'error');
});

test('toggle pausa y reanuda', async () => {
  const a = fakeAudio(); const states = [];
  const p = createPlayer(a, { onState: (s) => states.push(s) });
  await p.play(st(1)); a.emit('playing');
  await p.toggle();
  assert.equal(states.at(-1), 'paused');
  await p.toggle();
  assert.equal(states.at(-1), 'loading');
});

test('toggle sin emisora no hace nada', async () => {
  const a = fakeAudio(); const p = createPlayer(a, {});
  await p.toggle();
  assert.deepEqual(a.calls, []);
});

test('setVolume limita a 0..1', () => {
  const a = fakeAudio(); const p = createPlayer(a, {});
  p.setVolume(2); assert.equal(a.volume, 1);
  p.setVolume(-1); assert.equal(a.volume, 0);
  p.setVolume(0.4); assert.equal(a.volume, 0.4);
});

test('sleep-timer: 30 min, sobrevive al cambio de emisora y pausa al vencer', async () => {
  const a = fakeAudio(); const t = fakeTimers(); const states = [];
  const p = createPlayer(a, { onState: (s) => states.push(s), setTimeoutFn: t.set, clearTimeoutFn: t.clear });
  await p.play(st(1));
  p.setSleep(30);
  assert.equal(t.last, 1800000);
  await p.play(st(2));
  assert.equal(t.pending.size, 1);
  t.fire();
  assert.equal(a.calls.at(-1), 'pause');
  assert.equal(states.at(-1), 'paused');
});

test('setSleep(0) cancela el temporizador', () => {
  const a = fakeAudio(); const t = fakeTimers();
  const p = createPlayer(a, { setTimeoutFn: t.set, clearTimeoutFn: t.clear });
  p.setSleep(15); p.setSleep(0);
  assert.equal(t.pending.size, 0);
});

test('hls: si el navegador no sabe HLS, usa attachHls y no pone src', async () => {
  const a = fakeAudio(); a.canPlayType = () => '';
  const seen = []; const handle = { destroyed: false, destroy() { this.destroyed = true; } };
  const p = createPlayer(a, { attachHls: async (audio, url) => { seen.push(url); return handle; } });
  await p.play({ id: 'h', name: 'H', url: 'https://s/live.m3u8' });
  assert.deepEqual(seen, ['https://s/live.m3u8']);
  assert.equal(a.src, '');
  await p.play(st(2));
  assert.equal(handle.destroyed, true);
  assert.equal(a.src, 'https://s/2');
});

test('hls: si el navegador sabe HLS (Safari), pone src directo', async () => {
  const a = fakeAudio(); a.canPlayType = () => 'maybe';
  let used = false;
  const p = createPlayer(a, { attachHls: async () => { used = true; return { destroy() {} }; } });
  await p.play({ id: 'h', name: 'H', url: 'https://s/live.m3u8' });
  assert.equal(used, false);
  assert.equal(a.src, 'https://s/live.m3u8');
});

test('hls: si attachHls falla → estado error', async () => {
  const a = fakeAudio(); a.canPlayType = () => ''; const states = [];
  const p = createPlayer(a, { onState: (s) => states.push(s), attachHls: async () => { throw new Error('no hls'); } });
  await p.play({ id: 'h', name: 'H', url: 'https://s/live.m3u8' });
  assert.equal(states.at(-1), 'error');
});
