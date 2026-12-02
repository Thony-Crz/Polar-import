import test from 'node:test';
import assert from 'node:assert/strict';
import { SPORTS, resoudreSport } from '../src/sports.mjs';

test('table des sports', () => {
  assert.deepEqual(SPORTS, { course: 1, trail: 27, cross: 178, ultra: 92, velo: 2, vtt: 5,
    'ski-rando': 113, rando: 11, marche: 3, muscu: 15, autre: 16 });
});
test('resoudreSport', () => {
  assert.equal(resoudreSport('trail'), 27);
  assert.equal(resoudreSport(113), 113);
  assert.equal(resoudreSport('Trail'), null);
  assert.equal(resoudreSport(0), null);
  assert.equal(resoudreSport(1.5), null);
  assert.equal(resoudreSport(undefined), null);
});
