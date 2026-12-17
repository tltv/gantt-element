import { describe, expect, test } from 'vitest';
import { formatDateTime, parseDateTime, shiftByWallTime, whenReady } from '../src/util/ganttUtil';

describe('whenReady', () => {
  test('resolves without waiting for a frame when already ready', async () => {
    let frames = 0;
    const count = () => {
      frames++;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    await whenReady(() => true);
    expect(frames).toBe(0);
  });

  // getTimeline() used to throw a TypeError when the timeline wasn't ready on the first frame.
  test('keeps checking on each frame until ready', async () => {
    let checks = 0;
    await whenReady(() => ++checks >= 5);
    expect(checks).toBe(5);
  });
});

describe('parseDateTime', () => {
  test.each([
    ['Europe/Helsinki', '2020-04-05T00:00:00', '2020-04-04T21:00:00.000Z'],
    ['America/New_York', '2020-04-05T10:30:15', '2020-04-05T14:30:15.000Z'],
    ['Asia/Kolkata', '2020-04-05T10:30:00', '2020-04-05T05:00:00.000Z'],
    ['UTC', '2020-04-05', '2020-04-05T00:00:00.000Z'],
    ['UTC', '2020-04-05T10', '2020-04-05T10:00:00.000Z'],
    ['UTC', '2020-04-05T10:30:00.250', '2020-04-05T10:30:00.250Z'],
  ])('%s: %s', (zone, value, iso) => {
    expect(parseDateTime(value, zone).toISOString()).toBe(iso);
  });

  test('a wall time skipped by DST is moved forward by the gap', () => {
    // Europe/Helsinki: 2020-03-29 03:00 -> 04:00
    expect(parseDateTime('2020-03-29T03:30:00', 'Europe/Helsinki').toISOString()).toBe('2020-03-29T01:30:00.000Z'); // 04:30 +03:00
  });

  test('a wall time repeated by DST resolves to the earlier instant', () => {
    // Europe/Helsinki: 2020-10-25 04:00 -> 03:00
    expect(parseDateTime('2020-10-25T03:30:00', 'Europe/Helsinki').toISOString()).toBe('2020-10-25T00:30:00.000Z'); // 03:30 +03:00
  });

  test('a value with an explicit offset is parsed as that instant', () => {
    expect(parseDateTime('2020-04-05T00:00:00Z', 'Europe/Helsinki').toISOString()).toBe('2020-04-05T00:00:00.000Z');
    expect(parseDateTime('2020-04-05T00:00:00+05:30', 'UTC').toISOString()).toBe('2020-04-04T18:30:00.000Z');
  });

  test('without a zone, the value is a wall time in the browser time zone', () => {
    expect(parseDateTime('2020-04-05T08:00:00').getTime()).toBe(new Date(2020, 3, 5, 8, 0, 0).getTime());
  });

  test.each(['', 'not a date', '2020/04/05', '05.04.2020'])('invalid value %j gives an Invalid Date', (value) => {
    expect(Number.isNaN(parseDateTime(value, 'UTC').getTime())).toBe(true);
  });
});

describe('formatDateTime', () => {
  test.each([
    ['Europe/Helsinki', '2020-04-06T09:30:15Z', '2020-04-06T12:30:15'],
    ['America/New_York', '2020-01-06T09:30:15Z', '2020-01-06T04:30:15'],
    ['Australia/Sydney', '2020-04-04T15:30:00Z', '2020-04-05T02:30:00'], // DST ends 03:00 -> 02:00
    ['Australia/Sydney', '2020-04-04T16:30:00Z', '2020-04-05T02:30:00'],
  ])('%s: %s', (zone, iso, wall) => {
    expect(formatDateTime(new Date(iso), zone)).toBe(wall);
  });

  test('without a zone, formats in the browser time zone', () => {
    expect(formatDateTime(new Date(2020, 3, 5, 8, 9, 10))).toBe('2020-04-05T08:09:10');
  });

  test('round trip with parseDateTime', () => {
    const date = new Date('2020-07-01T12:34:56Z');
    expect(parseDateTime(formatDateTime(date, 'Asia/Tokyo'), 'Asia/Tokyo').getTime()).toBe(date.getTime());
  });
});

describe('shiftByWallTime', () => {
  const zone = 'Europe/Helsinki';
  const at = (wall: string) => parseDateTime(wall, zone);
  const shift = (date: string, from: string, to: string) =>
    formatDateTime(shiftByWallTime(at(date), at(from), at(to), zone), zone);

  test('moves by the change of wall time', () => {
    expect(shift('2020-04-03T10:00:00', '2020-04-01T00:00:00', '2020-04-03T12:00:00')).toBe('2020-04-05T22:00:00');
    expect(shift('2020-04-03T10:00:00', '2020-04-03T00:00:00', '2020-04-01T00:00:00')).toBe('2020-04-01T10:00:00');
  });

  // DST starts on 2020-03-29 in Helsinki: the day is 23 hours long.
  test('keeps the time of day across a DST change', () => {
    expect(shift('2020-03-30T08:00:00', '2020-03-28T00:00:00', '2020-03-29T00:00:00')).toBe('2020-03-31T08:00:00');
    expect(shift('2020-03-28T08:00:00', '2020-03-27T00:00:00', '2020-03-29T00:00:00')).toBe('2020-03-30T08:00:00');
  });
});
