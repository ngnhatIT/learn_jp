import test from 'node:test';
import assert from 'node:assert/strict';
import { toHiragana, readingOf, normKana, diff, sameKana } from '../site/kana.js';

test('romaji converts to hiragana (Hepburn, Kunrei, small tsu, n)', () => {
  for (const [r, k] of [['watashi', 'わたし'], ['kitte', 'きって'], ['shinbun', 'しんぶん'], ['kon\'ya', 'こんや'], ['konnichiha', 'こんにちは'],
    ['toukyou', 'とうきょう'], ['ryokou', 'りょこう'], ['tyotto', 'ちょっと'], ['matcha', 'まっちゃ'], ['si', 'し'], ['gakkou', 'がっこう'], ['ra-men', 'らーめん'], ['kyaku', 'きゃく'], ['ninjin', 'にんじん'], ['fun\'iki', 'ふんいき']])
    assert.equal(toHiragana(r), k, r);
  assert.equal(toHiragana('あいう'), 'あいう'); // kana passes through
});

test('reading of furigana markup, katakana and full-width digits normalised', () => {
  assert.equal(readingOf('私{わたし}はトムです。'), 'わたしはとむです');
  assert.equal(readingOf('２時半{じはん}に会{あ}う。'), '2じはんにあう');
  assert.equal(readingOf('雨が降{ふ}る'), null); // 雨 has no reading
  assert.equal(normKana('ト ム、！'), 'とむ');
});

test('diff marks missed and extra characters', () => {
  const d = diff('きって', 'きて');
  assert.deepEqual(d.map((x) => x.k), ['ok', 'miss', 'ok']);
  assert.deepEqual(diff('あい', 'あいう').map((x) => x.k), ['ok', 'ok', 'extra']);
});

test('particles heard as wa/e/o count as right', () => {
  assert.ok(sameKana('わたしはがくせいです', 'わたしわがくせいです'));
  assert.ok(!sameKana('はな', 'なな'));
  assert.ok(diff('へいく', 'えいく').every((x) => x.k === 'ok'));
});
