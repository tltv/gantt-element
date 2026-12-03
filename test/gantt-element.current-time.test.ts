/*
 * currentTimeVisible: a vertical line at the current time in the content,
 * updated once a minute, and the timeline's current date highlight.
 * Date (and setInterval for the tick tests) are faked; requestAnimationFrame
 * and setTimeout stay real because the gantt uses them for layout.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Resolution, content, fixture, leftInContent, shadow, timelineOf, waitForGantt } from './fixture';
import type { GanttElement } from './fixture';

afterEach(() => {
  vi.useRealTimers();
});

function indicator(gantt: GanttElement): HTMLElement {
  return shadow(gantt, 'current-time');
}

const day = { resolution: Resolution.Day, start: '2020-04-01', end: '2020-04-30', zone: 'UTC' };
// 24 hours in 1200px: 50px per hour.
const hour = { resolution: Resolution.Hour, start: '2020-04-10T00', end: '2020-04-10T23', zone: 'UTC' };

describe('current time line', () => {
  test('is hidden by default', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const gantt = await fixture(day);
    expect(gantt.currentTimeVisible).toBe(false);
    expect(indicator(gantt).style.display).toBe('none');
  });

  test('is shown at the current time when inside the range', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const gantt = await fixture({ ...day, currentTimeVisible: true });
    expect(indicator(gantt).style.display).toBe('');
    expect(indicator(gantt).style.left).toMatch(/%$/);
    expect(leftInContent(gantt, indicator(gantt))).toBeCloseTo(9.5 * 40, 0);
  });

  test('is positioned in the gantt zone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z')); // 15:00 in Helsinki
    const gantt = await fixture({ ...hour, zone: 'Europe/Helsinki', currentTimeVisible: true });
    expect(leftInContent(gantt, indicator(gantt))).toBeCloseTo(15 * 50, 0);
  });

  test('is hidden when the current time is outside the range', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2021-01-01T12:00:00Z'));
    const gantt = await fixture({ ...day, currentTimeVisible: true });
    expect(indicator(gantt).style.display).toBe('none');
  });

  test('toggling currentTimeVisible shows and hides it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const gantt = await fixture(day);
    gantt.currentTimeVisible = true;
    await gantt.updateComplete;
    expect(indicator(gantt).style.display).toBe('');
    gantt.currentTimeVisible = false;
    await gantt.updateComplete;
    expect(indicator(gantt).style.display).toBe('none');
  });

  test('timeline highlights the current date', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const gantt = await fixture({ ...day, currentTimeVisible: true });
    expect(timelineOf(gantt).currentDateVisible).toBe(true);
  });

  test('follows the content width when the gantt is resized', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const gantt = await fixture({ ...day, currentTimeVisible: true });
    (gantt.parentElement as HTMLElement).style.width = '600px';
    await waitForGantt(gantt);
    await expect.poll(() => content(gantt).getBoundingClientRect().width).toBeCloseTo(600, 0);
    expect(leftInContent(gantt, indicator(gantt))).toBeCloseTo(9.5 * 20, 0);
  });
});

describe('current time timer', () => {
  function fakeClock(now: string) {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(now));
  }

  test('moves the line once a minute', async () => {
    fakeClock('2020-04-10T06:00:00Z');
    const gantt = await fixture({ ...hour, currentTimeVisible: true });
    expect(leftInContent(gantt, indicator(gantt))).toBeCloseTo(6 * 50, 0);
    vi.advanceTimersByTime(30 * 60_000);
    expect(leftInContent(gantt, indicator(gantt))).toBeCloseTo(6.5 * 50, 0);
  });

  test('hides the line when the current time leaves the range', async () => {
    fakeClock('2020-04-10T23:50:00Z');
    const gantt = await fixture({ ...hour, currentTimeVisible: true });
    expect(indicator(gantt).style.display).toBe('');
    vi.advanceTimersByTime(15 * 60_000);
    expect(indicator(gantt).style.display).toBe('none');
  });

  test('refreshes the timeline highlight when the 15 minute slot changes', async () => {
    fakeClock('2020-04-10T06:10:00Z');
    const gantt = await fixture({ ...hour, currentTimeVisible: true });
    const refresh = vi.spyOn(timelineOf(gantt), 'refreshCurrentDate');
    vi.advanceTimersByTime(4 * 60_000); // 06:14
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000); // 06:15
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test('runs only while currentTimeVisible is true', async () => {
    fakeClock('2020-04-10T06:00:00Z');
    const gantt = await fixture(hour);
    const before = vi.getTimerCount();
    gantt.currentTimeVisible = true;
    await gantt.updateComplete;
    expect(vi.getTimerCount()).toBe(before + 1);
    gantt.currentTimeVisible = false;
    await gantt.updateComplete;
    expect(vi.getTimerCount()).toBe(before);
  });

  test('stops when the gantt is removed and restarts when it is added back', async () => {
    fakeClock('2020-04-10T06:00:00Z');
    const gantt = await fixture({ ...hour, currentTimeVisible: true });
    const container = gantt.parentElement!;
    const running = vi.getTimerCount();
    gantt.remove();
    expect(vi.getTimerCount()).toBe(running - 1);
    container.appendChild(gantt);
    expect(vi.getTimerCount()).toBe(running);
  });
});
