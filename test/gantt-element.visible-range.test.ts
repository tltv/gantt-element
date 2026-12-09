/*
 * getVisibleRange(): dates at the left and right edge of the visible content.
 */
import { describe, expect, test } from 'vitest';
import { APRIL_2020, Resolution, fixture, frames, scrollContainer, timelineOf } from './fixture';
import type { GanttElement } from './fixture';

const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'UTC' };
const steps = [{ attrs: { start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00' } }];

/** Gantt from April to September, 400px wide: scrolls horizontally. */
async function overflowing(zone = 'UTC'): Promise<{ gantt: GanttElement; dayWidth: number }> {
  const gantt = await fixture({ ...props, zone, end: '2020-09-30' }, steps, { width: 400 });
  expect(gantt.isContentOverflowingHorizontally()).toBe(true);
  return { gantt, dayWidth: timelineOf(gantt).getResolutionWidth() / 183 };
}

async function scrollTo(gantt: GanttElement, left: number): Promise<void> {
  scrollContainer(gantt).scrollLeft = left;
  await frames(2);
}

describe('getVisibleRange', () => {
  test('null before the gantt is rendered', () => {
    const gantt = document.createElement('gantt-element');
    expect(gantt.getVisibleRange()).toBeNull();
  });

  test('whole range when the timeline fits', async () => {
    const gantt = await fixture(props, steps);
    expect(gantt.getVisibleRange()).toEqual({ start: '2020-04-01T00:00:00', end: '2020-05-01T00:00:00' });
  });

  test('visible part of an overflowing timeline', async () => {
    const { gantt, dayWidth } = await overflowing();
    const { start, end } = gantt.getVisibleRange()!;
    expect(start).toBe('2020-04-01T00:00:00');
    const visibleMs = (scrollContainer(gantt).clientWidth / dayWidth) * 24 * 3600 * 1000;
    expect(Date.parse(end + 'Z') - Date.parse(start + 'Z')).toBeCloseTo(visibleMs, -3);
  });

  test('follows horizontal scrolling', async () => {
    const { gantt, dayWidth } = await overflowing();
    await scrollTo(gantt, 10 * dayWidth);
    expect(gantt.getVisibleRange()!.start).toBe('2020-04-11T00:00:00');
  });

  test('ends at the range end when scrolled to the end', async () => {
    const { gantt } = await overflowing();
    await scrollTo(gantt, scrollContainer(gantt).scrollWidth);
    expect(gantt.getVisibleRange()!.end).toBe('2020-10-01T00:00:00');
  });

  test('dates are wall times in the gantt time zone', async () => {
    const { gantt, dayWidth } = await overflowing('America/New_York');
    await scrollTo(gantt, 10 * dayWidth);
    expect(gantt.getVisibleRange()!.start).toBe('2020-04-11T00:00:00');
  });
});
