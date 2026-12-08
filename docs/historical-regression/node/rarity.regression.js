const fs = require('fs'), ts = require(process.cwd() + '/node_modules/typescript');
const src = fs.readFileSync(process.argv[2], 'utf8');
const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const m = { exports: {} }; new Function('module', 'exports', 'require', out)(m, m.exports, require);
const { RARITY_ODDS, rollRarity, generateCard } = m.exports;
const assert = (c, msg) => { if (!c) { console.log('FAIL: ' + msg); process.exitCode = 1; } else console.log('ok   ' + msg); };

const sum = RARITY_ODDS.reduce((a, o) => a + o.percent, 0);
assert(sum === 100, `odds sum to ${sum}%`);
assert(JSON.stringify(RARITY_ODDS.map(o => [o.rarity, o.percent])) === JSON.stringify([['common', 50], ['rare', 32], ['epic', 14], ['legendary', 4]]), 'table = common 50 / rare 32 / epic 14 / legendary 4');

const at = (v) => rollRarity(() => v);
[[0, 'common'], [0.4999999, 'common'], [0.5, 'rare'], [0.8199999, 'rare'], [0.82, 'epic'], [0.9599999, 'epic'], [0.96, 'legendary'], [0.9999999999, 'legendary']]
  .forEach(([v, want]) => assert(at(v) === want, `boundary random()=${v} -> ${want}`));
assert(at(1) === 'legendary', 'out-of-range 1.0 falls back to legendary (floating-point guard)');

const N = 1_000_000, c = { common: 0, rare: 0, epic: 0, legendary: 0 };
for (let i = 0; i < N; i++) c[rollRarity()]++;
const pct = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, +(v / N * 100).toFixed(2)]));
console.log('     1,000,000 rolls:', JSON.stringify(pct));
RARITY_ODDS.forEach(o => assert(Math.abs(pct[o.rarity] - o.percent) < 0.3, `${o.rarity} within 0.3pt of ${o.percent}%`));

const text = 'I was flying over a silver ocean under two moons.';
const seen = new Set(); const cards = [];
for (let i = 0; i < 200; i++) { const card = generateCard(text, 'peaceful'); seen.add(card.rarity); cards.push(card); }
assert(seen.size > 1, `identical text produced ${seen.size} different rarities over 200 new cards (${[...seen].join(', ')})`);
const strip = (k) => JSON.stringify({ ...k, rarity: undefined });
assert(cards.every(k => strip(k) === strip(cards[0])), 'title/element/glyph/symbols/interpretation unchanged and deterministic for the same text');
assert(cards[0].title === 'The Flight Reverie' && cards[0].element === 'Air', 'existing title/element logic intact');

// Stored-data compatibility: a record saved by the previous version keeps its rarity untouched.
const stored = JSON.stringify([{ id: '1', text, mood: 'peaceful', createdAt: '2026-11-10T07:00:00.000Z', card: { title: 'The Flight Reverie', rarity: 'epic', element: 'Air', glyph: 'x', symbols: ['Flight'], interpretation: '...' } }]);
const loaded = JSON.parse(stored);
for (let i = 0; i < 50; i++) generateCard(text, 'peaceful');
assert(loaded[0].card.rarity === 'epic' && JSON.stringify(loaded) === stored, 'existing stored card round-trips with its original rarity');
