// 貼紙簿：答對過的東西會變成貼紙，照分類貼在一起，點一下可以再看、再聽。
import { state, esc, renderHome, newView, wordText, LANG_NAME } from './app.js';
import { getProgress, getWordPrefs, hasSticker } from './store.js';
import { imageFor, readyCards, renderImage, hasPicture } from './images.js';
import { say, canSay } from './speech.js';

const app = document.getElementById('app');

// 有貼紙的詞，最近玩到的排前面
export function stickerWords() {
  const prog = getProgress(), prefs = getWordPrefs();
  const last = w => Math.max(prog[w.id + ':say']?.last || 0, prog[w.id + ':tap']?.last || 0);
  return state.words.filter(w => hasSticker(w.id, prog) && !prefs[w.id]?.hidden && hasPicture(w)).sort((a, b) => last(b) - last(a));
}

export async function openStickers() {
  const alive = newView('book');
  window.scrollTo(0, 0);
  const have = stickerWords();
  const cats = state.categories
    .map(c => ({ ...c, words: have.filter(w => w.cat === c.id), total: state.words.filter(w => w.cat === c.id && hasPicture(w)).length }))
    .filter(c => c.words.length)
    .sort((a, b) => b.words.length - a.words.length);
  app.innerHTML = `
    <section class="book">
      <header class="book-top">
        <button class="back" id="back" aria-label="回首頁">✕</button>
        <h1>我的貼紙簿</h1>
        <span class="book-count">${have.length} 張</span>
      </header>
      ${cats.map(c => `
        <section class="book-page">
          <h2><span aria-hidden="true">${esc(c.icon)}</span> ${esc(c.name)} <small>${c.words.length} / ${c.total}</small></h2>
          <div class="book-grid">
            ${c.words.map(w => `<button class="book-item sticker" data-id="${esc(w.id)}"><figure></figure><span>${esc(w.zh)}</span></button>`).join('')}
          </div>
        </section>`).join('') || `
        <div class="book-none">
          <p>這裡還空空的。去玩一次，答對的東西就會貼到這裡來。</p>
          <button class="primary" id="go">去玩</button>
        </div>`}
    </section>`;
  document.getElementById('back').onclick = () => renderHome();
  document.getElementById('go')?.addEventListener('click', () => renderHome());
  app.querySelectorAll('.book-item').forEach(el => { el.onclick = () => showSticker(state.byId.get(el.dataset.id)); });
  for (const el of app.querySelectorAll('.book-item')) {
    const w = state.byId.get(el.dataset.id), card = await imageFor(w);
    if (!alive()) return;
    renderImage(el.querySelector('figure'), card, w, { lazy: true });
  }
}

async function showSticker(w) {
  const langs = ['zh', 'tw', 'en'].filter(l => canSay(w, l, state.recKeys));
  const d = document.createElement('dialog');
  d.className = 'show';
  d.innerHTML = `
    <figure class="sticker big"></figure>
    <div class="show-side">
      <div class="answer">${wordText(w)}</div>
      <div class="hear-row">${langs.map(l => `<button class="hear" data-lang="${l}">🔊 ${LANG_NAME[l]}</button>`).join('')}</div>
      <button class="secondary" data-close>關起來</button>
    </div>`;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  d.querySelectorAll('.hear').forEach(b => { b.onclick = () => say(w, b.dataset.lang); });
  d.showModal();
  document.activeElement?.blur();
  say(w, 'zh');
  renderImage(d.querySelector('figure'), (await readyCards(w))[0] || await imageFor(w), w);
}
