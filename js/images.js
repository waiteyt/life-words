// 圖卡：每個詞有哪些圖，寫在 data/cards.json，每一張都看過才放進去。
// 沒有合適圖片的詞不會出題（hasPicture），等家長拍照後才會出現。
//
// cards.json 每一項的寫法：
//   p:2e/Baby.jpg   維基共享資源的照片（2e 是檔名的 md5 前兩碼，組網址用），使用時才載入
//   a:2346          img/pic/2346.webp，ARASAAC 兒童圖卡
//   s:mailbox       img/own/mailbox.svg，本專案自己畫的台灣日常用品
//   d               程式畫的顏色、形狀
//   e               words.json 裡的 emoji（只用在真的就是那個東西的時候）
import { getBlob, getWordPrefs, hasBlob } from './store.js';

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const THUMB = 640;
let cardMap = null;
const objectUrls = new Map();

export async function loadGallery() {
  if (!cardMap) cardMap = await (await fetch('data/cards.json')).json();
  return cardMap;
}

function photoUrl(dir, file) {
  const name = encodeURIComponent(file.replace(/ /g, '_').replace(/^./, c => c.toUpperCase()));
  const base = `https://upload.wikimedia.org/wikipedia/commons/thumb/${dir[0]}/${dir}/${name}/`;
  return base + (/\.tiff?$/i.test(file) ? `lossy-page1-500px-${name}.jpg` : `500px-${name}`);
}

// 這個詞有沒有圖可以玩（家長拍的、家長挑的，或 cards.json 裡有）
export function hasPicture(word) {
  return !!(cardMap?.[word.id]?.length || getWordPrefs()[word.id]?.img || hasBlob(`${word.id}:photo`));
}

// ---------- 程式畫的圖 ----------
const COLORS = {
  紅色: ['#E53935', '🍎🍓🚒'], 橘色: ['#FB8C00', '🍊🥕🎃'], 黃色: ['#FDD835', '🍌🌻🐥'],
  綠色: ['#43A047', '🥦🐸🍀'], 藍色: ['#1E88E5', '🐳🫐💙'], 紫色: ['#8E24AA', '🍇🍆💜'],
  粉紅色: ['#F48FB1', '🌸🐷🎀'], 白色: ['#FFFFFF', '☁️🥛🐑'], 黑色: ['#212121', '🐈‍⬛🕶️🎱'],
  咖啡色: ['#795548', '🐻🍫🪵'], 灰色: ['#9E9E9E', '🐘🐭🪨'], 金色: ['#E8B923', '🥇🏆👑'], 銀色: ['#BFC5CC', '🥈🥄🔔'],
};
const SHAPES = {
  圓形: '<circle cx="100" cy="100" r="70"/>',
  正方形: '<rect x="35" y="35" width="130" height="130" rx="6"/>',
  三角形: '<polygon points="100,28 172,160 28,160"/>',
  長方形: '<rect x="20" y="55" width="160" height="90" rx="6"/>',
  星形: '<polygon points="100,22 121,78 180,80 133,116 150,174 100,140 50,174 67,116 20,80 79,78"/>',
  愛心: '<path d="M100 170 C 30 120, 20 70, 55 48 C 78 34, 95 48, 100 62 C 105 48, 122 34, 145 48 C 180 70, 170 120, 100 170 Z"/>',
  菱形: '<polygon points="100,22 170,100 100,178 30,100"/>',
  月亮形: '<path d="M125 30 A 72 72 0 1 0 125 170 A 56 56 0 1 1 125 30 Z"/>',
};
function svgUrl(inner) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#fff"/>${inner}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function drawnCards(word) {
  const out = [];
  const c = COLORS[word.zh];
  if (c) {
    const [hex, things] = c;
    // 整張塗滿顏色，避免跟「圓形」搞混
    out.push({ src: svgUrl(`<rect x="10" y="10" width="180" height="180" rx="18" fill="${hex}" stroke="#1F2A55" stroke-width="5"/>`), kind: 'drawn' });
    out.push({ emoji: things, kind: 'cartoon' });
  }
  const s = SHAPES[word.zh];
  if (s) {
    out.push({ src: svgUrl(`<g fill="#FFC83D" stroke="#1F2A55" stroke-width="7" stroke-linejoin="round">${s}</g>`), kind: 'drawn' });
    out.push({ src: svgUrl(`<g fill="none" stroke="#1E88E5" stroke-width="12" stroke-linejoin="round" transform="translate(100 100) scale(.8) translate(-100 -100)">${s}</g>`), kind: 'drawn' });
  }
  return out;
}

export const cardKeys = word => (cardMap?.[word.id] || []).filter(c => c.length > 1);

// 一個詞的所有圖卡（第一張是主圖）
export async function imagesFor(word) {
  await loadGallery();
  const cards = [];
  const pref = getWordPrefs()[word.id] || {};
  const hide = new Set(pref.hideImgs || []);
  const photo = await getBlob(`${word.id}:photo`);
  if (photo) {
    if (!objectUrls.has(word.id)) objectUrls.set(word.id, URL.createObjectURL(photo));
    cards.push({ src: objectUrls.get(word.id), kind: 'photo' });
  }
  if (pref.img) cards.push({ src: pref.img, kind: 'picked', file: pref.imgFile });
  for (const c of cardMap[word.id] || []) {
    const v = c.slice(2);
    if (hide.has(v) || hide.has(v.slice(3))) continue;
    if (c[0] === 'p') cards.push({ src: photoUrl(v.slice(0, 2), v.slice(3)), kind: 'wiki', file: v.slice(3), key: v });
    else if (c[0] === 'a') cards.push({ src: `img/pic/${v}.webp`, kind: 'pic', id: v, key: v });
    else if (c[0] === 's') cards.push({ src: `img/own/${v}.svg`, kind: 'own', key: v });
    else if (c === 'd') cards.push(...drawnCards(word));
    else if (c === 'e') cards.push({ emoji: word.emoji, kind: 'cartoon' });
  }
  if (!cards.length) cards.push({ emoji: '🖼️', kind: 'none' });
  return cards;
}

export async function imageFor(word) { return (await imagesFor(word))[0]; }

// 離線下載用：這個詞會用到的網路圖
export async function cardUrls(word) {
  return (await imagesFor(word)).map(c => c.src).filter(u => u && !/^(data|blob):/.test(u)).map(u => new URL(u, location.href).href);
}

// ---------- 預先載入 ----------
// 先把圖載好再出題：孩子看到題目時圖已經在了，載不到的圖卡直接不用。
function loadOne(src, ms) {
  return new Promise(resolve => {
    const im = new Image();
    if (/^https?:/.test(src)) im.crossOrigin = 'anonymous';
    const t = setTimeout(() => resolve(false), ms);
    im.onload = () => { clearTimeout(t); resolve(true); };
    im.onerror = () => { clearTimeout(t); resolve(false); };
    im.src = src;
  });
}
const readyMap = new Map();   // 詞 id → Promise<圖卡陣列>
export function readyCards(word, max = 4, ms = 6000) {
  const key = word.id + ':' + max;
  if (!readyMap.has(key)) {
    readyMap.set(key, (async () => {
      const cards = (await imagesFor(word)).slice(0, max);
      const ok = await Promise.all(cards.map(c => c.src ? loadOne(c.src, ms) : true));
      const good = cards.filter((_, i) => ok[i]);
      if (good.length < cards.length) readyMap.delete(key);   // 有缺圖的話，下次再試一次
      return good;       // 空陣列：這個詞現在一張圖都載不到，不要拿來出題
    })());
    if (readyMap.size > 80) readyMap.delete(readyMap.keys().next().value);
  }
  return readyMap.get(key);
}

export function forgetPhoto(wordId) {
  for (const k of [...readyMap.keys()]) if (k.startsWith(wordId + ':')) readyMap.delete(k);
  const u = objectUrls.get(wordId);
  if (u) { URL.revokeObjectURL(u); objectUrls.delete(wordId); }
}

// 家長換圖時，到維基共享資源搜尋其他照片
export async function searchCommons(query, limit = 12) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', origin: '*',
    generator: 'search', gsrnamespace: '6', gsrlimit: String(limit),
    gsrsearch: `${query} filetype:bitmap`,
    prop: 'imageinfo', iiprop: 'url', iiurlwidth: String(THUMB),
  });
  const j = await (await fetch(`${COMMONS_API}?${params}`)).json();
  return Object.values(j.query?.pages || {})
    .sort((a, b) => (a.index || 0) - (b.index || 0))
    .map(p => ({ src: p.imageinfo?.[0]?.thumburl, file: p.title.replace(/^File:/, '') }))
    .filter(x => x.src);
}

export function sourceLink(img) {
  if (!img?.file) return img?.kind === 'pic' ? `https://arasaac.org/pictograms/en/${img.id}/` : null;
  return 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(img.file.replace(/ /g, '_'));
}

// 把一張圖卡放進容器
export function renderImage(el, img, word, { lazy = false } = {}) {
  el.textContent = '';
  el.dataset.kind = img.kind || '';
  if (img.src) {
    const im = new Image();
    if (/^https?:/.test(img.src)) im.crossOrigin = 'anonymous';   // 讓離線快取看得到載入成功或失敗
    im.alt = word ? word.zh : '';
    im.decoding = 'async';
    im.draggable = false;
    if (lazy) im.loading = 'lazy';
    // 很長或很扁的圖（鉛筆、長頸鹿、火車）整張顯示，不要裁掉
    im.onload = () => { const r = im.naturalWidth / im.naturalHeight; if (r > 1.6 || r < 0.62) im.classList.add('whole'); };
    im.onerror = () => { el.textContent = ''; el.append(emojiNode('🖼️')); };
    im.src = img.src;
    el.append(im);
  } else {
    el.append(emojiNode(img.emoji));
  }
}
function emojiNode(e) {
  const s = document.createElement('span');
  const n = [...new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(e || '')].length;
  s.className = 'emoji' + (n > 1 ? ' multi' : '');
  s.textContent = e || '❔';
  return s;
}
