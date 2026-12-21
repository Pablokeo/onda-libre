// Reproductor de Emisiones Pablokeo: envuelve un <audio> y el temporizador de apagado.

import { isHls } from './lib.js';

const HLS_TYPE = 'application/vnd.apple.mpegurl';

// attachHls(audio, url) → Promise<{ destroy() }>: conecta un stream HLS al <audio>
// en navegadores que no lo reproducen de forma nativa (Chrome, Firefox).
export function createPlayer(audio, { onState = () => {}, setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout, attachHls = null } = {}) {
  let hls = null;
  let station = null;
  let sleepId = null;
  const emit = (s) => onState(s, station);

  audio.addEventListener('playing', () => emit('playing'));
  audio.addEventListener('waiting', () => station && emit('loading'));
  audio.addEventListener('error', () => station && emit('error'));

  async function start() {
    emit('loading');
    try {
      await audio.play();
    } catch {
      emit('error');
    }
  }

  return {
    current: () => station,
    async play(next) {
      station = next;
      hls?.destroy();
      hls = null;
      const needsHelper = isHls(next.url) && !audio.canPlayType?.(HLS_TYPE) && attachHls;
      if (needsHelper) {
        audio.removeAttribute?.('src');
        emit('loading');
        try {
          hls = await attachHls(audio, next.url, () => station === next && emit('error'));
        } catch {
          emit('error');
          return;
        }
        if (station !== next) return;
      } else {
        audio.src = next.url;
      }
      await start();
    },
    async toggle() {
      if (!station) return;
      if (audio.paused) {
        await start();
      } else {
        audio.pause();
        emit('paused');
      }
    },
    setVolume(v) {
      audio.volume = Math.min(1, Math.max(0, Number(v) || 0));
    },
    setSleep(minutes) {
      if (sleepId !== null) clearTimeoutFn(sleepId);
      sleepId = null;
      if (minutes > 0) {
        sleepId = setTimeoutFn(() => {
          sleepId = null;
          audio.pause();
          emit('paused');
        }, minutes * 60 * 1000);
      }
    },
  };
}
