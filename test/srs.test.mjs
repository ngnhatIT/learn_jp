import test from 'node:test';
import assert from 'node:assert/strict';
import { review, isDue, isMature, DAY } from '../site/srs.js';

test('FSRS: first grades set the first interval (Hard < Good < Easy)', () => {
  assert.equal(review({}, 2, 0).ivl, 4);
  assert.equal(review({}, 2, 0).due, 4 * DAY);
  assert.ok(review({}, 1, 0).ivl < review({}, 2, 0).ivl && review({}, 2, 0).ivl < review({}, 3, 0).ivl);
});

test('FSRS: remembering on time keeps growing the interval until mature', () => {
  let c = review({}, 2, 0); const seen = [c.ivl];
  for (let i = 0; i < 3; i++) { c = review(c, 2, c.due); seen.push(c.ivl); }
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] > seen[i - 1], `intervals grow: ${seen}`);
  assert.ok(isMature(c), `mature after 4 good reviews: ${seen}`);
});

test('FSRS: forgetting counts a lapse, resets reps, shows again in 10 minutes, lowers stability', () => {
  let c = review(review({}, 2, 0), 2, 4 * DAY);
  const before = c.s;
  c = review(c, 0, c.due);
  assert.equal(c.reps, 0); assert.equal(c.lapses, 1); assert.equal(c.ivl, 0);
  assert.ok(c.s < before);
  assert.ok(!isDue(c, c.last) && isDue(c, c.last + 11 * 60000));
});

test('FSRS: difficulty stays within 1–10', () => {
  let c = {}; let t = 0;
  for (let i = 0; i < 20; i++) { c = review(c, 0, t); t += 11 * 60000; }
  assert.ok(c.d <= 10 && c.d >= 1);
  for (let i = 0; i < 20; i++) { c = review(c, 3, c.due); }
  assert.ok(c.d >= 1);
});

test('SM-2 cards migrate: a 15-day card remembered on time gets a longer interval', () => {
  const old = { ef: 2.5, ivl: 15, reps: 3, lapses: 0, due: 100 * DAY };
  const c = review(old, 2, old.due);
  assert.ok(c.ivl > 15, `got ${c.ivl}`); assert.equal(c.ef, undefined); assert.equal(c.reps, 4);
});

test('interleave mixes lists round-robin and keeps every item', async () => {
  const { interleave } = await import('../site/srs.js');
  assert.deepEqual(interleave(['k1', 'k2', 'k3'], ['v1'], ['g1', 'g2']), ['k1', 'v1', 'g1', 'k2', 'g2', 'k3']);
  assert.deepEqual(interleave([], []), []);
});

test('first-sight "forgot" is not a lapse', async () => {
  const c = review({}, 0, 0);
  assert.equal(c.lapses, 0); assert.equal(c.reps, 0);
});

test('cardMode picks listen / prod / cloze only when possible', async () => {
  const { cardMode } = await import('../site/srs.js');
  const v = { type: 'v', reps: 3, canListen: true };
  assert.equal(cardMode({ ...v, isNew: true }, 0.1), 'front');
  assert.equal(cardMode(v, 0.1), 'listen');
  assert.equal(cardMode({ ...v, canListen: false }, 0.1), 'front');
  assert.equal(cardMode(v, 0.4), 'prod');
  assert.equal(cardMode({ ...v, reps: 1 }, 0.4), 'front');
  assert.equal(cardMode({ ...v, canSentence: true }, 0.6), 'sent');
  assert.equal(cardMode(v, 0.6), 'front');
  assert.equal(cardMode({ ...v, canSentence: true }, 0.9), 'front');
  assert.equal(cardMode({ type: 'g', hasQuiz: true }, 0.9), 'cloze');
  assert.equal(cardMode({ type: 'g', hasQuiz: true, isNew: true }, 0.9), 'front');
  assert.equal(cardMode({ type: 'g' }, 0.9), 'front');
  assert.equal(cardMode({ type: 'k', reps: 5 }, 0.1), 'front');
});

test('blankSentence hides the word or its stem', async () => {
  const { blankSentence } = await import('../site/srs.js');
  assert.equal(blankSentence('青い', [{ jp: '空は青い。' }]).blank, '空は＿＿。');
  assert.equal(blankSentence('会う', [{ jp: '駅で会いました。' }]).blank, '駅で＿＿いました。');
  assert.equal(blankSentence('ああ', [{ jp: 'あれは何？' }]), null); // kana-only stem would blank random kana
  assert.equal(blankSentence('犬', []), null);
});
