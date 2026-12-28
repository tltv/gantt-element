/*
 * getTargetAt(): row, step and date at a viewport point, with and without
 * scroll bars, and the same information in the click events.
 *
 * Chromium runs with classic scroll bars, which take space; Firefox and WebKit
 * run with overlay ones, which don't (see gantt-element.scrollbar.test.ts).
 */
import { describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import {
  APRIL_2020,
  Resolution,
  center,
  click,
  collect,
  content,
  fixture,
  frames,
  rowSteps,
  scrollContainer,
  timelineOf,
} from './fixture';
import type { GanttElement, GanttStepElement, StepSpec } from './fixture';
import type { GanttTarget } from '../src/gantt-element';

const DAY_PX = 40;
const ROW_PX = 30;
const DAY_MS = 24 * 3600 * 1000;
const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'Europe/Helsinki' };
/** 183 days: overflows 640px. */
const wideProps = { ...props, end: '2020-09-30' };
const FIXED_HEIGHT = '--gantt-element-height: 200px;';

/** April 5th to 10th, on row n with uid "n". */
const row = (uid: string, style = ''): StepSpec => ({
  attrs: { uid, start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00' },
  style,
});
const rows = (count: number, style = '') => Array.from({ length: count }, (_, i) => row(`s${i}`, style));

const withSubsteps: StepSpec[] = [
  row('a'),
  {
    attrs: { uid: 'b', start: '2020-04-05T00:00:00', end: '2020-04-15T00:00:00' },
    substeps: [
      { attrs: { uid: 'b1', start: '2020-04-06T00:00:00', end: '2020-04-08T00:00:00' } },
      { attrs: { uid: 'b2', start: '2020-04-10T00:00:00', end: '2020-04-12T00:00:00' } },
    ],
  },
];

/** Viewport point of a point relative to the content's top-left corner. */
function contentPoint(gantt: GanttElement, x: number, y: number): [number, number] {
  const r = content(gantt).getBoundingClientRect();
  return [r.left + x, r.top + y];
}

/** Center of the element in whole pixels: WebKit's mouse events have no fractions. */
function pixelCenter(el: Element): [number, number] {
  const [x, y] = center(el);
  return [Math.floor(x), Math.floor(y)];
}

function targetAtContent(gantt: GanttElement, x: number, y: number): GanttTarget | null {
  return gantt.getTargetAt(...contentPoint(gantt, x, y));
}

/** Asserts a date to be the expected one, within the rounding of pixels to dates. */
function expectDate(actual: string | null, expected: string, toleranceMs = 60_000) {
  expect(actual).not.toBeNull();
  const diff = Date.parse(`${actual}Z`) - Date.parse(`${expected}Z`);
  expect(Math.abs(diff), `${actual} should be ${expected}`).toBeLessThanOrEqual(toleranceMs);
}

async function scrollTo(gantt: GanttElement, left: number, top: number): Promise<void> {
  const container = scrollContainer(gantt);
  container.scrollLeft = left;
  container.scrollTop = top;
  await frames(3);
}

/** Asserts that the center of the row's bar, and the background right of it, give the row. */
function expectRow(gantt: GanttElement, step: GanttStepElement, index: number) {
  const [x, y] = center(step);
  expect(gantt.getTargetAt(x, y)).toMatchObject({ index, rowUid: step.uid, uid: step.uid, step });
  const right = step.getBoundingClientRect().right + 5;
  expect(gantt.getTargetAt(right, y)).toMatchObject({ index, rowUid: step.uid, uid: null, step: null });
}

describe('getTargetAt', () => {
  test('null before the gantt is rendered', () => {
    expect(document.createElement('gantt-element').getTargetAt(10, 10)).toBeNull();
  });

  test('every row, on the step and on the background', async () => {
    const gantt = await fixture(props, rows(5));
    rowSteps(gantt).forEach((step, index) => expectRow(gantt, step, index));
  });

  test('date is the one at the point, not the start of the step', async () => {
    const gantt = await fixture(props, rows(2));
    expectDate(targetAtContent(gantt, 6.5 * DAY_PX, 15)!.date, '2020-04-07T12:00:00');
    expectDate(targetAtContent(gantt, 20.25 * DAY_PX, 45)!.date, '2020-04-21T06:00:00');
  });

  test('date is a wall time in the gantt zone', async () => {
    const gantt = await fixture({ ...props, zone: 'America/New_York' }, rows(1));
    expectDate(targetAtContent(gantt, 1.25 * DAY_PX, 10)!.date, '2020-04-02T06:00:00');
  });

  test('sub-steps, their owner and the background of the row', async () => {
    const gantt = await fixture(props, withSubsteps);
    const [, b] = rowSteps(gantt);
    const [b1, b2] = Array.from(b.querySelectorAll('gantt-step-element'));
    const inRow = { index: 1, rowUid: 'b' };
    expect(gantt.getTargetAt(...center(b1))).toMatchObject({ ...inRow, uid: 'b1', step: b1 });
    expect(gantt.getTargetAt(...center(b2))).toMatchObject({ ...inRow, uid: 'b2', step: b2 });
    const [, y] = center(b1);
    const between = (b1.getBoundingClientRect().right + b2.getBoundingClientRect().left) / 2;
    expect(gantt.getTargetAt(between, y)).toMatchObject({ ...inRow, uid: 'b', step: b });
    expect(gantt.getTargetAt(b.getBoundingClientRect().right + 5, y)).toMatchObject({ ...inRow, uid: null, step: null });
  });

  test('margins of a step belong to its row', async () => {
    const gantt = await fixture(props, rows(3, 'margin-top: 4px; margin-bottom: 6px;'));
    const bandPx = ROW_PX + 10;
    for (let index = 0; index < 3; index++) {
      const inRow = { index, rowUid: `s${index}` };
      const x = 6 * DAY_PX;
      expect(targetAtContent(gantt, x, index * bandPx + 2)).toMatchObject({ ...inRow, uid: null });
      expect(targetAtContent(gantt, x, index * bandPx + 20)).toMatchObject({ ...inRow, uid: `s${index}` });
      expect(targetAtContent(gantt, x, index * bandPx + bandPx - 2)).toMatchObject({ ...inRow, uid: null });
    }
  });

  test('below the rows there is only a date', async () => {
    const gantt = await fixture(props, rows(2), { style: FIXED_HEIGHT });
    const target = targetAtContent(gantt, 2.5 * DAY_PX, 100)!;
    expect(target).toMatchObject({ index: null, rowUid: null, uid: null, step: null });
    expectDate(target.date, '2020-04-03T12:00:00');
  });

  test('without steps there is only a date', async () => {
    const gantt = await fixture(props, [], { style: FIXED_HEIGHT });
    expect(targetAtContent(gantt, 100, 20)).toMatchObject({ index: null, rowUid: null, uid: null, step: null });
  });

  test('null on the timeline and outside the gantt', async () => {
    const gantt = await fixture(props, rows(2), { containerStyle: 'margin: 50px;' });
    const r = scrollContainer(gantt).getBoundingClientRect();
    expect(gantt.getTargetAt(...center(timelineOf(gantt)))).toBeNull();
    expect(gantt.getTargetAt(r.left - 1, r.top + 5)).toBeNull();
    expect(gantt.getTargetAt(r.right + 1, r.top + 5)).toBeNull();
    expect(gantt.getTargetAt(r.left + 5, r.bottom + 1)).toBeNull();
  });

  test('rows follow added, removed and moved steps', async () => {
    const gantt = await fixture(props, rows(3));
    const [s0, s1, s2] = rowSteps(gantt);
    gantt.insertBefore(s2, s0);
    s1.remove();
    await expect.poll(() => gantt.getTargetAt(...center(s0))?.index).toBe(1);
    expectRow(gantt, s2, 0);
    expectRow(gantt, s0, 1);
  });

  test('works when a menu or a modal overlay covers the gantt', async () => {
    const gantt = await fixture(props, rows(2));
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position: fixed; inset: 0;';
    document.body.appendChild(overlay);
    expectRow(gantt, rowSteps(gantt)[1], 1);
  });

  test('inside an offset and scrolled ancestor, on a scrolled page', async () => {
    const gantt = await fixture(props, rows(3), { containerStyle: 'position: relative; margin: 60px 0 2000px 100px;' });
    const outer = document.createElement('div');
    outer.style.cssText = 'height: 1500px; overflow: auto; margin-top: 200px;';
    outer.innerHTML = '<div style="height: 200px"></div>';
    document.body.appendChild(outer);
    outer.appendChild(gantt.parentElement!);
    outer.scrollTop = 120;
    window.scrollTo(0, 90);
    await frames(5);
    expect(outer.scrollTop).toBe(120);
    expect(window.scrollY).toBe(90);
    try {
      rowSteps(gantt).forEach((step, index) => expectRow(gantt, step, index));
      expectDate(targetAtContent(gantt, 2.5 * DAY_PX, 45)!.date, '2020-04-03T12:00:00');
    } finally {
      window.scrollTo(0, 0);
    }
  });
});

describe('getTargetAt with scroll bars', () => {
  const cases = [
    { name: 'none', ganttProps: props, count: 3, width: 1200, horizontal: false, vertical: false },
    { name: 'horizontal', ganttProps: wideProps, count: 3, width: 640, horizontal: true, vertical: false },
    { name: 'vertical', ganttProps: props, count: 20, width: 1200, horizontal: false, vertical: true },
    { name: 'both', ganttProps: wideProps, count: 20, width: 640, horizontal: true, vertical: true },
  ];

  describe.each(cases)('$name', ({ ganttProps, count, width, horizontal, vertical }) => {
    async function setup(): Promise<GanttElement> {
      const gantt = await fixture(ganttProps, rows(count), { width, style: FIXED_HEIGHT });
      expect(gantt.isContentOverflowingHorizontally()).toBe(horizontal);
      expect(gantt.isContentOverflowingVertically()).toBe(vertical);
      return gantt;
    }

    function dayWidth(gantt: GanttElement): number {
      return content(gantt).getBoundingClientRect().width / (horizontal ? 183 : 30);
    }

    test('rows, steps and dates at the start, middle and end of scrolling', async () => {
      const gantt = await setup();
      const container = scrollContainer(gantt);
      for (const part of [0, 0.5, 1]) {
        await scrollTo(gantt, part * (container.scrollWidth - container.clientWidth),
          part * (container.scrollHeight - container.clientHeight));
        const r = container.getBoundingClientRect();
        // a grid of points over the visible area
        for (let x = 3.5; x < container.clientWidth; x += 61) {
          for (let y = 3.5; y < container.clientHeight; y += 13) {
            const target = gantt.getTargetAt(r.left + x, r.top + y)!;
            const contentX = x + container.scrollLeft;
            const contentY = y + container.scrollTop;
            const expected = Math.floor(contentY / ROW_PX);
            const index = expected < count ? expected : null;
            expect(target.index).toBe(index);
            expect(target.rowUid).toBe(index === null ? null : `s${index}`);
            const day = contentX / dayWidth(gantt);
            if (contentX >= content(gantt).getBoundingClientRect().width) {
              expect(target.date).toBeNull(); // kept free for an overlay scroll bar
              expect(target.uid).toBeNull();
              continue;
            }
            const date = new Date(Date.UTC(2020, 3, 1) + day * DAY_MS).toISOString().substring(0, 19);
            expectDate(target.date, date, (0.5 / dayWidth(gantt)) * DAY_MS); // half a pixel: WebKit rounds the timeline width
            const onStep = index !== null && day > 4 && day < 9;
            expect(target.uid, `day ${day}`).toBe(onStep ? `s${index}` : null);
          }
        }
      }
    });

    test('agrees with the element the browser finds at the point', async () => {
      const gantt = await setup();
      const container = scrollContainer(gantt);
      for (const top of [0, 47, container.scrollHeight]) {
        await scrollTo(gantt, 0, top);
        const r = container.getBoundingClientRect();
        for (let y = 3.5; y < container.clientHeight; y += 7) {
          const point: [number, number] = [r.left + 6 * dayWidth(gantt), r.top + y];
          const toEdge = (y + container.scrollTop) % ROW_PX;
          if (toEdge < 1 || toEdge > ROW_PX - 1) {
            continue; // browsers round points on the edge differently
          }
          const hit = document.elementFromPoint(...point);
          expect(gantt.getTargetAt(...point)!.step).toBe(hit === gantt ? null : hit);
        }
      }
    });

    test('null on scroll bars that take space, a target right next to them', async () => {
      const gantt = await setup();
      const container = scrollContainer(gantt);
      const r = container.getBoundingClientRect();
      const barWidth = Math.round(gantt.scrollbarWidth);
      expect(r.width - container.clientWidth).toBeCloseTo(vertical ? barWidth : 0, 0);
      expect(r.height - container.clientHeight).toBeCloseTo(horizontal ? barWidth : 0, 0);
      expect(gantt.getTargetAt(r.left + container.clientWidth - 2, r.top + 10)).not.toBeNull();
      expect(gantt.getTargetAt(r.left + 10, r.top + container.clientHeight - 2)).not.toBeNull();
      if (barWidth > 0) {
        expect(gantt.getTargetAt(r.right - 2, r.top + 10) === null).toBe(vertical);
        expect(gantt.getTargetAt(r.left + 10, r.bottom - 2) === null).toBe(horizontal);
      }
    });

    test('click events have the same information', async () => {
      const gantt = await setup();
      const stepClicks = collect<GanttTarget>(gantt, 'ganttStepClick');
      const backgroundClicks = collect<GanttTarget>(gantt, 'ganttBackgroundClick');
      const last = count - 1;
      await scrollTo(gantt, horizontal ? 50 : 0, scrollContainer(gantt).scrollHeight);
      const step = rowSteps(gantt)[last];
      const [x, y] = pixelCenter(step);
      const right = Math.floor(step.getBoundingClientRect().right) + 5;

      const onStep = gantt.getTargetAt(x, y)!;
      await click(x, y);
      expect(stepClicks).toHaveLength(1);
      expect(stepClicks[0]).toMatchObject({ ...onStep });

      const onBackground = gantt.getTargetAt(right, y)!;
      await click(right, y);
      expect(backgroundClicks).toHaveLength(1);
      expect(backgroundClicks[0]).toMatchObject({ index: last, rowUid: `s${last}`, date: onBackground.date });
      expect(onBackground.index).toBe(last);
    });
  });

  test('alwaysShowHorizontalScrollbar on a fitting timeline', async () => {
    const gantt = await fixture({ ...props, alwaysShowHorizontalScrollbar: true }, rows(20), { style: FIXED_HEIGHT });
    const container = scrollContainer(gantt);
    await scrollTo(gantt, 0, container.scrollHeight);
    expectRow(gantt, rowSteps(gantt)[19], 19);
    if (gantt.scrollbarWidth > 0) {
      const r = container.getBoundingClientRect();
      expect(gantt.getTargetAt(r.left + 10, r.bottom - 2)).toBeNull();
    }
  });
});

describe('click event details', () => {
  test('sub-step click has the row of its owner and the clicked date', async () => {
    const gantt = await fixture(props, withSubsteps);
    const clicks = collect<GanttTarget & { start: string }>(gantt, 'ganttStepClick');
    const point = pixelCenter(gantt.querySelector('[uid="b1"]')!);
    await click(...point);
    expect(clicks).toHaveLength(1);
    expect(clicks[0]).toMatchObject({ uid: 'b1', index: 1, rowUid: 'b', start: '2020-04-06T00:00:00' });
    expect(clicks[0].date).toBe(gantt.getTargetAt(...point)!.date);
    expectDate(clicks[0].date, '2020-04-07T00:00:00', DAY_MS / DAY_PX);
  });

  // Real mouse input: the click count comes from the browser.
  test('clickCount tells a double click from single clicks', async () => {
    const gantt = await fixture(props, rows(2));
    const stepClicks = collect<{ uid: string; clickCount: number }>(gantt, 'ganttStepClick');
    const backgroundClicks = collect<{ index: number; clickCount: number }>(gantt, 'ganttBackgroundClick');
    const moves = collect(gantt, 'ganttStepMove');

    await userEvent.click(rowSteps(gantt)[0]);
    await userEvent.dblClick(rowSteps(gantt)[1]);
    await expect.poll(() => stepClicks.map(({ uid, clickCount }) => [uid, clickCount])).toEqual([['s0', 1], ['s1', 1], ['s1', 2]]);

    await userEvent.dblClick(content(gantt), { position: { x: 20 * DAY_PX, y: ROW_PX + 15 } });
    await expect.poll(() => backgroundClicks.map(({ index, clickCount }) => [index, clickCount])).toEqual([[1, 1], [1, 2]]);
    expect(stepClicks).toHaveLength(3);
    expect(moves).toHaveLength(0);
  });

  test('background click between two rows has a row', async () => {
    const gantt = await fixture(props, rows(2, 'margin-bottom: 10px;'));
    const clicks = collect<GanttTarget>(gantt, 'ganttBackgroundClick');
    await click(...contentPoint(gantt, 100, ROW_PX + 5));
    expect(clicks[0]).toMatchObject({ index: 0, rowUid: 's0' });
  });

  test('background click below the rows has no row', async () => {
    const gantt = await fixture(props, rows(2), { style: FIXED_HEIGHT });
    const clicks = collect<GanttTarget>(gantt, 'ganttBackgroundClick');
    await click(...contentPoint(gantt, 100, 100));
    expect(clicks[0]).toMatchObject({ index: null, rowUid: null });
  });
});
