// Verifies the question bank against the model files: every entry must match at
// least one structure that the viewer actually shows. Run with `npm run check-bank`.
import { readFileSync } from 'node:fs';
import { BANK, matcher } from '../src/questions.js';

const FILES = { surface: 'skin', muscle: 'muscle', skeleton: 'bone', organs: 'organ', vessels: 'vessel' };
// Keep in step with HIDE / HIDE_ORGAN in src/main.js.
const HIDE = /\bfascia\b|retinaculum/i;
const HIDE_ORGAN = /^Pleura$|omentum$|^Mesocolon$|^Meso-appendix$|^Mucosa of|segment of liver|nodes?(\.[lr])?$|^Node of/i;

const names = {};
for (const [layer, file] of Object.entries(FILES)) {
  const buf = readFileSync(new URL(`../public/models/${file}.glb`, import.meta.url));
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  names[layer] = json.nodes
    .map((n) => n.name)
    .filter((n) => !HIDE.test(n) && !(layer === 'organs' && HIDE_ORGAN.test(n)));
}

let bad = 0;
const ids = new Set();
const tally = {};
for (const entry of BANK) {
  if (ids.has(entry.id)) { console.log(`DUPLICATE id  ${entry.id}`); bad++; }
  ids.add(entry.id);
  (tally[entry.layer] ||= [0, 0, 0, 0, 0])[entry.tier - 1]++;
  if (entry.point) continue;
  const target = entry.over || entry;
  const hits = names[target.layer].filter(matcher(target.match));
  if (!hits.length) { console.log(`NO MATCH      ${entry.id}  (${target.layer}: ${target.match})`); bad++; }
}

console.log('\nlayer      tier1 tier2 tier3 tier4 tier5');
for (const [layer, t] of Object.entries(tally)) console.log(layer.padEnd(10), t.map((n) => String(n).padStart(5)).join(' '));
const totals = [0, 1, 2, 3, 4].map((i) => Object.values(tally).reduce((a, t) => a + t[i], 0));
console.log('total     ', totals.map((n) => String(n).padStart(5)).join(' '), ` = ${BANK.length} questions`);
console.log(bad ? `\n${bad} problem(s)` : '\nAll entries match the model.');
process.exit(bad ? 1 : 0);
