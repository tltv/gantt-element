/*
 * snapToResolution: moved and resized steps snap to the start of the nearest
 * hour, day, week, month or year. Dates in event details are wall times in
 * the gantt zone.
 *
 * With width 1200 and 30 days, one day is exactly 40px.
 */
import { describe, expect, test } from 'vitest';
import { APRIL_2020, Resolution, center, collect, drag, fixture, rowSteps, waitForGantt } from './fixture';
import type { GanttStepElement } from './fixture';
import type { GanttSnapContext } from '../src/gantt-element';

const DAY_PX = 40;
const ZONE = 'Europe/Helsinki';
const props = { ...APRIL_2020, resolution: Resolution.Day, zone: ZONE, snapToResolution: true };
const steps = [
  { attrs: { start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00', caption: 'A' } },
  { attrs: { start: '2020-04-12T10:00:00', end: '2020-04-15T22:00:00', caption: 'B' } },
];

interface StepEventDetail {
  uid: string;
  newUid?: string;
  start: string;
  end: string;
  step: GanttStepElement;
}

function edges(el: Element) {
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, y: r.top + r.height / 2 };
}

describe('snapToResolution', () => {
  test('is off by default', async () => {
    const gantt = await fixture({ ...APRIL_2020, zone: ZONE }, steps);
    expect(gantt.snapToResolution).toBe(false);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    await drag(...center(rowSteps(gantt)[0]), DAY_PX / 4, 0);
    expect(moves[0]).toMatchObject({ start: '2020-04-05T06:00:00', end: '2020-04-10T06:00:00' });
  });

  test('attribute turns it on', async () => {
    const gantt = await fixture({ ...APRIL_2020, zone: ZONE }, steps, { attrs: { snaptoresolution: '' } });
    expect(gantt.snapToResolution).toBe(true);
  });

  test('moved step snaps to the nearest day', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    await drag(...center(step), 1.3 * DAY_PX, 0);
    expect(moves[0]).toMatchObject({ start: '2020-04-06T00:00:00', end: '2020-04-11T00:00:00' });
    expect(step.getAttribute('start')).toBe('2020-04-06T00:00:00');
  });

  test('moving less than half a day keeps the dates', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    await drag(...center(rowSteps(gantt)[0]), 0.4 * DAY_PX, 0);
    expect(moves[0]).toMatchObject({ start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00' });
  });

  test('moved step is rendered at the snapped position', async () => {
    const gantt = await fixture(props, steps);
    const step = rowSteps(gantt)[0];
    const before = edges(step);
    await drag(...center(step), 2.2 * DAY_PX, 0);
    await waitForGantt(gantt);
    expect(edges(step).left).toBeCloseTo(before.left + 2 * DAY_PX, 0);
    expect(edges(step).right).toBeCloseTo(before.right + 2 * DAY_PX, 0);
  });

  test('step snaps already while it is dragged', async () => {
    const gantt = await fixture(props, steps);
    const step = rowSteps(gantt)[0];
    const left = step.offsetLeft;
    let leftWhileMoving = -1;
    step.addEventListener('mouseup', () => (leftWhileMoving = parseFloat(step.style.left)), { capture: true });
    await drag(...center(step), 1.3 * DAY_PX, 0);
    expect(leftWhileMoving).toBeCloseTo(left + DAY_PX, 1);
  });

  test('step not starting at midnight snaps when moved in time', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    await drag(...center(rowSteps(gantt)[1]), DAY_PX, 0);
    // 2020-04-13T10:00 snaps to 04-13; the duration of 3 days 12 hours is kept
    expect(moves[0]).toMatchObject({ start: '2020-04-13T00:00:00', end: '2020-04-16T12:00:00' });
  });

  test('step moved only to another row keeps its dates', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    await drag(...center(rowSteps(gantt)[1]), 0, -30);
    await expect.poll(() => moves.length).toBe(1);
    expect(moves[0]).toMatchObject({ uid: '1', newUid: '0', start: '2020-04-12T10:00:00', end: '2020-04-15T22:00:00' });
  });

  test('resizing the right edge snaps the end', async () => {
    const gantt = await fixture(props, steps);
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const { right, y } = edges(rowSteps(gantt)[0]);
    await drag(right - 3, y, 0.7 * DAY_PX, 0);
    expect(resizes[0]).toMatchObject({ start: '2020-04-05T00:00:00', end: '2020-04-11T00:00:00' });
  });

  test('resizing the left edge snaps the start', async () => {
    const gantt = await fixture(props, steps);
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const { left, y } = edges(rowSteps(gantt)[0]);
    await drag(left + 3, y, -1.6 * DAY_PX, 0);
    expect(resizes[0]).toMatchObject({ start: '2020-04-03T00:00:00', end: '2020-04-10T00:00:00' });
  });

  test('resizing keeps the other edge as it is', async () => {
    const gantt = await fixture(props, steps);
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const { right, y } = edges(rowSteps(gantt)[1]);
    await drag(right - 3, y, DAY_PX, 0);
    expect(resizes[0]).toMatchObject({ start: '2020-04-12T10:00:00', end: '2020-04-17T00:00:00' });
  });

  test('resized step does not become empty', async () => {
    const gantt = await fixture(props, steps);
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const { right, y } = edges(rowSteps(gantt)[0]);
    await drag(right - 3, y, -10 * DAY_PX, 0);
    expect(resizes).toHaveLength(1);
    expect(Date.parse(resizes[0].end)).toBeGreaterThan(Date.parse(resizes[0].start));
    expect(resizes[0].end.endsWith('T00:00:00')).toBe(true);
  });

  test('sub-step snaps', async () => {
    const gantt = await fixture(props, [{
      attrs: { start: '2020-04-05T00:00:00', end: '2020-04-20T00:00:00' },
      substeps: [{ attrs: { start: '2020-04-07T00:00:00', end: '2020-04-10T00:00:00' } }],
    }]);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const sub = rowSteps(gantt)[0].getSubSteps()[0];
    await drag(...center(sub), 2.3 * DAY_PX, 0);
    expect(moves[0]).toMatchObject({ start: '2020-04-09T00:00:00', end: '2020-04-12T00:00:00' });
  });

  test('snapOffset shifts the snapping points', async () => {
    const gantt = await fixture({ ...props, snapOffset: 'PT8H' }, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    await drag(...center(rowSteps(gantt)[0]), 1.1 * DAY_PX, 0);
    // 2020-04-06T02:24 -> 2020-04-06T08:00; the end isn't on a snapping point, so the duration is kept
    expect(moves[0]).toMatchObject({ start: '2020-04-06T08:00:00', end: '2020-04-11T08:00:00' });
  });

  test('snapoffset attribute', async () => {
    const gantt = await fixture(props, steps, { attrs: { snapoffset: 'PT12H' } });
    expect(gantt.snapOffset).toBe('PT12H');
  });

  test('invalid snapOffset snaps without an offset', async () => {
    const gantt = await fixture({ ...props, snapOffset: 'eight hours' }, steps);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    await drag(...center(rowSteps(gantt)[0]), 1.3 * DAY_PX, 0);
    expect(moves[0]).toMatchObject({ start: '2020-04-06T00:00:00' });
  });

  test('snapFunction gives the snapped date', async () => {
    const contexts: GanttSnapContext[] = [];
    const gantt = await fixture({
      ...props,
      snapFunction: (date, context) => {
        contexts.push(context);
        return new Date(context.snap(date).getTime() + 6 * 3600 * 1000);
      },
    }, steps);
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const { right, y } = edges(rowSteps(gantt)[0]);
    await drag(right - 3, y, DAY_PX, 0);
    expect(resizes[0]).toMatchObject({ start: '2020-04-05T00:00:00', end: '2020-04-11T06:00:00' });
    expect(contexts.at(-1)).toMatchObject({ resolution: Resolution.Day, zone: ZONE, firstDayOfWeek: 1, edge: 'end' });
  });
});

describe('snapToResolution in other resolutions', () => {
  test('Hour: snaps to whole hours', async () => {
    // 24 hours in 1200px: 50px per hour
    const gantt = await fixture({ resolution: Resolution.Hour, start: '2020-04-05T00', end: '2020-04-05T23', zone: ZONE, snapToResolution: true },
      [{ attrs: { start: '2020-04-05T02:00:00', end: '2020-04-05T05:00:00' } }]);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    await drag(...center(rowSteps(gantt)[0]), 1.3 * 50, 0);
    expect(moves[0]).toMatchObject({ start: '2020-04-05T03:00:00', end: '2020-04-05T06:00:00' });
  });

  test('Week: snaps to the first day of the week', async () => {
    const gantt = await fixture({ ...props, resolution: Resolution.Week, firstDayOfWeek: 2 },
      [{ attrs: { start: '2020-04-06T00:00:00', end: '2020-04-13T00:00:00' } }]);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    const dayPx = step.getBoundingClientRect().width / 7;
    await drag(...center(step), 4.5 * dayPx, 0);
    expect(moves[0]).toMatchObject({ start: '2020-04-13T00:00:00', end: '2020-04-20T00:00:00' });
  });

  test('Month: a month long step moves to the next month', async () => {
    const gantt = await fixture({ resolution: Resolution.Month, start: '2020-01-01', end: '2020-12-31', zone: ZONE, snapToResolution: true },
      [{ attrs: { start: '2020-03-01T00:00:00', end: '2020-04-01T00:00:00' } }]);
    const moves = collect<StepEventDetail>(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    const dayPx = step.getBoundingClientRect().width / 31;
    await drag(...center(step), 35 * dayPx, 0);
    expect(moves[0]).toMatchObject({ start: '2020-04-01T00:00:00', end: '2020-05-01T00:00:00' });
  });

  test('Year: snaps to the start of the year', async () => {
    const gantt = await fixture({ resolution: Resolution.Year, start: '2020-01-01', end: '2025-12-31', zone: ZONE, snapToResolution: true },
      [{ attrs: { start: '2021-01-01T00:00:00', end: '2022-01-01T00:00:00' } }]);
    const resizes = collect<StepEventDetail>(gantt, 'ganttStepResize');
    const step = rowSteps(gantt)[0];
    const { right, y } = edges(step);
    await drag(right - 3, y, 0.8 * step.getBoundingClientRect().width, 0);
    expect(resizes[0]).toMatchObject({ start: '2021-01-01T00:00:00', end: '2023-01-01T00:00:00' });
  });
});
