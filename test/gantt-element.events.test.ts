/*
 * Mouse interaction: click, move and resize of steps, and the events the
 * gantt dispatches. Dates in event details are wall times in the gantt zone.
 *
 * Mouse events are synthesized and dispatched on the element under the
 * point. Touch interaction is tested in gantt-element.touch.test.ts.
 *
 * With width 1200 and 30 days, one day is exactly 40px and a row is 30px.
 */
import { describe, expect, test } from 'vitest';
import {
  APRIL_2020,
  Resolution,
  center,
  click,
  collect,
  content,
  drag,
  fixture,
  frames,
  macrotask,
  mouse,
  rowSteps,
  waitForGantt,
} from './fixture';
import type { GanttElement } from './fixture';
import { GanttStepElement } from '../src/gantt-step-element';

const DAY_PX = 40;
/** Offset of a sub-step moved over another row. */
const SUB_OFFSET = GanttStepElement.SUBSTEP_MOVE_OFFSET;
const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'Europe/Helsinki' };
const steps = [
  { attrs: { start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00', caption: 'A' } },
  { attrs: { start: '2020-04-12T00:00:00', end: '2020-04-15T00:00:00', caption: 'B' } },
];

interface StepEventDetail {
  uid: string;
  newUid?: string;
  start: string;
  end: string;
  step: GanttStepElement;
  event: Event;
}

interface BackgroundClickDetail {
  index: number | null;
  date: string;
  event: Event;
}

/** Milliseconds of a wall time string "yyyy-MM-ddTHH:mm:ss" (compared as UTC). */
function wallMs(wall: string): number {
  return Date.parse(`${wall}Z`);
}

/**
 * Asserts an event detail. Dates (start, end, date) may be up to a minute
 * early: resized end dates are calculated from the step's rendered width, and
 * WebKit rounds layout to 1/64 px (about 34 s at 40 px per day).
 */
function expectDetail(detail: object, expected: Record<string, unknown>) {
  const actual = detail as Record<string, unknown>;
  for (const [key, value] of Object.entries(expected)) {
    if (key === 'start' || key === 'end' || key === 'date') {
      expectWallNear(actual[key] as string, value as string, key);
    } else if (typeof value === 'object' && value !== null) {
      expect(actual[key], key).toBe(value);
    } else {
      expect(actual[key], key).toEqual(value);
    }
  }
}

function expectWallNear(actual: string, expected: string, label = 'date') {
  const diff = wallMs(expected) - wallMs(actual);
  expect(diff, `${label}: ${actual} should be ${expected}`).toBeGreaterThanOrEqual(0);
  expect(diff, `${label}: ${actual} should be ${expected}`).toBeLessThanOrEqual(60_000);
}


function edges(el: Element) {
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, y: r.top + r.height / 2 };
}

/** Point in the content area, relative to the content's top-left corner. */
function contentPoint(gantt: GanttElement, x: number, y: number): [number, number] {
  const r = content(gantt).getBoundingClientRect();
  return [r.left + x, r.top + y];
}

describe('click', () => {
  test('clicking a step dispatches ganttStepClick', async () => {
    const gantt = await fixture(props, steps);
    const clicks = collect<StepEventDetail>(gantt, 'ganttStepClick');
    const step = rowSteps(gantt)[0];
    await click(...center(step));
    expect(clicks).toHaveLength(1);
    expectDetail(clicks[0], { uid: '0', start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00', step });
    expect(clicks[0].event).toBeInstanceOf(MouseEvent);
  });

  test('clicking a step does not change it', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    const before = edges(step);
    await click(...center(step));
    expect(moves).toHaveLength(0);
    expect(step.start.toISOString()).toBe('2020-04-04T21:00:00.000Z');
    expect(edges(step).left).toBeCloseTo(before.left, 0);
    expect(step.moving).toBeFalsy();
    expect(step.resizing).toBeFalsy();
  });

  test('clicking the background dispatches ganttBackgroundClick with row index and date', async () => {
    const gantt = await fixture(props, steps);
    const clicks = collect<BackgroundClickDetail>(gantt, 'ganttBackgroundClick');
    await click(...contentPoint(gantt, 2.5 * DAY_PX, 45));
    expect(clicks).toHaveLength(1);
    expectDetail(clicks[0], { index: 1, date: '2020-04-03T12:00:00' });
  });

  test('clicking below the rows gives a null index', async () => {
    const gantt = await fixture(props, steps, { style: '--gantt-element-height: 300px;' });
    const clicks = collect<BackgroundClickDetail>(gantt, 'ganttBackgroundClick');
    await click(...contentPoint(gantt, 10 * DAY_PX, 150));
    expect(clicks).toHaveLength(1);
    expectDetail(clicks[0], { index: null, date: '2020-04-11T00:00:00' });
  });

  test('background click date is in the gantt zone', async () => {
    const gantt = await fixture({ ...props, zone: 'America/New_York' }, steps);
    const clicks = collect<BackgroundClickDetail>(gantt, 'ganttBackgroundClick');
    await click(...contentPoint(gantt, 1.25 * DAY_PX, 10));
    expectDetail(clicks[0], { index: 0, date: '2020-04-02T06:00:00' });
  });

  test('background click date is right inside a positioned, offset ancestor', async () => {
    const gantt = await fixture(props, steps, { containerStyle: 'position: relative; margin-left: 100px;' });
    const clicks = collect<BackgroundClickDetail>(gantt, 'ganttBackgroundClick');
    await click(...contentPoint(gantt, 2.5 * DAY_PX, 45));
    expectDetail(clicks[0], { index: 1, date: '2020-04-03T12:00:00' });
  });
});

describe('inside a positioned, offset and scrolled ancestor', () => {
  const containerStyle = 'position: relative; margin: 60px 0 0 100px;';

  test('resizing from the left edge is detected', async () => {
    const gantt = await fixture(props, steps, { containerStyle });
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const step = rowSteps(gantt)[0];
    const { left, y } = edges(step);
    await drag(left + 3, y, -DAY_PX, 0);
    expect(resizes).toHaveLength(1);
    expectDetail(resizes[0], { start: '2020-04-04T00:00:00', end: '2020-04-10T00:00:00' });
  });

  test('moving between rows finds the right row', async () => {
    const gantt = await fixture(props, steps, { containerStyle });
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    await drag(...center(rowSteps(gantt)[0]), 0, 30);
    await expect.poll(() => moves.length).toBe(1);
    expectDetail(moves[0], { uid: '0', newUid: '1' });
  });

  test('background click inside a scrolled ancestor', async () => {
    const outer = document.createElement('div');
    outer.style.cssText = 'height: 300px; overflow: auto;';
    outer.innerHTML = '<div style="height: 200px"></div>';
    document.body.appendChild(outer);
    const gantt = await fixture(props, steps);
    outer.appendChild(gantt.parentElement!);
    outer.insertAdjacentHTML('beforeend', '<div style="height: 400px"></div>');
    await waitForGantt(gantt);
    outer.scrollTop = 150;
    await frames(2);
    expect(outer.scrollTop).toBe(150);
    const clicks = collect<BackgroundClickDetail>(gantt, 'ganttBackgroundClick');
    await click(...contentPoint(gantt, 2.5 * DAY_PX, 45));
    expectDetail(clicks[0], { index: 1, date: '2020-04-03T12:00:00' });
  });
});

describe('move', () => {
  test('dragging a step horizontally moves it and dispatches ganttStepMove', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    await drag(...center(step), 2 * DAY_PX, 0);
    expect(moves).toHaveLength(1);
    expectDetail(moves[0], { uid: '0', newUid: '0', start: '2020-04-07T00:00:00', end: '2020-04-12T00:00:00', step });
  });

  test('moved step gets the new dates and attributes', async () => {
    const gantt = await fixture(props, steps);
    const step = rowSteps(gantt)[0];
    await drag(...center(step), -DAY_PX, 0);
    await step.updateComplete;
    expect(Date.parse('2020-04-03T21:00:00.000Z') - step.start.getTime()).toBeLessThanOrEqual(1);
    expectWallNear(step.getAttribute('start')!, '2020-04-04T00:00:00');
    expectWallNear(step.getAttribute('end')!, '2020-04-09T00:00:00');
    expect(step.moving).toBe(false);
  });

  test('moved step is rendered at the new position', async () => {
    const gantt = await fixture(props, steps);
    const step = rowSteps(gantt)[0];
    const before = edges(step);
    await drag(...center(step), 3 * DAY_PX, 0);
    await waitForGantt(gantt);
    expect(edges(step).left).toBeCloseTo(before.left + 3 * DAY_PX, 0);
    expect(edges(step).y).toBeCloseTo(before.y, 0);
  });

  test('moving by a fraction of a day gives fractional dates', async () => {
    const gantt = await fixture(props, steps);
    const step = rowSteps(gantt)[0];
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    await drag(...center(step), DAY_PX / 4, 0);
    expectDetail(moves[0], { start: '2020-04-05T06:00:00', end: '2020-04-10T06:00:00' });
  });

  // Was reported as 23:59:59 before tltv-timeline-element 1.1.1 (positions mapped to dates 1 ms early).
  test('moving a step by whole days reports whole-day dates', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    await drag(...center(rowSteps(gantt)[0]), 2 * DAY_PX, 0);
    expect(moves[0]).toMatchObject({ start: '2020-04-07T00:00:00', end: '2020-04-12T00:00:00' });
  });

  // The end must not be calculated from the rendered width: WebKit rounds
  // layout to 1/64 px, which made the step about 34 s shorter on each move.
  test('moving keeps the step duration', async () => {
    const gantt = await fixture(props, steps);
    const step = rowSteps(gantt)[0];
    const duration = step.end.getTime() - step.start.getTime();
    await drag(...center(step), 2 * DAY_PX, 0);
    expect(Math.abs(step.end.getTime() - step.start.getTime() - duration)).toBeLessThan(1000);
  });

  test('movableSteps=false: horizontal drag dispatches ganttStepMove with unchanged dates', async () => {
    const gantt = await fixture({ ...props, movableSteps: false }, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    await drag(...center(step), 2 * DAY_PX, 0);
    expect(moves).toHaveLength(1);
    expectDetail(moves[0], { uid: '0', newUid: '0', start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00' });
  });

  test('movableSteps=false and movableStepsBetweenRows=false: drag does nothing', async () => {
    const gantt = await fixture({ ...props, movableSteps: false, movableStepsBetweenRows: false }, steps);
    const moves = collect(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    const before = edges(step);
    await drag(...center(step), 2 * DAY_PX, 30);
    expect(moves).toHaveLength(0);
    expect(edges(step).left).toBeCloseTo(before.left, 0);
  });

  test('step movable=false: drag does nothing', async () => {
    const gantt = await fixture(props, [{ attrs: { ...steps[0].attrs }, props: { movable: false } }, steps[1]]);
    const moves = collect(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    const before = edges(step);
    await drag(...center(step), 2 * DAY_PX, 0);
    expect(moves).toHaveLength(0);
    expect(step.start.toISOString()).toBe('2020-04-04T21:00:00.000Z');
    expect(edges(step).left).toBeCloseTo(before.left, 0);
  });

  test('releasing the mouse outside the gantt cancels the move', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    const before = edges(step);
    await drag(...center(step), 2 * DAY_PX, 0, { upTarget: document.body });
    expect(moves).toHaveLength(0);
    expect(step.start.toISOString()).toBe('2020-04-04T21:00:00.000Z');
    expect(edges(step).left).toBeCloseTo(before.left, 0);
    expect(step.moving).toBe(false);
  });
});

describe('move between rows', () => {
  test('dragging a step down one row moves it after the next step', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const [a, b] = rowSteps(gantt);
    await drag(...center(a), 0, 30);
    await waitForGantt(gantt);
    await expect.poll(() => moves.length).toBe(1);
    expectDetail(moves[0], { uid: '0', newUid: '1', start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00', step: a });
    expect(rowSteps(gantt)).toEqual([b, a]);
  });

  test('ganttStepMove is dispatched after the DOM and positions are updated', async () => {
    const gantt = await fixture(props, steps);
    const [a, b] = rowSteps(gantt);
    const seen: { order: GanttStepElement[]; position: number }[] = [];
    gantt.addEventListener('ganttStepMove', () => seen.push({ order: rowSteps(gantt), position: a.position }));
    await drag(...center(a), 0, 30);
    await expect.poll(() => seen.length).toBe(1);
    expect(seen[0]).toEqual({ order: [b, a], position: 1 });
  });

  test('rows are laid out again after the move', async () => {
    const gantt = await fixture(props, steps);
    const [a, b] = rowSteps(gantt);
    await drag(...center(a), 0, 30);
    await waitForGantt(gantt);
    await expect.poll(() => [b.style.top, a.style.top]).toEqual(['0px', '30px']);
  });

  test.each([
    ['down', 0, 30],
    ['up', 1, -30],
  ])('rows are laid out in the new order on drop when moving %s', async (_, index, dy) => {
    const gantt = await fixture(props, steps);
    const [a, b] = rowSteps(gantt);
    const moved = rowSteps(gantt)[index];
    const [x, y] = center(moved);
    mouse('mousedown', x, y, { target: moved });
    await frames(3);
    mouse('mousemove', x, y + dy, { target: moved });
    await frames(1);
    mouse('mouseup', x, y + dy, { target: moved });
    // synchronously, before slotchange: no frame with the rows in old positions
    expect([b.style.top, a.style.top]).toEqual(['0px', '30px']);
    await waitForGantt(gantt);
  });

  test('dragging diagonally moves between rows and in time', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const [a] = rowSteps(gantt);
    await drag(...center(a), DAY_PX, 30);
    await expect.poll(() => moves.length).toBe(1);
    expectDetail(moves[0], { uid: '0', newUid: '1', start: '2020-04-06T00:00:00', end: '2020-04-11T00:00:00' });
  });

  test('movableStepsBetweenRows=false: vertical drag keeps the row', async () => {
    const gantt = await fixture({ ...props, movableStepsBetweenRows: false }, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const [a, b] = rowSteps(gantt);
    await drag(...center(a), 0, 30);
    await waitForGantt(gantt);
    expect(moves).toHaveLength(1);
    expectDetail(moves[0], { uid: '0', newUid: '0' });
    expect(rowSteps(gantt)).toEqual([a, b]);
    expect(a.style.top).toBe('0px');
  });

  test('posponedMoveDOMChanges: event is dispatched at once and the DOM is left to the handler', async () => {
    const gantt = await fixture(props, steps);
    gantt.posponedMoveDOMChanges = true;
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const [a, b] = rowSteps(gantt);
    await drag(...center(a), 0, 30);
    expect(moves).toHaveLength(1);
    expectDetail(moves[0], { uid: '0', newUid: '1' });
    expect(rowSteps(gantt)).toEqual([a, b]);
    expect(a.style.pointerEvents).toBe('none');
  });

  describe('posponedMoveDOMChanges: moving the last of three steps up to the first row', () => {
    const threeSteps = [
      ...steps,
      { attrs: { start: '2020-04-16T00:00:00', end: '2020-04-18T00:00:00', caption: 'C' } },
    ];

    /** Drags C to the first row, then returns synchronously after the mouseup, before slotchange. */
    async function dropCOnFirstRow(gantt: GanttElement) {
      const c = rowSteps(gantt)[2];
      const [x, y] = center(c);
      mouse('mousedown', x, y, { target: c });
      await frames(3);
      mouse('mousemove', x, y - 60, { target: c });
      await frames(1);
      mouse('mouseup', x, y - 60, { target: c });
    }

    const tops = (...s: GanttStepElement[]) => s.map(step => step.style.top);

    test('rows are shown in the new order at once, the DOM is left as is', async () => {
      const gantt = await fixture(props, threeSteps);
      gantt.posponedMoveDOMChanges = true;
      const [a, b, c] = rowSteps(gantt);
      await dropCOnFirstRow(gantt);
      expect(tops(c, a, b)).toEqual(['0px', '30px', '60px']);
      await waitForGantt(gantt);
      expect(rowSteps(gantt)).toEqual([a, b, c]);
      expect(tops(c, a, b)).toEqual(['0px', '30px', '60px']);
    });

    test('rows stay in place when the handler updates the DOM', async () => {
      const gantt = await fixture(props, threeSteps);
      gantt.posponedMoveDOMChanges = true;
      const [a, b, c] = rowSteps(gantt);
      await dropCOnFirstRow(gantt);
      await macrotask();
      gantt.insertBefore(c, a);
      expect(tops(c, a, b)).toEqual(['0px', '30px', '60px']);
      await waitForGantt(gantt);
      expect(rowSteps(gantt)).toEqual([c, a, b]);
      expect(tops(c, a, b)).toEqual(['0px', '30px', '60px']);
      expect(c.position).toBe(0);
    });

    test('rows are shown in the DOM order again when the handler keeps the old order', async () => {
      const gantt = await fixture(props, threeSteps);
      gantt.posponedMoveDOMChanges = true;
      const [a, b, c] = rowSteps(gantt);
      await dropCOnFirstRow(gantt);
      await macrotask();
      // e.g. gantt-flow rejecting the move re-adds the steps in the old order
      [a, b, c].forEach(step => gantt.appendChild(step));
      await waitForGantt(gantt);
      await expect.poll(() => tops(a, b, c)).toEqual(['0px', '30px', '60px']);
    });

    test('background click before the DOM is updated gives the shown row index', async () => {
      const gantt = await fixture(props, threeSteps);
      gantt.posponedMoveDOMChanges = true;
      const clicks = collect<BackgroundClickDetail>(gantt, 'ganttBackgroundClick');
      await dropCOnFirstRow(gantt);
      await waitForGantt(gantt);
      await click(...contentPoint(gantt, 2.5 * DAY_PX, 45));
      expect(clicks).toHaveLength(1);
      expectDetail(clicks[0], { index: 1 });
    });
  });
});

describe('move a branch between rows', () => {
  const liveProps = { ...props, liveRowReordering: true };
  // A > A1 > A2, B and C, uids in lower case
  const tree = [
    { attrs: { uid: 'a', start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00', caption: 'A' } },
    { attrs: { uid: 'a1', parentuid: 'a', start: '2020-04-06T00:00:00', end: '2020-04-08T00:00:00', caption: 'A1' } },
    { attrs: { uid: 'a2', parentuid: 'a1', start: '2020-04-07T00:00:00', end: '2020-04-09T00:00:00', caption: 'A2' } },
    { attrs: { uid: 'b', start: '2020-04-12T00:00:00', end: '2020-04-15T00:00:00', caption: 'B' } },
    { attrs: { uid: 'c', start: '2020-04-16T00:00:00', end: '2020-04-18T00:00:00', caption: 'C' } },
  ];
  const tops = (...s: GanttStepElement[]) => s.map(step => step.style.top);
  const uids = (s: GanttStepElement[]) => s.map(step => step.uid);
  /** Top and height of the dragged branch's outline, null when hidden. */
  const outline = (gantt: GanttElement) => {
    const el = gantt.shadowRoot!.getElementById('moving-branch')!;
    return el.style.display === 'none' ? null : [el.style.top, el.style.height];
  };

  /** Drags the step by dx, dy and returns synchronously after the last mousemove, before mouseup. */
  async function dragWithoutDrop(step: GanttStepElement, dx: number, dy: number): Promise<[number, number]> {
    const [x, y] = center(step);
    mouse('mousedown', x, y, { target: step });
    await frames(3);
    mouse('mousemove', x + dx, y + dy, { target: step });
    await frames(1);
    return [x + dx, y + dy];
  }

  test('while dragged, rows are shown in the order they get on drop', async () => {
    const gantt = await fixture(liveProps, tree);
    const [a, a1, a2, b, c] = rowSteps(gantt);
    const left = [a1.style.left, a2.style.left];
    await dragWithoutDrop(a, DAY_PX, 30);
    expect(tops(b, a, a1, a2, c)).toEqual(['0px', '30px', '60px', '90px', '120px']);
    // only the dragged step moves in time
    expect(a.style.left).toBe(`${4 * DAY_PX + DAY_PX}px`);
    expect([a1.style.left, a2.style.left]).toEqual(left);
    expect(a1.classList.contains('branch-moving')).toBe(true);
    expect(b.classList.contains('branch-moving')).toBe(false);
  });

  test('while dragged, the branch is outlined', async () => {
    const gantt = await fixture(liveProps, tree);
    const a = rowSteps(gantt)[0];
    expect(outline(gantt)).toBeNull();
    const [x, y] = await dragWithoutDrop(a, 0, 30);
    expect(outline(gantt)).toEqual(['30px', '90px']);
    mouse('mouseup', x, y, { target: a });
    await waitForGantt(gantt);
    expect(outline(gantt)).toBeNull();
  });

  test('a step without child rows is not outlined', async () => {
    const gantt = await fixture(liveProps, tree);
    await dragWithoutDrop(rowSteps(gantt)[3], 0, 30);
    expect(outline(gantt)).toBeNull();
  });

  test('dragging a step down one row moves its branch after the row below the branch', async () => {
    const gantt = await fixture(liveProps, tree);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const [a, a1, a2, b, c] = rowSteps(gantt);
    await drag(...center(a), DAY_PX, 30);
    await waitForGantt(gantt);
    await expect.poll(() => moves.length).toBe(1);
    expectDetail(moves[0], { uid: 'a', newUid: 'b', start: '2020-04-06T00:00:00', end: '2020-04-11T00:00:00' });
    expect(rowSteps(gantt)).toEqual([b, a, a1, a2, c]);
    await expect.poll(() => tops(b, a, a1, a2, c)).toEqual(['0px', '30px', '60px', '90px', '120px']);
    expect(a1.classList.contains('branch-moving')).toBe(false);
  });

  test('dragging a step down two rows moves its branch to the end', async () => {
    const gantt = await fixture(liveProps, tree);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const [a, a1, a2, b, c] = rowSteps(gantt);
    await drag(...center(a), 0, 60);
    await waitForGantt(gantt);
    await expect.poll(() => moves.length).toBe(1);
    expectDetail(moves[0], { uid: 'a', newUid: 'c' });
    expect(rowSteps(gantt)).toEqual([b, c, a, a1, a2]);
  });

  test('dragging up, rows are shown in the new order and back in the old one when dragged back', async () => {
    const gantt = await fixture(liveProps, [tree[3], tree[4], tree[0], tree[1], tree[2]]);
    const [b, c, a, a1, a2] = rowSteps(gantt);
    const [x, y] = await dragWithoutDrop(a, 0, -60);
    expect(tops(a, a1, a2, b, c)).toEqual(['0px', '30px', '60px', '90px', '120px']);
    mouse('mousemove', x, y + 30, { target: a });
    await frames(1);
    expect(tops(b, a, a1, a2, c)).toEqual(['0px', '30px', '60px', '90px', '120px']);
    mouse('mousemove', x, y + 60, { target: a });
    await frames(1);
    expect(tops(b, c, a, a1, a2)).toEqual(['0px', '30px', '60px', '90px', '120px']);
  });

  describe('to the bottom, below another branch', () => {
    // A > A1 > A2, B, X > X1 > X2
    const withBottomBranch = [
      ...tree.slice(0, 4),
      { attrs: { uid: 'x', start: '2020-04-16T00:00:00', end: '2020-04-18T00:00:00', caption: 'X' } },
      { attrs: { uid: 'x1', parentuid: 'x', start: '2020-04-16T00:00:00', end: '2020-04-17T00:00:00', caption: 'X1' } },
      { attrs: { uid: 'x2', parentuid: 'x1', start: '2020-04-17T00:00:00', end: '2020-04-18T00:00:00', caption: 'X2' } },
    ];

    test.each([
      ['just enough', 120],
      ['beyond the last row', 300],
    ])('dragged %s, the branch becomes the last', async (_, dy) => {
      const gantt = await fixture(liveProps, withBottomBranch);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const [a, a1, a2, b, x, x1, x2] = rowSteps(gantt);
      const [px, py] = await dragWithoutDrop(a, 0, dy);
      expect(tops(b, x, x1, x2, a, a1, a2)).toEqual(['0px', '30px', '60px', '90px', '120px', '150px', '180px']);
      mouse('mouseup', px, py, { target: a });
      await waitForGantt(gantt);
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'a', newUid: 'x2' });
      expect(rowSteps(gantt)).toEqual([b, x, x1, x2, a, a1, a2]);
    });

    test('dragged one row less, the branch goes between the bottom branch and the row above it', async () => {
      const gantt = await fixture(liveProps, withBottomBranch);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const [a, a1, a2, b, x, x1, x2] = rowSteps(gantt);
      await drag(...center(a), 0, 30);
      await waitForGantt(gantt);
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'a', newUid: 'b' });
      expect(rowSteps(gantt)).toEqual([b, a, a1, a2, x, x1, x2]);
    });

    test('the bottom branch can be moved to the top and back to the bottom', async () => {
      const gantt = await fixture(liveProps, withBottomBranch);
      const [a, a1, a2, b, x, x1, x2] = rowSteps(gantt);
      await drag(...center(x), 0, -120);
      await waitForGantt(gantt);
      await expect.poll(() => rowSteps(gantt)).toEqual([x, x1, x2, a, a1, a2, b]);
      await drag(...center(x), 0, 200);
      await waitForGantt(gantt);
      await expect.poll(() => rowSteps(gantt)).toEqual([a, a1, a2, b, x, x1, x2]);
    });
  });

  test('dragging a child step up moves it with its own branch only', async () => {
    const gantt = await fixture(liveProps, tree);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const [a, a1, a2, b, c] = rowSteps(gantt);
    await drag(...center(a1), 0, -30);
    await waitForGantt(gantt);
    await expect.poll(() => moves.length).toBe(1);
    expectDetail(moves[0], { uid: 'a1', newUid: 'a' });
    expect(rowSteps(gantt)).toEqual([a1, a2, a, b, c]);
  });

  test('a branch at the bottom stays in its row when dragged down', async () => {
    const gantt = await fixture(liveProps, [tree[3], tree[0], tree[1]]);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const [b, a, a1] = rowSteps(gantt);
    await drag(...center(a), 0, 30);
    await waitForGantt(gantt);
    await expect.poll(() => moves.length).toBe(1);
    expectDetail(moves[0], { uid: 'a', newUid: 'a' });
    expect(rowSteps(gantt)).toEqual([b, a, a1]);
    expect(tops(b, a, a1)).toEqual(['0px', '30px', '60px']);
  });

  test('released outside the gantt, the branch returns to its rows', async () => {
    const gantt = await fixture(liveProps, tree);
    const [a, a1, a2, b, c] = rowSteps(gantt);
    const [x, y] = await dragWithoutDrop(a, 0, 30);
    mouse('mouseup', x, y, { target: document.body });
    expect(tops(a, a1, a2, b, c)).toEqual(['0px', '30px', '60px', '90px', '120px']);
    expect(a1.classList.contains('branch-moving')).toBe(false);
  });

  test('posponedMoveDOMChanges: rows are shown in the new order at once, the DOM is left as is', async () => {
    const gantt = await fixture(liveProps, tree);
    gantt.posponedMoveDOMChanges = true;
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const [a, a1, a2, b, c] = rowSteps(gantt);
    const [x, y] = await dragWithoutDrop(a, 0, 30);
    mouse('mouseup', x, y, { target: a });
    expect(moves).toHaveLength(1);
    expectDetail(moves[0], { uid: 'a', newUid: 'b' });
    expect(tops(b, a, a1, a2, c)).toEqual(['0px', '30px', '60px', '90px', '120px']);
    await waitForGantt(gantt);
    expect(uids(rowSteps(gantt))).toEqual(['a', 'a1', 'a2', 'b', 'c']);
  });

  test('without parentUid only the dragged step moves', async () => {
    const flat = tree.map(({ attrs: { parentuid: _, ...attrs } }) => ({ attrs }));
    const gantt = await fixture(liveProps, flat);
    const [a, a1, a2, b, c] = rowSteps(gantt);
    await dragWithoutDrop(a, 0, 30);
    expect(tops(a1, a, a2, b, c)).toEqual(['0px', '30px', '60px', '90px', '120px']);
  });

  describe('single step', () => {
    test('while dragged, rows are shown in the order they get on drop', async () => {
      const gantt = await fixture(liveProps, [tree[0], tree[3], tree[4]]);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const [a, b, c] = rowSteps(gantt);
      const [x, y] = await dragWithoutDrop(a, 0, 60);
      expect(tops(b, c, a)).toEqual(['0px', '30px', '60px']);
      mouse('mousemove', x, y - 30, { target: a });
      await frames(1);
      expect(tops(b, a, c)).toEqual(['0px', '30px', '60px']);
      mouse('mouseup', x, y - 30, { target: a });
      await waitForGantt(gantt);
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'a', newUid: 'b' });
      expect(rowSteps(gantt)).toEqual([b, a, c]);
    });

    test('dragged up below the first row, it becomes the first', async () => {
      const gantt = await fixture(liveProps, [tree[0], tree[3], tree[4]]);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const [a, b, c] = rowSteps(gantt);
      await drag(...center(c), 0, -200);
      await waitForGantt(gantt);
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'c', newUid: 'a' });
      expect(rowSteps(gantt)).toEqual([c, a, b]);
    });

    test('dragged far below the last row, it becomes the last', async () => {
      const gantt = await fixture(liveProps, [tree[0], tree[3], tree[4]]);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const [a, b, c] = rowSteps(gantt);
      await drag(...center(a), 0, 300);
      await waitForGantt(gantt);
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'a', newUid: 'c' });
      expect(rowSteps(gantt)).toEqual([b, c, a]);
    });
  });

  describe('new parent', () => {
    // A > (A1, A2), B, C
    const siblings = [
      tree[0],
      { attrs: { uid: 'a1', parentuid: 'a', start: '2020-04-06T00:00:00', end: '2020-04-08T00:00:00', caption: 'A1' } },
      { attrs: { uid: 'a2', parentuid: 'a', start: '2020-04-07T00:00:00', end: '2020-04-09T00:00:00', caption: 'A2' } },
      tree[3],
      tree[4],
    ];
    const indicator = (gantt: GanttElement, id: string) => {
      const el = gantt.shadowRoot!.getElementById(id)!;
      return el.style.display === 'none' ? null : [el.style.top, el.style.height];
    };
    const siblingRows = (gantt: GanttElement) => [...gantt.shadowRoot!.getElementById('sibling-rows')!.children]
      .map(el => [(el as HTMLElement).style.top, (el as HTMLElement).style.height]);

    async function dragAndDrop(gantt: GanttElement, step: GanttStepElement, dy: number) {
      const [x, y] = await dragWithoutDrop(step, 0, dy);
      mouse('mouseup', x, y, { target: step });
      await waitForGantt(gantt);
    }

    test('a step dragged between a parent and its first child becomes the first child', async () => {
      const gantt = await fixture(liveProps, siblings);
      const moves = collect<StepEventDetail & { newParentUid: string }>(gantt, 'ganttStepMove');
      const [a, a1, a2, b] = rowSteps(gantt);
      await dragWithoutDrop(b, 0, -60);
      expect(uids(rowSteps(gantt).sort((s1, s2) => parseInt(s1.style.top) - parseInt(s2.style.top))))
        .toEqual(['a', 'b', 'a1', 'a2', 'c']);
      expect(b.getAttribute('new-parent')).toBe('child');
      expect(indicator(gantt, 'new-parent-row')).toEqual(['0px', '30px']);
      expect(indicator(gantt, 'new-parent-range')).toEqual(['30px', '30px']);
      // A1 and A2, the new siblings
      expect(siblingRows(gantt)).toEqual([['60px', '30px'], ['90px', '30px']]);
      const [x, y] = center(b);
      mouse('mouseup', x, y, { target: b });
      await waitForGantt(gantt);
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'b', newUid: 'a1', newParentUid: 'a' });
      expect(rowSteps(gantt)).toEqual([a, b, a1, a2, rowSteps(gantt)[4]]);
      expect(b.parentUid).toBe('a');
      expect(b.hasAttribute('new-parent')).toBe(false);
      expect(indicator(gantt, 'new-parent-row')).toBeNull();
      expect(indicator(gantt, 'new-parent-range')).toBeNull();
      expect(siblingRows(gantt)).toEqual([]);
    });

    test('a step dragged after the last child of a parent becomes its sibling', async () => {
      const gantt = await fixture(liveProps, siblings);
      const moves = collect<StepEventDetail & { newParentUid: string }>(gantt, 'ganttStepMove');
      const c = rowSteps(gantt)[4];
      await dragWithoutDrop(c, 0, -30);
      expect(c.getAttribute('new-parent')).toBe('child');
      // A's row, and the rows from it to C
      expect(indicator(gantt, 'new-parent-row')).toEqual(['0px', '30px']);
      expect(indicator(gantt, 'new-parent-range')).toEqual(['30px', '90px']);
      const [x, y] = center(c);
      mouse('mouseup', x, y, { target: c });
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'c', newUid: 'b', newParentUid: 'a' });
    });

    test('a child dragged to the bottom becomes a top-level step', async () => {
      const gantt = await fixture(liveProps, tree);
      const moves = collect<StepEventDetail & { newParentUid: string | null }>(gantt, 'ganttStepMove');
      const [a, a1, a2, b, c] = rowSteps(gantt);
      await dragWithoutDrop(a1, 0, 200);
      expect(a1.getAttribute('new-parent')).toBe('root');
      expect(a2.hasAttribute('new-parent')).toBe(false);
      expect(indicator(gantt, 'new-parent-row')).toBeNull();
      // top-level siblings are not highlighted
      expect(siblingRows(gantt)).toEqual([]);
      const [x, y] = center(a1);
      mouse('mouseup', x, y, { target: a1 });
      await waitForGantt(gantt);
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'a1', newUid: 'c', newParentUid: null });
      expect(rowSteps(gantt)).toEqual([a, b, c, a1, a2]);
      expect(a1.parentUid).toBeNull();
      expect(a2.parentUid).toBe('a1');
    });

    test('reordered among its siblings, a step keeps its parent and its siblings are highlighted', async () => {
      const gantt = await fixture(liveProps, siblings);
      const moves = collect<StepEventDetail & { newParentUid: string }>(gantt, 'ganttStepMove');
      const a2 = rowSteps(gantt)[2];
      await dragWithoutDrop(a2, 0, -30);
      expect(a2.hasAttribute('new-parent')).toBe(false);
      expect(indicator(gantt, 'new-parent-row')).toBeNull();
      // A1, moved below A2
      expect(siblingRows(gantt)).toEqual([['60px', '30px']]);
      const [x, y] = center(a2);
      mouse('mouseup', x, y, { target: a2 });
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'a2', newUid: 'a1', newParentUid: 'a' });
      expect(siblingRows(gantt)).toEqual([]);
    });

    test('reordered among top-level steps, no siblings are highlighted', async () => {
      const gantt = await fixture(liveProps, siblings);
      const [a, a1, a2, b, c] = rowSteps(gantt);
      await dragWithoutDrop(a, 0, 30);
      expect(tops(b, a, a1, a2, c)).toEqual(['0px', '30px', '60px', '90px', '120px']);
      expect(a.hasAttribute('new-parent')).toBe(false);
      expect(siblingRows(gantt)).toEqual([]);
    });

    test('a step left in its row keeps its parent', async () => {
      const gantt = await fixture(liveProps, siblings);
      const moves = collect<StepEventDetail & { newParentUid: string }>(gantt, 'ganttStepMove');
      await dragAndDrop(gantt, rowSteps(gantt)[2], 5);
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'a2', newUid: 'a2', newParentUid: 'a' });
    });

    test('posponedMoveDOMChanges: parentUid is left to the handler', async () => {
      const gantt = await fixture(liveProps, siblings);
      gantt.posponedMoveDOMChanges = true;
      const moves = collect<StepEventDetail & { newParentUid: string }>(gantt, 'ganttStepMove');
      const b = rowSteps(gantt)[3];
      await dragAndDrop(gantt, b, -60);
      expectDetail(moves[0], { uid: 'b', newParentUid: 'a' });
      expect(b.parentUid).toBeUndefined();
    });

    test('without liveRowReordering, no parent is decided', async () => {
      const gantt = await fixture(props, siblings);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      const b = rowSteps(gantt)[3];
      await dragWithoutDrop(b, 0, -60);
      expect(b.hasAttribute('new-parent')).toBe(false);
      const [x, y] = center(b);
      mouse('mouseup', x, y, { target: b });
      await expect.poll(() => moves.length).toBe(1);
      expect('newParentUid' in moves[0]).toBe(false);
    });
  });

  describe('without liveRowReordering', () => {
    test('the branch is drawn over the other rows, which stay in place', async () => {
      const gantt = await fixture(props, tree);
      const [a, a1, a2, b, c] = rowSteps(gantt);
      await dragWithoutDrop(a, 0, 30);
      expect(tops(a, a1, a2, b, c)).toEqual(['30px', '60px', '90px', '90px', '120px']);
      expect(a1.classList.contains('branch-moving')).toBe(true);
      expect(outline(gantt)).toEqual(['30px', '90px']);
    });

    test('a single step is drawn over the other rows', async () => {
      const gantt = await fixture(props, [tree[0], tree[3], tree[4]]);
      const [a, b, c] = rowSteps(gantt);
      await dragWithoutDrop(a, 0, 30);
      expect(tops(a, b, c)).toEqual(['30px', '30px', '60px']);
    });

    test.each([
      ['down one row', 30, 'b', ['b', 'a', 'a1', 'a2', 'c']],
      ['down two rows', 60, 'c', ['b', 'c', 'a', 'a1', 'a2']],
    ])('dragging a branch %s', async (_, dy, newUid, order) => {
      const gantt = await fixture(props, tree);
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      await drag(...center(rowSteps(gantt)[0]), 0, dy);
      await waitForGantt(gantt);
      await expect.poll(() => moves.length).toBe(1);
      expectDetail(moves[0], { uid: 'a', newUid });
      expect(uids(rowSteps(gantt))).toEqual(order);
    });

    test('released outside the gantt, the branch returns to its rows', async () => {
      const gantt = await fixture(props, tree);
      const [a, a1, a2, b, c] = rowSteps(gantt);
      const [x, y] = await dragWithoutDrop(a, 0, 30);
      mouse('mouseup', x, y, { target: document.body });
      expect(tops(a, a1, a2, b, c)).toEqual(['0px', '30px', '60px', '90px', '120px']);
    });
  });
});

describe('resize', () => {
  test('dragging the right edge resizes the end and dispatches ganttStepResize', async () => {
    const gantt = await fixture(props, steps);
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const moves = collect(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    const { right, y } = edges(step);
    await drag(right - 3, y, DAY_PX, 0);
    expect(moves).toHaveLength(0);
    expect(resizes).toHaveLength(1);
    expectDetail(resizes[0], { uid: '0', start: '2020-04-05T00:00:00', end: '2020-04-11T00:00:00', step });
    expectWallNear(step.getAttribute('end')!, '2020-04-11T00:00:00');
  });

  test('dragging the left edge resizes the start', async () => {
    const gantt = await fixture(props, steps);
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const step = rowSteps(gantt)[0];
    const { left, y } = edges(step);
    await drag(left + 3, y, -2 * DAY_PX, 0);
    expect(resizes).toHaveLength(1);
    expectDetail(resizes[0], { start: '2020-04-03T00:00:00', end: '2020-04-10T00:00:00' });
  });

  test('resized step is rendered with the new width', async () => {
    const gantt = await fixture(props, steps);
    const step = rowSteps(gantt)[0];
    const { right, y } = edges(step);
    await drag(right - 3, y, 2 * DAY_PX, 0);
    await waitForGantt(gantt);
    expect(step.getBoundingClientRect().width).toBeCloseTo(7 * DAY_PX, 0);
  });

  test('step cannot be resized narrower than the resize handle', async () => {
    const gantt = await fixture(props, steps);
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const step = rowSteps(gantt)[0];
    const { right, y } = edges(step);
    await drag(right - 3, y, -10 * DAY_PX, 0);
    expect(resizes).toHaveLength(1);
    expect(step.getBoundingClientRect().width).toBeGreaterThanOrEqual(10);
    expect(wallMs(resizes[0].end)).toBeGreaterThan(wallMs(resizes[0].start));
  });

  test('resizableSteps=false: dragging an edge moves the step', async () => {
    const gantt = await fixture({ ...props, resizableSteps: false }, steps);
    const resizes = collect(gantt, 'ganttStepResize');
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    const { right, y } = edges(step);
    await drag(right - 3, y, DAY_PX, 0);
    expect(resizes).toHaveLength(0);
    expectDetail(moves[0], { start: '2020-04-06T00:00:00', end: '2020-04-11T00:00:00' });
  });

  test('resizableSteps is synced to the steps (used by the resize handle CSS)', async () => {
    const gantt = await fixture(props, steps);
    expect(rowSteps(gantt).every((s) => s.getAttribute('resizablesteps') === '')).toBe(true);
    gantt.resizableSteps = false;
    await gantt.updateComplete;
    await frames(3);
    await macrotask();
    await expect.poll(() => rowSteps(gantt).every((s) => s.getAttribute('resizablesteps') === 'false')).toBe(true);
  });

  /** Content of the step's resize handle pseudo element ('none' when there is no handle). */
  function resizeHandle(step: GanttStepElement): string {
    return getComputedStyle(step, '::before').content;
  }

  test('steps show resize handles when resizable', async () => {
    const gantt = await fixture(props, steps);
    expect(resizeHandle(rowSteps(gantt)[0])).not.toBe('none');
  });

  test('step resizable="false" hides its resize handles and disables resizing', async () => {
    const gantt = await fixture(props, [{ attrs: { ...steps[0].attrs, resizable: 'false' } }, steps[1]]);
    const resizes = collect(gantt, 'ganttStepResize');
    const step = rowSteps(gantt)[0];
    expect(step.resizable).toBe(false);
    expect(resizeHandle(step)).toBe('none');
    const { right, y } = edges(step);
    await drag(right - 3, y, DAY_PX, 0);
    expect(resizes).toHaveLength(0);
  });

  test('gantt resizablesteps="false" hides resize handles', async () => {
    const gantt = await fixture(props, steps, { attrs: { resizablesteps: 'false' } });
    expect(gantt.resizableSteps).toBe(false);
    await expect.poll(() => resizeHandle(rowSteps(gantt)[0])).toBe('none');
  });

  test('step movable="false" is not moved', async () => {
    const gantt = await fixture(props, [{ attrs: { ...steps[0].attrs, movable: 'false' } }, steps[1]]);
    const moves = collect(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    expect(step.movable).toBe(false);
    await drag(...center(step), 2 * DAY_PX, 0);
    expect(moves).toHaveLength(0);
  });

  test('step resizable=false: dragging an edge moves the step', async () => {
    const gantt = await fixture(props, [{ attrs: { ...steps[0].attrs }, props: { resizable: false } }, steps[1]]);
    const resizes = collect(gantt, 'ganttStepResize');
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    const { left, y } = edges(step);
    await drag(left + 3, y, DAY_PX, 0);
    expect(resizes).toHaveLength(0);
    expectDetail(moves[0], { start: '2020-04-06T00:00:00' });
  });
});

describe('sub-steps', () => {
  const withSubsteps = [
    {
      attrs: { start: '2020-04-01T00:00:00', end: '2020-04-11T00:00:00' },
      substeps: [{ attrs: { start: '2020-04-03T00:00:00', end: '2020-04-05T00:00:00' } }],
    },
    steps[1],
  ];

  function substepOf(gantt: GanttElement): GanttStepElement {
    return rowSteps(gantt)[0].querySelector('gantt-step-element') as GanttStepElement;
  }

  test('clicking a sub-step dispatches ganttStepClick for it', async () => {
    const gantt = await fixture(props, withSubsteps);
    const clicks = collect<StepEventDetail>(gantt, 'ganttStepClick');
    const sub = substepOf(gantt);
    await click(...center(sub));
    expect(clicks).toHaveLength(1);
    expectDetail(clicks[0], { uid: '0-0', start: '2020-04-03T00:00:00', end: '2020-04-05T00:00:00', step: sub });
  });

  // Note: newUid of a moved sub-step is the owner's uid, not the sub-step's own.
  test('dragging a sub-step moves it within the owner', async () => {
    const gantt = await fixture(props, withSubsteps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const sub = substepOf(gantt);
    await drag(...center(sub), 2 * DAY_PX, 0);
    expect(moves).toHaveLength(1);
    expectDetail(moves[0], { uid: '0-0', newUid: '0', start: '2020-04-05T00:00:00', end: '2020-04-07T00:00:00' });
  });

  test('dragging a sub-step down keeps it in its owner', async () => {
    const gantt = await fixture(props, withSubsteps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const sub = substepOf(gantt);
    await drag(...center(sub), 0, 30);
    await waitForGantt(gantt);
    expect(moves).toHaveLength(1);
    expectDetail(moves[0], { uid: '0-0' });
    expect(sub.parentElement).toBe(rowSteps(gantt)[0]);
  });

  describe('moved over other rows', () => {
    // Rows with margins are taller than the sub-step, like 5px margins on top-level steps.
    const margins = 'margin-top: 5px; margin-bottom: 5px;';
    const rows = [
      { attrs: { start: '2020-04-01T00:00:00', end: '2020-04-11T00:00:00' }, style: margins },
      { ...steps[1], style: margins },
      {
        attrs: { start: '2020-04-01T00:00:00', end: '2020-04-11T00:00:00' },
        style: margins,
        substeps: [{ attrs: { start: '2020-04-03T00:00:00', end: '2020-04-05T00:00:00' } }],
      },
      { ...steps[1], style: margins },
      { ...steps[1], style: margins },
    ];

    function top(el: Element): number {
      return el.getBoundingClientRect().top;
    }

    /** Presses the mouse on the step and moves it by dy, leaving the button down. */
    async function pressAndMove(step: GanttStepElement, dy: number): Promise<[number, number]> {
      const [x, y] = center(step);
      mouse('mousedown', x, y, { target: step });
      await frames(3);
      for (let i = 1; i <= 4; i++) {
        mouse('mousemove', x, y + (dy * i) / 4, { target: step });
        await frames(1);
      }
      return [x, y + dy];
    }

    for (const rowDelta of [-2, -1, 1, 2]) {
      test(`is shown ${SUB_OFFSET}px off the row's step toward its owner (${rowDelta} rows)`, async () => {
        const gantt = await fixture(props, rows);
        const owner = rowSteps(gantt)[2];
        const sub = owner.querySelector('gantt-step-element') as GanttStepElement;
        const target = rowSteps(gantt)[2 + rowDelta];
        const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
        const [x, y] = await pressAndMove(sub, center(target)[1] - center(sub)[1]);
        const offset = rowDelta > 0 ? -SUB_OFFSET : SUB_OFFSET;
        expect(top(sub) - top(target)).toBeCloseTo(offset, 0);
        mouse('mouseup', x, y, { target: sub });
        await frames(3);
        expect(moves).toHaveLength(1);
        expectDetail(moves[0], { uid: '2-0', newUid: target.uid });
      });
    }

    for (const rowDelta of [-1, 1]) {
      test(`is shown above the row's step (${rowDelta} rows)`, async () => {
        const gantt = await fixture(props, rows);
        const sub = rowSteps(gantt)[2].querySelector('gantt-step-element') as GanttStepElement;
        const target = rowSteps(gantt)[2 + rowDelta];
        const [x, y] = await pressAndMove(sub, center(target)[1] - center(sub)[1]);
        expect(document.elementFromPoint(...center(sub))).toBe(sub);
        mouse('mouseup', x, y, { target: sub });
        await frames(3);
      });
    }

    test('is shown directly in its owner when moved back to its row', async () => {
      const gantt = await fixture(props, rows);
      const owner = rowSteps(gantt)[2];
      const sub = owner.querySelector('gantt-step-element') as GanttStepElement;
      const subTop = top(sub);
      const [x, y] = await pressAndMove(sub, 80);
      for (let i = 1; i <= 4; i++) {
        mouse('mousemove', x, y - (80 * i) / 4, { target: sub });
        await frames(1);
      }
      expect(top(sub)).toBeCloseTo(subTop, 0);
      mouse('mouseup', x, y - 80, { target: sub });
      await frames(3);
    });

    test('is shown over the row under the pointer in the gap between steps', async () => {
      const gantt = await fixture(props, rows);
      const owner = rowSteps(gantt)[2];
      const sub = owner.querySelector('gantt-step-element') as GanttStepElement;
      const target = rowSteps(gantt)[3];
      const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
      // pointer in the top margin of the row below
      const [x, y] = await pressAndMove(sub, top(target) - 2 - center(sub)[1]);
      expect(top(sub) - top(target)).toBeCloseTo(-SUB_OFFSET, 0);
      mouse('mouseup', x, y, { target: sub });
      await frames(3);
      expectDetail(moves[0], { newUid: target.uid });
    });
  });

  test('resizing a sub-step', async () => {
    const gantt = await fixture(props, withSubsteps);
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const sub = substepOf(gantt);
    const { right, y } = edges(sub);
    await drag(right - 3, y, DAY_PX, 0);
    expect(resizes).toHaveLength(1);
    expectDetail(resizes[0], { uid: '0-0', start: '2020-04-03T00:00:00', end: '2020-04-06T00:00:00' });
  });

  test('a step with sub-steps is not resizable from its edges', async () => {
    const gantt = await fixture(props, withSubsteps);
    const resizes = collect(gantt, 'ganttStepResize');
    const owner = rowSteps(gantt)[0];
    const { right, y } = edges(owner);
    await drag(right - 3, y, DAY_PX, 0);
    expect(resizes).toHaveLength(0);
  });

  describe('moving a step with sub-steps two days later and one row down', () => {
    test('posponedMoveDOMChanges: sub-steps are moved with the step at once', async () => {
      const gantt = await fixture(props, withSubsteps);
      gantt.posponedMoveDOMChanges = true;
      const owner = rowSteps(gantt)[0];
      const sub = substepOf(gantt);
      const dropped = sub.getBoundingClientRect().left + 2 * DAY_PX;
      const [x, y] = center(owner);
      mouse('mousedown', x, y, { target: owner });
      await frames(3);
      mouse('mousemove', x + 2 * DAY_PX, y + 30, { target: owner });
      await frames(1);
      // sub-step position on every frame from the drop on (the handler hasn't updated it)
      const lefts: number[] = [];
      let recording = true;
      const record = () => {
        if (recording) {
          lefts.push(sub.getBoundingClientRect().left);
          requestAnimationFrame(record);
        }
      };
      mouse('mouseup', x + 2 * DAY_PX, y + 30, { target: owner });
      record();
      await frames(10);
      recording = false;
      expect(lefts.filter(left => Math.abs(left - dropped) > 0.5)).toEqual([]);
      expect([sub.getAttribute('start'), sub.getAttribute('end')]).toEqual(['2020-04-05T00:00:00', '2020-04-07T00:00:00']);
    });

    test('sub-steps are left to the ganttStepMove handler without posponedMoveDOMChanges', async () => {
      const gantt = await fixture(props, withSubsteps);
      const sub = substepOf(gantt);
      await drag(...center(rowSteps(gantt)[0]), 2 * DAY_PX, 30);
      await waitForGantt(gantt);
      expect([sub.getAttribute('start'), sub.getAttribute('end')]).toEqual(['2020-04-03T00:00:00', '2020-04-05T00:00:00']);
    });
  });
});
