// Offline checks for the cost model. Run: node --test tests/test_ship.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { compare } from '../src/stations/ship.js';

const data = JSON.parse(readFileSync(new URL('../src/data/ship.json', import.meta.url)));
const output = (model, format) => data.models.find((m) => m.id === model).outputs[format];
const gemini = output('g31', 'json');
const run = (wrong, review, floor = 0, from = gemini) =>
  compare(from, { wrong: wrong * 100, review: review * 100, floor });
const costs = (r) => Object.fromEntries([...r.rows, r.manual, r.rules].map((x) => [x.id, x.cost / 100]));

test('every policy accounts for all 96 cases', () => {
  for (const m of data.models) for (const o of Object.values(m.outputs)) for (const c of Object.values(o)) {
    assert.equal(c.correct + c.wrong + c.review, 96);
    assert.equal(c.x_right + c.x_missed + c.invalid + c.stopped_right + c.stopped_wrong, c.review);
  }
});

test('expected totals, wrong 10 and review 5', () => {
  const r = run(10, 5);
  assert.deepEqual(costs(r), { initial: 280, eligibility: 240, reverse: 230, full: 240, manual: 480, rules: 160 });
  assert.equal(r.best.id, 'reverse');
  assert.equal(r.verdict, 'ship');
});

test('presets lead to different answers', () => {
  assert.equal(run(1, 2).best.id, 'initial');
  assert.equal(run(50, 5).best.id, 'full');
  assert.equal(run(500, 5).verdict, 'manual');
  const target = run(10, 5, 70);
  assert.equal(target.best.id, 'initial');
  assert.equal(target.best.cost - target.unrestricted.cost, 5000);
});

test('tipping points', () => {
  const f = run(10, 5).flips;
  assert.deepEqual(f.map((x) => x.options[0].id), ['initial', 'eligibility', 'reverse', 'full', 'manual']);
  assert.deepEqual(f.map((x) => x.to), [1, 4 / 3, 3, 14, Infinity]);
});

test('ties prefer fewer wrong choices, then fewer calls', () => {
  const r = run(1, 1);
  assert.equal(r.best.id, 'eligibility');
  assert.deepEqual(r.ties.map((t) => t.id), ['initial']);
  const same = run(10, 5, 0, output('g38', 'json'));
  assert.equal(same.best.id, 'initial');
  assert.equal(same.ties.length, 3);
  assert.equal(run(70, 5).verdict, 'even');
});

test('coverage floor boundaries', () => {
  assert.equal(run(10, 5, 77).best.id, 'initial'); // 74 of 96 is 77.08%
  assert.equal(run(10, 5, 78).verdict, 'none');
  assert.equal(run(10, 5, 100).best, null);
});

test('extremes and decimals', () => {
  assert.equal(run(0, 0).verdict, 'even');
  assert.equal(run(10, 0).verdict, 'manual');
  assert.equal(run(0, 5).best.id, 'initial');
  assert.equal(run(1e6, 1e6).manual.cost, 96e8);
  assert.equal(compare(gemini, { wrong: 10, review: 30, floor: 0 }).rows[0].cost, 830);
});
