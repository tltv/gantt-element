/*
 * Touch interaction: tap, move, resize and cancel via touch events.
 *
 * Synthetic touch events need the Touch and TouchEvent constructors. Only
 * Chromium has them on desktop: WebKit's Touch constructor is illegal and
 * desktop Firefox has no touch events at all. These tests are skipped in
 * browsers that can't create touch events.
 *
 * Touch handling uses real time windows (defaults):
 * - ignoreTouchTimeWindow (200ms): a touch that moves or ends within it is
 *   treated as scrolling and ignored; a step becomes draggable only after it.
 * - tapTimeWindow (400ms): a touch released within it (and after the ignore
 *   window) is a tap.
 * - ignoreMouseEventsMaxTime (1000ms): emulated mouse events after a touch
 *   are ignored.
 *
 * With width 1200 and 30 days, one day is exactly 40px and a row is 30px.
 */
import { describe, expect, test } from 'vitest';
import { APRIL_2020, Resolution, center, click, collect, content, fixture, frames, rowSteps, waitForGantt } from './fixture';
import type { GanttElement, GanttStepElement } from './fixture';

function canCreateTouchEvents(): boolean {
  try {
    const touch = new Touch({ identifier: 0, target: document.body });
    new TouchEvent('touchstart', { touches: [touch] });
    return true;
  } catch {
    return false;
  }
}

const DAY_PX = 40;
const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'Europe/Helsinki' };
const steps = [
  { attrs: { start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00', caption: 'A' } },
  { attrs: { start: '2020-04-12T00:00:00', end: '2020-04-15T00:00:00', caption: 'B' } },
];

/** After the ignore window, inside the tap window. */
const TAP_HOLD = 280;
/** After the tap window: a long press that starts a move/resize. */
const LONG_PRESS = 480;

interface StepEventDetail {
  uid: string;
  newUid?: string;
  start: string;
  end: string;
  step: GanttStepElement;
  event: Event;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Asserts a wall time is at most a second early (positions map to dates 1 ms early, see events tests). */
function expectWallNear(actual: string, expected: string) {
  const diff = Date.parse(`${expected}Z`) - Date.parse(`${actual}Z`);
  expect(diff, `${actual} should be ${expected}`).toBeGreaterThanOrEqual(0);
  expect(diff, `${actual} should be ${expected}`).toBeLessThanOrEqual(1000);
}

/**
 * A single-finger touch gesture. Events are dispatched on the element the
 * touch started on, as browsers do.
 */
class Finger {
  private x: number;
  private y: number;

  constructor(
    private readonly target: Element,
    point: [number, number],
  ) {
    [this.x, this.y] = point;
  }

  private touch(): Touch {
    return new Touch({
      identifier: 1,
      target: this.target,
      clientX: this.x,
      clientY: this.y,
      pageX: this.x + window.scrollX,
      pageY: this.y + window.scrollY,
    });
  }

  private dispatch(type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', extraTouches: Touch[] = []): TouchEvent {
    const touch = this.touch();
    const active = type === 'touchend' || type === 'touchcancel' ? [] : [touch, ...extraTouches];
    const event = new TouchEvent(type, {
      bubbles: true,
      composed: true,
      cancelable: true,
      touches: active,
      targetTouches: active,
      changedTouches: [touch],
    });
    this.target.dispatchEvent(event);
    return event;
  }

  async start(extraTouches: Touch[] = []): Promise<void> {
    this.dispatch('touchstart', extraTouches);
    await frames(2); // steps forward touchstart to the gantt asynchronously
  }

  async moveBy(dx: number, dy: number, moves = 4): Promise<TouchEvent> {
    const [x0, y0] = [this.x, this.y];
    let event!: TouchEvent;
    for (let i = 1; i <= moves; i++) {
      this.x = x0 + (dx * i) / moves;
      this.y = y0 + (dy * i) / moves;
      event = this.dispatch('touchmove');
      await frames(1);
    }
    return event;
  }

  async end(): Promise<void> {
    this.dispatch('touchend');
    await frames(3);
  }

  async cancel(): Promise<void> {
    this.dispatch('touchcancel');
    await frames(3);
  }
}

/**
 * Collects errors thrown by event listeners (reported as window 'error'
 * events) instead of letting them fail the whole test run as unhandled.
 */
function catchListenerErrors(): { errors: string[]; dispose: () => void } {
  const errors: string[] = [];
  const listener = (e: ErrorEvent) => {
    errors.push(e.message);
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener('error', listener, { capture: true });
  return { errors, dispose: () => window.removeEventListener('error', listener, { capture: true }) };
}

function fingerOn(step: Element): Finger {
  return new Finger(step, center(step));
}

/** Finger on the empty content background at (x, y) relative to the content. */
function fingerOnBackground(gantt: GanttElement, x: number, y: number): Finger {
  const r = content(gantt).getBoundingClientRect();
  return new Finger(content(gantt), [r.left + x, r.top + y]);
}

function edges(el: Element) {
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, y: r.top + r.height / 2 };
}

describe.runIf(canCreateTouchEvents())('touch', () => {
  describe('tap', () => {
    test('tapping a step (held past the ignore window) dispatches ganttStepClick', async () => {
      const gantt = await fixture(props, steps);
      const clicks = collect<StepEventDetail>(gantt, 'ganttStepClick');
      const step = rowSteps(gantt)[0];
      const finger = fingerOn(step);
      await finger.start();
      await sleep(TAP_HOLD);
      await finger.end();
      expect(clicks).toHaveLength(1);
      expect(clicks[0]).toMatchObject({ uid: '0', start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00', clickCount: 1, step });
      expect(clicks[0].event).toBeInstanceOf(TouchEvent);
    });

    test('a quick tap within the ignore window is ignored', async () => {
      const gantt = await fixture(props, steps);
      const clicks = collect(gantt, 'ganttStepClick');
      const moves = collect(gantt, 'ganttStepMove');
      const finger = fingerOn(rowSteps(gantt)[0]);
      await finger.start();
      await finger.end();
      await sleep(TAP_HOLD);
      expect(clicks).toHaveLength(0);
      expect(moves).toHaveLength(0);
    });

    test('tapping the background dispatches ganttBackgroundClick', async () => {
      const gantt = await fixture(props, steps);
      const clicks = collect<{ index: number; date: string; event: Event }>(gantt, 'ganttBackgroundClick');
      const finger = fingerOnBackground(gantt, 20 * DAY_PX, 45);
      await finger.start();
      await sleep(TAP_HOLD);
      await finger.end();
      expect(clicks).toHaveLength(1);
      expect(clicks[0].index).toBe(1);
      expectWallNear(clicks[0].date, '2020-04-21T00:00:00');
    });

    test('a long touch fires no click, but getTargetAt() tells its target', async () => {
      const gantt = await fixture(props, steps);
      const clicks = ['ganttStepClick', 'ganttBackgroundClick'].map((type) => collect(gantt, type));
      const step = rowSteps(gantt)[1];
      const onStep = fingerOn(step);
      await onStep.start();
      await sleep(LONG_PRESS);
      expect(gantt.getTargetAt(...center(step))).toMatchObject({ index: 1, rowUid: '1', uid: '1', step });
      await onStep.end();

      const r = content(gantt).getBoundingClientRect();
      const onBackground = fingerOnBackground(gantt, 20 * DAY_PX, 45);
      await onBackground.start();
      await sleep(LONG_PRESS);
      expect(gantt.getTargetAt(r.left + 20 * DAY_PX, r.top + 45)).toMatchObject({ index: 1, rowUid: '1', uid: null });
      await onBackground.end();
      expect(clicks).toEqual([[], []]);
    });

    // Used to throw "RangeError: Invalid time value": an unmoved step has no
    // inline 'left', so the new date was calculated from parseInt('') = NaN.
    test('a long press without moving ends as a move to the same place', async () => {
      const gantt = await fixture(props, steps);
      const clicks = collect(gantt, 'ganttStepClick');
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const finger = fingerOn(rowSteps(gantt)[0]);
      await finger.start();
      await sleep(LONG_PRESS);
      const uncaught = catchListenerErrors();
      try {
        await finger.end();
      } finally {
        uncaught.dispose();
      }
      expect(uncaught.errors).toEqual([]);
      expect(clicks).toHaveLength(0);
      expect(moves).toHaveLength(1);
      expect(moves[0]).toMatchObject({ uid: '0', newUid: '0' });
      expectWallNear(moves[0].start, '2020-04-05T00:00:00');
    });

    test('mouse events right after a touch are ignored', async () => {
      const gantt = await fixture(props, steps);
      const clicks = collect(gantt, 'ganttStepClick');
      const step = rowSteps(gantt)[0];
      const finger = fingerOn(step);
      await finger.start();
      await sleep(TAP_HOLD);
      await finger.end();
      expect(clicks).toHaveLength(1);
      await click(...center(step)); // emulated mouse events
      expect(clicks).toHaveLength(1);
    });

    test('mouse events work again a second after a touch', async () => {
      const gantt = await fixture(props, steps);
      gantt.ignoreMouseEventsMaxTime = 200;
      const clicks = collect(gantt, 'ganttStepClick');
      const step = rowSteps(gantt)[0];
      const finger = fingerOn(step);
      await finger.start();
      await sleep(TAP_HOLD);
      await finger.end();
      await sleep(300);
      await click(...center(step));
      expect(clicks).toHaveLength(2);
    });
  });

  describe('touching state', () => {
    test('touching is set after the ignore window and cleared on touchend', async () => {
      const gantt = await fixture(props, steps);
      const finger = fingerOn(rowSteps(gantt)[0]);
      await finger.start();
      expect(gantt.touching).toBe(false);
      await sleep(TAP_HOLD);
      expect(gantt.touching).toBe(true);
      await gantt.updateComplete;
      expect(gantt.hasAttribute('touching')).toBe(true);
      await finger.end();
      expect(gantt.touching).toBe(false);
    });

    test('touching starts at once on the background', async () => {
      const gantt = await fixture(props, steps);
      const finger = fingerOnBackground(gantt, 20 * DAY_PX, 45);
      await finger.start();
      expect(gantt.touching).toBe(true);
      await finger.end();
      expect(gantt.touching).toBe(false);
    });

    test('multi-touch is ignored', async () => {
      const gantt = await fixture(props, steps);
      const clicks = collect(gantt, 'ganttStepClick');
      const step = rowSteps(gantt)[0];
      const finger = fingerOn(step);
      const other = new Touch({ identifier: 2, target: step, clientX: 1, clientY: 1, pageX: 1, pageY: 1 });
      await finger.start([other]);
      await sleep(TAP_HOLD);
      expect(gantt.touching).toBe(false);
      await finger.end();
      expect(clicks).toHaveLength(0);
    });
  });

  describe('move', () => {
    test('long press and drag moves a step and dispatches ganttStepMove', async () => {
      const gantt = await fixture(props, steps);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const step = rowSteps(gantt)[0];
      const finger = fingerOn(step);
      await finger.start();
      await sleep(LONG_PRESS);
      await finger.moveBy(2 * DAY_PX, 0);
      await finger.end();
      expect(moves).toHaveLength(1);
      expect(moves[0]).toMatchObject({ uid: '0', newUid: '0', step });
      expect(moves[0].event).toBeInstanceOf(TouchEvent);
      expectWallNear(moves[0].start, '2020-04-07T00:00:00');
      expectWallNear(moves[0].end, '2020-04-12T00:00:00');
    });

    test('drag after the ignore window but inside the tap window moves the step', async () => {
      const gantt = await fixture(props, steps);
      const clicks = collect(gantt, 'ganttStepClick');
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const finger = fingerOn(rowSteps(gantt)[0]);
      await finger.start();
      await sleep(TAP_HOLD);
      await finger.moveBy(DAY_PX, 0);
      await finger.end();
      expect(clicks).toHaveLength(0);
      expect(moves).toHaveLength(1);
      expectWallNear(moves[0].start, '2020-04-06T00:00:00');
    });

    test('touchmove during a drag is prevented (no scrolling or emulated mouse events)', async () => {
      const gantt = await fixture(props, steps);
      const finger = fingerOn(rowSteps(gantt)[0]);
      await finger.start();
      await sleep(LONG_PRESS);
      const event = await finger.moveBy(DAY_PX, 0);
      expect(event.defaultPrevented).toBe(true);
      await finger.end();
    });

    test('on the background, moving within the ignore window is treated as scrolling', async () => {
      const gantt = await fixture(props, steps);
      const clicks = collect(gantt, 'ganttBackgroundClick');
      const finger = fingerOnBackground(gantt, 20 * DAY_PX, 45);
      await finger.start();
      expect(gantt.touching).toBe(true);
      const event = await finger.moveBy(0, 10, 1);
      expect(event.defaultPrevented).toBe(true);
      expect(gantt.touching).toBe(false);
      await sleep(TAP_HOLD);
      await finger.end();
      expect(clicks).toHaveLength(0);
    });

    test('on a step, moving within the ignore window is treated as scrolling', async () => {
      const gantt = await fixture(props, steps);
      const moves = collect(gantt, 'ganttStepMove');
      const step = rowSteps(gantt)[0];
      const before = edges(step);
      const finger = fingerOn(step);
      await finger.start();
      await finger.moveBy(2 * DAY_PX, 0, 1);
      await sleep(LONG_PRESS);
      await finger.moveBy(2 * DAY_PX, 0);
      await finger.end();
      expect(moves).toHaveLength(0);
      expect(edges(step).left).toBeCloseTo(before.left, 0);
      expect(gantt.touching).toBe(false);
    });

    test('on a step, an early move lets the browser scroll (not prevented)', async () => {
      const gantt = await fixture(props, steps);
      const finger = fingerOn(rowSteps(gantt)[0]);
      await finger.start();
      const event = await finger.moveBy(0, 10, 1);
      expect(event.defaultPrevented).toBe(false);
      await finger.end();
    });

    test('dragging down one row moves the step between rows', async () => {
      const gantt = await fixture(props, steps);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const [a, b] = rowSteps(gantt);
      const finger = fingerOn(a);
      await finger.start();
      await sleep(LONG_PRESS);
      await finger.moveBy(0, 30);
      await finger.end();
      await waitForGantt(gantt);
      await expect.poll(() => moves.length).toBe(1);
      expect(moves[0]).toMatchObject({ uid: '0', newUid: '1' });
      expect(rowSteps(gantt)).toEqual([b, a]);
    });

    test('touchcancel cancels the move', async () => {
      const gantt = await fixture(props, steps);
      const moves = collect(gantt, 'ganttStepMove');
      const step = rowSteps(gantt)[0];
      const finger = fingerOn(step);
      await finger.start();
      await sleep(LONG_PRESS);
      await finger.moveBy(2 * DAY_PX, 0);
      await finger.cancel();
      expect(moves).toHaveLength(0);
      expect(step.start.toISOString()).toBe('2020-04-04T21:00:00.000Z');
      expect(step.moving).toBe(false);
      expect(gantt.touching).toBe(false);
    });

    test('move element is shown while dragging and hidden after', async () => {
      const gantt = await fixture(props, steps);
      const moveElement = gantt.shadowRoot!.getElementById('mv-el') as HTMLElement;
      const finger = fingerOn(rowSteps(gantt)[0]);
      await finger.start();
      await sleep(LONG_PRESS);
      await finger.moveBy(DAY_PX, 0);
      expect(moveElement.style.display).toBe('');
      await finger.end();
      expect(moveElement.style.display).toBe('none');
    });
  });

  describe('resize', () => {
    test('long press on the right edge and drag resizes the step', async () => {
      const gantt = await fixture(props, steps);
      const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
      const moves = collect(gantt, 'ganttStepMove');
      const step = rowSteps(gantt)[0];
      const { right, y } = edges(step);
      const finger = new Finger(step, [right - 3, y]);
      await finger.start();
      await sleep(LONG_PRESS);
      await finger.moveBy(DAY_PX, 0);
      await finger.end();
      expect(moves).toHaveLength(0);
      expect(resizes).toHaveLength(1);
      expectWallNear(resizes[0].start, '2020-04-05T00:00:00');
      expectWallNear(resizes[0].end, '2020-04-11T00:00:00');
    });

    test('long press on the left edge and drag resizes the start', async () => {
      const gantt = await fixture(props, steps);
      const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
      const step = rowSteps(gantt)[0];
      const { left, y } = edges(step);
      const finger = new Finger(step, [left + 3, y]);
      await finger.start();
      await sleep(LONG_PRESS);
      await finger.moveBy(-DAY_PX, 0);
      await finger.end();
      expect(resizes).toHaveLength(1);
      expectWallNear(resizes[0].start, '2020-04-04T00:00:00');
      expectWallNear(resizes[0].end, '2020-04-10T00:00:00');
    });
  });
});

/*
 * Fast touch mode (the demo's "ganttfasttouchmode" checkbox) sets
 * ignoreTouchTimeWindow = 0: no scroll detection, so taps and drags react
 * at once, at the expense of scrolling by touch over the content area.
 * The demo's normal mode uses ignoreTouchTimeWindow = 100.
 */
describe.runIf(canCreateTouchEvents())('fast touch mode (ignoreTouchTimeWindow = 0)', () => {
  async function fastFixture() {
    const gantt = await fixture(props, steps);
    gantt.ignoreTouchTimeWindow = 0;
    return gantt;
  }

  test('a quick tap on a step dispatches ganttStepClick', async () => {
    const gantt = await fastFixture();
    const clicks = collect<StepEventDetail>(gantt, 'ganttStepClick');
    const step = rowSteps(gantt)[0];
    const finger = fingerOn(step);
    await finger.start();
    await finger.end();
    expect(clicks).toHaveLength(1);
    expect(clicks[0]).toMatchObject({ uid: '0', start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00', step });
  });

  test('a quick tap on the background dispatches ganttBackgroundClick', async () => {
    const gantt = await fastFixture();
    const clicks = collect<{ index: number; date: string }>(gantt, 'ganttBackgroundClick');
    const finger = fingerOnBackground(gantt, 20 * DAY_PX, 45);
    await finger.start();
    await finger.end();
    expect(clicks).toHaveLength(1);
    expect(clicks[0].index).toBe(1);
    expectWallNear(clicks[0].date, '2020-04-21T00:00:00');
  });

  test('touching is set at once on a step', async () => {
    const gantt = await fastFixture();
    const finger = fingerOn(rowSteps(gantt)[0]);
    await finger.start();
    expect(gantt.touching).toBe(true);
    await finger.end();
    expect(gantt.touching).toBe(false);
  });

  test('dragging at once moves the step (released after the tap window)', async () => {
    const gantt = await fastFixture();
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    const finger = fingerOn(step);
    await finger.start();
    const event = await finger.moveBy(2 * DAY_PX, 0);
    expect(event.defaultPrevented).toBe(true); // no scrolling over a step
    expect(step.moving).toBe(true);
    await sleep(LONG_PRESS);
    await finger.end();
    expect(moves).toHaveLength(1);
    expectWallNear(moves[0].start, '2020-04-07T00:00:00');
    expectWallNear(moves[0].end, '2020-04-12T00:00:00');
  });

  test('the first touchmove on a step is prevented (scrolling over steps does not work)', async () => {
    const gantt = await fastFixture();
    const finger = fingerOn(rowSteps(gantt)[0]);
    await finger.start();
    const event = await finger.moveBy(0, 10, 1);
    expect(event.defaultPrevented).toBe(true);
    await finger.end();
  });

  test('dragging at once resizes the step from its edge', async () => {
    const gantt = await fastFixture();
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const step = rowSteps(gantt)[0];
    const { right, y } = edges(step);
    const finger = new Finger(step, [right - 3, y]);
    await finger.start();
    await finger.moveBy(DAY_PX, 0);
    await sleep(LONG_PRESS);
    await finger.end();
    expect(resizes).toHaveLength(1);
    expectWallNear(resizes[0].end, '2020-04-11T00:00:00');
  });

  test('dragging on the background is not treated as scrolling (no cancel)', async () => {
    const gantt = await fastFixture();
    const finger = fingerOnBackground(gantt, 20 * DAY_PX, 45);
    await finger.start();
    const event = await finger.moveBy(0, 10, 1);
    expect(event.defaultPrevented).toBe(false); // the browser may still scroll
    expect(gantt.touching).toBe(true);
    await finger.end();
  });

  // Used to be reported as a tap, leaving the step at the dragged position.
  test('a quick drag released inside the tap window moves the step', async () => {
    const gantt = await fastFixture();
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const finger = fingerOn(rowSteps(gantt)[0]);
    await finger.start();
    await finger.moveBy(2 * DAY_PX, 0);
    await finger.end();
    expect(moves).toHaveLength(1);
    expectWallNear(moves[0].start, '2020-04-07T00:00:00');
  });
});

describe.runIf(canCreateTouchEvents())("demo's normal touch mode (ignoreTouchTimeWindow = 100)", () => {
  test('a tap held 150ms dispatches ganttStepClick', async () => {
    const gantt = await fixture(props, steps);
    gantt.ignoreTouchTimeWindow = 100;
    const clicks = collect(gantt, 'ganttStepClick');
    const finger = fingerOn(rowSteps(gantt)[0]);
    await finger.start();
    await sleep(150);
    await finger.end();
    expect(clicks).toHaveLength(1);
  });

  test('a tap released within 100ms is ignored', async () => {
    const gantt = await fixture(props, steps);
    gantt.ignoreTouchTimeWindow = 100;
    const clicks = collect(gantt, 'ganttStepClick');
    const finger = fingerOn(rowSteps(gantt)[0]);
    await finger.start();
    await finger.end();
    expect(clicks).toHaveLength(0);
  });
});
