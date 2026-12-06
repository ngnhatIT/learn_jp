// Kana helpers for dictation: romaji -> hiragana, reading of furigana markup, and a character diff.

const V = { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お' };
const ROWS = {
  k: 'かきくけこ', g: 'がぎぐげご', s: 'さしすせそ', z: 'ざじずぜぞ', t: 'たちつてと', d: 'だぢづでど', n: 'なにぬねの',
  h: 'はひふへほ', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ', m: 'まみむめも', y: 'や い ゆ いぇよ', r: 'らりるれろ', w: 'わうぃう うぇを', l: 'ぁぃぅぇぉ', x: 'ぁぃぅぇぉ',
};
const T = {};
for (const [c, row] of Object.entries(ROWS)) {
  const cells = c === 'y' ? ['や', 'い', 'ゆ', 'いぇ', 'よ'] : c === 'w' ? ['わ', 'うぃ', 'う', 'うぇ', 'を'] : [...row];
  'aiueo'.split('').forEach((v, i) => (T[c + v] = cells[i]));
}
Object.assign(T, V, {
  shi: 'し', chi: 'ち', tsu: 'つ', fu: 'ふ', ji: 'じ', si: 'し', ti: 'ち', tu: 'つ', hu: 'ふ', zi: 'じ', di: 'ぢ', du: 'づ',
  fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ', ja: 'じゃ', ju: 'じゅ', jo: 'じょ', je: 'じぇ',
  sha: 'しゃ', shu: 'しゅ', sho: 'しょ', she: 'しぇ', cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ', che: 'ちぇ',
  tha: 'てゃ', thi: 'てぃ', dhi: 'でぃ', dhu: 'でゅ', twu: 'とぅ', dwu: 'どぅ', wi: 'うぃ', we: 'うぇ', wo: 'を',
  xtu: 'っ', ltu: 'っ', xtsu: 'っ', ltsu: 'っ', xya: 'ゃ', xyu: 'ゅ', xyo: 'ょ', lya: 'ゃ', lyu: 'ゅ', lyo: 'ょ', xwa: 'ゎ',
  "n'": 'ん', '-': 'ー',
});
for (const [c, i] of [['k', 'き'], ['g', 'ぎ'], ['n', 'に'], ['h', 'ひ'], ['b', 'び'], ['p', 'ぴ'], ['m', 'み'], ['r', 'り'], ['s', 'し'], ['z', 'じ'], ['t', 'ち'], ['d', 'ぢ'], ['c', 'ち'], ['j', 'じ']])
  for (const [v, sm] of [['a', 'ゃ'], ['u', 'ゅ'], ['o', 'ょ']]) T[c + 'y' + v] ??= i + sm;
const KEYS = Object.keys(T).sort((a, b) => b.length - a.length);

// Hepburn / Kunrei romaji to hiragana; kana and anything unknown pass through unchanged.
export function toHiragana(input) {
  const s = input.toLowerCase(); let out = '';
  for (let i = 0; i < s.length;) {
    const c = s[i], n = s[i + 1];
    if (/[a-z]/.test(c) && c === n && c !== 'n' && /[bcdfghjklmpqrstvwxyz]/.test(c)) { out += 'っ'; i++; continue; } // kk -> っk
    if (c === 't' && n === 'c' && s[i + 2] === 'h') { out += 'っ'; i++; continue; } // tchi -> っち
    if (c === 'n' && n === 'n') { out += 'ん'; i += /[aiueoy]/.test(s[i + 2] || '') ? 1 : 2; continue; } // konnichiha / shinnbun
    if (c === 'n' && (i + 1 === s.length || /[^aiueoy']/.test(n))) { out += 'ん'; i++; continue; }
    const k = KEYS.find((key) => s.startsWith(key, i));
    if (k) { out += T[k]; i += k.length; } else { out += input[i]; i++; }
  }
  return out;
}

export const kata2hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const width = (s) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
// What is compared: hiragana, ー and digits only (punctuation and spaces do not count)
export const normKana = (s) => width(kata2hira(s)).replace(/[^ぁ-ゖー0-9]/g, '');
// The spoken reading of a sentence from its furigana markup 漢字{かんじ}; null if a kanji has no reading.
export function readingOf(markup) {
  const r = markup.replace(/[㐀-鿿々]+\{([^}]*)\}/gu, '$1');
  return /[㐀-鿿々]/u.test(r) ? null : normKana(r);
}

// Particles are written は/へ/を but heard わ/え/お; ず/づ and じ/ぢ sound the same: accept either.
const SAME = new Set(['はわ', 'へえ', 'をお', 'づず', 'ぢじ']);
const eq = (a, b) => a === b || SAME.has(a + b);
export const sameKana = (a, b) => a.length === b.length && [...a].every((c, i) => eq(c, b[i]));
// Character diff (LCS). Returns [{ t: char, k: 'ok' | 'miss' | 'extra' }] over the target with extras inserted.
export function diff(target, typed) {
  const a = [...target], b = [...typed], m = a.length, n = b.length;
  const L = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = eq(a[i], b[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && eq(a[i], b[j])) { out.push({ t: a[i], k: 'ok' }); i++; j++; }
    else if (j < n && (i === m || L[i][j + 1] >= L[i + 1][j])) { out.push({ t: b[j], k: 'extra' }); j++; }
    else { out.push({ t: a[i], k: 'miss' }); i++; }
  }
  return out;
}
