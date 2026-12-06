import { review, isDue, isMature, DAY, interleave, cardMode, blankSentence } from './srs.js';
import { toHiragana, readingOf, normKana, diff, sameKana } from './kana.js';

// ---------- state (localStorage) ----------
const KEY = 'nihongo-michi-v1';
const S = Object.assign({ srs: {}, start: null, log: {}, tests: [], reads: {}, listen: {} }, JSON.parse(localStorage.getItem(KEY) || '{}'));
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
const today = () => new Date().toLocaleDateString('sv'); // YYYY-MM-DD local
const bump = (k, n = 1) => { const d = (S.log[today()] ||= { new: 0, rev: 0 }); d[k] = (d[k] || 0) + n; save(); };

// ---------- data ----------
const cache = {};
const load = (name) => (cache[name] ||= fetch(`data/${name}.json`).then((r) => { if (!r.ok) throw new Error(name); return r.json(); }));
const LEVELS = [5, 4, 3, 2, 1];
const levelOf = (id) => +id.match(/\d/)[0]; // v5-1, k3-2, g:n4-001
async function itemById(id) {
  const lv = levelOf(id);
  if (id.startsWith('v')) return { type: 'v', ...(await load(`vocab-n${lv}`)).find((x) => x.id === id) };
  if (id.startsWith('k')) return { type: 'k', ...(await load(`kanji-n${lv}`)).find((x) => x.id === id) };
  const gid = id.slice(2);
  return { type: 'g', ...(await load(`grammar-n${lv}`)).find((x) => x.id === gid) };
}
const cardId = (type, item) => (type === 'g' ? 'g:' + item.id : item.id);

// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sample = (a, n) => shuffle(a).slice(0, n);
let jaVoice = null, jaVoices = [];
// Prefer natural voices; the macOS novelty voices (Eddy, Grandma…) only as a last resort for a second speaker.
const FEMALE = ['Kyoko', 'O-ren', 'Haruka', 'Nanami', 'Ayumi', 'Mizuki', 'Sayaka', 'Google', 'Shelley', 'Flo', 'Sandy']; // best first
const MALE = ['Otoya', 'Hattori', 'Ichiro', 'Keita', 'Daichi', 'Takumi', 'Reed', 'Eddy', 'Rocko'];
const byPref = (names) => names.map((n) => jaVoices.find((v) => v.name.includes(n))).find(Boolean) || null;
let maleVoice = null;
const pickVoice = () => {
  jaVoices = speechSynthesis?.getVoices().filter((v) => v.lang.replace('_', '-').startsWith('ja')) || [];
  jaVoice = byPref(FEMALE) || jaVoices[0] || null; maleVoice = byPref(MALE);
};
// Chrome lists voices late: re-render a listening or test page once they arrive (not mid-test)
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = () => { const had = !!jaVoice; pickVoice(); if (!had && jaVoice && /^#\/(listen|test)/.test(location.hash) && !leaveGuard) render(); }; }
// M / F / N(arrator): a second real voice when there is one, else the same voice at another pitch
function voiceFor(s) {
  if (s === 'M') return maleVoice ? { voice: maleVoice, pitch: 1 } : { voice: jaVoice, pitch: 0.7 };
  if (s === 'F') return { voice: jaVoice, pitch: 1.05 };
  return { voice: jaVoice, pitch: 0.95 };
}
let playToken = 0; // bumping it stops a script that is playing
const stopAudio = () => { playToken++; if ('speechSynthesis' in window) speechSynthesis.cancel(); };
const rate = () => S.rate || 1;
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  stopAudio();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP'; u.rate = 0.9 * rate(); if (jaVoice) u.voice = jaVoice;
  speechSynthesis.speak(u);
}
// Play lines one after another, each with its speaker's voice; resolves true when finished, false when stopped.
function playScript(parts, onLine) {
  stopAudio(); const my = playToken;
  return new Promise((resolve) => {
    let i = 0;
    const step = () => {
      if (my !== playToken) return resolve(false);
      if (i >= parts.length) return resolve(true);
      onLine?.(i); const p = parts[i++]; const v = voiceFor(p.s);
      const u = new SpeechSynthesisUtterance(p.jp); u.lang = 'ja-JP'; u.rate = 0.9 * rate(); u.pitch = v.pitch; if (v.voice) u.voice = v.voice;
      u.onend = u.onerror = () => setTimeout(step, p.pause ?? 450);
      speechSynthesis.speak(u);
    };
    step();
  });
}
// a listening item as the exam reads it: setup + question, dialogue, question again; replies are numbered
const NUMS = ['いち', 'に', 'さん', 'よん'];
const numbered = (opts, s) => opts.flatMap((o, i) => [{ s: 'N', jp: NUMS[i], pause: 250 }, { s, jp: o, pause: 700 }]);
function scriptOf(x) {
  if (x.type === 'response') { const other = x.lines[0].s === 'M' ? 'F' : 'M'; return [{ ...x.lines[0], pause: 900 }, ...numbered(x.options, other)]; }
  if (x.type === 'utter') return [{ s: 'N', jp: x.situation, pause: 900 }, ...numbered(x.options, 'F')];
  // gist: the question comes only after the talk, then the options are read out
  if (x.type === 'gist') return [{ s: 'N', jp: x.situation, pause: 600 }, ...x.lines, { s: 'N', jp: x.q, pause: 900 }, ...numbered(x.options, 'N')];
  return [{ s: 'N', jp: x.situation, pause: 300 }, { s: 'N', jp: x.q, pause: 900 }, ...x.lines, { s: 'N', jp: x.q, pause: 0 }];
}
const spk = (t) => `<button class="speak" data-say="${esc(t)}" aria-label="Phát âm ${esc(t)}" title="Nghe">🔊</button>`;
const gloss = (w) => (w.vi ? `<p><b>${esc(w.vi)}</b><br><span class="muted small">${esc(w.m)}</span></p>` : `<p><b>${esc(w.m)}</b></p>`);
// 漢字{かんじ} -> <ruby>; input is escaped first so only our markup becomes HTML
const furi = (t) => esc(t).replace(/([\u3400-\u9fff々]+)\{([^}]+)\}/gu, '<ruby>$1<rt>$2</rt></ruby>');
// furigana preference (on unless turned off); plain text when a sentence has no markup
const furiOn = () => S.furi !== false;
const jpText = (t, f) => (furiOn() && f ? furi(f) : esc(t));
const quizHtml = (z) => { const f = furiOn() && z.f; return { q: f ? furi(f.q) : esc(z.q), o: f ? f.options.map(furi) : z.options.map(esc) }; };
const ruby = (w, r) => (w === r || !r ? esc(w) : `<ruby>${esc(w)}<rt>${esc(r)}</rt></ruby>`);
const LC = (lv) => `--lc:var(--n${lv || 3})${lv === 4 ? ';--on-lc:#1c2226' : ''}`; // JLPT level -> its line colour (amber needs dark text)
const levelTabs = (base, lv) => `<div class="tabs">${LEVELS.map((l) => `<a href="#/${base}/${l}" class="${l === lv ? 'on' : ''}" style="${LC(l)}" ${l === lv ? 'aria-current="page"' : ''}>N${l}</a>`).join('')}</div>`;
let toastT;
function toast(msg) {
  document.querySelector('.toast')?.remove(); clearTimeout(toastT);
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t); toastT = setTimeout(() => t.remove(), 2600);
}
function updateBadge() {
  const now = Date.now(); const n = Object.values(S.srs).filter((c) => isDue(c, now)).length;
  document.querySelectorAll('.due-badge').forEach((b) => { b.hidden = !n; b.textContent = n > 99 ? '99+' : n; b.setAttribute('aria-label', `${n} thẻ đến hạn`); });
}
let leaveGuard = null; // message shown when leaving a running mock test
// a row of labelled figures; values may contain trusted markup (numbers + <small>)
const stats = (rows) => `<dl class="stats">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
// listening accuracy per level and kind: S.lstats[lv][kind] = [right, total]
const lstat = (lv, kind, ok) => { const p = (((S.lstats ||= {})[lv] ||= {})[kind] ||= [0, 0]); if (ok) p[0]++; p[1]++; save(); };
// mistake log, newest first: { src, lv, kind, q, right, picked, ref?, href?, t }
const addMistake = (m) => { (S.mistakes ||= []).unshift({ ...m, t: Date.now() }); S.mistakes.length = Math.min(S.mistakes.length, 200); save(); };
// due-card forecast: now, by end of tomorrow, within 7 days
function forecast() {
  const now = Date.now(); const eod = new Date(); eod.setHours(24, 0, 0, 0); const tmr = eod.getTime() + DAY;
  const out = { now: 0, tomorrow: 0, week: 0, next: null };
  for (const c of Object.values(S.srs)) {
    const d = c.due || 0;
    if (d <= now) out.now++; else { if (d >= eod.getTime() && d < tmr) out.tomorrow++; if (d < now + 7 * DAY) out.week++; if (!out.next || d < out.next) out.next = d; }
  }
  return out;
}
const whenText = (t) => { const d = new Date(t); const same = d.toDateString() === new Date().toDateString(); return `${same ? 'hôm nay' : d.toLocaleDateString('vi', { weekday: 'long', day: 'numeric', month: 'numeric' })} lúc ${d.toLocaleTimeString('vi', { hour: '2-digit', minute: '2-digit' })}`; };
const minutes = (rev, nw) => Math.max(1, Math.ceil((rev * 10 + nw * 30) / 60)); // rough: ~10 s per review, ~30 s per new item
const tatoeba = (t) => (t ? ` <a class="muted" href="https://tatoeba.org/sentences/show/${esc(t)}" target="_blank" rel="noopener" title="Câu ví dụ từ Tatoeba (CC BY 2.0 FR)">#${esc(t)}</a>` : '');
const app = $('#app');

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-say]'); if (b) { e.stopPropagation(); speak(b.dataset.say); }
});
// theme: auto (follow OS) -> light -> dark; stored as optional S.theme
const THEMES = { auto: ['◐ Tự động', 'Giao diện theo máy'], light: ['☀ Sáng', 'Giao diện sáng'], dark: ['☾ Tối', 'Giao diện tối'] };
function applyTheme() {
  const t = THEMES[S.theme] ? S.theme : 'auto';
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const b = $('#themeBtn'); b.textContent = THEMES[t][0]; b.setAttribute('aria-label', `${THEMES[t][1]}. Bấm để đổi`); b.title = 'Đổi giao diện sáng/tối';
}
$('#themeBtn').onclick = () => { const order = ['auto', 'light', 'dark']; S.theme = order[(order.indexOf(S.theme || 'auto') + 1) % 3]; save(); applyTheme(); toast(THEMES[S.theme][1]); };
applyTheme();
// furigana toggle: one preference for examples, quizzes, tests and readings
function applyFuri() { const b = $('#furiBtn'); b.setAttribute('aria-pressed', furiOn()); b.title = furiOn() ? 'Đang hiện cách đọc trên kanji. Bấm để ẩn' : 'Đang ẩn cách đọc trên kanji. Bấm để hiện'; }
$('#furiBtn').onclick = () => { S.furi = !furiOn(); save(); applyFuri(); toast(furiOn() ? 'Đã bật furigana.' : 'Đã tắt furigana.'); render(); };
applyFuri();
// mobile: "Thư viện" opens the full nav as a bottom sheet
const setSheet = (open) => { $('#nav').classList.toggle('open', open); $('#moreBtn').setAttribute('aria-expanded', open); };
$('#moreBtn').onclick = (e) => { e.stopPropagation(); setSheet(!$('#nav').classList.contains('open')); };
// the sheet's scrim swallows taps: close the sheet without triggering what is under it
document.addEventListener('click', (e) => { if ($('#nav').classList.contains('open') && !e.target.closest('#nav, .tabbar')) { e.preventDefault(); e.stopPropagation(); setSheet(false); } }, true);
// a nav link to the page already shown fires no hashchange: re-render so it still closes the sheet / leaves a finished session
document.addEventListener('click', (e) => { const a = e.target.closest('nav a'); if (a && a.getAttribute('href') === location.hash) { e.preventDefault(); render(); } });
// focus mode: hide navigation while a flashcard session or mock test runs
const setFocus = (on) => document.body.classList.toggle('focus', on);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#nav').classList.contains('open')) { setSheet(false); $('#moreBtn').focus(); return; }
  // "/" jumps to the search box on list pages
  if (e.target.matches?.('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey || $('dialog[open]')) return;
  if (e.key === '/' && $('#q')) { e.preventDefault(); $('#q').focus(); }
  // ←/→ step through pages that offer prev/next (grammar patterns)
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') $(`[data-nav="${e.key === 'ArrowLeft' ? 'prev' : 'next'}"]`)?.click();
});

// ---------- the 6-month plan (N5 basics -> N3) ----------
// Phases in weeks; quotas are computed from the real item counts in meta.json.
const PHASES = [
  { lv: 5, weeks: 2, jp: 'N5 復習', name: 'Củng cố N5', note: 'Ôn nhanh toàn bộ N5: bạn đã có nền tảng, nên dùng flashcard để lấp chỗ hổng.' },
  { lv: 4, weeks: 8, jp: 'N4 挑戦', name: 'Chinh phục N4', note: 'Thể khả năng, bị động, sai khiến, điều kiện, cho-nhận. Đọc đoạn văn ngắn.' },
  { lv: 3, weeks: 12, jp: 'N3 挑戦', name: 'Chinh phục N3', note: 'Giai đoạn nặng nhất: ~2.100 từ, ~370 kanji, ~110 mẫu ngữ pháp. Đọc đoạn văn trung bình mỗi ngày.' },
  { lv: 0, weeks: 4, jp: '総復習', name: 'Tổng ôn & thi thử N3', note: 'Không học mới. Mỗi ngày: xử lý hết thẻ đến hạn + 1 đề thi thử N3 + 1 bài đọc. Ghi lỗi sai, ôn lại.' },
];
async function planInfo() {
  const meta = await load('meta');
  let w0 = 0;
  const phases = PHASES.map((p) => {
    const days = p.weeks * 7;
    const q = p.lv ? { v: Math.ceil(meta.vocab[p.lv] / days), k: Math.ceil(meta.kanji[p.lv] / days), g: Math.ceil(meta.grammar[p.lv] / days) } : { v: 0, k: 0, g: 0 };
    const r = { ...p, fromWeek: w0 + 1, toWeek: w0 + p.weeks, startDay: w0 * 7, days, q };
    w0 += p.weeks; return r;
  });
  const dayIdx = S.start ? Math.max(0, Math.floor((new Date(today()) - new Date(S.start)) / DAY)) : 0; // future start date -> day 0
  const cur = phases.find((p) => dayIdx >= p.startDay && dayIdx < p.startDay + p.days) || phases[phases.length - 1];
  return { meta, phases, dayIdx, cur };
}

// ---------- views ----------
const routes = {
  '': home, plan, learn, review: reviewView, mistakes, kana, vocab, kanji, grammar, reading, listen, test: testView, about,
};
let lastHash = location.hash;
async function render() {
  if (leaveGuard && location.hash !== lastHash) {
    if (!confirm(leaveGuard)) { history.replaceState(null, '', lastHash); return; }
    leaveGuard = null;
  }
  lastHash = location.hash; updateBadge(); applyTheme();
  const [r, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  document.querySelectorAll('nav a').forEach((a) => { const on = a.getAttribute('href').split('/')[1] === r.split('/')[0] && (r !== '' || a.getAttribute('href') === '#/'); a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  $('#moreBtn').classList.toggle('on', !['', 'learn', 'review'].includes(r));
  setSheet(false); setFocus(false);
  planInfo().then(({ cur }) => { for (const el of [$('.side'), $('.tabbar')]) el.style.cssText = LC(cur.lv); }).catch(() => {});
  stopAudio(); stopSessionKeys(); closeMic();
  try { await (routes[r] || home)(...args); } catch (err) { console.error(err); app.innerHTML = `<p>Lỗi tải dữ liệu: ${esc(err.message)}. Hãy mở trang qua máy chủ web (npm start), không mở trực tiếp file.</p>`; }
  app.focus({ preventScroll: true }); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', render);

function srsStats() {
  const now = Date.now(); const out = { total: 0, due: 0, mature: 0, byLv: {} };
  for (const [id, c] of Object.entries(S.srs)) {
    out.total++; if (isDue(c, now)) out.due++; if (isMature(c)) out.mature++;
    const k = id[0] === 'g' ? 'g' : id[0]; const lv = levelOf(id);
    const b = ((out.byLv[lv] ||= { v: 0, k: 0, g: 0 })); b[k]++;
  }
  return out;
}
function streak() {
  let n = 0; const d = new Date();
  for (;;) { const k = d.toLocaleDateString('sv'); const l = S.log[k]; if (l && l.new + l.rev > 0) { n++; d.setDate(d.getDate() - 1); } else if (n === 0 && k === today()) d.setDate(d.getDate() - 1); else break; }
  return n;
}

// N3 readiness: how much of N5–N3 is solidly known (interval ≥ 7 days) plus recent N3 mock-test scores.
async function readinessCard(meta, dayIdx) {
  const known = { v: 0, k: 0, g: 0 }, total = { v: 0, k: 0, g: 0 };
  for (const lv of [5, 4, 3]) { total.v += meta.vocab[lv]; total.k += meta.kanji[lv]; total.g += meta.grammar[lv]; }
  for (const [id, c] of Object.entries(S.srs)) if (levelOf(id) >= 3 && (c.ivl || 0) >= 7) known[id[0] === 'g' ? 'g' : id[0]]++;
  const tests = S.tests.filter((t) => t.lv === 3).slice(-3);
  const mock = tests.length ? tests.reduce((a, t) => a + t.score / t.total, 0) / tests.length : 0;
  const ls = Object.values(S.lstats?.[3] || {}).reduce((a, [r, n]) => [a[0] + r, a[1] + n], [0, 0]);
  const part = { v: known.v / total.v, k: known.k / total.k, g: total.g ? known.g / total.g : 0, l: ls[1] ? ls[0] / ls[1] : 0 };
  const score = Math.round(100 * (0.2 * part.v + 0.1 * part.k + 0.2 * part.g + 0.15 * part.l + 0.35 * mock));
  const lastPass = tests.length && tests[tests.length - 1].pass;
  const label = score >= 70 && lastPass ? 'Sẵn sàng thi N3' : score >= 40 ? 'Đang tiến bộ' : 'Mới bắt đầu';
  // Expected progress on the plan: share of N4+N3 items that should have been introduced by today.
  const n43 = meta.vocab[4] + meta.kanji[4] + meta.grammar[4] + meta.vocab[3] + meta.kanji[3] + meta.grammar[3];
  const introduced = Object.keys(S.srs).filter((id) => [4, 3].includes(levelOf(id))).length;
  const expected = S.start ? Math.round(n43 * Math.min(1, Math.max(0, dayIdx - 14) / (20 * 7))) : 0;
  const pct = (x) => `${Math.round(x * 100)}%`;
  return `<div class="card note" style="${LC(3)}"><div class="row between"><h3>Mức sẵn sàng thi N3</h3><span class="tag ${score >= 70 ? 'ok' : ''}">${label}</span></div>
    <div class="row" style="gap:1rem"><div class="stat">${score}<small>/100</small></div><div class="bar" style="flex:1"><i style="width:${score}%"></i></div></div>
    <ul class="kpis small"><li>Từ vựng N5–N3 nhớ chắc <b>${pct(part.v)}</b></li><li>Kanji <b>${pct(part.k)}</b></li><li>Ngữ pháp <b>${pct(part.g)}</b></li><li>Nghe N3 <b>${ls[1] ? pct(part.l) : '<a href="#/listen/3">chưa luyện</a>'}</b></li><li>Thi thử N3 gần nhất <b>${tests.length ? pct(mock) : 'chưa làm'}</b></li></ul>
    ${S.start ? `<p class="small" style="margin:.6rem 0 0">${introduced >= expected ? 'Bạn đang đúng tiến độ lộ trình.' : `Bạn chậm ${expected - introduced} mục N4–N3 so với lộ trình. Hệ thống đã chia đều phần thiếu vào các ngày còn lại.`} (${introduced}/${expected} mục cần có đến hôm nay)</p>` : ''}</div>`;
}

async function home() {
  const { meta, phases, cur, dayIdx } = await planInfo();
  const st = srsStats(); const t = S.log[today()] || { new: 0, rev: 0 };
  const { items } = await newItemsForToday();
  const todo = st.due + items.length;
  const i = phases.indexOf(cur); const prev = phases[i - 1]; const nxt = phases[i + 1];
  const end = (p, side) => (p ? `<span>${side === 'l' ? '← ' : ''}<span class="jp" lang="ja">${esc(p.jp)}</span>${side === 'r' ? ' →' : ''}<br>${esc(p.name)}</span>` : '<span></span>');
  const sign = S.start
    ? `<div class="station" style="${LC(cur.lv)}">
        <div class="station-name"><span class="jp" lang="ja">${esc(cur.jp)}</span><span class="vi">${esc(cur.name)}</span></div>
        <div class="station-band"><b>Ngày ${Math.min(dayIdx + 1, 182)} / 182</b></div>
        <div class="station-ends muted">${end(prev, 'l')}${end(nxt, 'r')}</div>
        <div class="station-go">${todo
          ? `<p>Hôm nay: <b>${st.due}</b> thẻ cần ôn và <b>${items.length}</b> mục mới.</p><a class="btn go big" href="#/learn">Học hôm nay (${todo} thẻ)</a>`
          : `<p>Bạn đã xong hạn mức hôm nay. Đọc thêm một bài để giữ nhịp.</p><a class="btn ghost big" href="#/reading/${cur.lv || 3}">Mở bài đọc N${cur.lv || 3}</a>`}</div></div>`
    : `<div class="station" style="${LC(5)}">
        <div class="station-name"><span class="jp" lang="ja">出発</span><span class="vi">Ga xuất phát</span></div>
        <div class="station-band"><b>6 tháng đến N3</b></div>
        <div class="station-ends muted"><span></span>${end(phases[0], 'r')}</div>
        <div class="station-go"><p>Chọn ngày bắt đầu. Mỗi ngày trang sẽ cho bạn đúng số thẻ cần học để kịp lộ trình.</p>
          <span class="row"><a class="btn go big" href="#/plan">Đặt ngày bắt đầu</a><a class="btn ghost" href="#/learn">Học thử trước</a></span></div></div>`;
  const lvLine = (lv) => {
    const tot = meta.vocab[lv] + meta.kanji[lv] + meta.grammar[lv]; const b = st.byLv[lv] || { v: 0, k: 0, g: 0 };
    const pct = tot ? Math.round(((b.v + b.k + b.g) / tot) * 100) : 0;
    return `<div class="lineprog" style="${LC(lv)}"><span class="tag line">N${lv}</span><div class="bar" role="progressbar" aria-label="Tiến độ N${lv}" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><span class="pct">${pct}%</span>
      <span class="lineprog-detail">${b.v}/${meta.vocab[lv]} từ, ${b.k}/${meta.kanji[lv]} kanji, ${b.g}/${meta.grammar[lv]} ngữ pháp</span></div>`;
  };
  const sum = (o) => Object.values(o).reduce((a, b) => a + b);
  app.innerHTML = `
    <h1 class="sr">Tổng quan</h1>
    ${sign}
    ${stats([['Chuỗi ngày học', `${streak()}<small> ngày</small>`], ['Học mới hôm nay', t.new], ['Đã ôn hôm nay', t.rev], ['Đã thuộc lâu', `${st.mature}<small> / ${st.total} thẻ</small>`]])}
    ${S.start || st.total ? `<div style="margin-top:1.6rem">${await readinessCard(meta, dayIdx)}</div>` : ''}
    <h2>Tiến độ theo cấp độ</h2><div class="lines">${LEVELS.map(lvLine).join('')}</div>
    <h2>Thư viện</h2>
    <div class="grid">
      ${[['#/kana', 'あ', 'Bảng Kana', 'Hiragana và Katakana có phát âm'], ['#/vocab/5', '語', 'Từ vựng', `${sum(meta.vocab)} từ N5–N1, ví dụ thực tế`],
        ['#/kanji/5', '字', 'Kanji', `${sum(meta.kanji)} chữ, kèm âm Hán‑Việt`], ['#/grammar/5', '文', 'Ngữ pháp', `${sum(meta.grammar)} mẫu, giải thích tiếng Việt`],
        ['#/reading/5', '読', 'Đọc hiểu', `${meta.readings} bài đọc có câu hỏi`], ['#/listen/5', '聴', 'Nghe hiểu', 'Hội thoại kiểu đề thi và luyện nghe câu'], ['#/test/3', '試', 'Thi thử', 'Đề 4 phần có nghe, bấm giờ 40 phút']]
        .map(([h, k, tt, d]) => `<a class="card" href="${h}"><div class="row"><span class="kq-char" lang="ja" style="font-size:2.1rem">${k}</span><div><h3>${tt}</h3><div class="muted small">${d}</div></div></div></a>`).join('')}
    </div>`;
}

async function plan() {
  const { phases, dayIdx, cur } = await planInfo();
  app.innerHTML = `
    <h1>Lộ trình 6 tháng: từ nền tảng N5 đến đỗ N3</h1>
    <p>Dành cho người đã biết kana và kiến thức N5 cơ bản. Cần khoảng <b>60–90 phút mỗi ngày</b>. Số mục mỗi ngày được tính từ đúng số mục trong dữ liệu của trang.</p>
    <div class="card row" style="margin:1.2rem 0 1.6rem">
      <label for="start">Ngày bắt đầu</label><input type="date" id="start" value="${S.start || today()}">
      <button class="btn" id="setStart">${S.start ? 'Lưu ngày bắt đầu' : 'Bắt đầu lộ trình'}</button>
      ${S.start ? `<span class="muted">Hôm nay là ngày ${dayIdx + 1}/182, tuần ${Math.floor(dayIdx / 7) + 1}</span>` : ''}
    </div>
    <ol class="rail">${phases.map((p) => { const now = S.start && p === cur; const past = S.start && dayIdx >= p.startDay + p.days;
      return `<li class="${now ? 'now' : ''} ${past ? 'past' : ''}" style="${LC(p.lv)}"><div class="when">Tuần ${p.fromWeek}–${p.toWeek}</div><span class="dot" aria-hidden="true"></span>
        <div class="card"><div class="row between"><h3><span class="jp" lang="ja">${esc(p.jp)}</span> ${esc(p.name)}</h3>${now ? '<span class="tag line">Bạn đang ở đây</span>' : past ? '<span class="tag ok">Đã qua</span>' : ''}</div><p style="margin:.2rem 0 .6rem">${esc(p.note)}</p>
        ${p.lv ? `<div class="pill-row"><span class="tag">${p.q.v} từ mới/ngày</span><span class="tag">${p.q.k} kanji/ngày</span><span class="tag">${p.q.g} mẫu ngữ pháp/ngày</span><span class="tag ok">Đọc hiểu N${p.lv}: 2 bài/tuần</span><span class="tag ok">Thi thử N${p.lv}: 2 tuần/lần</span></div>` : '<div class="pill-row"><span class="tag ok">Thi thử N3 mỗi ngày</span><span class="tag ok">Đọc hiểu N3–N2</span></div>'}
        </div></li>`; }).join('')}
    </ol>
    <h2>Học thế nào cho nhớ lâu</h2>
    <p>Trang áp dụng các kết quả nghiên cứu về trí nhớ và học từ vựng:</p>
    <ul class="day-plan">
      <li><b>Tự nhớ lại thay vì đọc lại.</b> Nhìn mặt trước, cố nhớ ra đáp án <i>trước khi</i> lật thẻ. Kiểm tra trí nhớ giúp nhớ lâu hơn hẳn so với đọc lại cùng thời gian (Roediger &amp; Karpicke, 2006).</li>
      <li><b>Ôn giãn cách.</b> Ôn đúng ngày thẻ đến hạn; dồn ôn một lúc nhớ kém hơn chia ra nhiều ngày (Cepeda và cộng sự, 2006).</li>
      <li><b>Luyện cả hai chiều.</b> Thẻ từ vựng đã gặp vài lần sẽ có lúc hỏi ngược: cho nghĩa tiếng Việt, bạn nói hoặc viết ra từ tiếng Nhật. Chỉ luyện nhận diện thì khó nói, khó viết.</li>
      <li><b>Học xen kẽ.</b> Mục mới được trộn kanji, từ vựng, ngữ pháp thay vì học hết từng loại. Lúc học thấy khó hơn nhưng nhớ lâu hơn; bằng chứng mạnh nhất đến từ môn toán (Rohrer), với ngôn ngữ thì đây là áp dụng.</li>
      <li><b>Từ đơn lẻ và từ trong câu.</b> Nghiên cứu cho kết quả lẫn lộn: học từ đơn lẻ và học trong câu bổ trợ nhau, nên trang có cả hai. Mỗi từ có tới 3 câu ví dụ ngắn. Bấm 🔊, đọc to theo (shadowing), rồi tự đặt một câu mới với từ đó.</li>
      <li><b>Học từ trong câu khi ôn.</b> Lần đầu học từ qua thẻ từ–nghĩa (nhanh nhất để nối mặt chữ với nghĩa); khi ôn, có lúc trang che từ đó trong câu ví dụ và bạn phải nhớ ra nó. Cách này luyện cả cách dùng: trợ từ, từ hay đi kèm, dạng chia.</li>
      <li><b>Luyện nghe ngay trong ôn tập.</b> Thẻ từ vựng đã học có lúc chỉ phát một câu ví dụ, bạn phải nghe ra từ đó. Nghe chiếm 1/3 điểm N3 và có điểm liệt riêng; nghiên cứu về nghe L2 (Vandergrift &amp; Goh) nhấn mạnh việc luyện nhận ra từ trong dòng âm thanh.</li>
      <li><b>Ôn ngữ pháp đúng dạng đề thi.</b> Mẫu ngữ pháp khi ôn được hỏi bằng câu điền chỗ trống, các lựa chọn xáo trộn mỗi lần. Cách luyện giống cách bị kiểm tra thì nhớ ra tốt hơn (transfer‑appropriate processing, Morris, Bransford &amp; Franks, 1977).</li>
      <li><b>Đoán trước khi xem đáp án.</b> Với mục mới, cứ đoán (ví dụ đoán nghĩa từ âm Hán‑Việt) rồi mới lật. Đoán sai rồi được sửa ngay vẫn giúp nhớ hơn là chỉ đọc (Kornell và cộng sự, 2009); lần đầu chấm "Quên" không bị tính là quên.</li>
      <li><b>Cân bằng bốn mảng.</b> Theo Paul Nation, thời gian học nên chia đều cho: đọc/nghe hiểu nội dung, nói/viết, học có chủ đích (flashcard, ngữ pháp) và luyện tốc độ. Flashcard chỉ là một mảng; hãy dành thời gian tương đương cho đọc, nghe và tự viết câu.</li>
      <li><b>Thật thà khi chấm.</b> Chấm "Quên" khi không nhớ ra. Chấm "Nhớ" cho thẻ chưa thuộc chỉ làm thẻ quay lại muộn hơn mức bạn cần.</li>
    </ul>
    <h2>Một ngày học mẫu</h2>
    <ol class="day-plan">
      <li><b>Ôn thẻ đến hạn trước</b> (15–25 phút) ở mục <a href="#/review">Ôn tập</a>. Đừng bỏ ngày nào, thẻ dồn lại sẽ rất nặng.</li>
      <li><b>Học mục mới theo hạn mức</b> (20–30 phút) ở mục <a href="#/learn">Học hôm nay</a>. Bấm 🔊 và đọc to theo.</li>
      <li><b>Ngữ pháp</b> (10–15 phút): đọc giải thích, chép lại 1 ví dụ, tự đặt 1 câu.</li>
      <li><b>Đọc và nghe</b> (10–20 phút): bài <a href="#/reading/${cur.lv || 3}">đọc hiểu</a>, nghe podcast hoặc anime có phụ đề tiếng Nhật.</li>
    </ol>
    <p class="muted">Điểm đỗ N3 là 95/180 và mỗi phần phải đạt tối thiểu 19/60. Đừng bỏ phần nghe: luyện nghe hằng ngày bằng nguồn ngoài như NHK Easy hoặc podcast.</p>`;
  $('#setStart').onclick = () => { const first = !S.start; S.start = $('#start').value || today(); save(); toast(first ? 'Đã bắt đầu lộ trình. Hẹn bạn ở ga đầu tiên!' : 'Đã lưu ngày bắt đầu.'); first ? (location.hash = '#/') : plan(); };
}

// --- learning session: due reviews + today's new items for the current phase ---
// Daily quota = what is still unlearned in this phase's level / days left in the phase,
// so missed days are spread over the remaining days instead of being dropped.
async function newItemsForToday() {
  const { cur, dayIdx } = await planInfo();
  const lv = cur.lv || 3;
  const log = S.log[today()] || {};
  const daysLeft = Math.max(1, cur.startDay + cur.days - (S.start ? dayIdx : 0));
  const [v, k, g] = await Promise.all([load(`vocab-n${lv}`), load(`kanji-n${lv}`), load(`grammar-n${lv}`)]);
  const left = (arr, type) => arr.filter((x) => !S.srs[cardId(type, x)]).map((x) => ({ type, ...x }));
  const L = { v: left(v, 'v'), k: left(k, 'k'), g: left(g, 'g') };
  const quota = {}; const parts = [];
  for (const t of ['k', 'v', 'g']) {
    const doneT = log['n' + t] || 0;
    quota[t] = cur.lv ? Math.ceil((L[t].length + doneT) / daysLeft) : 0;
    parts.push(L[t].slice(0, Math.max(0, quota[t] - doneT)));
  }
  return { items: interleave(...parts), lv, quota, done: log.new || 0 };
}
async function dueItems() {
  const now = Date.now();
  const ids = Object.entries(S.srs).filter(([, c]) => isDue(c, now)).sort((a, b) => (a[1].due || 0) - (b[1].due || 0)).map(([id]) => id);
  return (await Promise.all(ids.map(itemById))).filter((x) => x.id);
}

async function learn() {
  const due = await dueItems(); const { items, lv, quota, done } = await newItemsForToday();
  const n = due.length + items.length;
  const cnt = (t) => items.filter((x) => x.type === t).length;
  app.innerHTML = `<div style="${LC(lv)}"><h1>Học hôm nay</h1>
    ${!S.start ? '<p class="card note">Bạn chưa đặt ngày bắt đầu nên trang dùng hạn mức của giai đoạn 1 (củng cố N5). <a href="#/plan">Đặt lộ trình</a></p>' : ''}
    ${n ? `<div class="card ticket">
        <div class="row between"><h2>Phiên học N${lv}</h2><span class="muted">Khoảng ${minutes(due.length, items.length)} phút</span></div>
        ${stats([['Thẻ cần ôn', due.length], ['Kanji mới', cnt('k')], ['Từ mới', cnt('v')], ['Ngữ pháp mới', cnt('g')]])}
        <div class="row" style="margin-top:1.2rem"><button class="btn go big" id="go">Bắt đầu (${n} thẻ)</button><button class="btn ghost" id="more">Học thêm 10 mục mới</button></div>
        <p class="muted small" style="margin:.8rem 0 0">Ôn thẻ cũ trước, mục mới sau. Hạn mức mỗi ngày: ${quota.v} từ, ${quota.k} kanji, ${quota.g} ngữ pháp; hôm nay đã học mới ${done}. <span class="kbd-hint">Phím tắt: Space để lật thẻ, 1–4 để chấm, Z để hoàn tác, Esc để dừng.</span></p></div>`
      : `<div class="card note"><h2>Xong hạn mức hôm nay</h2><p>Hôm nay bạn đã học mới ${done} mục. Muốn học thêm? Đọc một <a href="#/reading/${lv}">bài đọc N${lv}</a>, làm <a href="#/test/${lv}">đề thi thử</a>, hoặc học thêm vài mục mới.</p><button class="btn ghost" id="more">Học thêm 10 mục mới</button></div>`}</div>`;
  if ($('#go')) $('#go').onclick = () => session([...due, ...items.map((x) => ({ ...x, isNew: true }))]);
  $('#more').onclick = async () => {
    const [v, k, g] = await Promise.all([load(`vocab-n${lv}`), load(`kanji-n${lv}`), load(`grammar-n${lv}`)]);
    const left = (arr, type) => arr.map((x) => ({ type, ...x })).filter((x) => !S.srs[cardId(type, x)]);
    const pool = interleave(left(k, 'k'), left(v, 'v'), left(g, 'g'));
    session(pool.slice(0, 10).map((x) => ({ ...x, isNew: true })));
  };
}
async function reviewView() {
  const due = await dueItems(); const total = Object.keys(S.srs).length;
  const f = forecast();
  app.innerHTML = `<h1>Ôn tập</h1><p>Lặp lại ngắt quãng: trang dùng thuật toán FSRS, hẹn mỗi thẻ đúng lúc khả năng nhớ còn khoảng 90%. Nhớ thì thẻ quay lại thưa dần (khoảng 4, 15, 49 ngày…), quên thì gặp lại sau 10 phút.</p>
    <div class="card ticket">
      ${stats([['Đến hạn bây giờ', due.length], ['Ngày mai', f.tomorrow], ['Trong 7 ngày tới', f.week], ['Tổng số thẻ', total]])}
      <div class="row" style="margin-top:1.2rem">${due.length
        ? `<button class="btn go big" id="go">Ôn ngay (${due.length} thẻ)</button><span class="muted">Khoảng ${minutes(due.length, 0)} phút</span>`
        : total ? `<span>Chưa có thẻ nào đến hạn.${f.next ? ` Thẻ tiếp theo đến hạn ${whenText(f.next)}.` : ''}</span><a class="btn ghost" href="#/learn">Học mục mới</a>`
        : `<span>Chưa có thẻ nào. Học vài mục mới, chúng sẽ quay lại đây đúng ngày cần ôn.</span><a class="btn go" href="#/learn">Học mục mới</a>`}</div></div>
    <h2>Sao lưu tiến độ</h2><p class="muted small">Tiến độ chỉ lưu trong trình duyệt này. Tải file về để chuyển sang máy khác hoặc phòng khi xoá dữ liệu trình duyệt.</p>
    <div class="row"><button class="btn ghost" id="exp">Tải file sao lưu</button><label class="btn ghost" for="imp">Khôi phục từ file…</label><input type="file" id="imp" accept=".json" class="sr"></div>`;
  if ($('#go')) $('#go').onclick = () => session(due);
  $('#exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })); a.download = `nihongo-michi-${today()}.json`; a.click(); toast('Đã tải file sao lưu.'); };
  $('#imp').onchange = async (e) => {
    try { const d = JSON.parse(await e.target.files[0].text()); if (!d || typeof d.srs !== 'object' || !d.srs) throw 0; Object.assign(S, d); save(); toast('Đã khôi phục tiến độ.'); render(); } catch { toast('File không hợp lệ. Hãy chọn file .json đã tải từ trang này.'); }
  };
}

function cardFront(it) {
  if (it.mode === 'listen') return `<div class="front small"><button class="btn big" data-say="${esc(it.ex[0].jp)}" aria-label="Nghe lại câu">🔊 Nghe lại</button></div><div class="hint">Luyện nghe: nghe câu, nhận ra từ đang ôn và nghĩa của nó, rồi lật thẻ</div>`;
  if (it.mode === 'cloze') { // shuffle so the right answer is not remembered by its position
    // review rotates between the quiz and the first drill; drills[1] and the ★ question are kept for mock tests
    const z = it.drills?.[0] && Math.random() < 0.5 ? it.drills[0] : it.quiz;
    const order = shuffle(z.options.map((_, i) => i));
    const Q = quizHtml(z);
    return `<div class="hint" style="margin-top:0">Ngữ pháp: chọn từ đúng để điền vào chỗ trống</div>${mcq(Q.q, order.map((i) => Q.o[i]), order.indexOf(z.answer), z.vi, true)}`;
  }
  if (it.mode === 'sent') return `<div class="front small jp" lang="ja">${esc(it.sent.blank)}</div><p><b>${esc(it.vi || it.m)}</b><br><span class="muted small">${esc(it.sent.vi || it.sent.en)}</span></p><div class="hint">Từ trong câu: nói hoặc viết ra từ còn thiếu, rồi lật thẻ</div>`;
  if (it.type === 'v' && it.mode === 'prod') return `<div class="front small">${esc(it.vi || it.m)}</div><div class="hint">Chiều ngược: nói hoặc viết ra từ tiếng Nhật, rồi lật thẻ</div>`;
  if (it.type === 'v') return `<div class="front ${it.w.length > 5 ? 'small' : ''} jp" lang="ja">${esc(it.w)}</div><div class="hint">Từ vựng: nhớ cách đọc và nghĩa</div>`;
  if (it.type === 'k') return `<div class="front jp" lang="ja">${esc(it.c)}</div><div class="hint">Kanji: nhớ nghĩa, âm Hán‑Việt và cách đọc</div>`;
  return `<div class="front small jp" lang="ja">${esc(it.pattern)}</div><div class="hint">Ngữ pháp: nhớ nghĩa và cách dùng</div>`;
}
function cardBack(it) {
  if (it.type === 'v') return `<div class="w-big">${ruby(it.w, it.r)} ${spk(it.r)}</div>${gloss(it)}
    ${(it.ex || []).map((e) => `<div class="ex"><div class="ex-jp" lang="ja">${jpText(e.jp, e.f)} ${spk(e.jp)}</div><div class="muted">${esc(e.vi || e.en)}${tatoeba(e.t)}</div></div>`).join('')}`;
  if (it.type === 'k') return kanjiInfo(it);
  return grammarInfo(it, false);
}
function kanjiInfo(k) {
  return `<p>${k.hv ? `<b style="font-size:1.15rem">${esc(k.hv.toLocaleUpperCase('vi'))}</b>, ` : ''}${k.mv ? `<b>${esc(k.mv)}</b> <span class="muted small">(${esc(k.m.join(', '))})</span>` : esc(k.m.join(', '))}</p>
    <p class="jp" lang="ja">音: ${esc(k.on.join('、') || '—')} ${k.on[0] ? spk(k.on[0]) : ''}<br>訓: ${esc(k.kun.join('、') || '—')} ${k.kun[0] ? spk(k.kun[0].replace(/[.\-]/g, '')) : ''}</p><p class="muted">${k.s} nét</p>`;
}
// 文の組み立て: pre ＿ ＿ ★ ＿ post; the options are the chunks shuffled, the answer is the chunk in the ★ slot
function starQ(o) {
  const opts = shuffle(o.parts); const slots = o.parts.map((_, i) => (i === o.star ? '<span class="star-slot">★</span>' : '<span class="slot">＿＿</span>')).join(' ');
  const q = `<span lang="ja">${esc(o.pre)} ${slots} ${esc(o.post)}</span>`;
  return { q, opts, a: opts.indexOf(o.parts[o.star]), full: o.pre + o.parts.join('') + o.post, vi: o.vi, html: mcq(q, opts.map(esc), opts.indexOf(o.parts[o.star]), `${o.pre}${o.parts.join('')}${o.post} ${o.vi || ''}`, true) };
}
function grammarInfo(g, withQuiz = true) {
  return `<p><b>${esc(g.meaning)}</b></p><p class="jp"><span class="tag">Cấu trúc</span> ${esc(g.form)}</p><p>${esc(g.explain)}</p>
    ${g.examples.map((e) => `<div class="ex"><div class="ex-jp" lang="ja">${jpText(e.jp, e.f)} ${spk(e.jp)}</div><div class="muted">${esc(e.vi)}</div></div>`).join('')}
    ${withQuiz && g.quiz ? `<h3 style="margin-top:1rem">Luyện tập</h3>${[g.quiz, ...(g.drills || [])].map((z) => ((Q) => mcq(Q.q, Q.o, z.answer, z.vi, true))(quizHtml(z))).join('')}
      ${g.order ? `<h3 style="margin-top:1rem">Sắp xếp câu <span lang="ja">★</span></h3>${starQ(g.order).html}` : ''}` : ''}`;
}
let mcqSeq = 0;
function mcq(q, options, answer, explain, html = false, letters = true) {
  const h = html ? (x) => x : esc;
  const id = 'q' + ++mcqSeq;
  return `<div class="mcq" id="${id}" data-answer="${answer}"><div class="jp" style="font-size:1.1rem">${h(q)}</div><div class="opts">${options.map((o, i) => `<button data-i="${i}">${letters ? `${String.fromCharCode(65 + i)}. ` : ''}${h(o)}</button>`).join('')}</div><div class="explain muted" hidden>${esc(explain || '')}</div></div>`;
}
// One delegated handler: answer a multiple-choice question, then reveal the result.
app.addEventListener('click', (e) => {
  const b = e.target.closest('.mcq .opts button'); if (!b || b.disabled) return;
  const box = b.closest('.mcq'); const ans = +box.dataset.answer;
  box.querySelectorAll('.opts button').forEach((x) => { x.disabled = true; if (+x.dataset.i === ans) x.classList.add('right'); });
  if (+b.dataset.i !== ans) b.classList.add('wrong');
  box.dataset.picked = b.dataset.i; box.querySelector('.explain').hidden = false;
  box.dispatchEvent(new CustomEvent('answered', { bubbles: true, detail: +b.dataset.i === ans }));
});

let sessionKeys = null; // only one flashcard key handler may be live
const stopSessionKeys = () => { if (sessionKeys) document.removeEventListener('keydown', sessionKeys); sessionKeys = null; };
const GRADES = ['Quên', 'Khó', 'Nhớ', 'Dễ'];
function session(queue) {
  queue = [...queue]; let shown = false; const total = queue.length; let done = 0;
  const tally = [0, 0, 0, 0]; let last = null; // last grade, for undo
  const finish = async () => {
    stopSessionKeys(); updateBadge(); setFocus(false);
    const { cur } = await planInfo(); const lv = cur.lv || 3;
    const f = forecast(); const ok = tally[2] + tally[3];
    app.innerHTML = `<div class="flash"><div class="card" style="${LC(lv)}"><h1 lang="ja">おつかれさま！</h1><p style="margin:0 auto">Bạn đã chấm ${done} lượt thẻ${done ? `, nhớ được ${Math.round((ok / done) * 100)}%` : ''}.</p>
      <div class="tally">${GRADES.map((l, g) => `<div><b>${tally[g]}</b><span class="muted small">${l}</span></div>`).join('')}</div>
      <p class="muted small">${f.now ? `Còn ${f.now} thẻ đến hạn.` : f.tomorrow ? `Ngày mai có ${f.tomorrow} thẻ cần ôn.` : 'Không còn thẻ nào đến hạn.'}</p>
      <div class="row" style="justify-content:center">${f.now ? `<a class="btn go" href="#/review">Ôn tiếp ${f.now} thẻ</a>` : `<a class="btn go" href="#/">Về tổng quan</a>`}<a class="btn ghost" href="#/reading/${lv}">Đọc một bài N${lv}</a></div></div></div>`;
  };
  const next = () => {
    if (!queue.length) return finish();
    const it = queue[0]; shown = false; const lv = levelOf(cardId(it.type, it));
    it.sent = it.type === 'v' ? blankSentence(it.w, it.ex) : null;
    it.mode = cardMode({ type: it.type, isNew: it.isNew, reps: S.srs[cardId(it.type, it)]?.reps, canListen: !!(jaVoice && it.ex?.length), hasQuiz: !!it.quiz, canSentence: !!it.sent }, Math.random());
    app.innerHTML = `<div class="flash" tabindex="-1" style="${LC(lv)}">
      <div class="session-top"><span class="tag ${it.isNew ? 'new' : ''}">${it.isNew ? 'Mới' : 'Ôn'}, N${lv}</span><div class="bar" aria-hidden="true"><i style="width:${Math.min(100, (done / total) * 100)}%"></i></div><span class="count">${done}/${total}</span><button class="linkbtn" id="quit">Dừng phiên</button></div>
      <div class="card">${cardFront(it)}<div id="back"></div>
        <div id="act"><button class="btn go big" id="show">Lật thẻ <kbd>Space</kbd></button></div></div>
      ${last ? '<div class="session-foot"><button class="linkbtn" id="undo">Hoàn tác thẻ trước <kbd>Z</kbd></button></div>' : ''}</div>`;
    $('#show').onclick = reveal; $('#show').focus();
    if ($('#undo')) $('#undo').onclick = undo; $('#quit').onclick = () => (done ? finish() : (stopSessionKeys(), render()));
    if (it.isNew) $('.hint').insertAdjacentText('beforeend', '. Mục mới: cứ đoán thử trước khi lật, đoán sai vẫn giúp nhớ lâu hơn.');
    if (it.type === 'v' && it.isNew) speak(it.r);
    if (it.mode === 'listen') speak(it.ex[0].jp);
    if (it.mode === 'cloze') $('.flash .mcq').addEventListener('answered', (e) => { reveal(); if (!e.detail) $('#act').insertAdjacentHTML('afterbegin', '<p class="small">Bạn chọn sai: nên chấm <b>Quên</b>.</p>'); });
  };
  const reveal = () => {
    if (shown) return; shown = true; const it = queue[0];
    $('#back').innerHTML = `<div class="back reveal">${cardBack(it)}</div>`;
    const c = S.srs[cardId(it.type, it)] || {};
    const prev = (g) => { const n = review(c, g, Date.now()); return g === 0 ? '10 phút' : `${n.ivl} ngày`; };
    $('#act').innerHTML = `<div class="grades">${GRADES.map((l, g) => `<button data-g="${g}">${l}<small>${prev(g)} <kbd>${g + 1}</kbd></small></button>`).join('')}</div>`;
    $('#act').querySelectorAll('button').forEach((b) => (b.onclick = () => grade(+b.dataset.g)));
    $('.flash').focus({ preventScroll: true }); // not a grade button: a second Space must not grade
    if (it.type === 'v' && !it.isNew && it.mode !== 'listen') speak(it.r);
  };
  const grade = (g) => {
    const it = queue.shift(); const id = cardId(it.type, it);
    const wasNew = !S.srs[id];
    last = { it, id, before: S.srs[id], wasNew, g, requeued: g === 0 };
    S.srs[id] = review(S.srs[id] || {}, g, Date.now()); done++; tally[g]++;
    bump(wasNew ? 'new' : 'rev'); if (wasNew) bump('n' + it.type);
    if (g === 0) queue.splice(Math.min(queue.length, 4), 0, { ...it, isNew: false }); // show again soon in this session
    next();
  };
  const undo = () => {
    if (!last) return; const { it, id, before, wasNew, g, requeued } = last; last = null;
    if (before) S.srs[id] = before; else delete S.srs[id];
    bump(wasNew ? 'new' : 'rev', -1); if (wasNew) bump('n' + it.type, -1);
    if (requeued) { const j = queue.findIndex((x) => cardId(x.type, x) === id); if (j >= 0) queue.splice(j, 1); }
    queue.unshift(it); done--; tally[g]--; next(); toast('Đã hoàn tác. Chấm lại thẻ này nhé.');
  };
  const onKey = (e) => {
    if (e.target.matches?.('input,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!shown && (e.key === ' ' || e.key === 'Enter')) { if (e.target.closest?.('a, button:not(#show)')) return; e.preventDefault(); reveal(); }
    else if (shown && ['1', '2', '3', '4'].includes(e.key)) grade(+e.key - 1);
    else if (e.key === 'z' || e.key === 'Z') undo();
    else if (e.key === 'Escape' && !$('dialog[open]')) $('#quit')?.click();
  };
  stopSessionKeys(); sessionKeys = onKey; document.addEventListener('keydown', onKey);
  if (!total) return finish();
  setFocus(true); next();
}

// --- kana ---
const KANA_ROWS = [['a', 'i', 'u', 'e', 'o'], ['ka', 'ki', 'ku', 'ke', 'ko'], ['sa', 'shi', 'su', 'se', 'so'], ['ta', 'chi', 'tsu', 'te', 'to'], ['na', 'ni', 'nu', 'ne', 'no'], ['ha', 'hi', 'fu', 'he', 'ho'], ['ma', 'mi', 'mu', 'me', 'mo'], ['ya', '', 'yu', '', 'yo'], ['ra', 'ri', 'ru', 're', 'ro'], ['wa', '', '', '', 'wo'], ['n', '', '', '', ''],
  ['ga', 'gi', 'gu', 'ge', 'go'], ['za', 'ji', 'zu', 'ze', 'zo'], ['da', 'dji', 'dzu', 'de', 'do'], ['ba', 'bi', 'bu', 'be', 'bo'], ['pa', 'pi', 'pu', 'pe', 'po']];
const HIRA = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもや　ゆ　よらりるれろわ　　　をん　　　　がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ';
const kataOf = (h) => String.fromCharCode(h.charCodeAt(0) + 0x60);
function kana(which = 'hira') {
  const chars = [...HIRA].map((h) => (h === '　' ? '' : which === 'kata' ? kataOf(h) : h));
  const romaji = KANA_ROWS.flat().map((r) => r.replace('dji', 'ji').replace('dzu', 'zu'));
  app.innerHTML = `<h1>Bảng ${which === 'kata' ? 'Katakana' : 'Hiragana'}</h1>
    <div class="tabs" style="${LC(5)}"><a href="#/kana/hira" class="${which !== 'kata' ? 'on' : ''}">Hiragana</a><a href="#/kana/kata" class="${which === 'kata' ? 'on' : ''}">Katakana</a></div>
    <p class="muted">Bấm vào chữ để nghe phát âm.</p>
    <div class="kana-table">${chars.map((c, i) => (c ? `<button data-say="${c}" aria-label="${c} ${romaji[i]}">${c}<small>${romaji[i]}</small></button>` : '<span class="empty"></span>')).join('')}</div>
    <h2>Kiểm tra nhanh</h2><div id="kq" class="card" style="max-width:520px"></div>`;
  const pool = chars.map((c, i) => [c, romaji[i]]).filter(([c]) => c);
  let score = 0, n = 0;
  const ask = () => {
    const [c, r] = pool[(Math.random() * pool.length) | 0]; const opts = shuffle([r, ...sample(pool.filter((p) => p[1] !== r).map((p) => p[1]), 3)]);
    $('#kq').innerHTML = `<div class="row between"><span class="kq-char" lang="ja">${c}</span><span class="muted">Đúng ${score}/${n}</span></div>${mcq('Chữ này đọc là gì?', opts, opts.indexOf(r), '')}<button class="btn ghost" id="kn">Câu tiếp theo</button>`;
    $('#kn').onclick = ask;
  };
  $('#kq').addEventListener('answered', (e) => { n++; if (e.detail) score++; $('#kq .muted').textContent = `Đúng ${score}/${n}`; $('#kn').focus(); });
  ask();
}

// --- vocab ---
async function vocab(lvs = '5') {
  const lv = +lvs; const words = await load(`vocab-n${lv}`);
  app.innerHTML = `<h1>Từ vựng N${lv} <span class="count">${words.length} từ</span></h1>${levelTabs('vocab', lv)}
    <div class="row" style="margin-bottom:.8rem"><input type="search" id="q" placeholder="Tìm theo chữ, cách đọc hoặc nghĩa…" aria-label="Tìm từ vựng">
    <button class="btn" id="add">Thêm 20 từ chưa học vào ôn tập</button></div>
    <p class="muted small">Nghĩa tiếng Việt biên soạn cho trang; nghĩa tiếng Anh từ danh sách JLPT mở. Bấm vào dòng để xem ví dụ.</p>
    <table><thead><tr><th>Từ</th><th>Nghĩa</th><th class="hide-sm">Trạng thái</th></tr></thead><tbody id="tb"></tbody></table><div id="moreRow" class="row" style="margin-top:.8rem"></div>`;
  let shownN = 100;
  const draw = () => {
    const q = $('#q').value.trim().toLowerCase();
    const list = q ? words.filter((w) => w.w.includes(q) || w.r.includes(q) || w.m.toLowerCase().includes(q) || (w.vi || '').toLowerCase().includes(q)) : words;
    $('#tb').innerHTML = list.slice(0, shownN).map((w) => { const c = S.srs[w.id];
      return `<tr class="click" data-id="${w.id}" tabindex="0"><td><span class="w-big">${ruby(w.w, w.r)}</span> ${spk(w.r)}</td><td>${w.vi ? `${esc(w.vi)}<div class="muted small">${esc(w.m)}</div>` : esc(w.m)}</td><td class="hide-sm">${c ? (isMature(c) ? '<span class="tag ok">Đã thuộc</span>' : '<span class="tag">Đang học</span>') : ''}</td></tr>`; }).join('');
    $('#moreRow').innerHTML = list.length > shownN ? `<button class="btn ghost" id="mr">Hiện thêm (${list.length - shownN} từ)</button>` : '';
    if ($('#mr')) $('#mr').onclick = () => { shownN += 200; draw(); };
  };
  $('#q').oninput = () => { shownN = 100; draw(); };
  const open = (id) => { const w = words.find((x) => x.id === id); modal(`<div class="w-big" style="font-size:2rem">${ruby(w.w, w.r)} ${spk(w.r)}</div>${cardBack({ ...w, type: 'v' }).replace(/^.*?<\/div>/, '')}
    ${[...w.w].filter((ch) => /[一-鿿]/.test(ch)).map((ch) => `<a href="#/kanji/find/${encodeURIComponent(ch)}" class="tag" style="font-size:1rem">${ch}</a>`).join(' ')}`); };
  $('#tb').onclick = (e) => { const tr = e.target.closest('tr'); if (tr && !e.target.closest('[data-say]')) open(tr.dataset.id); };
  $('#tb').onkeydown = (e) => { if (e.key === 'Enter' && e.target.dataset.id) open(e.target.dataset.id); };
  $('#add').onclick = () => { session(words.filter((w) => !S.srs[w.id]).slice(0, 20).map((w) => ({ type: 'v', ...w, isNew: true }))); };
  draw();
}
function modal(html) {
  let d = $('dialog'); if (!d) { d = document.createElement('dialog'); document.body.append(d); d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); }
  d.innerHTML = `<div class="inner"><button class="close" aria-label="Đóng" onclick="this.closest('dialog').close()">×</button>${html}</div>`;
  d.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => d.close()));
  d.showModal();
}

// --- kanji ---
async function kanji(lvs = '5', ch) {
  if (lvs === 'find') { // jump from a word to its kanji
    const c = decodeURIComponent(ch);
    for (const l of LEVELS) { const k = (await load(`kanji-n${l}`)).find((x) => x.c === c); if (k) { location.replace(`#/kanji/${l}/${encodeURIComponent(c)}`); return; } }
    app.innerHTML = `<p>Chữ ${esc(c)} không nằm trong danh sách kanji JLPT.</p>`; return;
  }
  const lv = +lvs; const list = await load(`kanji-n${lv}`);
  app.innerHTML = `<h1>Kanji N${lv} <span class="count">${list.length} chữ</span></h1>${levelTabs('kanji', lv)}
    <div class="row" style="margin-bottom:.8rem"><input type="search" id="q" placeholder="Tìm chữ, âm Hán‑Việt, nghĩa…" aria-label="Tìm kanji"><button class="btn" id="add">Thêm 10 chữ chưa học vào ôn tập</button></div>
    <div class="kgrid" id="kg"></div>`;
  const draw = () => {
    const q = $('#q').value.trim().toLowerCase();
    const f = q ? list.filter((k) => k.c === q || k.hv.includes(q) || (k.m.join(' ') + ' ' + (k.mv || '')).toLowerCase().includes(q) || k.on.includes(q) || k.kun.some((x) => x.replace(/[.\-]/g, '').includes(q))) : list;
    $('#kg').innerHTML = f.map((k) => `<button class="kcell ${isMature(S.srs[k.id]) ? 'known' : ''}" data-c="${esc(k.c)}" aria-label="${esc(k.c)} ${esc(k.hv)}"><b>${esc(k.c)}</b><span>${esc(k.hv.split(',')[0])}</span></button>`).join('');
  };
  $('#q').oninput = draw;
  $('#kg').onclick = (e) => { const b = e.target.closest('.kcell'); if (b) showKanji(list.find((k) => k.c === b.dataset.c)); };
  $('#add').onclick = () => session(list.filter((k) => !S.srs[k.id]).slice(0, 10).map((k) => ({ type: 'k', ...k, isNew: true })));
  draw();
  if (ch) { const k = list.find((x) => x.c === decodeURIComponent(ch)); if (k) showKanji(k); else location.replace(`#/kanji/find/${ch}`); }
}
async function showKanji(k) {
  if (!k) return;
  const all = (await Promise.all(LEVELS.map((l) => load(`vocab-n${l}`).then((v) => v.map((w) => ({ ...w, lv: l })))))).flat();
  const words = all.filter((w) => w.w.includes(k.c)).slice(0, 12);
  modal(`<div class="row" style="gap:1.2rem;align-items:flex-start"><div class="big-kanji">${esc(k.c)}</div><div>${kanjiInfo(k)}</div></div>
    <h3>Từ vựng chứa chữ này</h3>${words.length ? `<table>${words.map((w) => `<tr><td class="w-big" style="font-size:1.1rem">${ruby(w.w, w.r)} ${spk(w.r)}</td><td>${esc(w.vi || w.m)}</td><td><span class="tag">N${w.lv}</span></td></tr>`).join('')}</table>` : '<p class="muted">Không có từ JLPT nào.</p>'}
    <p class="muted" style="font-size:.8rem;margin-top:1rem">Thứ tự nét: xem tại <a href="https://kanjivg.tagaini.net/viewer.html?kanji=${encodeURIComponent(k.c)}" target="_blank" rel="noopener">KanjiVG</a> (CC BY-SA 3.0)</p>`);
}

// --- grammar ---
async function grammar(lvs = '5', gid) {
  const lv = +lvs; const list = await load(`grammar-n${lv}`);
  if (gid) {
    const i = list.findIndex((g) => g.id === gid); const g = list[i];
    if (!g) { location.replace(`#/grammar/${lv}`); return; }
    const id = 'g:' + g.id;
    app.innerHTML = `<p><a href="#/grammar/${lv}">← Ngữ pháp N${lv}</a></p><div class="card" style="${LC(lv)}"><div class="row" style="justify-content:space-between"><span class="tag line">N${lv}, mẫu ${i + 1}/${list.length}</span>${S.srs[id] ? '<span class="tag ok">Trong ôn tập</span>' : ''}</div>
      <h1 class="jp" lang="ja" style="margin-top:.6rem">${esc(g.pattern)}</h1>${grammarInfo(g)}
      <div class="row" style="margin-top:1.2rem;justify-content:space-between">${i > 0 ? `<a class="btn ghost" data-nav="prev" href="#/grammar/${lv}/${list[i - 1].id}">Mẫu trước <kbd>←</kbd></a>` : '<span></span>'}
      ${S.srs[id] ? '' : '<button class="btn" id="addg">Thêm vào ôn tập</button>'}
      ${i < list.length - 1 ? `<a class="btn" data-nav="next" href="#/grammar/${lv}/${list[i + 1].id}">Mẫu tiếp theo <kbd>→</kbd></a>` : '<span></span>'}</div></div>`;
    if ($('#addg')) $('#addg').onclick = () => { S.srs[id] = review({}, 2); bump('new'); bump('ng'); toast('Đã thêm vào ôn tập.'); grammar(lvs, gid); };
    return;
  }
  app.innerHTML = `<h1>Ngữ pháp N${lv} <span class="count">${list.length} mẫu</span></h1>${levelTabs('grammar', lv)}
    <div class="row" style="margin-bottom:.8rem"><input type="search" id="q" placeholder="Tìm mẫu ngữ pháp hoặc nghĩa tiếng Việt…" aria-label="Tìm ngữ pháp"></div>
    ${list.length ? '' : '<p class="card">Nội dung ngữ pháp cấp độ này đang được bổ sung.</p>'}<div class="grid" id="gl"></div>`;
  const draw = () => {
    const q = $('#q').value.trim().toLowerCase();
    $('#gl').innerHTML = list.filter((g) => !q || g.pattern.includes(q) || g.meaning.toLowerCase().includes(q))
      .map((g) => `<a class="card" href="#/grammar/${lv}/${g.id}"><div class="row between"><h3 class="jp" lang="ja">${esc(g.pattern)}</h3>${S.srs['g:' + g.id] ? '<span class="tag ok">Đang ôn</span>' : ''}</div><div class="muted">${esc(g.meaning)}</div></a>`).join('');
  };
  $('#q').oninput = draw; draw();
}

// --- reading ---
const RKIND = { info: ['情報検索', 'Tìm thông tin trong thông báo, bảng giá, lịch'], long: ['長文', 'Bài dài'] };
async function reading(lvs = '5', rid) {
  const lv = +lvs; const all = await load('readings'); const list = all.filter((r) => r.level === lv);
  if (rid) {
    const r = list.find((x) => x.id === rid); if (!r) { location.replace(`#/reading/${lv}`); return; }
    const on = r.f && S.furi !== false; const F = on ? r.f : null;
    app.innerHTML = `<p><a href="#/reading/${lv}">← Đọc hiểu N${lv}</a></p><h1><span class="jp" lang="ja">${F ? furi(F.title) : esc(r.title)}</span><span class="count">${esc(r.title_vi)}</span></h1>
      ${r.f ? `<label class="row" style="margin-bottom:.6rem;gap:.4rem"><input type="checkbox" id="furi" ${on ? 'checked' : ''}> Hiện furigana (cách đọc kanji)</label>` : ''}
      <div class="row" style="margin-bottom:.6rem">${spk(r.text)}<span class="muted">Nghe toàn bài</span></div>
      <div class="passage" lang="ja" style="line-height:${F ? 2.4 : 2}">${F ? furi(F.text) : esc(r.text)}</div>
      <h2>Câu hỏi</h2><div id="qs">${r.questions.map((q, i) => `<div class="card" style="margin-bottom:.8rem"><b>${i + 1}.</b> ${F ? mcq(furi(F.questions[i].q), F.questions[i].options.map(furi), q.answer, esc(q.explain), true) : mcq(q.q, q.options, q.answer, q.explain)}</div>`).join('')}</div>
      <details class="card"><summary>Xem bản dịch tiếng Việt</summary><p style="white-space:pre-wrap">${esc(r.translation)}</p></details>`;
    if ($('#furi')) $('#furi').onchange = (e) => { S.furi = e.target.checked; save(); applyFuri(); reading(lvs, rid); };
    let right = 0, n = 0;
    $('#qs').addEventListener('answered', (e) => { n++; if (e.detail) right++; if (n === r.questions.length) { S.reads[r.id] = `${right}/${n}`; save(); toast(`Bạn trả lời đúng ${right}/${n} câu.`); } });
    return;
  }
  app.innerHTML = `<h1>Đọc hiểu N${lv}</h1>${levelTabs('reading', lv)}
    ${list.length ? '' : '<p class="card">Bài đọc cấp độ này đang được bổ sung.</p>'}
    <div class="grid" style="${LC(lv)}">${list.map((r) => `<a class="card" href="#/reading/${lv}/${r.id}"><h3 class="jp" lang="ja">${esc(r.title)}</h3><div class="muted">${esc(r.title_vi)}</div><div class="row" style="margin-top:.4rem;gap:.3rem">${RKIND[r.kind] ? `<span class="tag line" lang="ja" title="${RKIND[r.kind][1]}">${RKIND[r.kind][0]}</span>` : ''}${S.reads[r.id] ? `<span class="tag ok">Đúng ${S.reads[r.id]}</span>` : `<span class="tag">${r.questions.length} câu hỏi</span>`}</div></a>`).join('')}</div>`;
}

// --- listening: exam-style dialogues (data/listening.json) + sentence practice from vocab examples ---
const LTYPE = { task: 'Hiểu yêu cầu', point: 'Hiểu điểm chính', gist: 'Hiểu khái quát', utter: 'Chọn câu nói', response: 'Phản hồi nhanh' };
const LTYPE_JA = { task: '課題理解', point: 'ポイント理解', gist: '概要理解', utter: '発話表現', response: '即時応答' };
const SPOKEN = (t) => ['gist', 'utter', 'response'].includes(t); // options are heard, not printed
const LHINT = {
  task: 'Nghe hội thoại rồi chọn việc người đó sẽ làm. Kế hoạch thường thay đổi giữa chừng, hãy nghe đến hết.',
  point: 'Nghe câu hỏi trước, rồi tìm đúng chi tiết được hỏi (lý do, cảm xúc…). Có lựa chọn được nhắc tới nhưng không phải đáp án.',
  gist: 'Nghe cả bài rồi mới nghe câu hỏi: người nói muốn nói điều gì nhất? Bốn lựa chọn chỉ đọc, không hiện chữ; lựa chọn sai thường là chi tiết có thật nhưng không phải ý chính.',
  utter: 'Đọc tình huống, nghe ba câu nói và chọn câu bạn sẽ nói trong tình huống đó. Các câu không hiện chữ.',
  response: 'Nghe một câu nói và ba câu đáp, chọn câu đáp tự nhiên nhất. Các câu đáp không hiện chữ.',
};
const SPK = { M: 'Nam', F: 'Nữ', N: '' };
const noVoiceNote = () => (jaVoices.length ? '' : '<p class="card note">Trình duyệt này chưa có giọng đọc tiếng Nhật nên chưa phát được bài nghe. Hãy cài giọng tiếng Nhật trong cài đặt hệ điều hành (macOS: Cài đặt hệ thống › Trợ năng › Nội dung được đọc; Windows: Cài đặt › Thời gian và ngôn ngữ › Giọng nói), rồi tải lại trang.</p>');
const rateCtl = () => `<label class="rate small">Tốc độ đọc <select id="rate">${[[0.8, 'Chậm'], [1, 'Thường'], [1.15, 'Nhanh']].map(([v, l]) => `<option value="${v}" ${rate() === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
const bindRate = () => { if ($('#rate')) $('#rate').onchange = (e) => { S.rate = +e.target.value; save(); }; };
function transcript(x) {
  return `<div class="script">${x.situation ? `<p class="muted" lang="ja">${jpText(x.situation, x.f_situation)}</p>` : ''}
    ${x.lines.map((l) => `<p><button class="say-line" data-s="${l.s}" data-jp="${esc(l.jp)}" aria-label="Nghe câu này" title="Nghe câu này">▶</button><span class="who">${SPK[l.s]}</span><span lang="ja">${jpText(l.jp, l.f)}</span></p>`).join('')}
    ${x.type === 'gist' ? `<p lang="ja"><b>${jpText(x.q, x.f_q)}</b></p>` : ''}
    ${SPOKEN(x.type) ? `<ol class="replies" lang="ja">${x.options.map((o, i) => `<li class="${i === x.answer ? 'right' : ''}">${jpText(o, x.fo?.[i])}</li>`).join('')}</ol>` : `<p lang="ja"><b>${jpText(x.q, x.f_q)}</b></p>`}</div>`;
}
// any transcript line: click ▶ to hear just that line in its speaker's voice
app.addEventListener('click', (e) => { const b = e.target.closest('.say-line'); if (b) playScript([{ s: b.dataset.s, jp: b.dataset.jp }]); });
// keys for listening pages: Space plays, R replays the last line, 1–4 answers, Enter goes on
function listenKeys() {
  const onKey = (e) => {
    if (e.target.matches?.('input,select,textarea') || e.metaKey || e.ctrlKey || e.altKey || $('dialog[open]')) return;
    if (e.key === ' ' && !e.target.closest?.('button, a')) { e.preventDefault(); $('#play')?.click(); }
    else if (e.key === 'r' || e.key === 'R') $('#replayLine')?.click();
    else if (/^[1-4]$/.test(e.key)) { const b = app.querySelectorAll('.mcq .opts button')[+e.key - 1]; if (b && !b.disabled) b.click(); }
    else if (e.key === 'Enter' && !e.target.closest?.('button, a')) $('#nextQ')?.click();
  };
  stopSessionKeys(); sessionKeys = onKey; document.addEventListener('keydown', onKey);
}
// #play toggles the whole script; #replayLine (if present) repeats the last line that was spoken
function playButton(parts) {
  const b = $('#play'), rb = $('#replayLine'); let last = -1;
  b.onclick = async () => {
    if (b.dataset.on) { stopAudio(); return; }
    b.dataset.on = '1'; b.textContent = '■ Dừng';
    await playScript(parts, (i) => { if (parts[i].s !== 'N') { last = i; if (rb) rb.disabled = false; } });
    delete b.dataset.on; b.innerHTML = '▶ Nghe lại <kbd>Space</kbd>';
  };
  if (rb) { rb.disabled = true; rb.onclick = () => { if (last >= 0) { delete b.dataset.on; b.innerHTML = '▶ Nghe lại <kbd>Space</kbd>'; playScript([parts[last]]); } }; }
}
async function listen(lvs = '5', id) {
  const lv = +lvs || 5; const all = (await load('listening')).filter((x) => x.level === lv);
  if (id === 'sent') return listenSentences(lv);
  if (id === 'dict') return dictation(lv);
  if (id === 'shadow') return shadowing(lv);
  if (id) {
    const i = all.findIndex((x) => x.id === id); const x = all[i];
    if (!x) { location.replace(`#/listen/${lv}`); return; }
    const opts = SPOKEN(x.type) ? x.options.map((_, j) => String(j + 1)) : x.options.map((o, j) => jpText(o, x.fo?.[j]));
    app.innerHTML = `<p><a href="#/listen/${lv}">← Nghe hiểu N${lv}</a></p><div class="card" style="${LC(lv)}">
      <div class="row between"><span class="tag line">N${lv}, <span lang="ja">${LTYPE_JA[x.type]}</span> (${LTYPE[x.type]})</span>${rateCtl()}</div>
      <h1 style="margin-top:.6rem">${esc(x.title_vi)}</h1><p class="muted">${LHINT[x.type]}</p>${noVoiceNote()}
      <div class="row"><button class="btn go big" id="play">▶ Nghe <kbd>Space</kbd></button><button class="btn ghost" id="replayLine" title="Nghe lại câu vừa phát">↺ Câu vừa nghe <kbd>R</kbd></button></div>
      ${x.type === 'utter' ? `<p class="situation" lang="ja">${jpText(x.situation, x.f_situation)}</p>` : ''}
      <div id="lq">${mcq('', opts, x.answer, x.explain, true, !SPOKEN(x.type))}</div>
      <div id="after" hidden><h2>Lời thoại</h2>${transcript(x)}<details class="card"><summary>Xem bản dịch tiếng Việt</summary><p style="white-space:pre-wrap">${esc(x.translation)}</p></details></div>
      <div class="row between" style="margin-top:1.2rem">${i > 0 ? `<a class="btn ghost" data-nav="prev" href="#/listen/${lv}/${all[i - 1].id}">Bài trước <kbd>←</kbd></a>` : '<span></span>'}
      ${i < all.length - 1 ? `<a class="btn" id="nextQ" data-nav="next" href="#/listen/${lv}/${all[i + 1].id}">Bài tiếp theo <kbd>→</kbd></a>` : `<a class="btn" id="nextQ" href="#/listen/${lv}">Về danh sách</a>`}</div></div>`;
    $('#lq .mcq').classList.toggle('nums', SPOKEN(x.type));
    bindRate(); playButton(scriptOf(x)); listenKeys();
    $('#lq').addEventListener('answered', (e) => {
      S.listen[x.id] = e.detail; lstat(lv, x.type, e.detail); $('#after').hidden = false;
      const pk = +$('#lq .mcq').dataset.picked; const show = (j) => (SPOKEN(x.type) ? `${j + 1}. ${x.options[j]}` : x.options[j]);
      if (!e.detail) addMistake({ src: 'listen', lv, kind: LTYPE_JA[x.type], q: x.q || x.lines[0]?.jp || x.situation, right: show(x.answer), picked: show(pk), href: `#/listen/${lv}/${x.id}` });
    });
    return;
  }
  app.innerHTML = `<h1>Nghe hiểu N${lv}</h1>${levelTabs('listen', lv)}${noVoiceNote()}
    <p>Bài nghe đọc bằng giọng tiếng Nhật của trình duyệt, nên nghe hơi máy so với đề thật. Nghe một lần không nhìn chữ trước, rồi mới xem lời thoại.</p>
    ${lstatStrip(lv)}
    <div class="grid drills" style="${LC(lv)}">
    <a class="card listen-sent" href="#/listen/${lv}/sent"><span class="kq-char" lang="ja" aria-hidden="true">聴</span><span><h3>Nghe câu</h3><span class="muted">Nghe câu ví dụ N${lv} rồi chọn nghĩa đúng. Không giới hạn số câu.</span></span></a>
    <a class="card listen-sent" href="#/listen/${lv}/dict"><span class="kq-char" lang="ja" aria-hidden="true">書</span><span><h3>Chép chính tả</h3><span class="muted">Nghe rồi gõ lại bằng kana hoặc romaji, xem từng chữ nghe sót.</span></span></a>
    <a class="card listen-sent" href="#/listen/${lv}/shadow"><span class="kq-char" lang="ja" aria-hidden="true">話</span><span><h3>Shadowing</h3><span class="muted">Nghe, nói theo và ghi âm giọng mình để so với giọng mẫu.</span></span></a></div>
    <h2>Hội thoại kiểu đề thi <span class="count muted">${all.length} bài</span></h2>
    ${all.length ? `<div class="grid">${all.map((x) => `<a class="card" href="#/listen/${lv}/${x.id}"><div class="row between"><span class="tag" lang="ja">${LTYPE_JA[x.type]}</span>${x.id in S.listen ? (S.listen[x.id] ? '<span class="tag ok">Đúng</span>' : '<span class="tag new">Sai</span>') : ''}</div><h3 style="margin-top:.5rem">${esc(x.title_vi)}</h3><div class="muted small">${LTYPE[x.type]}</div></a>`).join('')}</div>` : '<p class="card">Hội thoại cấp độ này đang được bổ sung. Trong lúc chờ, hãy luyện phần Nghe câu.</p>'}`;
}
// accuracy per listening kind; the weakest kind (with enough answers) is marked
const LKIND = () => ({ ...LTYPE, sent: 'Nghe câu', dict: 'Chép chính tả' });
function lstatStrip(lv) {
  const st = S.lstats?.[lv]; if (!st) return '';
  const rows = Object.entries(st).filter(([k, [, n]]) => n && LKIND()[k]);
  if (!rows.length) return '';
  const weak = rows.filter(([, [, n]]) => n >= 3).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1])[0]?.[0];
  return `<h2>Độ chính xác của bạn</h2>${stats(rows.map(([k, [r, n]]) => [`${LKIND()[k]}${k === weak ? ' <span class="tag new">yếu nhất</span>' : ''}`, `${Math.round((100 * r) / n)}%<small> / ${n} câu</small>`]))}`;
}
async function listenSentences(lv) {
  const pool = (await load(`vocab-n${lv}`)).flatMap((w) => (w.ex || []).filter((e) => e.vi).map((e) => ({ ...e, w })));
  let score = 0, n = 0;
  app.innerHTML = `<p><a href="#/listen/${lv}">← Nghe hiểu N${lv}</a></p><div class="card" style="${LC(lv)}">
    <div class="row between"><h1 style="margin:0">Nghe câu N${lv}</h1>${rateCtl()}</div>
    <p class="muted">Nghe câu rồi chọn nghĩa đúng. Phím tắt: Space nghe lại, 1–4 chọn, Enter sang câu tiếp.</p>${noVoiceNote()}<div id="ls"></div></div>`;
  bindRate(); listenKeys();
  let cur;
  const ask = () => {
    const it = (cur = pool[(Math.random() * pool.length) | 0]);
    // distractors: the same word's other sentences first, so the key word alone does not give it away
    const same = it.w.ex.filter((e) => e.vi && e.vi !== it.vi).map((e) => e.vi);
    const opts = shuffle([it.vi, ...[...new Set([...same, ...sample(pool, 8).map((p) => p.vi)])].filter((v) => v !== it.vi).slice(0, 3)]);
    $('#ls').innerHTML = `<div class="row"><button class="btn go big" id="play">▶ Nghe <kbd>Space</kbd></button><span class="muted" id="sc">Đúng ${score}/${n}</span></div>
      ${mcq('', opts, opts.indexOf(it.vi), '')}
      <div id="after" hidden><div class="ex"><div class="ex-jp" lang="ja">${jpText(it.jp, it.f)} ${spk(it.jp)}</div><div class="muted">Từ đang luyện: <span lang="ja">${ruby(it.w.w, it.w.r)}</span>, ${esc(it.w.vi || it.w.m)}${tatoeba(it.t)}</div></div>
      <button class="btn" id="nextQ">Câu tiếp theo <kbd>Enter</kbd></button></div>`;
    playButton([{ s: 'F', jp: it.jp }]); $('#nextQ').onclick = ask; $('#play').click();
  };
  $('#ls').addEventListener('answered', (e) => {
    n++; if (e.detail) score++; $('#sc').textContent = `Đúng ${score}/${n}`; $('#after').hidden = false; lstat(lv, 'sent', e.detail);
    if (!e.detail) { const box = $('#ls .mcq'); const o = [...box.querySelectorAll('.opts button')].map((b) => b.textContent.slice(3));
      addMistake({ src: 'listen', lv, kind: '文の聞き取り', q: cur.jp, right: o[+box.dataset.answer], picked: o[+box.dataset.picked], ref: cur.w.id }); }
  });
  ask();
}
// sentences whose spoken reading is fully known from the furigana (no bare kanji, digits or latin letters)
async function kanaPool(lv) {
  return (await load(`vocab-n${lv}`)).flatMap((w) => (w.ex || []).filter((e) => e.vi && !/[0-9０-９A-Za-zＡ-Ｚａ-ｚ]/.test(e.jp)).map((e) => ({ ...e, w, read: readingOf(e.f || e.jp) })))
    .filter((e) => e.read && e.read.length >= 4 && e.read.length <= 30);
}
const lineOf = (it) => `<div class="ex"><div class="ex-jp" lang="ja">${jpText(it.jp, it.f)} ${spk(it.jp)}</div><div>${esc(it.vi)}</div><div class="muted small">Từ: <span lang="ja">${ruby(it.w.w, it.w.r)}</span>, ${esc(it.w.vi || it.w.m)}${tatoeba(it.t)}</div></div>`;
// ディクテーション: hear a sentence, type it in kana or romaji, see which sounds were missed
async function dictation(lv) {
  const pool = await kanaPool(lv); let score = 0, n = 0;
  app.innerHTML = `<p><a href="#/listen/${lv}">← Nghe hiểu N${lv}</a></p><div class="card" style="${LC(lv)}">
    <div class="row between"><h1 style="margin:0">Chép chính tả N${lv}</h1>${rateCtl()}</div>
    <p class="muted">Nghe câu rồi gõ lại cách đọc bằng hiragana, hoặc gõ romaji (watashi) để trang tự đổi. Không cần dấu câu; は/へ/を gõ theo âm わ/え/お cũng được. Space nghe lại khi chưa gõ, Enter để chấm.</p>${noVoiceNote()}<div id="dc"></div></div>`;
  bindRate(); stopSessionKeys();
  if (!pool.length) { $('#dc').innerHTML = '<p>Chưa có câu phù hợp ở cấp độ này.</p>'; return; }
  const ask = () => {
    const it = pool[(Math.random() * pool.length) | 0]; let done = false;
    $('#dc').innerHTML = `<div class="row"><button class="btn go big" id="play">▶ Nghe <kbd>Space</kbd></button><span class="muted" id="sc">Đúng ${score}/${n}</span></div>
      <label class="dict-in"><span class="small muted">Câu bạn nghe được</span><input id="dIn" lang="ja" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="わたしは… hoặc watashiha…"></label>
      <div class="dict-prev small muted" id="dPrev" lang="ja" aria-live="polite"></div>
      <div class="row"><button class="btn" id="check">Chấm <kbd>Enter</kbd></button><button class="btn ghost" id="skip">Bỏ qua</button></div><div id="dRes"></div>`;
    playButton([{ s: 'F', jp: it.jp }]);
    const inp = $('#dIn');
    inp.oninput = () => { $('#dPrev').textContent = inp.value ? toHiragana(inp.value) : ''; };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); done ? ask() : check(); } else if (e.key === ' ' && !inp.value) { e.preventDefault(); $('#play').click(); } };
    const check = () => {
      if (done) return; done = true;
      const typed = normKana(toHiragana(inp.value)); const ok = sameKana(it.read, typed);
      const d = diff(it.read, typed); const hit = d.filter((x) => x.k === 'ok').length;
      n++; if (ok) score++; $('#sc').textContent = `Đúng ${score}/${n}`; lstat(lv, 'dict', ok);
      if (!ok) addMistake({ src: 'dict', lv, kind: 'ディクテーション', q: it.jp, right: it.read, picked: typed || '(trống)', ref: it.w.id });
      inp.readOnly = true;
      $('#dRes').innerHTML = `<p class="dict-score ${ok ? 'ok' : ''}">${ok ? 'Chính xác.' : `Nghe đúng ${hit}/${[...it.read].length} âm.`}</p>
        ${ok ? '' : `<p class="dict-diff" lang="ja" aria-label="So sánh">${d.map((x) => (x.k === 'ok' ? esc(x.t) : x.k === 'miss' ? `<mark title="Bạn nghe sót">${esc(x.t)}</mark>` : `<del title="Không có trong câu">${esc(x.t)}</del>`)).join('')}</p>
        <p class="small muted">Chữ <mark>tô vàng</mark> là âm bạn nghe sót, chữ <del>gạch</del> là âm thừa.</p>`}
        ${lineOf(it)}<button class="btn" id="nextQ">Câu tiếp theo <kbd>Enter</kbd></button>`;
      $('#nextQ').onclick = ask; $('#nextQ').focus();
    };
    $('#check').onclick = check; $('#skip').onclick = ask;
    $('#play').click(); inp.focus();
  };
  ask();
}
// シャドーイング: hear, speak along, record yourself (the audio never leaves the browser)
let mic = null; // the open microphone stream, closed on leaving the page
const closeMic = () => { mic?.getTracks().forEach((t) => t.stop()); mic = null; };
async function shadowing(lv) {
  const pool = (await kanaPool(lv)).concat((await load('listening')).filter((x) => x.level === lv).flatMap((x) => x.lines.filter((l) => l.jp.length >= 6).map((l) => ({ jp: l.jp, f: l.f, vi: x.title_vi, s: l.s }))));
  const canRec = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  app.innerHTML = `<p><a href="#/listen/${lv}">← Nghe hiểu N${lv}</a></p><div class="card" style="${LC(lv)}">
    <div class="row between"><h1 style="margin:0">Shadowing N${lv}</h1>${rateCtl()}</div>
    <p class="muted">1. Nghe mẫu vài lần. 2. Bấm ghi âm và nói theo, giữ nhịp và ngữ điệu. 3. Nghe mẫu rồi nghe giọng mình để so. Bản ghi chỉ nằm trong trình duyệt, không gửi đi đâu, và mất khi chuyển câu.</p>
    ${canRec ? '' : '<p class="card note">Trình duyệt này không hỗ trợ ghi âm. Bạn vẫn có thể nghe mẫu và nói theo.</p>'}${noVoiceNote()}<div id="sh"></div></div>`;
  bindRate(); listenKeys();
  let url = null, rec = null;
  const ask = () => {
    if (rec?.state === 'recording') rec.stop();
    if (url) URL.revokeObjectURL(url); url = null;
    const it = pool[(Math.random() * pool.length) | 0];
    $('#sh').innerHTML = `<div class="shadow-line" lang="ja">${jpText(it.jp, it.f)}</div><p class="muted">${esc(it.vi || '')}</p>
      <div class="row"><button class="btn go" id="play">▶ Nghe mẫu <kbd>Space</kbd></button>
      ${canRec ? '<button class="btn" id="rec" aria-pressed="false">● Ghi âm</button><button class="btn ghost" id="both" disabled>Mẫu rồi giọng tôi</button>' : ''}
      <button class="btn ghost" id="nextQ">Câu khác <kbd>Enter</kbd></button></div><audio id="mine" controls hidden></audio>`;
    playButton([{ s: it.s || 'F', jp: it.jp }]); $('#nextQ').onclick = ask;
    if (!canRec) return;
    const rb = $('#rec'), mine = $('#mine');
    rb.onclick = async () => {
      if (rec?.state === 'recording') { rec.stop(); return; }
      try { mic ||= await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch { toast('Không mở được micro. Hãy cho phép trình duyệt dùng micro rồi thử lại.'); return; }
      stopAudio(); const chunks = []; rec = new MediaRecorder(mic);
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        rb.textContent = '● Ghi lại'; rb.setAttribute('aria-pressed', 'false'); rb.classList.remove('recording');
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })); mine.src = url; mine.hidden = false; $('#both').disabled = false;
      };
      rec.start(); rb.textContent = '■ Dừng ghi'; rb.setAttribute('aria-pressed', 'true'); rb.classList.add('recording');
    };
    $('#both').onclick = async () => { if (await playScript([{ s: it.s || 'F', jp: it.jp, pause: 300 }])) mine.play(); };
  };
  ask();
}

// --- mock test: generated from this level's data ---
const SEC = ['文字・語彙', '文法', '読解', '聴解'];
async function testView(lvs = '3') {
  const lv = +lvs;
  const [v, g, rd, ls] = await Promise.all([load(`vocab-n${lv}`), load(`grammar-n${lv}`), load('readings'), load('listening')]);
  const past = S.tests.filter((t) => t.lv === lv).slice(-5).reverse();
  app.innerHTML = `<h1>Thi thử N${lv}</h1>${levelTabs('test', lv)}
    <div class="card note" style="${LC(lv)}"><p>Đề sinh ngẫu nhiên mỗi lần từ dữ liệu N${lv}, gồm 4 phần theo cấu trúc JLPT:</p>
    <ul><li><span lang="ja">文字・語彙</span>: đọc kanji, chọn chữ viết, điền từ vào câu, chọn nghĩa</li><li><span lang="ja">文法</span>: chọn mẫu ngữ pháp đúng</li><li><span lang="ja">読解</span>: một bài đọc</li>
      <li><span lang="ja">聴解</span>: hội thoại, phản hồi nhanh và nghe câu; mỗi câu nghe tối đa 2 lần${jaVoices.length ? '' : ' (máy này chưa có giọng tiếng Nhật nên đề sẽ bỏ phần nghe)'}</li></ul>
    <p>Thời gian 40 phút. Đạt khi đúng từ 60% và mỗi phần từ 33% trở lên. Đáp án chỉ hiện sau khi nộp bài; từ làm sai có thể đưa thẳng vào ôn tập.</p>
    <button class="btn go big" id="start">Bắt đầu làm bài</button></div>
    ${past.length ? `<h2>Kết quả gần đây</h2><table><tr><th>Ngày</th><th>Điểm</th><th class="hide-sm">Từng phần</th><th>Kết quả</th></tr>${past.map((t) => `<tr><td>${t.date}</td><td>${t.score}/${t.total}</td><td class="hide-sm small" lang="ja">${(t.per || []).map(([r, n], i) => (n ? `${SEC[i]} ${r}/${n}` : '')).filter(Boolean).join('、')}</td><td>${t.pass ? '<span class="tag ok">Đạt</span>' : '<span class="tag new">Chưa đạt</span>'}</td></tr>`).join('')}</table>` : ''}`;
  $('#start').onclick = () => runTest(lv, v, g, rd.filter((r) => r.level === lv), ls.filter((x) => x.level === lv));
}
// word class from the English gloss, so blank-filling choices are the same kind of word
const wordClass = (w) => (/^to /.test(w.m) ? 'v' : /い$/.test(w.w) && !/^to /.test(w.m) ? 'a' : 'n');
function buildTest(vAll, g, readings, talks) {
  const qs = [];
  const v = vAll.filter((w) => !/^[～〜]|[～〜]$/.test(w.w)); // affixes (～会, ～製) make poor choices
  const withKanji = v.filter((w) => /[一-鿿]/.test(w.w) && w.w !== w.r);
  const uniq = (arr, key) => [...new Map(arr.map((x) => [key(x), x])).values()];
  const distract = (pool, right, key, n = 3) => sample(uniq(pool.filter((x) => key(x) !== key(right)), key), n).map(key);
  const gloss1 = (w) => `${w.w}（${w.r}）: ${w.vi || w.m}`;
  const pickW = (pool, n, used) => sample(pool.filter((w) => !used.has(w.id)), n).map((w) => (used.add(w.id), w));
  const used = new Set();
  // 文字・語彙 — wid marks the word, so wrong answers can go to review
  for (const w of pickW(withKanji, 6, used)) { const o = shuffle([w.r, ...distract(withKanji, w, (x) => x.r)]); qs.push({ sec: 0, kind: '漢字読み', q: `「${w.w}」の読み方は？`, o, a: o.indexOf(w.r), ex: gloss1(w), wid: w }); }
  for (const w of pickW(withKanji, 4, used)) { const o = shuffle([w.w, ...distract(withKanji, w, (x) => x.w)]); qs.push({ sec: 0, kind: '表記', q: `「${w.r}」を漢字で書くと？`, o, a: o.indexOf(w.w), ex: gloss1(w), wid: w }); }
  // the word must stand on its own in the sentence, not inside a longer kanji compound (新生活 is not 生活)
  const KJ = '[\\u3400-\\u9fff々]';
  const standsAlone = (w, jp) => new RegExp(`(?<!${KJ})${w.w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${KJ})`, 'u').test(jp);
  const inCtx = v.filter((w) => w.w.length >= 2 && /[一-鿿]/.test(w.w) && (w.ex || []).some((e) => e.jp.length >= 10 && standsAlone(w, e.jp)));
  for (const w of pickW(inCtx, 5, used)) {
    const e = w.ex.find((x) => x.jp.length >= 10 && standsAlone(w, x.jp));
    const pool = v.filter((x) => wordClass(x) === wordClass(w) && !e.jp.includes(x.w));
    const o = shuffle([w.w, ...distract(pool, w, (x) => x.w)]);
    // short sentences fit several words; the sentence's meaning, shown small, keeps one answer right
    const q = e.jp.replace(w.w, '（　　）');
    qs.push({ sec: 0, kind: '文脈規定', q, qh: `${esc(q)}<div class="muted small" lang="vi">${esc(e.vi || e.en)}</div>`, o, a: o.indexOf(w.w), ex: gloss1(w), wid: w });
  }
  const mean = (x) => (x.vi || x.m).replace(/\s*\([^)]*\)/g, ''); // Hán-Việt in brackets would give the answer away
  for (const w of pickW(v, 5, used)) { const o = shuffle([mean(w), ...distract(v, w, mean)]); qs.push({ sec: 0, kind: '意味', q: `「${w.w}」(${w.r}) の意味は？`, o, a: o.indexOf(mean(w)), ex: gloss1(w), wid: w }); }
  // 文法 — qh/oh: display HTML with furigana (never in 文字・語彙: it would give the answer away)
  // test items come from drills[1] (never shown in review) so the score is not inflated by remembered answers
  for (const x of sample(g.filter((x) => x.quiz), 10)) { const z = x.drills?.[1] || x.quiz; const Q = quizHtml(z); qs.push({ sec: 1, kind: '文法形式', q: z.q, o: z.options, qh: Q.q, oh: Q.o, a: z.answer, ex: `${x.pattern}: ${x.meaning}` }); }
  for (const x of sample(g.filter((x) => x.order), 3)) { const o = x.order, st = starQ(o); qs.push({ sec: 1, kind: '文の組み立て', q: `${o.pre} ${o.parts.map((_, i) => (i === o.star ? '★' : '＿＿')).join(' ')} ${o.post}`, qh: st.q, o: st.opts, a: st.a, ex: `${st.full} ${o.vi || ''}` }); }
  // 読解
  const r = readings.length ? sample(readings, 1)[0] : null;
  const F = furiOn() && r?.f;
  if (r) r.questions.forEach((q, i) => qs.push({ sec: 2, kind: RKIND[r.kind]?.[0] || '内容理解', q: q.q, o: q.options, ...(F ? { qh: furi(F.questions[i].q), oh: F.questions[i].options.map(furi) } : {}), a: q.answer, ex: q.explain }));
  // 聴解 — only with a Japanese voice; the transcript (exh) shows after submitting
  if (jaVoices.length) {
    // one item per exam section that this level has, plus a second quick response
    const byType = (k, n = 1) => sample(talks.filter((t) => t.type === k), n);
    for (const t of [...byType('task'), ...byType('point'), ...byType('gist'), ...byType('utter'), ...byType('response', 2)])
      qs.push({ sec: 3, lk: t.type, mq: t.q || t.lines[0]?.jp || t.situation, kind: LTYPE_JA[t.type], q: t.type === 'response' ? 'もっともよい返事を選んでください。' : t.type === 'utter' ? t.situation : '', o: SPOKEN(t.type) ? t.options.map((_, j) => String(j + 1)) : t.options, oh: SPOKEN(t.type) ? undefined : t.options.map((o, j) => jpText(o, t.fo?.[j])), nums: SPOKEN(t.type), a: t.answer, audio: scriptOf(t), exh: `${transcript(t)}<p>${esc(t.explain)}</p>` });
    const sents = v.flatMap((w) => (w.ex || []).filter((e) => e.vi).map((e) => ({ ...e, w })));
    for (const s of sample(sents, 3)) {
      const o = shuffle([s.vi, ...distract(sents, s, (x) => x.vi)]);
      qs.push({ sec: 3, lk: 'sent', mq: s.jp, wid: s.w, kind: '文の聞き取り', q: '聞いた文の意味は？', o, a: o.indexOf(s.vi), audio: [{ s: 'F', jp: s.jp }], exh: `<p lang="ja">${jpText(s.jp, s.f)}</p>` });
    }
  }
  return { qs, r };
}
window.addEventListener('beforeunload', (e) => { if (leaveGuard) e.preventDefault(); });
function runTest(lv, v, g, readings, talks) {
  const { qs, r } = buildTest(v, g, readings, talks);
  const MAXPLAY = 2; let left = 40 * 60; const plays = {};
  const fmt = (s) => `${String((s / 60) | 0).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const playLabel = (i) => `▶ Nghe <span class="small">(còn ${MAXPLAY - (plays[i] || 0)} lượt)</span>`;
  app.innerHTML = `<div style="${LC(lv)}"><div class="test-bar"><h1>Thi thử N${lv}</h1><span class="muted small" id="answered">Đã làm 0/${qs.length}</span><span class="timer" id="timer" role="timer" aria-label="Thời gian còn lại">${fmt(left)}</span><button class="btn ghost" id="exitTest">Thoát</button></div>
    ${SEC.map((s, si) => { const part = qs.map((q, i) => ({ ...q, i })).filter((q) => q.sec === si); if (!part.length) return '';
      return `<h2>Phần ${si + 1}: <span lang="ja">${s}</span></h2>${si === 2 && r ? `<div class="passage" lang="ja" style="margin-bottom:1rem${furiOn() && r.f ? ';line-height:2.4' : ''}">${furiOn() && r.f ? furi(r.f.text) : esc(r.text)}</div>` : ''}${si === 3 ? '<p class="muted">Mỗi câu nghe tối đa 2 lần, lời thoại hiện sau khi nộp bài. Nên dùng tai nghe.</p>' : ''}
      ${part.map((q) => `<div class="card tq" data-i="${q.i}"><div class="row between"><b>${q.i + 1}.</b><span class="tag" lang="ja">${q.kind}</span></div>
        ${q.audio ? `<button class="btn ghost playq" data-play="${q.i}">${playLabel(q.i)}</button>` : ''}
        <div class="mcq${q.nums ? ' nums' : ''}" data-answer="${q.a}"><div class="jp" lang="ja" style="font-size:1.05rem">${q.qh ?? esc(q.q)}</div><div class="opts">${q.o.map((o, j) => `<button data-j="${j}" aria-pressed="false">${q.nums ? '' : `${String.fromCharCode(65 + j)}. `}${q.oh?.[j] ?? esc(o)}</button>`).join('')}</div><div class="explain muted" hidden>${q.exh ?? esc(q.ex || '')}</div></div></div>`).join('')}`; }).join('')}
    <button class="btn big" id="submit">Nộp bài</button></div>`;
  leaveGuard = 'Bài thi đang làm dở sẽ bị huỷ. Rời trang?'; setFocus(true);
  $('#exitTest').onclick = () => { if (!leaveGuard || confirm(leaveGuard)) { leaveGuard = null; render(); } };
  let graded = false;
  app.querySelectorAll('[data-play]').forEach((b) => (b.onclick = async () => {
    const i = +b.dataset.play;
    if (!graded && (plays[i] || 0) >= MAXPLAY) return;
    plays[i] = (plays[i] || 0) + 1;
    app.querySelectorAll('[data-play]').forEach((x) => (x.disabled = true)); b.textContent = 'Đang phát…';
    await playScript(qs[i].audio);
    app.querySelectorAll('[data-play]').forEach((x) => { const j = +x.dataset.play; x.disabled = !graded && (plays[j] || 0) >= MAXPLAY; x.innerHTML = graded ? '▶ Nghe lại' : playLabel(j); });
  }));
  // Exam mode: select answers without revealing; graded on submit.
  const picks = {};
  app.querySelectorAll('.tq .opts button').forEach((b) => b.addEventListener('click', (e) => {
    e.stopImmediatePropagation(); const card = b.closest('.tq');
    card.querySelectorAll('.opts button').forEach((x) => { x.classList.remove('picked'); x.setAttribute('aria-pressed', 'false'); });
    b.classList.add('picked'); b.setAttribute('aria-pressed', 'true'); card.classList.remove('unanswered');
    picks[card.dataset.i] = +b.dataset.j; $('#answered').textContent = `Đã làm ${Object.keys(picks).length}/${qs.length}`;
  }, true));
  const timer = setInterval(() => {
    left--; const t = $('#timer'); if (!t) return clearInterval(timer);
    t.textContent = fmt(Math.max(0, left));
    if (left === 300) { t.classList.add('low'); toast('Còn 5 phút.'); }
    if (left <= 0) { toast('Hết giờ. Bài đã được nộp tự động.'); submit(); }
  }, 1000);
  const submit = () => {
    clearInterval(timer); leaveGuard = null; setFocus(false); stopAudio(); graded = true;
    const per = SEC.map(() => ({ r: 0, n: 0 }));
    qs.forEach((q, i) => { per[q.sec].n++; if (picks[i] === q.a) per[q.sec].r++; });
    app.querySelectorAll('.tq').forEach((card) => { const q = qs[card.dataset.i]; card.classList.remove('unanswered');
      card.querySelectorAll('.opts button').forEach((b) => { b.disabled = true; b.classList.remove('picked'); if (+b.dataset.j === q.a) b.classList.add('right'); else if (+b.dataset.j === picks[card.dataset.i]) b.classList.add('wrong'); });
      card.querySelector('.explain').hidden = false; });
    app.querySelectorAll('[data-play]').forEach((x) => { x.disabled = false; x.innerHTML = '▶ Nghe lại'; });
    const score = per.reduce((a, p) => a + p.r, 0); const total = qs.length;
    const pass = score / total >= 0.6 && per.every((p) => !p.n || p.r / p.n >= 0.33);
    S.tests.push({ lv, date: today(), score, total, pass, per: per.map((p) => [p.r, p.n]) });
    qs.forEach((q, i) => {
      if (q.lk) lstat(lv, q.lk, picks[i] === q.a);
      if (picks[i] !== q.a) addMistake({ src: 'test', lv, kind: q.kind, q: q.mq || q.q, right: q.nums ? `${q.a + 1}` : q.o[q.a], picked: i in picks ? (q.nums ? `${picks[i] + 1}` : q.o[picks[i]]) : '(bỏ trống)', ref: q.wid?.id });
    });
    save();
    const wrong = [...new Map(qs.filter((q, i) => q.wid && picks[i] !== q.a).map((q) => [q.wid.id, q.wid])).values()];
    $('#submit').remove(); $('#answered').remove(); $('#timer').classList.remove('low');
    app.insertAdjacentHTML('afterbegin', `<div class="card note" style="${LC(lv)};margin-bottom:1rem"><h2 style="margin-top:0">${pass ? '<span lang="ja">合格</span> Đạt' : 'Chưa đạt'}: đúng ${score}/${total} câu</h2>
      ${stats(SEC.map((s, i) => [s, per[i].n ? `${per[i].r}<small> / ${per[i].n}${per[i].r / per[i].n < 0.33 ? ', dưới điểm liệt' : ''}</small>` : '<small>không có</small>']).filter((_, i) => per[i].n))}
      <p class="muted">Kéo xuống để xem đáp án, giải thích và lời thoại phần nghe.</p>
      <div class="row">${wrong.length ? `<button class="btn go" id="drill">Ôn lại ${wrong.length} từ làm sai</button>` : ''}<button class="btn ghost" id="again">Làm đề khác</button></div></div>`);
    $('#again').onclick = () => runTest(lv, v, g, readings, talks);
    if ($('#drill')) $('#drill').onclick = () => session(wrong.map((w) => ({ type: 'v', ...w, isNew: !S.srs[w.id] })));
    window.scrollTo(0, 0);
  };
  $('#submit').onclick = () => {
    const miss = qs.length - Object.keys(picks).length;
    if (miss) {
      const first = [...app.querySelectorAll('.tq')].filter((c) => !(c.dataset.i in picks));
      first.forEach((c) => c.classList.add('unanswered'));
      if (!confirm(`Còn ${miss} câu chưa làm (đã đánh dấu viền vàng). Vẫn nộp bài?`)) { first[0].scrollIntoView({ block: 'center' }); first[0].querySelector('.opts button').focus({ preventScroll: true }); return; }
    }
    submit();
  };
}

// --- 誤 mistake log: wrong answers from mock tests, listening and dictation ---
const MSRC = { test: 'Thi thử', listen: 'Nghe hiểu', dict: 'Chép chính tả' };
async function mistakes(src = 'all') {
  const all = S.mistakes || []; const list = all.filter((m) => src === 'all' || m.src === src);
  const ids = [...new Set(list.map((m) => m.ref).filter(Boolean))];
  app.innerHTML = `<h1>Sổ lỗi sai</h1>
    <p>Mọi câu bạn làm sai trong thi thử, nghe hiểu và chép chính tả được ghi lại đây (giữ 200 lỗi gần nhất). Xem lại lỗi cũ là cách nhanh nhất để không sai lần hai.</p>
    <div class="tabs">${[['all', 'Tất cả'], ...Object.entries(MSRC)].map(([k, l]) => `<a href="#/mistakes/${k}" class="${k === src ? 'on' : ''}" ${k === src ? 'aria-current="page"' : ''}>${l} <span class="count">${k === 'all' ? all.length : all.filter((m) => m.src === k).length}</span></a>`).join('')}</div>
    ${list.length ? `<div class="row" style="margin:1rem 0">${ids.length ? `<button class="btn go" id="mDrill">Ôn ${ids.length} từ liên quan</button>` : ''}<button class="btn ghost" id="mClear">Xoá ${src === 'all' ? 'hết' : 'mục này'}</button></div>
    <ul class="mistakes">${list.map((m) => `<li class="card" style="${LC(m.lv)}"><div class="row between"><span><span class="tag line">N${m.lv}</span> <span class="tag" lang="ja">${esc(m.kind)}</span> <span class="muted small">${MSRC[m.src]}, ${new Date(m.t).toLocaleDateString('vi')}</span></span>
      <button class="btn ghost small" data-del="${m.t}" aria-label="Xoá lỗi này">×</button></div>
      <p class="jp" lang="ja">${esc(m.q)}</p><p class="small">Đáp án: <b lang="ja">${esc(m.right)}</b><br>Bạn chọn: <span class="wrong-txt" lang="ja">${esc(m.picked)}</span></p>
      ${m.href ? `<a href="${esc(m.href)}">Làm lại bài này</a>` : ''}</li>`).join('')}</ul>`
    : `<p class="card">${all.length ? 'Không có lỗi nào trong mục này.' : 'Chưa có lỗi nào. Hãy làm một <a href="#/test/3">đề thi thử</a> hoặc luyện <a href="#/listen/5">nghe hiểu</a>; câu sai sẽ hiện ở đây.'}</p>`}`;
  app.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { S.mistakes = all.filter((m) => m.t !== +b.dataset.del); save(); mistakes(src); }));
  if ($('#mClear')) $('#mClear').onclick = () => { if (confirm(`Xoá ${list.length} lỗi khỏi sổ? Không hoàn tác được.`)) { S.mistakes = src === 'all' ? [] : all.filter((m) => m.src !== src); save(); mistakes(src); } };
  if ($('#mDrill')) $('#mDrill').onclick = async () => { const items = (await Promise.all(ids.map(itemById))).filter((x) => x.id); session(items.map((x) => ({ ...x, isNew: !S.srs[cardId(x.type, x)] }))); };
}

async function about() {
  const meta = await load('meta');
  app.innerHTML = `<h1>Nguồn dữ liệu & giấy phép</h1>
    <p>Toàn bộ dữ liệu là dữ liệu mở được phép sử dụng lại, hoặc nội dung tự biên soạn cho trang này.</p>
    <table><tr><th>Dữ liệu</th><th>Nguồn</th><th>Giấy phép</th></tr>
    <tr><td>Danh sách từ vựng JLPT N5–N1 (${Object.values(meta.vocab).reduce((a, b) => a + b) - (meta.vocabExtra || 0)} từ)</td><td>Jonathan Waller, <a href="http://www.tanos.co.uk/jlpt/" target="_blank" rel="noopener">tanos.co.uk</a>, qua <a href="https://github.com/elzup/jlpt-word-list" target="_blank" rel="noopener">elzup/jlpt-word-list</a> (MIT)</td><td>CC BY (theo các bản phân phối lại)</td></tr>
    <tr><td>Kanji: nghĩa, âm On/Kun, số nét (${Object.values(meta.kanji).reduce((a, b) => a + b)} chữ)</td><td><a href="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project" target="_blank" rel="noopener">KANJIDIC2</a> — Electronic Dictionary Research and Development Group, qua <a href="https://github.com/davidluzgouveia/kanji-data" target="_blank" rel="noopener">davidluzgouveia/kanji-data</a> (MIT); cấp JLPT theo J. Waller</td><td>CC BY-SA 4.0</td></tr>
    <tr><td>Âm Hán‑Việt</td><td>Bảng biên soạn cho trang, đối chiếu với <a href="https://www.unicode.org/charts/unihan.html" target="_blank" rel="noopener">Unicode Unihan</a> (kVietnamese)</td><td>Unihan: Unicode License v3</td></tr>
    <tr><td>Câu ví dụ cho từ vựng</td><td><a href="https://tatoeba.org" target="_blank" rel="noopener">Tatoeba</a>, qua manythings.org; mỗi câu có liên kết số câu gốc</td><td>CC BY 2.0 FR</td></tr>
    <tr><td>Bản dịch tiếng Việt của câu ví dụ</td><td>Dịch từ câu Tatoeba cho Nihongo Michi (AI dịch, chưa hiệu đính)</td><td>CC BY 2.0 FR</td></tr>
    <tr><td>Từ vựng đời sống bổ sung ngoài danh sách JLPT (${meta.vocabExtra || 0} từ, cách đọc và nghĩa)</td><td>Biên soạn riêng cho Nihongo Michi (AI soạn, chưa hiệu đính)</td><td>CC BY-SA 4.0</td></tr>
    <tr><td>Nghĩa tiếng Việt của từ vựng và kanji</td><td>Biên soạn riêng cho Nihongo Michi (AI soạn, chưa hiệu đính)</td><td>CC BY-SA 4.0</td></tr>
    <tr><td>Ngữ pháp (${Object.values(meta.grammar).reduce((a, b) => a + b)} mẫu), bài đọc (${meta.readings}), câu hỏi luyện tập</td><td>Biên soạn riêng cho Nihongo Michi (giải thích tiếng Việt; AI soạn, chưa hiệu đính)</td><td>CC BY-SA 4.0</td></tr>
    <tr><td>Furigana của câu ví dụ và câu ngữ pháp</td><td>Sinh tự động bằng <a href="https://github.com/takuyaa/kuromoji.js" target="_blank" rel="noopener">kuromoji</a> với từ điển IPADIC; chưa hiệu đính, có thể sai ở từ nhiều cách đọc</td><td>kuromoji: Apache-2.0; IPADIC: giấy phép NAIST</td></tr>
    <tr><td>Phát âm</td><td>Giọng đọc tiếng Nhật có sẵn của trình duyệt (Web Speech API)</td><td>—</td></tr></table>
    <p class="muted" style="margin-top:1rem">Phần dữ liệu dẫn xuất từ KANJIDIC2 được phân phối lại theo CC BY-SA 4.0. Đề thi thử được sinh tự động, không sao chép đề JLPT thật. JLPT là nhãn hiệu của Japan Foundation & JEES; trang này không liên kết với tổ chức đó. Dữ liệu cập nhật: ${meta.built}.</p>`;
}

if (!S.start && !location.hash) location.hash = '#/';
render();
