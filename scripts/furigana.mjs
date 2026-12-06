// Generate furigana markup 漢字{かんじ} for every Japanese sentence shown with examples or quizzes.
// Needs the dev dependency kuromoji (IPADIC dictionary): npm install --save-dev kuromoji
// Run after a build: node scripts/build-data.mjs && node scripts/furigana.mjs && node scripts/build-data.mjs
// Writes data-src/furigana/sentences.json (sentence -> markup). The normal build only reads that file,
// so building does not need kuromoji. `node scripts/furigana.mjs --self-test` checks the alignment only.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const KANJI = /[㐀-鿿々]/u; // same set the site's furi() renders
const RUN = /[㐀-鿿々]+|[^㐀-鿿々]+/gu;
const hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// One token: put the reading on each kanji run only, keeping okurigana outside (降り -> 降{ふ}り).
// Returns the plain surface when the reading cannot be aligned: no furigana beats a wrong one.
export function rubyToken(surface, reading) {
  if (!KANJI.test(surface) || !reading || reading === '*') return surface;
  const r = hira(reading);
  const parts = surface.match(RUN);
  const m = r.match(new RegExp('^' + parts.map((p) => (KANJI.test(p) ? '(.+?)' : `(${reEsc(hira(p))})`)).join('') + '$', 'u'));
  if (!m) return surface;
  return parts.map((p, i) => (KANJI.test(p) ? `${p}{${m[i + 1]}}` : p)).join('');
}
export const strip = (t) => t.replace(/\{[^}]*\}/g, '');

// Known IPADIC mistakes, fixed on the finished markup (each rule keeps the plain text unchanged).
const NUM = '(?<![〇一二三四五六七八九十百千](?:\\{[^}]*\\})?)'; // not part of a longer kanji numeral
const FIXES = [
  [/(^|[^を])行\{おこな\}っ/gu, '$1行{い}っ'], // 行った/行って: almost always いく; を〜行った stays おこなう
  [/日本人\{にっぽんじん\}/gu, '日本人{にほんじん}'],
  [/日本\{にっぽん\}/gu, '日本{にほん}'],
  [new RegExp(NUM + '一\\{いち\\}日\\{にち\\}中\\{(?:ちゅう|じゅう)\\}', 'gu'), '一日中{いちにちじゅう}'],
  [new RegExp('(?<!月(?:\\{[^}]*\\})?)' + NUM + '一\\{いち\\}日\\{にち\\}', 'gu'), '一日{いちにち}'],
  [new RegExp(NUM + '一\\{いち\\}人\\{にん\\}', 'gu'), '一人{ひとり}'],
  [new RegExp(NUM + '二\\{に\\}人\\{にん\\}', 'gu'), '二人{ふたり}'],
  [/([0-9０-９])日\{[^}]*\}/gu, '$1日'], // 1日/2日/14日…: irregular, better bare than wrong
  // N人: only 1人 (ひとり) and 2人 (ふたり) are irregular; every other number reads にん
  [/([0-9０-９]+)人(?:\{[^}]*\})?/gu, (m, n) => (/^[12１２]$/.test(n) ? `${n}人` : `${n}人{にん}`)],
  [/([0-9０-９])月(?!\{)/gu, '$1月{がつ}'], // ４月: the month counter is always がつ
];
export const fix = (m) => FIXES.reduce((t, [re, to]) => t.replace(re, to), m);

assert.equal(rubyToken('降り', 'フリ'), '降{ふ}り');
assert.equal(rubyToken('取り扱い', 'トリアツカイ'), '取{と}り扱{あつか}い');
assert.equal(rubyToken('日本', 'ニッポン'), '日本{にっぽん}');
assert.equal(rubyToken('人々', 'ヒトビト'), '人々{ひとびと}');
assert.equal(rubyToken('とうとう', 'トウトウ'), 'とうとう');
assert.equal(rubyToken('雨', undefined), '雨');
assert.equal(rubyToken('お茶', 'オチャ'), 'お茶{ちゃ}');
assert.equal(rubyToken('一ヶ月', 'イッカゲツ'), '一ヶ月'); // cannot align ヶ: left bare
assert.equal(fix('デパートへ行{おこな}って'), 'デパートへ行{い}って');
assert.equal(fix('説明会{せつめいかい}を行{おこな}った'), '説明会{せつめいかい}を行{おこな}った');
assert.equal(fix('一{いち}人{にん}で'), '一人{ひとり}で');
assert.equal(fix('十{じゅう}一{いち}人{にん}'), '十{じゅう}一{いち}人{にん}');
assert.equal(fix('一{いち}日{にち}中{ちゅう}ゲーム'), '一日中{いちにちじゅう}ゲーム');
assert.equal(fix('四月{しがつ}一{いち}日{にち}'), '四月{しがつ}一{いち}日{にち}');
assert.equal(fix('４月１日{にち}から'), '４月{がつ}１日から');
assert.equal(fix('１人で'), '１人で');
assert.equal(fix('30人の'), '30人{にん}の');
assert.equal(fix('１２人{にん}'), '１２人{にん}');
assert.equal(fix('日本人{にっぽんじん}と日本{にっぽん}'), '日本人{にほんじん}と日本{にほん}');
if (process.argv.includes('--self-test')) { console.log('furigana self-test ok'); process.exit(0); }

// only when run as a script, so tests can import rubyToken without kuromoji
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

async function main() {

  // --- collect the sentences from the built data ---
  const DATA = path.join(ROOT, 'site', 'data');
  const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
  const want = new Set();
  const add = (t) => { if (t && KANJI.test(t)) want.add(t); };
  for (const lv of [5, 4, 3, 2, 1]) {
    for (const w of read(`vocab-n${lv}.json`)) for (const e of w.ex || []) add(e.jp);
    for (const g of read(`grammar-n${lv}.json`)) { g.examples.forEach((e) => add(e.jp)); for (const z of [g.quiz, ...(g.drills || [])]) if (z) [z.q, ...z.options].forEach(add); }
  }
  // reading passages without a hand-checked furigana file: each line of the text, the title and questions
  const handDone = new Set(fs.readdirSync(path.join(ROOT, 'data-src', 'reading')).filter((f) => f.startsWith('furigana')).flatMap((f) => Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'data-src', 'reading', f), 'utf8')))));
  for (const r of read('readings.json')) if (!handDone.has(r.id)) [r.title, ...r.text.split('\n'), ...r.questions.flatMap((q) => [q.q, ...q.options])].forEach(add);
  if (fs.existsSync(path.join(DATA, 'listening.json'))) for (const x of read('listening.json')) [x.situation, x.q, ...x.lines.map((l) => l.jp), ...x.options].forEach(add);

  const { default: kuromoji } = await import('kuromoji');
  const dicPath = path.join(ROOT, 'node_modules', 'kuromoji', 'dict');
  const tokenizer = await new Promise((ok, no) => kuromoji.builder({ dicPath }).build((err, t) => (err ? no(err) : ok(t))));

  const out = {}; let bare = 0;
  for (const s of [...want].sort()) {
    const f = tokenizer.tokenize(s).map((t) => rubyToken(t.surface_form, t.reading)).join('');
    const f2 = fix(f);
    assert.equal(strip(f2), s, `furigana changed the text: ${s}`);
    if (f2 !== s) out[s] = f2;
    if ([...strip(f2.replace(/[㐀-鿿々]+\{[^}]*\}/gu, ''))].some((c) => KANJI.test(c))) bare++;
  }
  const dir = path.join(ROOT, 'data-src', 'furigana');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'sentences.json'), JSON.stringify(out, null, 0));
  console.log(`furigana: ${Object.keys(out).length}/${want.size} sentences annotated, ${bare} with some kanji left bare`);
}
