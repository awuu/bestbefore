import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DAY, extend, freshness, groupItems, HOUR, reminderAt, removalAt, resolveTerm, stage,
} from '../src/core/expiry.js';

const noon = new Date(2026, 0, 5, 12, 0).getTime();
const make = (extra) => ({
  id: 'a', name: 'a', term: '7d', startedAt: noon, expiresAt: noon + 7 * DAY, reminder: null, ask: null, hold: null, ...extra,
});

test('today ends just before midnight', () => {
  const end = new Date(resolveTerm('today', noon).expiresAt);
  assert.deepEqual([end.getDate(), end.getHours(), end.getMinutes()], [5, 23, 59]);
});

test('day terms keep the local time of day, also across a clock change', () => {
  for (const start of [new Date(2026, 2, 27, 9, 30), new Date(2026, 9, 23, 9, 30), new Date(2026, 0, 30, 9, 30)]) {
    for (const [term, days] of [['3d', 3], ['7d', 7], ['30d', 30]]) {
      const end = new Date(resolveTerm(term, start.getTime()).expiresAt);
      const expected = new Date(start);
      expected.setDate(expected.getDate() + days);
      assert.equal(end.getTime(), expected.getTime());
      assert.equal(end.getHours(), 9);
    }
  }
});

test('a custom date covers the whole chosen day and rejects nonsense', () => {
  assert.equal(new Date(resolveTerm('custom', noon, '2026-02-10').expiresAt).getHours(), 23);
  assert.equal(resolveTerm('custom', noon, '2026-01-05').term, 'today');
  for (const bad of ['2026-01-04', '2026-02-30', '', undefined, '10.02.2026']) {
    assert.throws(() => resolveTerm('custom', noon, bad), RangeError);
  }
  assert.throws(() => resolveTerm('never', noon), RangeError);
});

test('the reminder comes a day before, or an hour before for today', () => {
  assert.equal(reminderAt(make()), noon + 6 * DAY);
  const today = make({ term: 'today', expiresAt: noon + 5 * HOUR });
  assert.equal(reminderAt(today), noon + 4 * HOUR);
});

test('an earlier reminder setting never fires in the first half of a term, nor later than a day before', () => {
  assert.equal(reminderAt(make(), undefined, 3), noon + 4 * DAY);
  assert.equal(reminderAt(make({ expiresAt: noon + 3 * DAY }), undefined, 3), noon + 1.5 * DAY);
  assert.equal(reminderAt(make({ expiresAt: noon + DAY }), undefined, 3), noon);
});

test('a late reminder moves the real removal time', () => {
  const late = make({ reminder: { shownAt: noon + 10 * DAY } });
  assert.equal(removalAt(late, noon + 10 * DAY), noon + 11 * DAY);
  assert.equal(removalAt(make(), noon + 9 * DAY), noon + 10 * DAY);
  assert.equal(removalAt(make(), noon), noon + 7 * DAY);
});

test('freshness runs from 1 to 0 and extending refills it', () => {
  const item = make();
  assert.equal(freshness(item, noon), 1);
  assert.equal(freshness(item, noon + 3.5 * DAY), 0.5);
  assert.equal(freshness(item, noon + 30 * DAY), 0);
  assert.equal(stage(item, noon), 'fresh');
  assert.equal(stage(item, noon + 5 * DAY), 'ending');
  assert.equal(stage(item, noon + 6.5 * DAY), 'last');
  const later = { ...item, ...extend(item, noon + 6 * DAY) };
  assert.equal(freshness(later, noon + 6 * DAY), 1);
  assert.equal(later.expiresAt, noon + 14 * DAY);
});

test('extending an overdue file counts from now, not from the old date', () => {
  assert.equal(extend(make(), noon + 20 * DAY).expiresAt, noon + 27 * DAY);
});

test('files are grouped by when they really go, soonest first', () => {
  const groups = groupItems([
    make({ id: 'later', expiresAt: noon + 20 * DAY }),
    make({ id: 'week', expiresAt: noon + 3 * DAY }),
    make({ id: 'today', expiresAt: noon + HOUR, term: 'today' }),
    make({ id: 'gone', ask: 'missing' }),
    make({ id: 'edited', ask: 'changed' }),
    make({ id: 'edited-soon', ask: 'changed', expiresAt: noon + HOUR }),
    make({ id: 'soon', expiresAt: noon + 2 * DAY }),
  ], noon);
  const ids = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.map((i) => i.id)]));
  assert.deepEqual(ids, {
    attention: ['edited-soon', 'gone'], today: ['today'], week: ['soon', 'week', 'edited'], later: ['later'],
  });
});
