// Daily puzzle: which five questions a given calendar day gets, and what the player
// has already done. Everything is derived from the date, so everyone who opens the
// game on the same local day gets the same five questions without a server.

const LAUNCH = '2026-12-19'; // puzzle #1
const STORE_KEY = 'anatap:v1';
export const MULTIPLIERS = [1, 1, 2, 2, 3]; // rounds run from tier 1 to tier 5

// Local calendar day, so the puzzle changes at the player's own midnight.
export function dateKey(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

const dayNumber = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};
export const dayIndex = (key) => dayNumber(key) - dayNumber(LAUNCH);
export const puzzleNumber = (key) => dayIndex(key) + 1;

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const answerKey = (e) => String((e.over || e).match || e.point);

// One question per tier, easiest first. Within a tier the bank is dealt like a
// shuffled deck: no question repeats until the whole tier has been used, then it is
// reshuffled. At most two questions a day come from the same layer, and the same
// structure never appears twice in a day; keeping to those two rules means a card is
// occasionally swapped for one from further down the deck, so a few repeats can occur.
function deal(bank, playable, orderFor, startFor) {
  const chosen = [];
  const perLayer = {};
  for (let tier = 1; tier <= 5; tier++) {
    const pool = bank.filter((e) => e.tier === tier && playable(e));
    if (!pool.length) continue;
    const order = orderFor(tier, pool);
    const start = startFor(tier, pool);
    let pick = order[start];
    for (let n = 0; n < pool.length; n++) {
      // When the day's card can't be used, take one from the far half of the deck
      // rather than the next card, which would then come up again tomorrow.
      const c = order[(start + (n ? Math.floor(pool.length / 2) + n - 1 : 0)) % pool.length];
      if ((perLayer[c.layer] || 0) < 2 && !chosen.some((x) => answerKey(x) === answerKey(c))) {
        pick = c;
        break;
      }
    }
    perLayer[pick.layer] = (perLayer[pick.layer] || 0) + 1;
    chosen.push(pick);
  }
  return chosen;
}

export function pickDaily(key, bank, playable = () => true) {
  const day = dayIndex(key);
  const mod = (n, m) => ((n % m) + m) % m;
  return deal(
    bank,
    playable,
    (tier, pool) => shuffled(pool, rng(hash(`anatap:${tier}:${Math.floor(day / pool.length)}`))),
    (tier, pool) => mod(day, pool.length),
  );
}

export function pickPractice(bank, playable = () => true) {
  return deal(bank, playable, (tier, pool) => shuffled(pool, Math.random), () => 0);
}

// ---------------------------------------------------------------------------
// Saved progress (this browser only)
// ---------------------------------------------------------------------------
export function loadState() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY)) || { days: {} };
  } catch {
    return { days: {} };
  }
}

export function saveDay(key, day) {
  const state = loadState();
  state.days[key] = day;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // Private browsing or a full disk: the game still works, it just won't remember.
  }
}

// Consecutive finished days ending today.
export function streak(key) {
  const { days } = loadState();
  let n = 0;
  const [y, m, d] = key.split('-').map(Number);
  const cursor = new Date(y, m - 1, d);
  while (days[dateKey(cursor)] && days[dateKey(cursor)].done) {
    n++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}
