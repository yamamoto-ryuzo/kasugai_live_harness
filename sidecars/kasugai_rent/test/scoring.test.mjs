import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreListings } from '../src/scoring.js';

test('scoreListings ranks matching cheaper listing above worse listing', () => {
  const rows = scoreListings([
    { name: 'good', rentYen: 70000, areaM2: 30, walkMin: 5, layout: '1LDK', ageYears: 5 },
    { name: 'bad', rentYen: 98000, areaM2: 20, walkMin: 15, layout: '1K', ageYears: 35 }
  ], { maxRent: 100000, minArea: 20, maxWalkMin: 20, layouts: '1LDK' });
  assert.equal(rows[0].name, 'good');
  assert.equal(rows[0].excluded, false);
  assert.ok(rows[0].score > rows[1].score);
});

test('scoreListings excludes hard constraint mismatch', () => {
  const rows = scoreListings([
    { name: 'expensive', rentYen: 120000, areaM2: 30, walkMin: 5, layout: '1LDK' }
  ], { maxRent: 100000 });
  assert.equal(rows[0].excluded, true);
  assert.equal(rows[0].score, 0);
});
