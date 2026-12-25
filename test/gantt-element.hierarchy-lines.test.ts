/*
 * Hierarchy lines (hierarchyLinesVisible): lines from parent steps (see the
 * step's parentUid) to their child rows right below them.
 *
 * With width 1200 and 30 days, one day is exactly 40px and a row is 30px.
 */
import { describe, expect, test } from 'vitest';
import { APRIL_2020, Resolution, center, content, drag, fixture, frames, mouse, rowSteps, shadow, waitForGantt } from './fixture';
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
/** Segments of the paths in the layer, e.g. "M13.333 30V45", sorted: all, or only of the given path. */
const layer = (gantt: GanttElement, id: string, selector = 'path') => [...shadow(gantt, id).querySelectorAll(selector)]
  .flatMap((path): Array<string> => path.getAttribute('d')?.match(/M[^M]+/g) ?? []).sort();
const segments = (gantt: GanttElement) => layer(gantt, 'hierarchy-lines');
/** Lines and dots in the given color, 1 to 5. */
const colored = (gantt: GanttElement, color: number) => {
  const selector = color === 1 ? 'path:not([class])' : `path.color-${color}`;
  return [...layer(gantt, 'hierarchy-lines', selector), ...layer(gantt, 'hierarchy-dots', selector)].sort();
};
/** X of the step's start in the path: percents of the content width. */
const x = (step: GanttStepElement) => Math.round(parseFloat(step.stepLeft) * 1000) / 1000;
/** Dots where hidden lines enter child steps, sorted. */
const dots = (gantt: GanttElement) => layer(gantt, 'hierarchy-dots');
/** Dot where the line down from the parent enters the child's bar, at its top. */
const dot = (parent: GanttStepElement, top: number) => `M${x(parent)} ${top}h0`;
/** Segments of the lines or dots of a dragged branch, sorted. */
const draggedLines = (gantt: GanttElement) => layer(gantt, 'dragged-hierarchy-lines');
const draggedDots = (gantt: GanttElement) => layer(gantt, 'dragged-hierarchy-dots');
/** X in the paths for a 'left' in pixels. */
const xPx = (gantt: GanttElement, left: number) => Math.round(left * 100 / content(gantt).getBoundingClientRect().width * 1000) / 1000;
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
    expect(segments(gantt)).toEqual([]);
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

  describe('overlapping vertical lines', () => {
    const step = (uid: string, parentuid: string, start: string, end: string) => ({
      attrs: { uid, ...(parentuid ? { parentuid } : {}), start: `2020-04-${start}T00:00:00`, end: `2020-04-${end}T00:00:00`, caption: uid },
    });
    const round = (v: number) => Math.round(v * 1000) / 1000;

    test('of a child starting with its parent is moved next to the parent\'s line', async () => {
      const gantt = await fixture(props, [
        step('a', '', '05', '10'),
        step('a1', 'a', '05', '08'), // starts with A, has a child
        step('a1a', 'a1', '06', '08'),
        step('a2', 'a', '06', '08'), // A's line goes on past A1's
      ]);
      const [a, a1, a1a, a2] = rowSteps(gantt);
      // 4px right of A's line
      const moved = round(x(a) + 4 * 100 / content(gantt).getBoundingClientRect().width);
      expect(segments(gantt)).toEqual([
        rail(a, 30, 105), tick(a, a2, 105),
        `M${moved} 60V75`, `M${moved} 75H${x(a1a)}`,
      ].sort());
      expect(x(a1)).toBe(x(a));
    });

    /** X of the line moved the given number of times next to the line at x. */
    const next = (gantt: GanttElement, x: number, times = 1) => {
      const spacing = 4 * 100 / content(gantt).getBoundingClientRect().width;
      for (let n = 0; n < times; n++) {
        x = round(x + spacing);
      }
      return x;
    };

    test('of a last child starting with its parent is moved, as the parent\'s line ends in the child', async () => {
      const gantt = await fixture(props, [
        step('a', '', '05', '10'),
        step('a1', 'a', '05', '08'), // the last child: A's line ends in it, A1's starts below it
        step('a1a', 'a1', '06', '08'),
      ]);
      const [a, , a1a] = rowSteps(gantt);
      const moved = next(gantt, x(a));
      expect(segments(gantt)).toEqual([rail(a, 30, 45), `M${moved} 60V75`, `M${moved} 75H${x(a1a)}`].sort());
    });

    test('of a branch below another branch in the same column are moved next to it', async () => {
      // N > (A, B, S3 > (C1, C2 > C2A), S4), all but A and B in the same column
      const gantt = await fixture(props, [
        step('n', '', '05', '10'),
        step('a', 'n', '01', '03'),
        step('b', 'n', '02', '04'),
        step('s3', 'n', '05', '10'),
        step('c1', 's3', '05', '10'),
        step('c2', 's3', '05', '10'),
        step('c2a', 'c2', '05', '10'),
        step('s4', 'n', '05', '10'),
      ]);
      const [n, a, b] = rowSteps(gantt);
      const s3Line = next(gantt, x(n));
      // next to N's line, which runs past it, and to S3's line, which ends in C2 right above it
      const c2Line = next(gantt, x(n), 2);
      expect(segments(gantt)).toEqual([
        rail(n, 30, 225), tick(n, a, 45), tick(n, b, 75),
        `M${s3Line} 120V165`, `M${s3Line} 135H${x(n)}`, `M${s3Line} 165H${x(n)}`,
        `M${c2Line} 180V195`, `M${c2Line} 195H${x(n)}`,
      ].sort());
      // each move takes the next color
      expect(colored(gantt, 2)).toEqual([
        `M${s3Line} 120V165`, `M${s3Line} 135H${x(n)}`, `M${s3Line} 165H${x(n)}`,
        // S3's line enters C1 right below S3, and C2 right below C1
        `M${s3Line} 120h0`, `M${s3Line} 150h0`,
      ].sort());
      expect(colored(gantt, 3)).toEqual([`M${c2Line} 180V195`, `M${c2Line} 195H${x(n)}`, `M${c2Line} 180h0`].sort());
      const strokes = [...shadow(gantt, 'hierarchy-lines').querySelectorAll('path')].map(path => getComputedStyle(path).stroke);
      expect(new Set(strokes).size).toBe(5);
    });

    test('of sibling branches starting together are moved apart', async () => {
      const gantt = await fixture(props, [
        step('p', '', '01', '03'),
        step('s1', 'p', '05', '10'), step('s1a', 's1', '05', '10'),
        step('s2', 'p', '05', '10'), step('s2a', 's2', '05', '10'),
      ]);
      const [, s1] = rowSteps(gantt);
      // S1's line ends in S1A, S2's starts below S2 with only bars in between
      expect(segments(gantt)).toContain(`M${x(s1)} 60V75`);
      expect(segments(gantt)).toContain(`M${next(gantt, x(s1))} 120V135`);
    });

    test('are drawn in the line color when not moved', async () => {
      const gantt = await fixture(props, tree);
      expect(segments(gantt)).not.toEqual([]);
      expect(colored(gantt, 1).length).toBe(segments(gantt).length + dots(gantt).length);
    });

    test('take the first color again after the fifth', async () => {
      // A0 > A1 > ... > A6, each line running on to a later child (Z5 ... Z1) past the lines below it
      const chain = [step('a0', '', '05', '10'), ...[1, 2, 3, 4, 5, 6].map(n => step(`a${n}`, `a${n - 1}`, '05', '10'))];
      const later = [5, 4, 3, 2, 1].map(n => step(`z${n}`, `a${n - 1}`, '05', '10'));
      const gantt = await fixture(props, [...chain, ...later]);
      const [a0] = rowSteps(gantt);
      const lines = (color: number) => layer(gantt, 'hierarchy-lines', color === 1 ? 'path:not([class])' : `path.color-${color}`);
      // A4, moved 4 times: the fifth color, from its bar to Z5
      expect(lines(5)).toContain(`M${next(gantt, x(a0), 4)} 150V225`);
      // A5, moved 5 times: the first color again, from its bar to A6
      expect(lines(1)).toContain(`M${next(gantt, x(a0), 5)} 180V195`);
    });

    test('keep their spacing in pixels when the gantt is resized', async () => {
      const gantt = await fixture(props, [
        step('a', '', '05', '10'), step('a1', 'a', '05', '08'), step('a1a', 'a1', '06', '08'), step('a2', 'a', '06', '08'),
      ]);
      const [a] = rowSteps(gantt);
      expect(segments(gantt)).toContain(`M${next(gantt, x(a))} 60V75`);
      (gantt.parentElement as HTMLElement).style.width = '600px';
      await waitForGantt(gantt);
      await expect.poll(() => content(gantt).getBoundingClientRect().width).toBeCloseTo(600, 0);
      await frames(2);
      expect(segments(gantt)).toContain(`M${next(gantt, x(a))} 60V75`);
    });

    test('are not moved with a visible gap between them', async () => {
      const gantt = await fixture(props, [
        step('p', '', '05', '10'), step('p1', 'p', '05', '08'),
        step('q', '', '12', '15'), // nothing covers the column
        step('r', '', '05', '10'), step('r1', 'r', '06', '08'),
      ]);
      const [p, , , r, r1] = rowSteps(gantt);
      expect(segments(gantt)).toEqual([rail(p, 30, 45), rail(r, 120, 135), tick(r, r1, 135)].sort());
    });
  });

  describe('dots', () => {
    const step = (uid: string, parentuid: string, start: string, end: string, style = '') => ({
      attrs: { uid, ...(parentuid ? { parentuid } : {}), start: `2020-04-${start}T00:00:00`, end: `2020-04-${end}T00:00:00`, caption: uid },
      style,
    });

    test('are not drawn where the lines are seen', async () => {
      const gantt = await fixture(props, tree);
      expect(dots(gantt)).toEqual([]);
    });

    test('mark where a line enters a child right below a step covering it', async () => {
      // the line down from A is 8px inside A, at Apr 5 + 8px
      const gantt = await fixture(props, [
        step('a', '', '05', '10'),
        step('a1', 'a', '05', '08'), // below its parent
        step('a2', 'a', '04', '07'), // below a sibling, starts before the parent
        step('a3', 'a', '06', '08'), // starts after the line: the line goes to its start
        step('a4', 'a', '01', '06'), // below a step not covering the line
      ]);
      const [a] = rowSteps(gantt);
      expect(dots(gantt)).toEqual([dot(a, 30), dot(a, 60)].sort());
      const svg = shadow(gantt, 'hierarchy-dots');
      expect(svg.style.display).toBe('');
      // over the steps
      expect(getComputedStyle(svg).zIndex).toBe('1');
      expect(svg.previousElementSibling!.localName).toBe('slot');
      expect(getComputedStyle(svg).pointerEvents).toBe('none');
    });

    test('mark a child the line goes on past', async () => {
      const gantt = await fixture(props, [
        step('p', '', '06', '10'),
        step('p1', 'p', '07', '10'),
        step('p2', 'p', '04', '08'), // covers the line, which goes on to P3: seen entering it, but marked
        step('p3', 'p', '07', '10'),
        step('p4', 'p', '04', '08'), // the line ends in it
      ]);
      const [p] = rowSteps(gantt);
      expect(dots(gantt)).toEqual([dot(p, 60)]);
    });

    test('follow changes of the end of a step', async () => {
      const gantt = await fixture(props, [step('a', '', '05', '10'), step('a1', 'a', '05', '08')]);
      const [a] = rowSteps(gantt);
      expect(dots(gantt)).toEqual([dot(a, 30)]);
      // 3 hours (5px): A ends before its line, 8px inside it, which is then seen between the bars
      a.end = new Date(a.start.getTime() + 3 * 3600 * 1000);
      await expect.poll(() => dots(gantt)).toEqual([]);
    });

    test('are not drawn when the line is seen between the bars', async () => {
      const margin = 'margin: 3px 0';
      const gantt = await fixture(props, [step('a', '', '05', '10', margin), step('a1', 'a', '05', '08', margin)]);
      const [a] = rowSteps(gantt);
      // from A's bottom (3 + 30) to the middle of A1's row (36 + 18)
      expect(segments(gantt)).toEqual([rail(a, 33, 54)]);
      expect(dots(gantt)).toEqual([]);
    });

    test('are drawn below a dragged branch, under its last row', async () => {
      const gantt = await fixture({ ...props, liveRowReordering: true }, [
        step('p', '', '05', '10'), step('s', 'p', '05', '10'), step('s1', 's', '05', '10'), step('n', 'p', '05', '10'),
      ]);
      const [p, s] = rowSteps(gantt);
      expect(dots(gantt)).toContain(dot(p, 90));
      const [cx, cy] = center(s);
      mouse('mousedown', cx, cy, { target: s });
      await frames(3);
      mouse('mousemove', cx + DAY_PX, cy, { target: s });
      await frames(2);
      // P's line enters N right below S1
      expect(dots(gantt)).toContain(dot(p, 90));
      mouse('mouseup', cx + DAY_PX, cy, { target: s });
      await frames(3);
    });

    test('of the dragged branch are drawn with it while dragging', async () => {
      const gantt = await fixture({ ...props, liveRowReordering: true }, [
        step('a', '', '05', '10'), step('a1', 'a', '05', '08'), step('b', '', '12', '15'), step('b1', 'b', '12', '14'),
      ]);
      const [a, , b] = rowSteps(gantt);
      expect(dots(gantt)).toEqual([dot(a, 30), dot(b, 90)].sort());
      expect(draggedDots(gantt)).toEqual([]);
      const [cx, cy] = center(a);
      mouse('mousedown', cx, cy, { target: a });
      await frames(3);
      mouse('mousemove', cx + DAY_PX, cy, { target: a });
      await frames(2);
      expect(dots(gantt)).toEqual([dot(b, 90)]);
      // A moved a day later still covers the line, 8px inside A
      expect(draggedDots(gantt)).toEqual([`M${xPx(gantt, 5 * DAY_PX)} 30h0`]);
      expect(getComputedStyle(shadow(gantt, 'dragged-hierarchy-dots')).zIndex).toBe('3');
      mouse('mouseup', cx + DAY_PX, cy, { target: a });
      await frames(3);
      expect(dots(gantt)).toEqual([dot(a, 30), dot(b, 90)].sort());
      expect(draggedDots(gantt)).toEqual([]);
    });
  });

  test('are hidden when turned off', async () => {
    const gantt = await fixture(props, tree);
    gantt.hierarchyLinesVisible = false;
    await gantt.updateComplete;
    expect(svg(gantt).style.display).toBe('none');
    expect(shadow(gantt, 'hierarchy-dots').style.display).toBe('none');
  });

  test('of the dragged branch are drawn with it over the other rows', async () => {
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
    expect(segments(gantt)).toEqual([rail(b, 120, 135), tick(b, c, 135)].sort());
    // from where A is dragged, a day earlier
    const dragged = xPx(gantt, 3 * DAY_PX);
    expect(draggedLines(gantt)).toEqual([
      `M${dragged} 30V45`, `M${dragged} 45H${x(a1)}`,
      rail(a1, 60, 75), tick(a1, a2, 75),
    ].sort());
    expect(getComputedStyle(shadow(gantt, 'dragged-hierarchy-lines')).zIndex).toBe('2');
    mouse('mouseup', cx - DAY_PX, cy, { target: a });
    await frames(3);
    expect(draggedLines(gantt)).toEqual([]);
    expect(segments(gantt)).toEqual([
      rail(a, 30, 45), tick(a, a1, 45),
      rail(a1, 60, 75), tick(a1, a2, 75),
      rail(b, 120, 135), tick(b, c, 135),
    ].sort());
  });

  test('of the dragged branch follow it over the other rows without liveRowReordering', async () => {
    const gantt = await fixture(props, [...tree, { attrs: { uid: 'd', start: '2020-04-16T00:00:00', end: '2020-04-18T00:00:00', caption: 'D' } }]);
    const [a, a1, a2] = rowSteps(gantt);
    const [cx, cy] = center(a);
    mouse('mousedown', cx, cy, { target: a });
    await frames(3);
    mouse('mousemove', cx, cy + 45, { target: a });
    await frames(2);
    const top = parseFloat(a.style.top);
    expect(top).toBeGreaterThan(0);
    expect(draggedLines(gantt)).toEqual([
      rail(a, top + 30, top + 45), tick(a, a1, top + 45),
      rail(a1, top + 60, top + 75), tick(a1, a2, top + 75),
    ].sort());
    expect(segments(gantt)).toEqual([]);
    mouse('mouseup', cx, cy + 45, { target: a });
    await frames(3);
  });

  test('connect a dragged step to its parent, with its dot over the step', async () => {
    const gantt = await fixture({ ...props, liveRowReordering: true }, tree);
    const [a, a1, a2] = rowSteps(gantt);
    const [cx, cy] = center(a1);
    mouse('mousedown', cx, cy, { target: a1 });
    await frames(3);
    // A1 a day earlier, starting with A
    mouse('mousemove', cx - DAY_PX, cy, { target: a1 });
    await frames(2);
    const dragged = xPx(gantt, 4 * DAY_PX);
    expect(dragged).toBe(x(a));
    // A's line enters A1 right below A
    expect(segments(gantt)).toEqual([rail(a, 30, 45)]);
    expect(dots(gantt)).toEqual([]);
    expect(draggedDots(gantt)).toEqual([dot(a, 30)]);
    expect(draggedLines(gantt)).toEqual([`M${dragged} 60V75`, `M${dragged} 75H${x(a2)}`].sort());
    mouse('mouseup', cx - DAY_PX, cy, { target: a1 });
    await frames(3);
    expect(draggedDots(gantt)).toEqual([]);
    expect(dots(gantt)).toEqual([dot(a, 30)]);
  });

  test('connect a dragged step to its parent without liveRowReordering', async () => {
    const gantt = await fixture(props, tree);
    const [a, a1, a2] = rowSteps(gantt);
    const [cx, cy] = center(a1);
    mouse('mousedown', cx, cy, { target: a1 });
    await frames(3);
    mouse('mousemove', cx, cy + 45, { target: a1 });
    await frames(2);
    const top = parseFloat(a1.style.top);
    expect(top).toBeGreaterThan(30);
    expect(segments(gantt)).toEqual([rail(a, 30, top + 15), tick(a, a1, top + 15)].sort());
    expect(draggedLines(gantt)).toEqual([rail(a1, top + 30, top + 45), tick(a1, a2, top + 45)].sort());
    mouse('mouseup', cx, cy + 45, { target: a1 });
    await frames(3);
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
