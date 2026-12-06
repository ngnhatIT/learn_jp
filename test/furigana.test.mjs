import test from 'node:test';
import assert from 'node:assert/strict';
import { rubyToken, strip } from '../scripts/furigana.mjs';

test('furigana sits on kanji only and never changes the text', () => {
  for (const [s, r, want] of [['降り', 'フリ', '降{ふ}り'], ['取り扱い', 'トリアツカイ', '取{と}り扱{あつか}い'], ['お茶', 'オチャ', 'お茶{ちゃ}'], ['一ヶ月', 'イッカゲツ', '一ヶ月']]) {
    const f = rubyToken(s, r);
    assert.equal(f, want); assert.equal(strip(f), s);
  }
});
