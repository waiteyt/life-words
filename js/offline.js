// 離線使用：把照片和台語錄音先存到這台裝置。快取名稱要和 sw.js 一致。
import { cardUrls } from './images.js';
import { taigiUrl } from './speech.js';

export const MEDIA_CACHE = 'lw-media-2', AUDIO_CACHE = 'lw-audio-1';
const wait = ms => new Promise(r => setTimeout(r, ms));

export const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// 請系統不要自動清掉進度、照片和錄音
export function keepStorage() { try { navigator.storage?.persist?.().catch(() => {}); } catch {} }

async function jobsFor(words) {
  const jobs = new Map();
  for (const w of words) {
    for (const u of await cardUrls(w)) jobs.set(u, u.startsWith(location.origin) ? AUDIO_CACHE : MEDIA_CACHE);
    if (w.tw?.sid) jobs.set(new URL(taigiUrl(w.tw.sid), location.href).href, AUDIO_CACHE);
  }
  return jobs;
}
export async function offlineStatus(words) {
  if (!('caches' in window)) return null;
  const jobs = await jobsFor(words);
  const have = new Set();
  for (const n of [MEDIA_CACHE, AUDIO_CACHE]) for (const r of await (await caches.open(n)).keys()) have.add(r.url);
  return { total: jobs.size, done: [...jobs.keys()].filter(u => have.has(new URL(u, location.href).href)).length };
}
export async function downloadAll(words, onProgress, signal) {
  const jobs = await jobsFor(words);
  const cache = { [MEDIA_CACHE]: await caches.open(MEDIA_CACHE), [AUDIO_CACHE]: await caches.open(AUDIO_CACHE) };
  const list = [...jobs];
  let k = 0, done = 0, failed = 0;
  const work = async () => {
    while (k < list.length && !signal.aborted) {
      const [url, name] = list[k++];
      if (!(await cache[name].match(url, { ignoreVary: true }))) {
        let ok = false;
        for (let t = 0; t < 5 && !ok && !signal.aborted; t++) {
          try {
            const r = await fetch(url, { mode: 'cors', signal });
            if (r.ok) { await cache[name].put(url, r); ok = true; }
            else if (r.status === 429 || r.status >= 500) await wait(1000 * (Number(r.headers.get('retry-after')) || 2 ** t));
            else break;
          } catch { if (!navigator.onLine) await wait(3000); else await wait(500 * (t + 1)); }
        }
        if (!ok) failed++;
      }
      done++;
      onProgress({ done, total: list.length, failed });
    }
  };
  await Promise.all([work(), work(), work()]);
  return { done, total: list.length, failed, stopped: signal.aborted };
}
