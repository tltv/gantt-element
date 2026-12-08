/*
 * horizontalScrollbarHeight and the gantt-element-layout-change event: what a
 * side panel registered with registerScrollElement() needs to scroll as far as
 * the gantt and to keep its rows aligned with the gantt's rows.
 */
import { describe, expect, test } from 'vitest';
import { Resolution, fixture, frames, scrollContainer, timelineOf } from './fixture';
import type { GanttElement } from './fixture';

/* 91 days: Day and Hour overflow 640px, Week fits. */
const props = { start: '2020-04-01', end: '2020-06-30', resolution: Resolution.Day, zone: 'UTC' };
const steps = Array.from({ length: 10 }, () => ({ attrs: { start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00' } }));
const ROW_HEIGHT = 30;
const GANTT_HEIGHT = 200;
/* Space kept free for an overlay scroll bar (GanttElement.OVERLAY_SCROLLBAR_GUTTER). */
const OVERLAY_GUTTER = 16;

interface LayoutDetail { timelineHeight: number; horizontalScrollbarHeight: number }

function expectedScrollbarHeight(gantt: GanttElement): number {
  return gantt.scrollbarWidth > 0 ? gantt.scrollbarWidth : OVERLAY_GUTTER;
}

/**
 * Creates the gantt. `initialEvents` are the layout change events fired while
 * it was created, `events` the ones fired after that.
 */
async function setup(resolution: Resolution, options: { alwaysShowHorizontalScrollbar?: boolean } = {}) {
  const events: LayoutDetail[] = [];
  const listener = (e: Event) => events.push((e as CustomEvent<LayoutDetail>).detail);
  document.addEventListener('gantt-element-layout-change', listener, { capture: true });
  const gantt = await fixture({ ...props, resolution, ...options }, steps,
    { width: 640, style: `--gantt-element-height: ${GANTT_HEIGHT}px;` });
  document.removeEventListener('gantt-element-layout-change', listener, { capture: true });
  const initialEvents = events.splice(0);
  gantt.addEventListener('gantt-element-layout-change', listener);
  return { gantt, events, initialEvents };
}

async function setResolution(gantt: GanttElement, resolution: Resolution): Promise<void> {
  gantt.resolution = resolution;
  await gantt.updateComplete;
  await timelineOf(gantt).updateComplete;
  await frames(3);
}

/**
 * A panel like the demo's: a header as tall as the timeline and a scroller
 * with one 30px row per step plus the horizontal scroll bar height below them.
 */
function sidePanel(gantt: GanttElement): { header: HTMLElement; scroller: HTMLElement; rows: HTMLElement } {
  const panel = document.createElement('div');
  panel.style.cssText = `display: flex; flex-direction: column; width: 100px; height: ${GANTT_HEIGHT}px;`;
  panel.innerHTML = `<div style="flex: none"></div><div style="flex: 1; overflow-y: auto; scrollbar-width: none"><div></div></div>`;
  const [header, scroller] = Array.from(panel.children) as HTMLElement[];
  const rows = scroller.firstElementChild as HTMLElement;
  rows.style.height = `${steps.length * ROW_HEIGHT}px`;
  const apply = (detail: LayoutDetail) => {
    header.style.height = `${detail.timelineHeight}px`;
    rows.style.paddingBottom = `${detail.horizontalScrollbarHeight}px`;
  };
  apply({ timelineHeight: timelineOf(gantt).getBoundingClientRect().height, horizontalScrollbarHeight: gantt.horizontalScrollbarHeight });
  gantt.addEventListener('gantt-element-layout-change', (e) => apply((e as CustomEvent<LayoutDetail>).detail));
  document.body.appendChild(panel);
  gantt.registerScrollElement(scroller);
  return { header, scroller, rows };
}

const maxScrollTop = (el: HTMLElement) => el.scrollHeight - el.clientHeight;

describe('horizontalScrollbarHeight', () => {
  test('overflowing timeline: height of the horizontal scroll bar, or the overlay gutter', async () => {
    const { gantt } = await setup(Resolution.Day);
    expect(gantt.horizontalScrollbarHeight).toBeCloseTo(expectedScrollbarHeight(gantt), 1);
    // it's the extra scroll range the scroll bar takes
    const container = scrollContainer(gantt);
    expect(maxScrollTop(container)).toBeCloseTo(steps.length * ROW_HEIGHT + gantt.horizontalScrollbarHeight
      - (container.getBoundingClientRect().height), 0);
  });

  test('fitting timeline: 0', async () => {
    const { gantt } = await setup(Resolution.Week);
    expect(gantt.horizontalScrollbarHeight).toBe(0);
  });

  test('alwaysShowHorizontalScrollbar: scroll bar width with classic scroll bars, 0 with overlay ones', async () => {
    const { gantt } = await setup(Resolution.Week, { alwaysShowHorizontalScrollbar: true });
    expect(gantt.horizontalScrollbarHeight).toBeCloseTo(gantt.scrollbarWidth, 1);
  });
});

describe('gantt-element-layout-change', () => {
  test('fires after the first layout with the timeline height and the scroll bar height', async () => {
    const { gantt, initialEvents } = await setup(Resolution.Day);
    expect(initialEvents.length).toBeGreaterThanOrEqual(1);
    const last = initialEvents[initialEvents.length - 1];
    expect(last.timelineHeight).toBeCloseTo(timelineOf(gantt).getBoundingClientRect().height, 1);
    expect(last.horizontalScrollbarHeight).toBe(gantt.horizontalScrollbarHeight);
  });

  test('fires when the resolution changes the timeline height or the scroll bar', async () => {
    const { gantt, events } = await setup(Resolution.Day);
    await setResolution(gantt, Resolution.Hour); // taller timeline (day row)
    expect(events.length).toBe(1);
    expect(events[0].timelineHeight).toBeCloseTo(timelineOf(gantt).getBoundingClientRect().height, 1);
    await setResolution(gantt, Resolution.Week); // shorter timeline, no horizontal scroll bar
    expect(events.length).toBe(2);
    expect(events[1].horizontalScrollbarHeight).toBe(0);
  });

  test('does not fire when nothing changed', async () => {
    const { gantt, events } = await setup(Resolution.Day);
    gantt.updateSize();
    await frames(3);
    await setResolution(gantt, Resolution.Week);
    await setResolution(gantt, Resolution.Day);
    expect(events.length).toBe(2); // Week, Day
    gantt.updateSize();
    await frames(3);
    expect(events.length).toBe(2);
  });
});

describe('side panel registered with registerScrollElement()', () => {
  test.each([Resolution.Day, Resolution.Week, Resolution.Hour].map((r) => [Resolution[r], r] as const))(
    '%s: panel scrolls as far as the gantt and its rows stay aligned', async (_, resolution) => {
      const { gantt } = await setup(resolution);
      const { header, scroller, rows } = sidePanel(gantt);
      await gantt.updateComplete;
      await frames(2);
      const container = scrollContainer(gantt);
      expect(maxScrollTop(scroller)).toBeCloseTo(maxScrollTop(container), 0);
      // scrolling the panel to its end scrolls the gantt to its end
      scroller.scrollTop = scroller.scrollHeight;
      await expect.poll(() => container.scrollTop).toBeCloseTo(maxScrollTop(container), 0);
      // rows are at the same height in both (panel is below the gantt on the page)
      const panelTop = header.getBoundingClientRect().top;
      expect(rows.getBoundingClientRect().top - panelTop).toBeCloseTo(
        (gantt.getSteps()[0] as HTMLElement).getBoundingClientRect().top - gantt.getBoundingClientRect().top, 0);
    });

  test('panel follows a resolution change', async () => {
    const { gantt } = await setup(Resolution.Day);
    const { scroller, header } = sidePanel(gantt);
    await setResolution(gantt, Resolution.Hour);
    expect(header.getBoundingClientRect().height).toBeCloseTo(timelineOf(gantt).getBoundingClientRect().height, 0);
    expect(maxScrollTop(scroller)).toBeCloseTo(maxScrollTop(scrollContainer(gantt)), 0);
  });
});
