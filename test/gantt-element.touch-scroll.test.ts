/*
 * Touch scrolling with real touch input (Chromium only, see real-touch.ts).
 *
 * Expected behavior:
 * - Swiping the content background (not a step) scrolls the overflowing
 *   content horizontally and vertically, also in fast touch mode
 *   (ignoreTouchTimeWindow = 0).
 * - With ignoreTouchTimeWindow > 0, swiping up or down over a step scrolls
 *   the content and does not move the step.
 * - With ignoreTouchTimeWindow = 0 (fast touch mode), swiping over a step
 *   moves the step when moving is enabled; when it is disabled, the swipe
 *   scrolls.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { Resolution, center, collect, fixture, rowSteps, scrollContainer, timelineOf } from './fixture';
import type { GanttElement, GanttStepElement } from './fixture';
import { canUseRealTouch, setTouchEmulation, swipe, withTimelySwipe } from './real-touch';

// Overflows both ways: 6 months of days in 400px, 15 rows in a 200px high gantt.
const props = { resolution: Resolution.Day, start: '2020-04-01', end: '2020-09-30', zone: 'UTC' };
const steps = Array.from({ length: 15 }, () => ({ attrs: { start: '2020-04-02T00:00:00', end: '2020-04-04T00:00:00' } }));
const options = { width: 400, style: '--gantt-element-height: 200px;' };

interface StepEventDetail {
  uid: string;
  newUid: string;
  start: string;
}

async function ganttWith(ignoreTouchTimeWindow: number, extra: Partial<GanttElement> = {}): Promise<GanttElement> {
  const gantt = await fixture({ ...props, ...extra }, steps, options);
  gantt.ignoreTouchTimeWindow = ignoreTouchTimeWindow;
  expect(gantt.isContentOverflowingHorizontally()).toBe(true);
  expect(gantt.isContentOverflowingVertically()).toBe(true);
  return gantt;
}

/** A point on the empty content background, right of the steps, relative to the viewport. */
function backgroundPoint(gantt: GanttElement): [number, number] {
  const r = scrollContainer(gantt).getBoundingClientRect();
  return [r.left + 300, r.top + 100];
}

function scrollTopOf(gantt: GanttElement): number {
  return scrollContainer(gantt).scrollTop;
}

function scrollLeftOf(gantt: GanttElement): number {
  return scrollContainer(gantt).scrollLeft;
}

describe.runIf(canUseRealTouch)('touch scrolling (real touch input)', () => {
  beforeAll(() => setTouchEmulation(true));
  afterAll(() => setTouchEmulation(false));

  describe.each([
    ['default (200ms)', 200],
    ['demo normal mode (100ms)', 100],
    ['fast touch mode (0ms)', 0],
  ])('background, ignoreTouchTimeWindow %s', (_, window) => {
    // A swipe counts as one only if it starts moving inside the ignore window.
    const timely = { max: window > 0 ? window : 1000 };

    test('swiping left scrolls the content horizontally', async () => {
      await withTimelySwipe(timely, async () => {
        const gantt = await ganttWith(window);
        const [x, y] = backgroundPoint(gantt);
        expect(document.elementFromPoint(x, y)).toBe(gantt);
        const result = await swipe(x, y, -150, 0);
        return {
          swipe: result,
          check: () => {
            expect(scrollLeftOf(gantt)).toBeGreaterThan(50);
            expect(scrollTopOf(gantt)).toBe(0);
          },
        };
      });
    });

    test('swiping up scrolls the content vertically', async () => {
      await withTimelySwipe(timely, async () => {
        const gantt = await ganttWith(window);
        const result = await swipe(...backgroundPoint(gantt), 0, -120);
        return { swipe: result, check: () => expect(scrollTopOf(gantt)).toBeGreaterThan(40) };
      });
    });

    test('the timeline follows horizontal scrolling', async () => {
      await withTimelySwipe(timely, async () => {
        const gantt = await ganttWith(window);
        const result = await swipe(...backgroundPoint(gantt), -150, 0);
        return {
          swipe: result,
          check: async () => {
            expect(scrollLeftOf(gantt)).toBeGreaterThan(50);
            await expect.poll(() => timelineOf(gantt).style.left).toBe(`-${scrollLeftOf(gantt)}px`);
          },
        };
      });
    });
  });

  describe.each([
    ['default (200ms)', 200],
    ['demo normal mode (100ms)', 100],
  ])('over a step, ignoreTouchTimeWindow %s', (_, window) => {
    test('swiping up scrolls the content and does not move the step', async () => {
      await withTimelySwipe({ max: window }, async () => {
        const gantt = await ganttWith(window);
        const moves = collect(gantt, 'ganttStepMove');
        const step = rowSteps(gantt)[3];
        const [x, y] = center(step);
        expect(document.elementFromPoint(x, y)).toBe(step);
        const result = await swipe(x, y, 0, -120);
        return {
          swipe: result,
          check: () => {
            expect(scrollTopOf(gantt)).toBeGreaterThan(40);
            expect(moves).toHaveLength(0);
            expect(rowSteps(gantt)[3]).toBe(step);
            expect(step.moving).toBeFalsy();
          },
        };
      });
    });

    test('swiping down scrolls back up', async () => {
      await withTimelySwipe({ max: window }, async () => {
        const gantt = await ganttWith(window);
        scrollContainer(gantt).scrollTop = 150;
        const moves = collect(gantt, 'ganttStepMove');
        const step = rowSteps(gantt)[8];
        const result = await swipe(...center(step), 0, 100);
        return {
          swipe: result,
          check: () => {
            expect(scrollTopOf(gantt)).toBeLessThan(110);
            expect(moves).toHaveLength(0);
          },
        };
      });
    });

    test('after a long press, swiping moves the step instead of scrolling', async () => {
      const gantt = await ganttWith(window);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const step = rowSteps(gantt)[3];
      const [x, y] = center(step);
      await swipe(x, y, 0, -60, { holdMs: window + 150 });
      expect(scrollTopOf(gantt)).toBe(0);
      await expect.poll(() => moves.length).toBe(1);
      expect(moves[0]).toMatchObject({ uid: '3', newUid: '1' });
    });

    test('swiping sideways scrolls the content horizontally and does not move the step', async () => {
      await withTimelySwipe({ max: window }, async () => {
        const gantt = await ganttWith(window);
        const moves = collect(gantt, 'ganttStepMove');
        const step = rowSteps(gantt)[3];
        const [x, y] = center(step);
        expect(document.elementFromPoint(x, y)).toBe(step);
        const result = await swipe(x, y, -150, 0);
        return {
          swipe: result,
          check: () => {
            expect(scrollLeftOf(gantt)).toBeGreaterThan(50);
            expect(moves).toHaveLength(0);
            expect(step.moving).toBeFalsy();
          },
        };
      });
    });

    test('swiping sideways scrolls back left', async () => {
      await withTimelySwipe({ max: window }, async () => {
        const gantt = await ganttWith(window);
        scrollContainer(gantt).scrollLeft = 150;
        await expect.poll(() => scrollLeftOf(gantt)).toBe(150);
        const moves = collect(gantt, 'ganttStepMove');
        // The steps are scrolled out of view; use one that is scrolled back into view.
        const step = rowSteps(gantt)[3];
        step.setAttribute('start', '2020-04-10T00:00:00');
        step.setAttribute('end', '2020-04-20T00:00:00');
        await expect.poll(() => document.elementFromPoint(...center(step))).toBe(step);
        const result = await swipe(...center(step), 100, 0);
        return {
          swipe: result,
          check: () => {
            expect(scrollLeftOf(gantt)).toBeLessThan(110);
            expect(moves).toHaveLength(0);
          },
        };
      });
    });

    test('after a long press, swiping sideways moves the step in time instead of scrolling', async () => {
      const gantt = await ganttWith(window);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const step = rowSteps(gantt)[3];
      const [x, y] = center(step);
      await swipe(x, y, 60, 0, { holdMs: window + 150 });
      expect(scrollLeftOf(gantt)).toBe(0);
      await expect.poll(() => moves.length).toBe(1);
      expect(moves[0]).toMatchObject({ uid: '3', newUid: '3' });
      expect(moves[0].start > '2020-04-02T00:00:00').toBe(true);
    });
  });

  describe('over a step, fast touch mode (ignoreTouchTimeWindow = 0)', () => {
    test('swiping up moves the step between rows instead of scrolling', async () => {
      await withTimelySwipe({}, async () => {
        const gantt = await ganttWith(0);
        const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
        const result = await swipe(...center(rowSteps(gantt)[3]), 0, -60);
        return {
          swipe: result,
          check: async () => {
            expect(scrollTopOf(gantt)).toBe(0);
            await expect.poll(() => moves.length).toBe(1);
            expect(moves[0]).toMatchObject({ uid: '3', newUid: '1' });
          },
        };
      });
    });

    test('swiping sideways moves the step in time instead of scrolling', async () => {
      await withTimelySwipe({}, async () => {
        const gantt = await ganttWith(0);
        const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
        const result = await swipe(...center(rowSteps(gantt)[3]), 60, 0);
        return {
          swipe: result,
          check: async () => {
            expect(scrollLeftOf(gantt)).toBe(0);
            await expect.poll(() => moves.length).toBe(1);
            expect(moves[0]).toMatchObject({ uid: '3', newUid: '3' });
            expect(moves[0].start > '2020-04-02T00:00:00').toBe(true);
          },
        };
      });
    });

    test.each([
      ['movableSteps and movableStepsBetweenRows are false', { movableSteps: false, movableStepsBetweenRows: false }, false],
      ['the step is not movable', {}, true],
    ] as const)('swiping up scrolls when %s', async (_, ganttProps, stepNotMovable) => {
      await withTimelySwipe({}, async () => {
        const gantt = await ganttWith(0, ganttProps);
        const moves = collect(gantt, 'ganttStepMove');
        const step: GanttStepElement = rowSteps(gantt)[3];
        if (stepNotMovable) {
          step.movable = false;
          await step.updateComplete;
        }
        const result = await swipe(...center(step), 0, -120);
        return {
          swipe: result,
          check: () => {
            expect(scrollTopOf(gantt)).toBeGreaterThan(40);
            expect(moves).toHaveLength(0);
          },
        };
      });
    });
  });
});
