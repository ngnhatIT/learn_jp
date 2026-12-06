// Build site/data/*.json from data-src/. Run: node scripts/build-data.mjs
// Sources & licences: see NOTICE.md
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'data-src');
const OUT = path.join(ROOT, 'site', 'data');
const ALLOW_MISSING = process.env.ALLOW_MISSING === '1'; // dev only: skip grammar/reading if not written yet
fs.mkdirSync(OUT, { recursive: true });

const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (name, data) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(data));

// --- CSV parser (quoted fields, commas inside quotes) ---
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); f = ''; if (row.some((x) => x !== '')) rows.push(row); row = [];
    } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
assert.deepEqual(parseCSV('a,"b, c",d\n"x""y",2,3\n'), [['a', 'b, c', 'd'], ['x"y', '2', '3']]);

// --- Vietnamese spelling: one convention site-wide ---
// Old-style tone placement in open oa/oe/uy syllables (hoá→hóa, thuỷ→thủy); qu- keeps its tone (quý).
const TONE = { 'oà': 'òa', 'oá': 'óa', 'oả': 'ỏa', 'oã': 'õa', 'oạ': 'ọa', 'oè': 'òe', 'oé': 'óe', 'oẻ': 'ỏe', 'oẽ': 'õe', 'oẹ': 'ọe', 'uỳ': 'ùy', 'uý': 'úy', 'uỷ': 'ủy', 'uỹ': 'ũy', 'uỵ': 'ụy' };
const normVi = (t) => t.replace(/(?<!q)(o[àáảãạèéẻẽẹ]|u[ỳýỷỹỵ])(?![a-zà-ỹđ])/gu, (m) => TONE[m]);
// Hán-Việt syllables l/k/m/t/h + i are written with y (lí→lý, kì→kỳ, hi→hy).
const IY = { i: 'y', 'ì': 'ỳ', 'í': 'ý', 'ỉ': 'ỷ', 'ĩ': 'ỹ', 'ị': 'ỵ' };
const normHv = (t) => normVi(t).split(/(\s+|,)/).map((w) => (/^[lkmth][iìíỉĩị]$/u.test(w) ? w[0] + IY[w[1]] : w)).join('');
const VI_KEYS = new Set(['vi', 'mv', 'meaning', 'explain', 'translation', 'title_vi']);
const deepNorm = (o) => { for (const [k, v] of Object.entries(o)) { if (typeof v === 'string' && VI_KEYS.has(k)) o[k] = normVi(v); else if (v && typeof v === 'object') deepNorm(v); } return o; };
assert.equal(normVi('hoá học, thuỷ, quý, hoàn, khoẻ'), 'hóa học, thủy, quý, hoàn, khỏe');
assert.equal(normHv('lí, kì, hi, mĩ, tâm'), 'lý, kỳ, hy, mỹ, tâm');

// --- Tatoeba example sentences (jpn<TAB>... from manythings: eng \t jpn \t attribution) ---
const sentences = fs.readFileSync(path.join(SRC, 'raw', 'jpn.txt'), 'utf8').split('\n')
  .map((l) => l.split('\t'))
  .filter((p) => p.length >= 3 && p[1].length >= 4 && p[1].length <= 28)
  .map((p) => ({ en: p[0], jp: p[1], id: (p[2].match(/#(\d+)[^#]*$/) || [])[1] }))
  .sort((a, b) => a.jp.length - b.jp.length);
const byChar = new Map(); // first char of word -> sentences containing it (keeps length order)
sentences.forEach((s, i) => { for (const ch of new Set(s.jp)) { if (!byChar.has(ch)) byChar.set(ch, []); byChar.get(ch).push(i); } });
// Inflected forms: dictionary-form stem + the kana that can follow it (近づく→近づき/近づか/近づい…).
const NEXT = { う: 'いわえおっ', く: 'きかけこい', ぐ: 'ぎがげごい', す: 'しさせそ', つ: 'ちたてとっ', ぬ: 'になねのん', ぶ: 'びばべぼん', む: 'みまめもん', る: 'りられろっまたてなよさ', い: 'くかけさ' };
function inflected(word) {
  const stem = word.slice(0, -1); const next = NEXT[word.at(-1)];
  // One-character stems hit other words (曲る→曲って "the song", 落す→急落した), and kana-only stems hit everything.
  if (!next || stem.length < 2 || !(/[一-鿿]/.test(stem) || stem.length >= 3)) return [];
  return [...next].map((c) => stem + c);
}
// Up to n short sentences: exact matches first, then inflected ones. Two or three contexts per word, shortest first.
function findExamples(word, n = 3) {
  if (word.length < 2 && !/[一-鿿]/.test(word)) return []; // single kana matches everything
  const out = []; const used = new Set();
  for (const forms of [[word], inflected(word)]) {
    if (!forms.length) continue;
    for (const i of byChar.get(word[0]) || []) {
      if (out.length >= n) return out;
      const s = sentences[i];
      // 〜さい is なさい/ください (見なす→見なさい), not the verb
      if (!used.has(s.jp) && forms.some((f) => s.jp.includes(f) && (f === word || !(f.endsWith('さ') && s.jp.includes(f + 'い'))))) { used.add(s.jp); out.push(s); }
    }
  }
  return out;
}
assert.deepEqual(inflected('近づく'), ['近づき', '近づか', '近づけ', '近づこ', '近づい']);
assert.deepEqual(inflected('書く'), []);
assert.deepEqual(inflected('ある'), []);

// --- Vocabulary (Waller JLPT lists via elzup/jlpt-word-list); a word is kept at its easiest level ---
// Vietnamese glosses (written for this project), keyed by word id: data-src/vi/vocab-n<lv>*.json
const VI_DIR = path.join(SRC, 'vi');
const viFor = (lv) => Object.assign({}, ...(fs.existsSync(VI_DIR) ? fs.readdirSync(VI_DIR) : [])
  .filter((f) => f.startsWith(`vocab-n${lv}`) && f.endsWith('.json')).map((f) => readJSON(path.join(VI_DIR, f))));
// Extra everyday words (not on the JLPT lists). Fixed ids like v4-e01 so CSV changes never shift them.
const extra = readJSON(path.join(SRC, 'vocab-extra.json'));
const csvKeys = new Set();
// Short kana-only words also match inside longer words (すり→ぐっすり), so they keep a single example as before.
// Vietnamese translations of the example sentences (written for this project), keyed by Tatoeba id: data-src/vi/ex-*.json
const exVi = Object.assign({}, ...(fs.existsSync(VI_DIR) ? fs.readdirSync(VI_DIR) : []).filter((f) => f.startsWith('ex-') && f.endsWith('.json')).map((f) => readJSON(path.join(VI_DIR, f))));
// Furigana for example and quiz sentences, generated by scripts/furigana.mjs (optional: missing file = no furigana)
const FG_PATH = path.join(SRC, 'furigana', 'sentences.json');
const KANJI_RE = /[\u3400-\u9fff々]/u;
const FG = fs.existsSync(FG_PATH) ? readJSON(FG_PATH) : {};
const stripFuri = (t) => t.replace(/\{[^}]*\}/g, '');
const fg = (t) => { const f = FG[t]; if (!f) return undefined; assert.equal(stripFuri(f), t, `furigana mismatch: ${t}`); return f; };
let fgN = 0;
const withF = (o, t) => { const f = fg(t); if (f) { o.f = f; fgN++; } return o; };
let exTotal = 0, exViN = 0;
const exOf = (w) => {
  const ex = findExamples(w, /^[\u3040-\u30ff]{1,3}$/.test(w) ? 1 : 3);
  exTotal += ex.length; exViN += ex.filter((s) => exVi[s.id]).length;
  return ex.length ? { ex: ex.map((s) => withF({ jp: s.jp, en: s.en, t: s.id, ...(exVi[s.id] ? { vi: normVi(exVi[s.id]) } : {}) }, s.jp)) } : {};
};
const seen = new Set(); const vocabCounts = {}; const viCounts = {};
for (const lv of [5, 4, 3, 2, 1]) {
  const rows = parseCSV(fs.readFileSync(path.join(SRC, 'raw', `n${lv}.csv`), 'utf8')).slice(1);
  const words = [];
  for (let [w, r, m] of rows) {
    if (!r && /^[\u3040-\u30ff]+$/.test(w)) r = w; // kana-only rows sometimes omit the reading
    const key = w + '|' + r;
    if (!w || seen.has(key)) continue;
    seen.add(key); csvKeys.add(w);
    assert.ok(r && m, `empty reading/meaning: ${w}`);
    words.push({ id: `v${lv}-${words.length}`, w, r, m, ...exOf(w) });
  }
  const vi = viFor(lv);
  for (const w of words) {
    const g = vi[w.id]; if (!g) continue;
    if (typeof g === 'object') assert.equal(g.w, w.w, `Vietnamese gloss misaligned at ${w.id}`); // files may carry the word as a check
    w.vi = normVi(typeof g === 'object' ? g.vi : g);
  }
  for (const x of extra.filter((x) => x.id.startsWith(`v${lv}-e`))) {
    assert.ok(x.w && x.r && x.m && x.vi, `incomplete extra word ${x.id}`);
    words.push({ id: x.id, w: x.w, r: x.r, m: x.m, ...exOf(x.w), vi: normVi(x.vi) });
  }
  viCounts[lv] = words.filter((w) => w.vi).length;
  assert.ok(Object.keys(vi).every((id) => words.some((w) => w.id === id)), `N${lv}: Vietnamese gloss for unknown id`);
  assert.ok(words.length > 300, `too few N${lv} words`);
  vocabCounts[lv] = words.length;
  write(`vocab-n${lv}.json`, words);
}

assert.equal(new Set(extra.map((x) => x.id)).size, extra.length, 'duplicate extra word id');
assert.ok(extra.every((x) => /^v[1-5]-e\d+$/.test(x.id)), 'extra word ids must look like v4-e01');
const fold = (t) => t.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)); // ゴミ = ごみ
const csvFolded = new Set([...csvKeys].map(fold));
for (const x of extra) assert.ok(!csvFolded.has(fold(x.w)), `extra word already on a JLPT list: ${x.w}`);

// --- Kanji (KANJIDIC2 via davidluzgouveia/kanji-data, JLPT levels by Waller) + Hán-Việt ---
const kanji = readJSON(path.join(SRC, 'raw', 'kanji.json'));
const hvUnihan = readJSON(path.join(SRC, 'raw', 'hanviet_unihan.json'));
const hvExtraPath = path.join(SRC, 'hanviet_extra.json');
const hvExtra = fs.existsSync(hvExtraPath) ? readJSON(hvExtraPath) : (assert.ok(ALLOW_MISSING, 'missing hanviet_extra.json'), {});
// Unihan kVietnamese mixes in Nôm readings (年→nên), so a reviewed full table takes priority.
const hvAllPath = path.join(SRC, 'hanviet.json');
const hvAll = fs.existsSync(hvAllPath) ? readJSON(hvAllPath) : (assert.ok(ALLOW_MISSING, 'missing hanviet.json'), {});
const kanjiVi = Object.assign({}, ...(fs.existsSync(VI_DIR) ? fs.readdirSync(VI_DIR) : []).filter((f) => f.startsWith('kanji') && f.endsWith('.json')).map((f) => readJSON(path.join(VI_DIR, f))));
const kanjiCounts = {}; const kanjiViCounts = {};
for (const lv of [5, 4, 3, 2, 1]) {
  const list = Object.entries(kanji).filter(([, k]) => k.jlpt_new === lv)
    .sort((a, b) => (a[1].freq || 9999) - (b[1].freq || 9999))
    .map(([c, k], i) => {
      assert.ok(!Object.keys(k).some((x) => x.startsWith('wk_')), 'WaniKani field leaked');
      return { id: `k${lv}-${i}`, c, s: k.strokes, m: k.meanings.filter((x) => !/radical/i.test(x)), on: k.readings_on, kun: k.readings_kun, hv: hvAll[c] ?? (hvUnihan[c] || hvExtra[c] || '') };
    });
  assert.ok(list.length > 50, `too few N${lv} kanji`);
  for (const k of list) { if (kanjiVi[k.id]) k.mv = normVi(kanjiVi[k.id]); k.hv = normHv(k.hv); }
  kanjiViCounts[lv] = list.filter((k) => k.mv).length;
  kanjiCounts[lv] = list.length;
  write(`kanji-n${lv}.json`, list);
}

// --- Grammar (original content, data-src/grammar/n*.json) ---
const grammarCounts = {};
for (const lv of [5, 4, 3, 2, 1]) {
  const p = path.join(SRC, 'grammar', `n${lv}.json`);
  if (!fs.existsSync(p)) { assert.ok(ALLOW_MISSING, `missing ${p}`); grammarCounts[lv] = 0; write(`grammar-n${lv}.json`, []); continue; }
  const g = readJSON(p);
  const ids = new Set();
  for (const x of g) {
    assert.ok(x.pattern && x.meaning && x.examples?.length, `bad grammar ${x.id}`);
    assert.ok(!ids.has(x.id), `dup grammar id ${x.id}`); ids.add(x.id);
    if (x.quiz) assert.ok(x.quiz.options?.length >= 2 && x.quiz.answer >= 0 && x.quiz.answer < x.quiz.options.length, `bad quiz ${x.id}`);
  }
  deepNorm(g);
  // extra questions per pattern (data-src/grammar/drills-n*.json): 2 fill-in drills + one ★ ordering question
  const dp = path.join(SRC, 'grammar', `drills-n${lv}.json`);
  const D = fs.existsSync(dp) ? deepNorm(readJSON(dp)) : {};
  for (const [id, d] of Object.entries(D)) {
    assert.ok(ids.has(id), `drills for unknown grammar ${id}`);
    for (const q of d.drills || []) assert.ok(q.q.split('（　）').length === 2 && q.options.length === 4 && new Set(q.options).size === 4 && q.answer >= 0 && q.answer < 4, `bad drill ${id}`);
    if (d.order) assert.ok(d.order.parts?.length === 4 && new Set(d.order.parts).size === 4 && d.order.parts.every(Boolean) && d.order.star >= 0 && d.order.star < 4, `bad order ${id}`);
  }
  const quizF = (z) => { if ([z.q, ...z.options].some((t) => FG[t])) z.f = { q: fg(z.q) || z.q, options: z.options.map((o) => fg(o) || o) }; return z; };
  for (const x of g) {
    x.examples.forEach((e) => withF(e, e.jp));
    if (x.quiz) quizF(x.quiz);
    if (D[x.id]?.drills) x.drills = D[x.id].drills.map(quizF);
    if (D[x.id]?.order) x.order = D[x.id].order;
  }
  grammarCounts[lv] = g.length;
  write(`grammar-n${lv}.json`, g);
}

// --- Reading passages (original content) ---
const rp = path.join(SRC, 'reading', 'readings.json');
let readings = [];
if (fs.existsSync(rp)) {
  readings = deepNorm(readJSON(rp));
  // more passages by exam kind: info = 情報検索 (notices, timetables), long = 長文
  const mp = path.join(SRC, 'reading', 'readings-more.json');
  if (fs.existsSync(mp)) {
    const more = deepNorm(readJSON(mp)); const ids = new Set(readings.map((r) => r.id));
    for (const r of more) { assert.ok(!ids.has(r.id), `duplicate reading id ${r.id}`); assert.ok(['info', 'long', 'short'].includes(r.kind), `bad kind ${r.id}`); ids.add(r.id); }
    readings.push(...more);
  }
  for (const r of readings) { assert.ok(r.text && r.title && r.questions?.length, `incomplete reading ${r.id}`); for (const q of r.questions) assert.ok(new Set(q.options).size === q.options.length, `duplicate option ${r.id}`); }
  for (const r of readings) for (const q of r.questions) assert.ok(q.answer >= 0 && q.answer < q.options.length, `bad reading q ${r.id}`);
  // Furigana markup 漢字{かんじ}; stripping it must give back the original text exactly.
  const furi = Object.assign({}, ...fs.readdirSync(path.join(SRC, 'reading')).filter((f) => f.startsWith('furigana')).map((f) => readJSON(path.join(SRC, 'reading', f))));
  const strip = (t) => t.replace(/\{[^}]*\}/g, '');
  for (const r of readings) {
    // passages without a hand-checked furigana file get kuromoji furigana line by line (scripts/furigana.mjs)
    const auto = (t) => t.split('\n').map((l) => FG[l] || l).join('\n');
    const f = furi[r.id] || (FG[r.text.split('\n').find((l) => KANJI_RE.test(l))] ? { title: auto(r.title), text: auto(r.text), questions: r.questions.map((q) => ({ q: auto(q.q), options: q.options.map(auto) })) } : null);
    if (!f) continue;
    assert.equal(strip(f.title), r.title, `furigana title ${r.id}`);
    assert.equal(strip(f.text), r.text, `furigana text ${r.id}`);
    f.questions.forEach((q, i) => { assert.equal(strip(q.q), r.questions[i].q, `furigana q ${r.id}`); q.options.forEach((o, j) => assert.equal(strip(o), r.questions[i].options[j], `furigana option ${r.id}`)); });
    assert.ok(!/[^\u3400-\u9fff々]\{/u.test(f.text), `furigana not after kanji ${r.id}`);
    r.f = f;
  }
} else assert.ok(ALLOW_MISSING, 'missing readings.json');
write('readings.json', readings);

// --- Listening scripts (original content, data-src/listening/n*.json), played with the browser's Japanese voices ---
const listening = [];
for (const lv of [5, 4, 3, 2, 1]) {
  const p = path.join(SRC, 'listening', `n${lv}.json`);
  if (!fs.existsSync(p)) continue; // optional: the listening page shows sentence practice only
  for (const x of deepNorm(readJSON(p))) {
    // task/point: printed options; gist (概要理解): 4 spoken options; response (即時応答) and utter (発話表現): 3 spoken
    assert.ok(['task', 'point', 'gist', 'response', 'utter'].includes(x.type), `bad listening type ${x.id}`);
    assert.equal(x.level, lv, `listening level ${x.id}`);
    assert.ok(Array.isArray(x.lines) && (x.type === 'utter' ? !x.lines.length && x.situation : x.lines.length) && x.lines.every((l) => ['M', 'F', 'N'].includes(l.s) && l.jp), `bad lines ${x.id}`);
    assert.ok(x.answer >= 0 && x.answer < x.options.length && new Set(x.options).size === x.options.length, `bad options ${x.id}`);
    if (x.type === 'response') assert.ok(x.lines.length === 1 && x.options.length === 3, `bad response item ${x.id}`);
    else if (x.type === 'utter') assert.ok(x.options.length === 3, `bad utter item ${x.id}`);
    else assert.ok(x.q && x.options.length === 4 && (x.type !== 'gist' || x.lines.length >= 4), `bad question ${x.id}`);
    assert.ok(!listening.some((y) => y.id === x.id), `dup listening id ${x.id}`);
    x.lines.forEach((l) => withF(l, l.jp));
    if (x.options.some((o) => FG[o])) x.fo = x.options.map((o) => fg(o) || o);
    for (const k of ['situation', 'q']) { const f = x[k] && fg(x[k]); if (f) x['f_' + k] = f; }
    listening.push(x);
  }
}
write('listening.json', listening);

const meta = { listening: listening.length, exampleVi: `${exViN}/${exTotal}`, vocab: vocabCounts, vocabExtra: extra.length, vocabVi: viCounts, kanji: kanjiCounts, kanjiVi: kanjiViCounts, grammar: grammarCounts, readings: readings.length, furigana: readings.filter((r) => r.f).length, sentenceFurigana: fgN, built: new Date().toISOString().slice(0, 10) };
write('meta.json', meta);
console.log(JSON.stringify(meta));
