import { getSettings, saveSettings, getProgress, recordAnswer, getWordPrefs, hasSticker, listCustomWords, listBlobKeys } from './store.js';
import { say, stopAll, canSay, listenForVoice, cancelListening, preloadSound } from './speech.js';
import { imageFor, readyCards, renderImage, loadGallery, hasPicture, cardKeys } from './images.js';
import { looksAlike } from './similar.js';
import { openParent } from './parent.js';
import { openStickers, stickerWords } from './stickers.js';
import { keepStorage } from './offline.js';
import { chime, tock, stick } from './sfx.js';

export const state = {
  categories: [],
  words: [],          // 內建詞條 + 我們家的詞條
  byId: new Map(),
  recKeys: new Set(), // 已錄音的 key
};

const app = document.getElementById('app');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const LANG_NAME = { zh: '中文', tw: '台語', en: '英文' };

// 每換一個畫面就加一。等圖片、等發音時如果已經換畫面，舊的流程就停下來，
// 不會發生按了 ✕ 回首頁、過一秒又被拉回遊戲的情況。
let viewId = 0;
export function newView(kind = '') {
  stopAll(); cancelListening();
  document.body.dataset.view = kind;
  const id = ++viewId;
  return () => id === viewId;
}

export async function loadData() {
  const r = await fetch('data/words.json');
  const d = await r.json();
  state.categories = d.categories;
  const custom = await listCustomWords();
  if (custom.length) state.categories.unshift({ id: 'ours', name: '我們家的', icon: '🏡', count: custom.length });
  state.words = [...custom.map(w => ({ ...w, cat: 'ours', level: 0, custom: true })), ...d.words];
  state.byId = new Map(state.words.map(w => [w.id, w]));
  state.recKeys = new Set((await listBlobKeys()).filter(k => k.includes(':rec:')));
  // 套用家長修改的台語
  const prefs = getWordPrefs();
  for (const w of state.words) {
    const p = prefs[w.id];
    if (p && p.tw !== undefined) w.tw = p.tw;
  }
}

export function activePool(settings = getSettings()) {
  const prefs = getWordPrefs();
  const cats = settings.cats.length ? new Set(settings.cats) : null;
  return state.words.filter(w => {
    if (prefs[w.id]?.hidden || !hasPicture(w)) return false;
    if (cats && !cats.has(w.cat)) return false;
    if (w.custom) return true;
    return settings.levels.includes(w.level);
  });
}

// 多挑幾個備用：網路不好、圖載不到的詞，會換成備用的
const SPARE = 6;
function pickRound(mode, settings) {
  const pool = activePool(settings);
  const prog = getProgress();
  const now = Date.now();
  const due = [], fresh = [], later = [];
  for (const w of pool) {
    const p = prog[w.id + ':' + mode];
    if (!p) fresh.push(w);
    else if (p.due <= now) due.push([w, p]);
    else later.push([w, p]);
  }
  due.sort((a, b) => a[1].due - b[1].due);
  later.sort((a, b) => a[1].due - b[1].due);
  const n = Math.min(settings.roundSize, pool.length), all = Math.min(n + SPARE, pool.length);
  const out = due.slice(0, Math.ceil(n * 0.7)).map(x => x[0]);
  // 新詞：先拿我們家的，其他隨機挑，每次玩到不同分類
  const freshPick = [...shuffle(fresh.filter(w => w.custom)), ...shuffle(fresh.filter(w => !w.custom))];
  for (const w of freshPick) { if (out.length >= n) break; out.push(w); }
  for (const [w] of due.slice(out.length)) { if (out.length >= n) break; if (!out.includes(w)) out.push(w); }
  for (const [w] of later) { if (out.length >= n) break; out.push(w); }
  const spare = [...freshPick, ...later.map(x => x[0])].filter(w => !out.includes(w)).slice(0, all - n);
  return { round: shuffle(out), spare };
}

// ---------- 首頁 ----------
export function renderHome({ keepScroll = false } = {}) {
  const alive = newView('home');
  releaseWake();
  const y = keepScroll ? window.scrollY : 0;
  const s = getSettings();
  const pool = activePool(s);
  const catSel = new Set(s.cats);
  const stickers = stickerWords(), latest = stickers.slice(0, 5);
  app.innerHTML = `
    <section class="home">
      <header class="home-top">
        <h1 class="logo"><span class="logo-mark" aria-hidden="true">🔎</span>這是什麼？</h1>
        <button class="parent-btn" id="parentBtn" aria-label="家長設定（長按）"><span class="ring"></span>⚙︎<small>按住</small></button>
      </header>
      <div class="modes">
        <button class="mode mode-say" data-mode="say">
          <span class="mode-pic" aria-hidden="true">🖼️💬</span>
          <span class="mode-name">看圖說說看</span>
          <span class="mode-desc">看到東西，說出名字</span>
        </button>
        <button class="mode mode-tap" data-mode="tap">
          <span class="mode-pic" aria-hidden="true">👂👆</span>
          <span class="mode-name">聽聽看，點點看</span>
          <span class="mode-desc">聽到名字，點對的圖</span>
        </button>
        <button class="mode mode-book" id="bookBtn">
          <span class="mode-text">
            <span class="mode-name">我的貼紙簿</span>
            <span class="mode-desc">${stickers.length ? `已經有 ${stickers.length} 張貼紙` : '答對一樣東西，就有一張貼紙'}</span>
          </span>
          <span class="book-peek" aria-hidden="true">${latest.map(() => '<figure class="sticker"></figure>').join('') || '<span class="book-empty">📒</span>'}</span>
        </button>
      </div>
      <div class="pick">
        <div class="pick-head">
          <h2>今天玩哪些？</h2>
          <div class="levels" role="group" aria-label="詞彙範圍">
            <button class="chip ${s.levels.includes(1) && !s.levels.includes(2) ? 'on' : ''}" data-level="1">常見的</button>
            <button class="chip ${s.levels.includes(2) ? 'on' : ''}" data-level="all">全部</button>
          </div>
        </div>
        <p class="pool-count">${catSel.size ? '選了 ' + catSel.size + ' 類，' : '全部分類，'}共 ${pool.length} 樣東西</p>
        <div class="cats">
          <button class="cat ${catSel.size ? '' : 'on'}" data-cat="">
            <span class="cat-ico">🌈</span><span>全部</span>
          </button>
          ${state.categories.map(c => `
            <button class="cat ${catSel.has(c.id) ? 'on' : ''}" data-cat="${esc(c.id)}">
              <span class="cat-ico">${esc(c.icon)}</span><span>${esc(c.name)}</span>
            </button>`).join('')}
        </div>
      </div>
    </section>`;

  window.scrollTo(0, y);
  document.getElementById('bookBtn').onclick = openStickers;
  latest.forEach(async (w, k) => {
    const card = await imageFor(w);
    const f = alive() && app.querySelectorAll('.book-peek figure')[k];
    if (f) renderImage(f, card, w);
  });
  app.querySelectorAll('.mode[data-mode]').forEach(b => b.onclick = () => {
    if (!activePool().length) { toast('選到的分類裡沒有東西，換個分類吧'); return; }
    startGame(b.dataset.mode);
  });
  app.querySelectorAll('[data-level]').forEach(b => b.onclick = () => {
    const st = getSettings();
    st.levels = b.dataset.level === 'all' ? [1, 2] : [1];
    saveSettings(st); renderHome({ keepScroll: true });
  });
  app.querySelectorAll('.cat').forEach(b => b.onclick = () => {
    const st = getSettings();
    const id = b.dataset.cat;
    if (!id) st.cats = [];
    else {
      const set = new Set(st.cats);
      set.has(id) ? set.delete(id) : set.add(id);
      st.cats = [...set];
    }
    saveSettings(st); renderHome({ keepScroll: true });
  });
  setupHold(document.getElementById('parentBtn'), () => openParent());
}

// 長按 1.5 秒才進家長區，避免孩子誤觸
function setupHold(el, fn) {
  let t = null;
  const start = e => { e.preventDefault(); el.classList.add('holding'); t = setTimeout(() => { el.classList.remove('holding'); fn(); }, 1500); };
  const cancel = () => { clearTimeout(t); el.classList.remove('holding'); };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointerleave', cancel);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') fn(); });
}

export function toast(msg) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}

// ---------- 遊戲共用 ----------
let game = null;

// 玩的時候不要讓螢幕自己變暗（孩子想答案時常常好一陣子不碰螢幕）
let wake = null;
async function keepAwake() { try { wake = wake || await navigator.wakeLock?.request('screen'); wake?.addEventListener('release', () => { wake = null; }); } catch { wake = null; } }
function releaseWake() { try { wake?.release(); } catch {} wake = null; }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopAll(); cancelListening(); }
  else if (document.body.dataset.view === 'game') keepAwake();
});

async function startGame(mode) {
  const alive = newView('game');
  const settings = getSettings();
  const { round, spare } = pickRound(mode, settings);
  const prog = getProgress();
  game = {
    mode, settings, round, spare, prep: [], others: [], i: 0, results: [], streak: 0,
    choices: settings.choices === 'auto' ? 2 : Number(settings.choices),
    fresh: new Set([...round, ...spare].filter(w => !hasSticker(w.id, prog)).map(w => w.id)),   // 答對就會得到新貼紙的詞
  };
  keepAwake();
  gameShell('<p class="loading">拿圖卡中…</p>');
  if (alive()) nextQuestion();
}

// 先把第 k 題的圖和聲音準備好；圖載不到的詞換成備用的，沒有備用就少一題
function prepare(k) {
  const g = game;
  g.prep[k] ||= (async () => {
    while (g.round[k] && !(await readyCards(g.round[k])).length) {
      const s = g.spare.shift();
      if (s) g.round[k] = s; else g.round.splice(k, 1);
    }
    const w = g.round[k];
    if (!w) return;
    langsFor(w).forEach(l => preloadSound(w, l));
    if (g.mode !== 'tap') return;
    const cand = pickDistractors(w, g.settings);
    const ok = await Promise.all(cand.map(async o => (await readyCards(o)).length > 0));
    g.others[k] = cand.filter((_, j) => ok[j]).slice(0, 3);
  })();
  return g.prep[k];
}

function gameShell(inner) {
  const g = game;
  window.scrollTo(0, 0);
  const dots = g.round.map((_, k) => `<i class="${k < g.i ? 'done' : k === g.i ? 'now' : ''}"></i>`).join('');
  app.innerHTML = `
    <section class="game game-${g.mode}">
      <header class="game-top">
        <button class="back" id="back" aria-label="回首頁">✕</button>
        <div class="dots" role="img" aria-label="第 ${g.i + 1} 題，共 ${g.round.length} 題">${dots}</div>
      </header>
      ${inner}
    </section>`;
  document.getElementById('back').onclick = () => renderHome();
}

async function nextQuestion() {
  const alive = newView('game');
  await prepare(game.i);
  if (!alive()) return;
  if (!game.round.length) {
    renderHome();
    toast('圖片載不到，可能是網路斷了。等一下再試，或到家長區先下載離線資料');
    return;
  }
  if (game.i >= game.round.length) return renderDone();
  if (game.mode === 'say') renderSay(); else renderTap();
  prepare(game.i + 1);
}

function langsFor(word) {
  const s = game.settings;
  return ['zh', 'tw', 'en'].filter(l => s.langs[l] && canSay(word, l, state.recKeys));
}

export function wordText(w, show = getSettings().showText) {
  const zy = (w.zhuyin || '').split(' ').filter(t => /[ㄅ-ㄩ]/.test(t));   // 「OK繃」只留「繃」的注音
  const chars = [...w.zh];
  const hanCount = chars.filter(c => /\p{Script=Han}/u.test(c)).length;
  let zhHtml;
  if (show.zhuyin && zy.length && zy.length === hanCount) {
    let k = 0;
    zhHtml = chars.map(c => /\p{Script=Han}/u.test(c) ? `<ruby>${esc(c)}<rt>${esc(zy[k++])}</rt></ruby>` : esc(c)).join('');
  } else zhHtml = esc(w.zh);
  return `
    <div class="name-zh">${zhHtml}</div>
    ${show.tw && w.tw ? `<div class="name-tw"><span class="tag">台</span>${esc(w.tw.han)} <span class="lo">${esc(w.tw.lo || '')}</span></div>` : ''}
    ${show.en && w.en ? `<div class="name-en"><span class="tag">EN</span>${esc(w.en)}</div>` : ''}`;
}

// ---------- 玩法一：看圖說說看 ----------
async function renderSay() {
  const alive = newView('game');
  const w = game.round[game.i];
  const langs = langsFor(w);
  gameShell(`
    <div class="say-grid">
      <div class="say-pics">
        <figure class="sticker big" id="pic"></figure>
        <div class="thumbs" id="thumbs" role="group" aria-label="其他圖卡"></div>
      </div>
      <div class="say-side">
        <div class="say-controls" id="ctrl">
          <button class="mic" id="mic"><span class="mic-meter" id="meter"></span><span class="mic-ico" aria-hidden="true">🎤</span><span id="micText">說說看</span></button>
          <button class="peek" id="peek">👂 聽答案</button>
        </div>
        <div class="answer" id="answer" hidden>${wordText(w)}</div>
        <div class="hear-row" id="hearRow" hidden>
          ${langs.map(l => `<button class="hear" data-lang="${l}">🔊 ${LANG_NAME[l]}</button>`).join('')}
        </div>
        <div class="judge" id="judge" hidden>
          <span class="judge-label">大人幫忙按</span>
          <button class="ok" id="ok">✓ 說出來了</button>
          <button class="again" id="again">↻ 還要練習</button>
        </div>
      </div>
    </div>`);
  const $ = id => document.getElementById(id);
  const cards = await readyCards(w);
  if (!alive()) return;
  const pic = $('pic'), thumbs = $('thumbs');
  renderImage(pic, cards[0], w);
  // 其他圖卡：點一下放大
  if (cards.length > 1) {
    cards.forEach((c, k) => {
      const b = document.createElement('button');
      b.className = 'thumb-btn sticker' + (k === 0 ? ' on' : '');
      b.setAttribute('aria-label', `第 ${k + 1} 張圖`);
      const f = document.createElement('figure');
      b.append(f);
      renderImage(f, c, w);
      b.onclick = () => {
        thumbs.querySelectorAll('.thumb-btn').forEach(x => x.classList.toggle('on', x === b));
        renderImage(pic, c, w);
      };
      thumbs.append(b);
    });
  }

  const reveal = async heard => {
    cancelListening();
    $('answer').hidden = $('hearRow').hidden = $('judge').hidden = false;
    $('ctrl').hidden = true;
    if (heard) { pic.classList.add('pop'); chime(); await sleep(650); }
    if (alive() && langs.length) await say(w, langs[0]);
  };
  app.querySelectorAll('.hear').forEach(b => b.onclick = () => say(w, b.dataset.lang));
  $('peek').onclick = () => reveal(false);
  $('mic').onclick = async () => {
    const btn = $('mic'), meter = $('meter'), text = $('micText');
    const idle = () => { btn.classList.remove('listening'); btn.disabled = false; text.textContent = '說說看'; };
    btn.disabled = true; btn.classList.add('listening'); text.textContent = '我在聽…';
    try {
      const heard = await listenForVoice({ timeoutMs: 7000, onLevel: v => { meter.style.transform = `scale(${1 + v * 0.35})`; } });
      if (!alive() || heard === null) return;
      if (heard) return reveal(true);
      idle();
      toast('沒聽到聲音。靠近一點再說一次，或按「聽答案」');
    } catch {
      if (!alive()) return;
      idle();
      toast('麥克風沒有打開。說出來以後，按「聽答案」就可以');
    }
  };
  let sent = false;
  const finish = ok => {
    if (sent) return;
    sent = true;
    recordAnswer(w.id, 'say', ok); game.results.push({ w, ok }); game.i++; nextQuestion();
  };
  $('ok').onclick = () => finish(true);
  $('again').onclick = () => finish(false);
}

// ---------- 玩法二：聽聽看，點點看 ----------
// 每題先挑好別的東西，再依難度拿前 1～3 個。
// 選項少時都是不同類（容易分辨），選項多時第 2 個換成同一類（比較難）。
const shareCard = (a, b) => cardKeys(a).some(k => cardKeys(b).includes(k));   // 用同一張圖的兩個詞不能同題
function pickDistractors(w, settings) {
  const pool = activePool(settings).filter(x => x.id !== w.id && x.zh !== w.zh && x.emoji !== w.emoji
    && !shareCard(x, w) && !looksAlike(x.zh, w.zh) && (!x.en || x.en !== w.en) && (!x.tw || x.tw.han !== w.tw?.han)
    && !x.zh.includes(w.zh) && !w.zh.includes(x.zh));   // 「球」和「籃球」不要一起出現
  const same = shuffle(pool.filter(x => x.cat === w.cat));
  const other = shuffle(pool.filter(x => x.cat !== w.cat));
  const out = [];
  const take = (...lists) => {
    for (const l of lists) for (const x of l) if (!out.some(y => y.id === x.id || y.emoji === x.emoji)) { out.push(x); return; }
  };
  for (let k = 0; k < 2; k++) { take(other, same); take(same, other); take(other, same); }   // 後 3 個是備用
  return out;
}

async function renderTap() {
  const alive = newView('game');
  const g = game, w = g.round[g.i];
  const langs = langsFor(w);
  const lang = langs.length ? langs[g.i % langs.length] : 'zh';   // 題目語言輪流換
  const n = g.settings.choices === 'auto' ? g.choices : Number(g.settings.choices);
  const opts = shuffle([w, ...g.others[g.i].slice(0, n - 1)]);
  gameShell(`
    <div class="tap-grid">
      <button class="speaker" id="speaker" aria-label="再聽一次"><span class="speaker-ico" aria-hidden="true">🔊</span><span class="speaker-lang">${LANG_NAME[lang]}</span></button>
      <div class="options n${opts.length}">
        ${opts.map((o, k) => `<button class="option sticker" data-id="${esc(o.id)}" aria-label="第 ${k + 1} 張"><figure class="main"></figure><span class="minis"></span></button>`).join('')}
      </div>
      <div class="answer tap-answer" id="answer">${wordText(w)}</div>
    </div>`);
  const optEls = [...app.querySelectorAll('.option')];
  await Promise.all(optEls.map(async el => {
    const o = state.byId.get(el.dataset.id);
    const cs = await readyCards(o);
    if (!alive()) return;
    renderImage(el.querySelector('figure.main'), cs[0], o);
    // 主圖旁邊再放兩張小圖卡當提示
    const minis = el.querySelector('.minis');
    for (const c of cs.slice(1, 3)) {
      const f = document.createElement('figure');
      minis.append(f);
      renderImage(f, c, o);
    }
  }));
  if (!alive()) return;

  const speaker = document.getElementById('speaker');
  const play = async () => {
    speaker.classList.add('talking');
    const ok = await say(w, lang);
    if (alive()) speaker.classList.remove('talking');
    // 台語錄音拿不到（例如沒網路）時，改用中文問，不要讓題目沒有聲音
    if (!ok && alive() && lang !== 'zh') { app.querySelector('.speaker-lang').textContent = LANG_NAME.zh; await say(w, 'zh'); }
  };
  speaker.onclick = play;

  let misses = 0, done = false, turn = 0;
  optEls.forEach(el => el.onclick = async () => {
    if (done || el.classList.contains('tried')) return;
    const mine = ++turn;                       // 她又點了別張，就不用把前一張的話說完
    const still = () => alive() && !done && mine === turn;
    const o = state.byId.get(el.dataset.id);
    if (o.id === w.id) {
      done = true;
      const first = misses === 0;
      el.classList.remove('glow'); el.classList.add('right'); chime();
      optEls.forEach(x => x !== el && x.classList.add('fade'));
      document.getElementById('answer').classList.add('show');
      recordAnswer(w.id, 'tap', first);
      g.results.push({ w, ok: first });
      if (first) { g.streak++; if (g.streak % 3 === 0) g.choices = Math.min(4, g.choices + 1); }
      else g.streak = 0;
      await sleep(450);
      if (!alive()) return;
      await Promise.race([say(w, lang), sleep(5000)]);   // 不管聲音有沒有播完，最多 5 秒就到下一題
      if (!alive()) return;
      await sleep(900);
      if (alive()) { g.i++; nextQuestion(); }
    } else {
      misses++;
      if (misses === 1 && g.settings.choices === 'auto') g.choices = Math.max(2, g.choices - 1);
      // 把這張收起來、告訴她點到的是什麼，再問一次。
      // 剩下的選項越來越少，最後一定找得到；說話的時候也可以直接點別張
      el.classList.add('wrong', 'tried'); tock();
      const left = optEls.filter(x => !x.classList.contains('tried'));
      if (left.length === 1 || misses >= 2) optEls.find(x => x.dataset.id === w.id).classList.add('glow');
      await sleep(250);
      if (!still()) return;
      const l = canSay(o, lang, state.recKeys) ? lang : 'zh';
      await Promise.race([say(o, l, { prefix: '這是' }), sleep(5000)]);
      await sleep(250);
      if (still()) play();
    }
  });
  await sleep(250);
  if (alive() && !done && !turn) play();
}

// ---------- 結束：把新貼紙貼上去 ----------
async function renderDone() {
  const alive = newView('done');
  releaseWake();
  window.scrollTo(0, 0);
  const g = game;
  const fresh = g.results.filter(r => g.fresh.has(r.w.id) && hasSticker(r.w.id)).map(r => r.w);
  const rest = g.results.map(r => r.w).filter(w => !fresh.includes(w));
  const item = (w, cls = '') => `<button class="review-item sticker ${cls}" data-id="${esc(w.id)}"><figure></figure><span>${esc(w.zh)}</span></button>`;
  app.innerHTML = `
    <section class="done">
      <h1>${fresh.length ? `拿到 ${fresh.length} 張新貼紙！` : '玩完了！'}</h1>
      <p>點一下圖，可以再聽一次名字</p>
      <div class="done-actions">
        <button class="primary" id="again">再玩一次</button>
        <button class="secondary" id="book">看貼紙簿</button>
        <button class="secondary" id="home">回首頁</button>
      </div>
      ${fresh.length ? `<div class="review">${fresh.map(w => item(w, 'fresh')).join('')}</div>` : ''}
      ${rest.length ? `${fresh.length ? '<h2 class="sub">今天也看過這些</h2>' : ''}<div class="review">${rest.map(w => item(w)).join('')}</div>` : ''}
    </section>`;
  document.getElementById('again').onclick = () => startGame(g.mode);
  document.getElementById('home').onclick = () => renderHome();
  document.getElementById('book').onclick = openStickers;
  const els = [...app.querySelectorAll('.review-item')];
  await Promise.all(els.map(async el => {
    const w = state.byId.get(el.dataset.id);
    el.onclick = () => say(w, 'zh');
    const c = (await readyCards(w))[0] || await imageFor(w);
    if (alive()) renderImage(el.querySelector('figure'), c, w);
  }));
  for (const [k, el] of els.filter(e => e.classList.contains('fresh')).entries()) {
    if (!alive()) return;
    el.classList.add('stuck'); stick(k);
    await sleep(260);
  }
}

// ---------- 啟動 ----------
async function boot() {
  try {
    await Promise.all([loadData(), loadGallery()]);
    renderHome();
    keepStorage();
  } catch (e) {
    app.innerHTML = `<section class="home"><p class="error">詞庫載入失敗：${esc(e.message)}。請確認網路後重新整理。</p></section>`;
  }
  if ('serviceWorker' in navigator && isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
boot();
