import { describe, expect, test } from 'vitest';
import { Resolution } from 'tltv-timeline-element/dist/src/model/Resolution.js';
import { formatDateTime, parseDateTime } from '../src/util/ganttUtil';
import { findNextSnapPoint, parseDuration, shiftBySlot, snapToResolution } from '../src/util/snap';

const HOUR = 3600 * 1000;
const HELSINKI = 'Europe/Helsinki';

/** Snaps a wall time in the zone and returns the result as a wall time. */
function snap(wall: string, resolution: Resolution, { zone = HELSINKI, firstDayOfWeek = 1, offset = 0 } = {}): string {
  return formatDateTime(snapToResolution(parseDateTime(wall, zone), resolution, zone, firstDayOfWeek, offset), zone);
}

describe('snapToResolution', () => {
  test.each([
    [Resolution.Hour, '2020-04-05T10:20:00', '2020-04-05T10:00:00'],
    [Resolution.Hour, '2020-04-05T10:40:00', '2020-04-05T11:00:00'],
    [Resolution.Hour, '2020-04-05T10:00:00', '2020-04-05T10:00:00'],
    [Resolution.Day, '2020-04-05T10:00:00', '2020-04-05T00:00:00'],
    [Resolution.Day, '2020-04-05T14:00:00', '2020-04-06T00:00:00'],
    [Resolution.Day, '2020-04-30T23:59:59', '2020-05-01T00:00:00'],
    [Resolution.Month, '2020-04-10T00:00:00', '2020-04-01T00:00:00'],
    [Resolution.Month, '2020-04-20T00:00:00', '2020-05-01T00:00:00'],
    [Resolution.Month, '2020-12-20T00:00:00', '2021-01-01T00:00:00'],
    [Resolution.Year, '2020-05-01T00:00:00', '2020-01-01T00:00:00'],
    [Resolution.Year, '2020-08-01T00:00:00', '2021-01-01T00:00:00'],
  ])('%s: %s -> %s', (resolution, wall, expected) => {
    expect(snap(wall, resolution)).toBe(expected);
  });

  test.each([
    // 2020-04-08 is a Wednesday
    [1, '2020-04-08T00:00:00', '2020-04-05T00:00:00'], // Sunday
    [2, '2020-04-08T00:00:00', '2020-04-06T00:00:00'], // Monday
    [2, '2020-04-10T00:00:00', '2020-04-13T00:00:00'],
    [7, '2020-04-08T00:00:00', '2020-04-11T00:00:00'], // Saturday
  ])('Week starting on day %s: %s -> %s', (firstDayOfWeek, wall, expected) => {
    expect(snap(wall, Resolution.Week, { firstDayOfWeek })).toBe(expected);
  });

  test('day after a DST switch snaps to midnight', () => {
    // Europe/Helsinki: 2020-03-29 03:00 -> 04:00, the day is 23 hours long
    expect(snap('2020-03-29T20:00:00', Resolution.Day)).toBe('2020-03-30T00:00:00');
    expect(snap('2020-03-29T11:00:00', Resolution.Day)).toBe('2020-03-29T00:00:00');
  });

  test('hour repeated by DST snaps within the same occurrence', () => {
    // Europe/Helsinki: 2020-10-25 04:00 -> 03:00, 03:xx occurs twice
    const first = new Date('2020-10-25T00:20:00Z'); // 03:20 +03:00
    const second = new Date('2020-10-25T01:20:00Z'); // 03:20 +02:00
    expect(snapToResolution(first, Resolution.Hour, HELSINKI).toISOString()).toBe('2020-10-25T00:00:00.000Z');
    expect(snapToResolution(second, Resolution.Hour, HELSINKI).toISOString()).toBe('2020-10-25T01:00:00.000Z');
  });

  test('hour in a zone with a 30 minute offset', () => {
    expect(snap('2020-04-05T10:20:00', Resolution.Hour, { zone: 'Asia/Kolkata' })).toBe('2020-04-05T10:00:00');
  });

  test('offset shifts the snapping points', () => {
    const offset = 8 * HOUR;
    expect(snap('2020-04-05T13:00:00', Resolution.Day, { offset })).toBe('2020-04-05T08:00:00');
    expect(snap('2020-04-05T21:00:00', Resolution.Day, { offset })).toBe('2020-04-06T08:00:00');
    expect(snap('2020-04-12T00:00:00', Resolution.Month, { offset })).toBe('2020-04-01T08:00:00');
    expect(snap('2020-04-05T10:20:00', Resolution.Hour, { offset: 15 * 60 * 1000 })).toBe('2020-04-05T10:15:00');
  });

  test('offset is wall-clock time also on a DST switch day', () => {
    expect(snap('2020-03-29T07:00:00', Resolution.Day, { offset: 8 * HOUR })).toBe('2020-03-29T08:00:00');
  });

  test('negative offset', () => {
    expect(snap('2020-04-29T00:00:00', Resolution.Month, { offset: -24 * HOUR })).toBe('2020-04-30T00:00:00');
  });
});

describe('parseDuration', () => {
  test.each([
    ['PT8H', 8 * HOUR],
    ['P1DT12H', 36 * HOUR],
    ['-PT30M', -30 * 60 * 1000],
    ['P1W', 7 * 24 * HOUR],
    ['PT1.5H', 1.5 * HOUR],
    ['PT90S', 90 * 1000],
    [' pt2h ', 2 * HOUR],
  ])('%s', (value, ms) => {
    expect(parseDuration(value)).toBe(ms);
  });

  test.each(['', 'P', 'PT', 'P1M', 'P1Y', '8h', 'PT8', 'abc'])('invalid: "%s"', (value) => {
    expect(parseDuration(value)).toBeNull();
  });
});

describe('shiftBySlot', () => {
  const ZONE = 'Europe/Helsinki';
  test.each([
    [Resolution.Hour, 1, '2020-04-01T10:15:00', '2020-04-01T11:15:00'],
    [Resolution.Day, 1, '2020-03-28T10:15:00', '2020-03-29T10:15:00'], // 23 hour day
    [Resolution.Week, -1, '2020-04-01T10:15:00', '2020-03-25T10:15:00'],
    [Resolution.Month, 1, '2020-01-31T10:15:00', '2020-02-29T10:15:00'],
    [Resolution.Month, 2, '2020-01-31T10:15:00', '2020-03-31T10:15:00'],
    [Resolution.Month, 0, '2020-01-31T10:15:00', '2020-01-31T10:15:00'],
    [Resolution.Day, -3, '2020-03-30T10:15:00', '2020-03-27T10:15:00'],
    [Resolution.Month, -1, '2020-01-15T10:15:00', '2019-12-15T10:15:00'],
    [Resolution.Year, 1, '2020-02-29T10:15:00', '2021-02-28T10:15:00'],
  ] as const)('%s by %s', (resolution, slots, from, to) => {
    expect(shiftBySlot(parseDateTime(from, ZONE), resolution, ZONE, slots)).toEqual(parseDateTime(to, ZONE));
  });
});

describe('findNextSnapPoint', () => {
  /** Rounds down to a full hour from 08:00 to 17:00 UTC on a weekday. */
  const workingHour = (date: Date) => {
    const snapped = new Date(Math.floor(date.getTime() / HOUR) * HOUR);
    while (snapped.getUTCDay() % 6 === 0 || snapped.getUTCHours() < 8 || snapped.getUTCHours() > 17) {
      snapped.setTime(snapped.getTime() - HOUR);
    }
    return snapped;
  };

  test.each([
    [1, '2020-04-03T16:00:00Z', '2020-04-03T17:00:00Z'],
    [1, '2020-04-03T17:00:00Z', '2020-04-06T08:00:00Z'], // over the weekend
    [-1, '2020-04-06T08:00:00Z', '2020-04-03T17:00:00Z'],
  ] as const)('unevenly spaced points, direction %s from %s', (direction, from, to) => {
    expect(findNextSnapPoint(new Date(from), direction, workingHour)).toEqual(new Date(to));
  });

  test('null when there is no point in the direction', () => {
    const only = new Date('2020-04-03T17:00:00Z');
    expect(findNextSnapPoint(only, 1, () => only)).toBe(null);
  });
});
