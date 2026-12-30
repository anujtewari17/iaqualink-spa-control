import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withinGuestHours, requireGuestHours } from '../src/middleware/spaHours.js';

test('Pacific guest access begins at 5 and ends at 22 in winter and summer', () => {
  for (const [date, zone] of [['2026-12-29', '-08:00'], ['2026-07-01', '-07:00']]) {
    for (const [time, expected] of [['00:00',false],['04:59',false],['05:00',true],
      ['21:59',true],['22:00',false],['23:03',false]]) {
      assert.equal(withinGuestHours(new Date(date+'T'+time+zone)), expected);
    }
  }
});

test('guest at 11:03 PM Pacific cannot reach equipment handler', t => {
  t.mock.timers.enable({apis:['Date'], now: new Date('2026-12-29T23:03:00-08:00')});
  const res = {status: code => ({ json: () => code })};
  assert.equal(requireGuestHours({get: () => 'fake-guest'},res,() => assert.fail()),403);
});
