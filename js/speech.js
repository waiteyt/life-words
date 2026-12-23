// 發音與錄音。中文、英文用裝置內建語音；台語用家人錄音或教育部台語辭典錄音（audio/tw/）。
//
// iPad Safari 的三個規矩，這個檔案都是為了它們寫的：
//   1. 沒有被手指點過之前，網頁不能出聲 → 第一次點螢幕時呼叫 unlockAudio()。
//   2. 用 Web Audio 播放才不會每一段錄音都要重新點 → 錄音都走 playUrl()。
//   3. 麥克風開著時，喇叭會變得很小聲 → 聽完馬上關掉麥克風，並切回「播放」模式。
import { getBlob, getSettings } from './store.js';

// ---------- 音訊開關 ----------
let ctx = null;
let ttsUnlocked = false;

export function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}
// playback：就算 iPad 開了靜音模式也會出聲（iPadOS 16.4 以上）
function setSession(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* 舊版沒有這個功能 */ }
}
export function unlockAudio() {
  try {
    const c = audioCtx();
    if (c.state !== 'running') {
      setSession('playback');
      c.resume?.().catch(() => {});
      const s = c.createBufferSource();
      s.buffer = c.createBuffer(1, 1, 22050);
      s.connect(c.destination); s.start(0);
    }
  } catch { /* 沒有 Web Audio 時改用 <audio> */ }
  if (!ttsUnlocked && window.speechSynthesis) {
    ttsUnlocked = true;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }
}
for (const ev of ['touchend', 'click', 'keydown']) window.addEventListener(ev, unlockAudio, { capture: true, passive: true });

// ---------- 挑語音 ----------
const ZH_PREFER = [/Mei-?Jia|美佳/i, /國語.*[臺台]灣/i, /HsiaoChen|Hsiao-?Yu|Yating|Zhiwei|HanHan/i];
const EN_PREFER = [/Samantha/i, /Google US English/i, /Aria|Jenny|Ava|Andrew|Emma/i, /Alex|Allison|Susan|Zoe|Evan|Nathan|Joelle|Noelle/i];
const BETTER = /優化|增強|高品質|高音質|Enhanced|Premium/i;
// iPad 內建的搞笑音效語音和機器人語音，不適合拿來教發音
const NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Junior|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Kathy|Ralph|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/i;

let voices = [];
function loadVoices() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
if (window.speechSynthesis) {
  loadVoices();
  speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}

export function listVoices(lang) {
  loadVoices();
  const re = lang === 'zh' ? /^zh[-_](TW|Hant)/i : /^en[-_]US/i;
  let list = voices.filter(v => re.test(v.lang));
  if (!list.length) list = voices.filter(v => v.lang.toLowerCase().startsWith(lang));
  const good = list.filter(v => !NOVELTY.test(v.name));
  return good.length ? good : list;
}

// 裝置沒有英文語音時，不要用中文語音硬唸英文
export function hasVoice(lang) {
  loadVoices();
  if (!voices.length) return lang === 'zh';   // 語音清單還沒載入時，先假設有中文
  return listVoices(lang).length > 0;
}

export function pickVoice(lang) {
  const s = getSettings();
  const wanted = lang === 'zh' ? s.zhVoice : s.enVoice;
  const list = listVoices(lang);
  if (wanted) { const v = list.find(v => v.name === wanted); if (v) return v; }
  const prefer = lang === 'zh' ? ZH_PREFER : EN_PREFER;
  const score = v => {
    const k = prefer.findIndex(re => re.test(v.name));
    return (k < 0 ? 0 : 10 - k) + (BETTER.test(v.name) ? 5 : 0);
  };
  return [...list].sort((a, b) => score(b) - score(a))[0] || null;
}

// ---------- 播放 ----------
let current = null;      // 正在播的錄音
let sayToken = 0;        // 後來的發音會取代前面的
let liveUtterance = null; // 留著參照，不然 Safari 會提早回收、收不到 onend
let endSpeech = null;     // 讓正在等的 speakOnce() 馬上結束

// 重要：這個檔案裡「等聲音播完」的地方，一定要在三種情況都會結束：
// 播完、被 stopAll() 打斷、太久沒反應。少了任何一種，遊戲就會一直等下去，畫面看起來像觸控壞掉。

export function stopAll() {
  sayToken++;
  try { if (window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel(); } catch {}
  if (endSpeech) { const f = endSpeech; endSpeech = null; f(); }
  if (current) { const c = current; current = null; try { c.stop(); } catch {} }
}
const limit = (p, ms, value) => Promise.race([p, new Promise(r => setTimeout(r, ms, value))]);

function speakOnce(text, lang) {
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.lang = lang === 'zh' ? 'zh-TW' : 'en-US';
    u.rate = getSettings().rate || 0.85;
    u.pitch = 1.05;
    liveUtterance = u;
    let started = false, done = false;
    const finish = r => { if (!done) { done = true; clearTimeout(t1); clearTimeout(t2); resolve(r); } };
    endSpeech = () => finish('ok');
    u.onstart = () => { started = true; };
    u.onend = () => finish('ok');
    u.onerror = () => finish(started ? 'ok' : 'failed');
    const t1 = setTimeout(() => { if (!started && !speechSynthesis.speaking) finish('stuck'); }, 2000);
    const t2 = setTimeout(() => finish('ok'), 3000 + text.length * 500);  // 有些瀏覽器不會觸發 onend
    speechSynthesis.speak(u);
  });
}
export async function tts(text, lang) {
  if (!window.speechSynthesis) return false;
  const token = sayToken;
  // Safari 在 cancel() 之後馬上 speak() 會沒聲音，隔一下再說
  await new Promise(r => setTimeout(r, 60));
  if (token !== sayToken) return false;
  let r = await speakOnce(text, lang);
  if (r === 'stuck' && token === sayToken) {   // 語音引擎卡住：清掉再說一次
    speechSynthesis.cancel();
    await new Promise(res => setTimeout(res, 120));
    if (token !== sayToken) return false;
    r = await speakOnce(text, lang);
  }
  return r === 'ok';
}

const decoded = new Map();
async function decodeUrl(url, keep) {
  if (decoded.has(url)) return decoded.get(url);
  const r = await limit(fetch(url), 5000, null);
  if (!r) throw new Error('audio timeout');
  if (!r.ok) throw new Error('audio ' + r.status);
  const data = await r.arrayBuffer();
  const buf = await new Promise((res, rej) => { const p = audioCtx().decodeAudioData(data, res, rej); p?.then?.(res, rej); });
  if (keep) {
    decoded.set(url, buf);
    if (decoded.size > 60) decoded.delete(decoded.keys().next().value);
  }
  return buf;
}
async function ensureRunning() {
  const c = audioCtx();
  if (c.state === 'running') return true;
  setSession('playback');
  await Promise.race([c.resume().catch(() => {}), new Promise(r => setTimeout(r, 600))]);
  return c.state === 'running';
}
async function playUrl(url, { keep = false, token = sayToken } = {}) {
  try {
    const buf = await decodeUrl(url, keep);
    if (token !== sayToken) return true;          // 已經換別的聲音了
    if (await ensureRunning()) {
      if (token !== sayToken) return true;
      return await new Promise(resolve => {
        const c = audioCtx(), s = c.createBufferSource();
        s.buffer = buf; s.connect(c.destination);
        s.onended = () => resolve(true);
        current = { stop: () => { resolve(true); s.stop(); } };
        s.start();
        setTimeout(() => resolve(true), buf.duration * 1000 + 800);
      });
    }
  } catch { /* 解不開的格式，改用 <audio> */ }
  if (token !== sayToken) return true;
  return new Promise(resolve => {
    const a = new Audio(url);
    current = { stop: () => { a.pause(); resolve(true); } };
    a.onended = () => resolve(true);
    a.onerror = () => resolve(false);
    a.play().catch(() => resolve(false));
    setTimeout(() => resolve(!a.paused), 6000);     // 網路卡住時不要一直等
  });
}

// 教育部《臺灣台語常用詞辭典》的詞目錄音，檔案放在 audio/tw/
export const taigiUrl = sid => `audio/tw/${sid}.mp3`;
export function preloadSound(word, lang) {
  if (lang === 'tw' && word.tw?.sid) decodeUrl(taigiUrl(word.tw.sid), true).catch(() => {});
}

// 能不能唸出某個詞的某種語言
export function canSay(word, lang, recKeys) {
  if (recKeys && recKeys.has(`${word.id}:rec:${lang}`)) return true;
  if (lang === 'zh') return !!word.zh;
  if (lang === 'en') return !!word.en && hasVoice('en');
  if (lang === 'tw') return !!word.tw?.sid;
  return false;
}

// prefix：只加在電腦語音前面（例如「這是」），家人的錄音不會被改動
export async function say(word, lang, { prefix = '' } = {}) {
  stopAll();
  const token = sayToken;
  const rec = await getBlob(`${word.id}:rec:${lang}`);
  if (token !== sayToken) return true;
  if (rec) {
    const url = URL.createObjectURL(rec);
    const ok = await playUrl(url, { token });
    URL.revokeObjectURL(url);
    if (ok) return true;
  }
  if (lang === 'zh') return tts(prefix + word.zh, 'zh');
  if (lang === 'en') return tts(word.en, 'en');
  if (lang === 'tw' && word.tw?.sid) return playUrl(taigiUrl(word.tw.sid), { keep: true, token });
  return false;
}

// ---------- 聽孩子有沒有出聲（不做語音辨識，只要有聲音就算） ----------
let micStream = null, micGen = 0;
export async function listenForVoice({ timeoutMs = 5000, onLevel } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-mic');
  stopAll();
  const gen = ++micGen;
  // 要在等待權限之前就建立，Safari 才會算是「使用者點的」
  const mctx = new (window.AudioContext || window.webkitAudioContext)();
  mctx.resume?.().catch(() => {});
  setSession('play-and-record');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) { mctx.close(); setSession('playback'); throw e; }
  if (gen !== micGen) { stream.getTracks().forEach(t => t.stop()); mctx.close(); setSession('playback'); return null; }
  micStream = stream;
  if (mctx.state !== 'running') await Promise.race([mctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 500))]);
  const src = mctx.createMediaStreamSource(stream);
  const an = mctx.createAnalyser();
  an.fftSize = 1024;
  src.connect(an);
  const buf = new Float32Array(an.fftSize);
  const start = performance.now();
  let last = start, loudMs = 0, baseline = 0.006;
  const heard = await new Promise(resolve => {
    const tick = () => {
      if (gen !== micGen) return resolve(null);     // 離開這一題了
      const now = performance.now(), dt = Math.min(100, now - last); last = now;
      an.getFloatTimeDomainData(buf);
      let sum = 0; for (const x of buf) sum += x * x;
      const rms = Math.sqrt(sum / buf.length);
      // 環境噪音慢慢學，但上限不高：孩子一開始就在說話也聽得到
      const threshold = Math.min(0.06, Math.max(0.015, baseline * 3));
      if (rms < threshold) baseline = baseline * 0.95 + rms * 0.05;
      onLevel && onLevel(Math.min(1, rms * 12));
      loudMs = rms > threshold ? loudMs + dt : Math.max(0, loudMs - dt / 2);
      if (loudMs > 130) return resolve(true);
      if (now - start > timeoutMs) return resolve(false);
      requestAnimationFrame(tick);
    };
    tick();
  });
  if (heard) await new Promise(r => setTimeout(r, 700));  // 讓她把話說完
  mctx.close().catch(() => {});
  if (micStream === stream) releaseMic(); else stream.getTracks().forEach(t => t.stop());
  return gen === micGen ? heard : null;
}
export function releaseMic() {
  if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; setSession('playback'); }
}
export function cancelListening() { micGen++; releaseMic(); }

// ---------- 家長錄音 ----------
export async function recordClip(maxMs = 4000) {
  stopAll();
  setSession('play-and-record');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { setSession('playback'); throw e; }
  // mp4 放第一個：iPad 錄的檔案，換到別台裝置也能播
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
  const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  mr.ondataavailable = e => e.data.size && chunks.push(e.data);
  const stopped = new Promise(r => { mr.onstop = r; });
  mr.start();
  const stop = () => { if (mr.state !== 'inactive') mr.stop(); };
  const timer = setTimeout(stop, maxMs);
  return {
    stop,
    done: stopped.then(() => {
      clearTimeout(timer);
      stream.getTracks().forEach(t => t.stop());
      setSession('playback');
      return new Blob(chunks, { type: mr.mimeType || type || 'audio/mp4' });
    }),
  };
}
