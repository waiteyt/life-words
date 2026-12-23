// 簡單音效（用程式產生，不需要音檔）
import { audioCtx } from './speech.js';

function tone(freq, start, dur, type = 'sine', vol = 0.18) {
  const c = audioCtx();
  if (c.state !== 'running') c.resume?.().catch(() => {});
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, c.currentTime + start);
  g.gain.linearRampToValueAtTime(vol, c.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
}
const safe = fn => (...a) => { try { fn(...a); } catch { /* 沒有聲音也能玩 */ } };

// 答對
export const chime = safe(() => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.08, 0.35, 'triangle')));
// 點到別的：像木魚一樣輕輕的「叩」，不是答錯的警告聲
export const tock = safe(() => { tone(392, 0, 0.12, 'triangle', 0.12); tone(330, 0.1, 0.16, 'triangle', 0.1); });
// 貼上貼紙，一張比一張高
const STEPS = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
export const stick = safe(k => tone(STEPS[k % STEPS.length], 0, 0.22, 'triangle', 0.16));
