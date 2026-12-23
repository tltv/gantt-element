/*
 * Hierarchy lines (hierarchyLinesVisible): lines from parent steps (see the
 * step's parentUid) to their child rows right below them.
 *
 * With width 1200 and 30 days, one day is exactly 40px and a row is 30px.
 */
import { describe, expect, test } from 'vitest';
import { APRIL_2020, Resolution, center, content, drag, fixture, frames, mouse, rowSteps, shadow } from './fixture';
import type { GanttElement, GanttStepElement } from './fixture';

const DAY_PX = 40;
const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'Europe/Helsinki', hierarchyLinesVisible: true };
// A > A1 > A2, B and C, uids in lower case
const tree = [
  { attrs: { uid: 'a', start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00', caption: 'A' } },
  { attrs: { uid: 'a1', parentuid: 'a', start: '2020-04-06T00:00:00', end: '2020-04-08T00:00:00', caption: 'A1' } },
  { attrs: { uid: 'a2', parentuid: 'a1', start: '2020-04-07T00:00:00', end: '2020-04-09T00:00:00', caption: 'A2' } },
  { attrs: { uid: 'b', start: '2020-04-12T00:00:00', end: '2020-04-15T00:00:00', caption: 'B' } },
  { attrs: { uid: 'c', start: '2020-04-16T00:00:00', end: '2020-04-18T00:00:00', caption: 'C' } },
];

const svg = (gantt: GanttElement) => shadow(gantt, 'hierarchy-lines');
const path = (gantt: GanttElement) => svg(gantt).querySelector('path')!;
/** Line segments of the path, e.g. "M13.333 30V45", sorted. */
const segments = (gantt: GanttElement) => (path(gantt).getAttribute('d') ?? '').match(/M[^M]+/g)?.sort() ?? [];
/** X of the step's start in the path: percents of the content width. */
const x = (step: GanttStepElement) => Math.round(parseFloat(step.stepLeft) * 1000) / 1000;
const rail = (parent: GanttStepElement, top: number, bottom: number) => `M${x(parent)} ${top}V${bottom}`;
const tick = (parent: GanttStepElement, child: GanttStepElement, y: number) => `M${x(parent)} ${y}H${x(child)}`;

describe('hierarchy lines', () => {
  test('are hidden by default', async () => {
    const gantt = await fixture({ ...APRIL_2020, resolution: Resolution.Day, zone: 'Europe/Helsinki' }, tree);
    expect(gantt.hierarchyLinesVisible).toBe(false);
    expect(svg(gantt).style.display).toBe('none');
  });

  test('connect each parent to its child rows', async () => {
    const gantt = await fixture(props, tree);
    const [a, a1, a2] = rowSteps(gantt);
    expect(svg(gantt).style.display).toBe('');
    expect(segments(gantt)).toEqual([
      rail(a, 30, 45), tick(a, a1, 45),
      rail(a1, 60, 75), tick(a1, a2, 75),
    ].sort());
  });

  test('are drawn behind the steps over the content, shifted inside the parent', async () => {
    const gantt = await fixture(props, tree);
    const area = content(gantt).getBoundingClientRect();
    const box = svg(gantt).getBoundingClientRect();
    // x in percents of the content width, y in pixels
    expect(svg(gantt).getAttribute('viewBox')).toBe('0 0 100 150');
    expect(box.left).toBeCloseTo(area.left + 8, 1);
    expect(box.top).toBeCloseTo(area.top, 1);
    expect(box.width).toBeCloseTo(area.width, 1);
    expect(box.height).toBeCloseTo(150, 1);
    expect(getComputedStyle(svg(gantt)).zIndex).toBe('0');
  });

  test('connect also children starting before the parent', async () => {
    const gantt = await fixture(props, [
      tree[0],
      tree[1],
      // ends before A starts, and starts before A but overlaps it
      { attrs: { uid: 'a2', parentuid: 'a', start: '2020-04-01T00:00:00', end: '2020-04-03T00:00:00', caption: 'A2' } },
      { attrs: { uid: 'a3', parentuid: 'a', start: '2020-04-03T00:00:00', end: '2020-04-08T00:00:00', caption: 'A3' } },
      // starts with A: no horizontal line
      { attrs: { uid: 'a4', parentuid: 'a', start: '2020-04-05T00:00:00', end: '2020-04-08T00:00:00', caption: 'A4' } },
    ]);
    const [a, a1, a2, a3] = rowSteps(gantt);
    expect(segments(gantt)).toEqual([
      rail(a, 30, 135), tick(a, a1, 45), tick(a, a2, 75), tick(a, a3, 105),
    ].sort());
  });

  test('connect only children right below their parent', async () => {
    const gantt = await fixture(props, [
      tree[0],
      tree[3],
      { attrs: { uid: 'a1', parentuid: 'a', start: '2020-04-06T00:00:00', end: '2020-04-08T00:00:00', caption: 'A1' } },
    ]);
    expect(path(gantt).getAttribute('d')).toBe('');
  });

  test('follow changes of parents and dates', async () => {
    const gantt = await fixture(props, tree);
    const [a, a1, a2, b] = rowSteps(gantt);
    a2.parentUid = 'a';
    await frames(2);
    expect(segments(gantt)).toEqual([rail(a, 30, 75), tick(a, a1, 45), tick(a, a2, 75)].sort());

    b.parentUid = 'a';
    b.start = new Date(b.start.getTime() + 2 * 24 * 3600 * 1000);
    await frames(3);
    expect(segments(gantt)).toEqual([rail(a, 30, 105), tick(a, a1, 45), tick(a, a2, 75), tick(a, b, 105)].sort());
  });

  test('are hidden when turned off', async () => {
    const gantt = await fixture(props, tree);
    gantt.hierarchyLinesVisible = false;
    await gantt.updateComplete;
    expect(svg(gantt).style.display).toBe('none');
  });

  test('of the dragged branch are hidden while dragging and drawn again after the drop', async () => {
    const gantt = await fixture({ ...props, liveRowReordering: true }, tree);
    const [a, a1, a2, b, c] = rowSteps(gantt);
    c.parentUid = 'b';
    await frames(2);
    expect(segments(gantt)).toContain(tick(b, c, 135));

    const [cx, cy] = center(a);
    mouse('mousedown', cx, cy, { target: a });
    await frames(3);
    mouse('mousemove', cx - DAY_PX, cy, { target: a });
    await frames(2);
    // only B > C is left
    expect(segments(gantt)).toEqual([rail(b, 120, 135), tick(b, c, 135)].sort());
    mouse('mouseup', cx - DAY_PX, cy, { target: a });
    await frames(3);
    expect(segments(gantt)).toEqual([
      rail(a, 30, 45), tick(a, a1, 45),
      rail(a1, 60, 75), tick(a1, a2, 75),
      rail(b, 120, 135), tick(b, c, 135),
    ].sort());
  });

  test('follow rows moved with a branch', async () => {
    const gantt = await fixture({ ...props, liveRowReordering: true }, tree);
    const [a, a1, a2, b] = rowSteps(gantt);
    // drag B above A
    const [bx, by] = center(b);
    await drag(bx, by, 0, -90);
    expect(rowSteps(gantt).map(step => step.uid)).toEqual(['b', 'a', 'a1', 'a2', 'c']);
    await frames(2);
    expect(b.parentUid ?? null).toBeNull();
    expect(segments(gantt)).toEqual([
      rail(a, 60, 75), tick(a, a1, 75),
      rail(a1, 90, 105), tick(a1, a2, 105),
    ].sort());
  });
});
