/*
 * Scroll bars of the content. The content is always as wide as the timeline,
 * so that steps line up with it. When the timeline fits, it's narrowed so that
 * the vertical scroll bar doesn't cover its last blocks. When it overflows,
 * its end scrolls into view next to the vertical scroll bar, and the last row
 * above the horizontal scroll bar.
 *
 * Overlay scroll bars take no space (scrollbarWidth 0), so a gutter is kept
 * free for them instead. Chromium runs with classic scroll bars (see
 * vitest.config.mts); Firefox and WebKit run with overlay scroll bars.
 */
import { describe, expect, test } from 'vitest';
import { Resolution, content, fixture, frames, resolutionBlocks, scrollContainer, timelineOf } from './fixture';
import type { GanttElement } from './fixture';

/* 91 days: Day and Hour overflow 640px, Week, Month and Year fit. */
const props = { start: '2020-04-01', end: '2020-06-30', resolution: Resolution.Day, zone: 'UTC' };
const step = { attrs: { start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00' } };
const steps = (count: number) => Array.from({ length: count }, () => step);
/* Gantt height for content taller than the container in every resolution (10 rows, 300px). */
const FIXED_HEIGHT = '--gantt-element-height: 200px;';
/* Space kept free for an overlay scroll bar (GanttElement.OVERLAY_SCROLLBAR_GUTTER). */
const OVERLAY_GUTTER = 16;
const ALL_RESOLUTIONS = [Resolution.Hour, Resolution.Day, Resolution.Week, Resolution.Month, Resolution.Year];

function width(el: Element): number {
  return el.getBoundingClientRect().width;
}

async function setResolution(gantt: GanttElement, resolution: Resolution): Promise<void> {
  gantt.resolution = resolution;
  await gantt.updateComplete;
  await timelineOf(gantt).updateComplete;
  await frames(3);
}

/**
 * Right edge of the timeline's range in viewport coordinates. An overflowing
 * timeline renders only the blocks around the visible area, but the element
 * itself spans the whole range and moves with the scroll position.
 */
function timelineRight(gantt: GanttElement): number {
  return timelineOf(gantt).getBoundingClientRect().right;
}

/** Space a vertical overlay scroll bar is drawn over, inside the client area. */
function overlayGutter(gantt: GanttElement): number {
  return gantt.scrollbarWidth > 0 ? 0 : OVERLAY_GUTTER;
}

/** Right edge of the area the vertical scroll bar doesn't cover. */
function clientRight(gantt: GanttElement): number {
  const container = scrollContainer(gantt);
  return container.getBoundingClientRect().left + container.clientWidth - overlayGutter(gantt);
}

/** Width of the area the vertical scroll bar doesn't cover. */
function clientWidth(gantt: GanttElement): number {
  return scrollContainer(gantt).clientWidth - overlayGutter(gantt);
}

/** Bottom edge of the area the horizontal scroll bar doesn't cover. */
function clientBottom(gantt: GanttElement): number {
  const container = scrollContainer(gantt);
  return container.getBoundingClientRect().top + container.clientHeight - overlayGutter(gantt);
}

/** Bottom edge of the last row in viewport coordinates. */
function lastRowBottom(gantt: GanttElement): number {
  const rows = Array.from(gantt.children).filter((el) => el.localName === 'gantt-step-element');
  return rows[rows.length - 1].getBoundingClientRect().bottom;
}

/** Scrolled to the bottom, the last row ends where the horizontal scroll bar's area starts. */
async function expectLastRowClearOfScrollbar(gantt: GanttElement): Promise<void> {
  const container = scrollContainer(gantt);
  container.scrollTop = container.scrollHeight;
  await frames(1);
  expect(lastRowBottom(gantt)).toBeCloseTo(clientBottom(gantt), 0);
  container.scrollTop = 0;
}

/**
 * Content is as wide as the timeline. A fitting timeline is as wide as the
 * area the scroll bar doesn't cover; an overflowing one ends at its right edge
 * when scrolled to the end.
 */
async function expectTimelineClearOfScrollbar(gantt: GanttElement): Promise<void> {
  const container = scrollContainer(gantt);
  const timeline = timelineOf(gantt);
  expect(width(content(gantt))).toBeCloseTo(width(timeline), 0);
  if (timeline.isTimelineOverflowingHorizontally()) {
    container.scrollLeft = container.scrollWidth;
    // the timeline follows the scroll position on the next animation frame
    await expect.poll(() => timelineRight(gantt)).toBeCloseTo(clientRight(gantt), 0);
    container.scrollLeft = 0;
    await frames(2);
  } else {
    expect(width(timeline)).toBeCloseTo(clientWidth(gantt), 0);
    expect(timelineRight(gantt)).toBeCloseTo(clientRight(gantt), 0);
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth); // no horizontal scrolling
  }
}

describe('vertical scroll bar', () => {
  test('test setup: Day overflows horizontally and Week fits', async () => {
    const gantt = await fixture(props, steps(10), { width: 640, style: FIXED_HEIGHT });
    expect(gantt.isContentOverflowingVertically()).toBe(true);
    expect(timelineOf(gantt).isTimelineOverflowingHorizontally()).toBe(true);
    await setResolution(gantt, Resolution.Week);
    expect(gantt.isContentOverflowingVertically()).toBe(true);
    expect(timelineOf(gantt).isTimelineOverflowingHorizontally()).toBe(false);
  });

  test.each(ALL_RESOLUTIONS.map((r) => [Resolution[r], r] as const))('%s: scroll bar does not cover the timeline', async (_, resolution) => {
    const gantt = await fixture({ ...props, resolution }, steps(10), { width: 640, style: FIXED_HEIGHT });
    expect(gantt.isContentOverflowingVertically()).toBe(true);
    await expectTimelineClearOfScrollbar(gantt);
  });

  test('switching resolutions back and forth keeps the timeline clear of the scroll bar', async () => {
    const gantt = await fixture(props, steps(10), { width: 640, style: FIXED_HEIGHT });
    await expectTimelineClearOfScrollbar(gantt);
    for (const resolution of [Resolution.Week, Resolution.Day, Resolution.Hour, Resolution.Day,
      Resolution.Month, Resolution.Day, Resolution.Year, Resolution.Week, Resolution.Hour, Resolution.Month]) {
      await setResolution(gantt, resolution);
      expect(gantt.isContentOverflowingVertically()).toBe(true);
      await expectTimelineClearOfScrollbar(gantt);
    }
  });

  test('percentage gantt size: switching resolutions keeps the timeline clear of the scroll bar', async () => {
    const gantt = await fixture(props, steps(10), {
      width: 1280,
      containerStyle: 'height: 500px;',
      style: '--gantt-element-width: 50%; --gantt-element-height: 50%;',
    });
    expect(gantt.isContentOverflowingVertically()).toBe(true);
    for (const resolution of [Resolution.Day, Resolution.Week, Resolution.Day, Resolution.Month, Resolution.Day]) {
      await setResolution(gantt, resolution);
      await expectTimelineClearOfScrollbar(gantt);
    }
  });

  test('without vertical overflow the timeline fills the whole width', async () => {
    const gantt = await fixture({ ...props, resolution: Resolution.Week }, steps(2), { width: 640, style: FIXED_HEIGHT });
    expect(gantt.isContentOverflowingVertically()).toBe(false);
    expect(width(timelineOf(gantt))).toBeCloseTo(640, 0);
    expect(width(content(gantt))).toBeCloseTo(640, 0);
  });

  test('without vertical overflow an overflowing timeline ends at the right edge when scrolled to the end', async () => {
    const gantt = await fixture(props, steps(2), { width: 640, style: FIXED_HEIGHT });
    expect(gantt.isContentOverflowingVertically()).toBe(false);
    const container = scrollContainer(gantt);
    expect(container.style.paddingRight).toBe('');
    container.scrollLeft = container.scrollWidth;
    await expect.poll(() => timelineRight(gantt)).toBeCloseTo(container.getBoundingClientRect().right, 0);
  });

  test('container keeps its width when it gets padding for an overlay scroll bar', async () => {
    const gantt = await fixture(props, steps(10), { width: 640, style: FIXED_HEIGHT });
    expect(width(scrollContainer(gantt))).toBeCloseTo(640, 0);
  });

  test('timeline is narrowed when added steps make the content overflow, and widened when they are removed', async () => {
    const gantt = await fixture({ ...props, resolution: Resolution.Week }, steps(2), { width: 640, style: FIXED_HEIGHT });
    const added = steps(8).map(() => {
      const el = document.createElement('gantt-step-element');
      el.setAttribute('start', step.attrs.start);
      el.setAttribute('end', step.attrs.end);
      gantt.appendChild(el);
      return el;
    });
    await expect.poll(() => gantt.isContentOverflowingVertically()).toBe(true);
    await expect.poll(() => width(timelineOf(gantt))).toBeCloseTo(clientWidth(gantt), 0);
    await expectTimelineClearOfScrollbar(gantt);

    added.forEach((el) => el.remove());
    await expect.poll(() => gantt.isContentOverflowingVertically()).toBe(false);
    await expect.poll(() => width(timelineOf(gantt))).toBeCloseTo(640, 0);
    expect(width(content(gantt))).toBeCloseTo(640, 0);
  });

  test('timeline is narrowed when the gantt gets shorter', async () => {
    const gantt = await fixture({ ...props, resolution: Resolution.Week }, steps(10), { width: 640 });
    expect(width(timelineOf(gantt))).toBeCloseTo(640, 0);
    gantt.style.setProperty('--gantt-element-height', '200px');
    gantt.updateSize();
    await expect.poll(() => gantt.isContentOverflowingVertically()).toBe(true);
    await expect.poll(() => width(timelineOf(gantt))).toBeCloseTo(clientWidth(gantt), 0);
    await expectTimelineClearOfScrollbar(gantt);
  });

  test('steps line up with the timeline when it is narrowed', async () => {
    const gantt = await fixture({ ...props, resolution: Resolution.Week }, steps(10), { width: 640, style: FIXED_HEIGHT });
    expect(width(timelineOf(gantt))).toBeCloseTo(640 - (gantt.scrollbarWidth || OVERLAY_GUTTER), 0);
    // a step from the range start to its end spans the whole timeline
    const full = document.createElement('gantt-step-element');
    full.setAttribute('start', '2020-04-01T00:00:00');
    full.setAttribute('end', '2020-07-01T00:00:00');
    gantt.appendChild(full);
    await expect.poll(() => width(full)).toBeCloseTo(width(timelineOf(gantt)), 0);
    expect(full.getBoundingClientRect().left).toBeCloseTo(resolutionBlocks(gantt)[0].getBoundingClientRect().left, 0);
  });
});

describe('horizontal scroll bar', () => {
  test.each([Resolution.Hour, Resolution.Day].map((r) => [Resolution[r], r] as const))(
    '%s: scroll bar does not cover the last row', async (_, resolution) => {
      const gantt = await fixture({ ...props, resolution }, steps(10), { width: 640, style: FIXED_HEIGHT });
      expect(timelineOf(gantt).isTimelineOverflowingHorizontally()).toBe(true);
      await expectLastRowClearOfScrollbar(gantt);
    });

  test('switching resolutions back and forth keeps the last row clear of the scroll bar', async () => {
    const gantt = await fixture(props, steps(10), { width: 640, style: FIXED_HEIGHT });
    for (const resolution of [Resolution.Week, Resolution.Day, Resolution.Month, Resolution.Hour, Resolution.Day]) {
      await setResolution(gantt, resolution);
      if (timelineOf(gantt).isTimelineOverflowingHorizontally()) {
        await expectLastRowClearOfScrollbar(gantt);
      } else {
        // no horizontal scroll bar: the last row ends at the bottom
        const container = scrollContainer(gantt);
        expect(container.style.paddingBottom).toBe('');
        container.scrollTop = container.scrollHeight;
        await frames(1);
        expect(lastRowBottom(gantt)).toBeCloseTo(container.getBoundingClientRect().top + container.clientHeight, 0);
        container.scrollTop = 0;
      }
    }
  });

  test('content that fits only without the scroll bar scrolls vertically to show the last row', async () => {
    // 5 rows (150px) in a container that is a few px taller than that
    const gantt = await fixture(props, steps(5), { width: 640 });
    const timelineHeight = timelineOf(gantt).getBoundingClientRect().height;
    gantt.style.setProperty('--gantt-element-height', `${timelineHeight + 155}px`);
    gantt.updateSize();
    await expect.poll(() => scrollContainer(gantt).getBoundingClientRect().height).toBeCloseTo(155, 0);
    await frames(2);
    expect(gantt.isContentOverflowingVertically()).toBe(true);
    await expectLastRowClearOfScrollbar(gantt);
  });

  test('auto height: the gantt grows so that the scroll bar does not cover the last row', async () => {
    const gantt = await fixture(props, steps(3), { width: 640 });
    expect(gantt.isContentOverflowingVertically()).toBe(false);
    expect(lastRowBottom(gantt)).toBeCloseTo(clientBottom(gantt), 0);
  });

  test('alwaysShowHorizontalScrollbar: scroll bar does not cover the last row of a fitting timeline', async () => {
    const gantt = await fixture({ ...props, resolution: Resolution.Week, alwaysShowHorizontalScrollbar: true }, steps(10),
      { width: 640, style: FIXED_HEIGHT });
    const container = scrollContainer(gantt);
    container.scrollTop = container.scrollHeight;
    await frames(1);
    // classic: the scroll bar is below the client area; overlay: nothing to scroll, no scroll bar
    expect(lastRowBottom(gantt)).toBeCloseTo(container.getBoundingClientRect().top + container.clientHeight, 0);
  });
});
