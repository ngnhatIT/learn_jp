// Spaced repetition: FSRS-4.5 (Free Spaced Repetition Scheduler, open-spaced-repetition) with its default weights.
// grade: 0=Quên, 1=Khó, 2=Nhớ, 3=Dễ (FSRS ratings 1–4). A card stores stability s (days until recall
// drops to 90%), difficulty d (1–10), last review time, plus ivl/reps/lapses that the rest of the site reads.
export const DAY = 86400000;
const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const F = 19 / 81, DECAY = -0.5;
export const RETENTION = 0.9; // schedule each card when the chance of remembering it falls to 90%
const clampD = (d) => Math.min(10, Math.max(1, d));
const initD = (G) => clampD(W[4] - (G - 3) * W[5]);
export const recall = (days, s) => Math.pow(1 + (F * days) / s, DECAY);
const ivlFor = (s) => Math.min(36500, Math.max(1, Math.round((s / F) * (Math.pow(RETENTION, 1 / DECAY) - 1))));
// Cards saved by the old SM-2 scheduler: its interval stands in for stability, its ease for difficulty.
export function migrate(c) {
  if (c.s || !c.ivl) return c;
  const { ef = 2.5, ...rest } = c;
  return { ...rest, s: c.ivl, d: clampD(10 - (ef - 1.3) * 4), last: (c.due || 0) - c.ivl * DAY };
}

export function review(card, grade, now = Date.now()) {
  const G = grade + 1;
  const old = migrate({ ivl: 0, reps: 0, lapses: 0, ...card });
  const c = { ...old }; delete c.ef;
  if (!old.s) { c.s = W[G - 1]; c.d = initD(G); } // first time this card is graded
  else {
    const r = recall(Math.max(0, (now - (old.last ?? now)) / DAY), old.s);
    c.d = clampD(W[7] * initD(3) + (1 - W[7]) * (old.d - W[6] * (G - 3)));
    c.s = G === 1
      ? Math.min(old.s, W[11] * Math.pow(old.d, -W[12]) * (Math.pow(old.s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)))
      : old.s * (1 + Math.exp(W[8]) * (11 - old.d) * Math.pow(old.s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * (G === 2 ? W[15] : 1) * (G === 4 ? W[16] : 1));
  }
  c.last = now;
  if (G === 1) {
    if (card.due) c.lapses++; // not knowing a card on first sight is not forgetting it
    c.reps = 0; c.ivl = 0; c.due = now + 10 * 60000; // see again in 10 minutes
  } else { c.reps++; c.ivl = ivlFor(c.s); c.due = now + c.ivl * DAY; }
  return c;
}

export const isDue = (card, now = Date.now()) => !card.due || card.due <= now;
// A card counts as "learned" once its interval reaches 21 days.
export const isMature = (card) => (card?.ivl || 0) >= 21;
// Round-robin merge (k1, v1, g1, k2, v2, …): mixing item types beats blocks of one type for retention.
export const interleave = (...lists) => Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.map((l) => l[i])).flat().filter((x) => x !== undefined);

// How to ask a review card. rnd in [0,1) is passed in so tests are deterministic.
// listen: hear an example sentence and recognise the word (listening is a third of the JLPT score).
// prod: meaning -> Japanese word. cloze: grammar asked as a fill-in, the format the exam uses.
// sent: example sentence with the word blanked out -> recall the word (learn it in use, not only as a pair).
export function cardMode({ type, isNew, reps = 0, canListen = false, hasQuiz = false, canSentence = false }, rnd) {
  if (isNew) return 'front';
  if (type === 'g') return hasQuiz ? 'cloze' : 'front';
  if (type !== 'v') return 'front';
  if (rnd < 0.25) return canListen ? 'listen' : 'front';
  if (rnd < 0.5) return reps >= 2 ? 'prod' : 'front';
  if (rnd < 0.75) return canSentence ? 'sent' : 'front';
  return 'front';
}

// Blank the word (or its stem, for conjugated verbs/adjectives) in the first example that contains it.
export function blankSentence(word, examples = []) {
  const keys = [word, word.length >= 2 && /[\u3400-\u9fff]/.test(word.slice(0, -1)) ? word.slice(0, -1) : null].filter(Boolean);
  for (const k of keys) for (const e of examples) if (e.jp.includes(k)) return { ...e, blank: e.jp.replace(k, '＿＿') };
  return null;
}
