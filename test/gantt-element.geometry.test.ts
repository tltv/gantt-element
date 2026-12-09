/*
 * Steps are positioned with the timeline's positioning API
 * (getLeftPositionPercentageStringForDate etc.). The key property: a step's
 * rendered left/right edges line up with the timeline's resolution blocks
 * for the step's start/end dates.
 */
import { describe, expect, test } from 'vitest';
import {
  APRIL_2020,
  Resolution,
  allSteps,
  blockEdges,
  content,
  fixture,
  frames,
  leftInContent,
  resolutionBlocks,
  rowSteps,
  scrollContainer,
  timelineOf,
  waitForGantt,
} from './fixture';
import type { GanttElement, GanttStepElement } from './fixture';

const step = (start: string, end: string, extra: Record<string, string> = {}) => ({ attrs: { start, end, ...extra } });

function width(el: Element): number {
  return el.getBoundingClientRect().width;
}

/** Asserts that the step spans resolution blocks [from, to) of the timeline. */
function expectSpansBlocks(gantt: GanttElement, s: GanttStepElement, from: number, to: number) {
  const edges = blockEdges(gantt);
  const blocks = resolutionBlocks(gantt);
  const right = to < blocks.length ? edges[to] : edges[blocks.length - 1] + width(blocks[blocks.length - 1]);
  expect(leftInContent(gantt, s)).toBeCloseTo(edges[from], 0);
  expect(leftInContent(gantt, s) + width(s)).toBeCloseTo(right, 0);
}

describe('Day resolution', () => {
  const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'Europe/Helsinki' };

  test('fitting gantt: content is as wide as the timeline and one day is 40px', async () => {
    const gantt = await fixture(props, [step('2020-04-05T00:00:00', '2020-04-10T00:00:00')], { width: 1200 });
    expect(width(content(gantt))).toBeCloseTo(1200, 0);
    expect(width(content(gantt))).toBeCloseTo(width(timelineOf(gantt)), 0);
    expect(blockEdges(gantt)[1]).toBeCloseTo(40, 1);
  });

  test('step lines up with the day blocks of its start and end', async () => {
    const gantt = await fixture(props, [step('2020-04-05T00:00:00', '2020-04-10T00:00:00')]);
    expectSpansBlocks(gantt, rowSteps(gantt)[0], 4, 9);
  });

  test('step position uses percentages of the content width', async () => {
    const gantt = await fixture(props, [step('2020-04-05T00:00:00', '2020-04-10T00:00:00')]);
    const s = rowSteps(gantt)[0];
    expect(s.style.getPropertyValue('--gantt-step-left')).toMatch(/%$/);
    expect(s.style.getPropertyValue('--gantt-step-width')).toMatch(/%$/);
    expect(parseFloat(s.stepLeft)).toBeCloseTo((4 / 30) * 100, 3);
    expect(parseFloat(s.stepWidth)).toBeCloseTo((5 / 30) * 100, 3);
  });

  test('partial days are positioned proportionally', async () => {
    const gantt = await fixture(props, [step('2020-04-05T12:00:00', '2020-04-06T06:00:00')]);
    const s = rowSteps(gantt)[0];
    expect(leftInContent(gantt, s)).toBeCloseTo(4.5 * 40, 0);
    expect(width(s)).toBeCloseTo(0.75 * 40, 0);
  });

  test('step at the range start and end', async () => {
    const gantt = await fixture(props, [step('2020-04-01T00:00:00', '2020-05-01T00:00:00')]);
    expectSpansBlocks(gantt, rowSteps(gantt)[0], 0, 30);
  });

  test('overflowing gantt: steps still line up with the blocks', async () => {
    const gantt = await fixture({ ...props, end: '2020-09-30' }, [step('2020-06-10T00:00:00', '2020-06-20T00:00:00')], {
      width: 400,
    });
    expect(timelineOf(gantt).isTimelineOverflowingHorizontally()).toBe(true);
    expect(scrollContainer(gantt).scrollWidth).toBeGreaterThan(scrollContainer(gantt).clientWidth);
    // The timeline paints only the blocks in view, so use the (uniform) day width.
    const dayWidth = blockEdges(gantt)[1];
    const s = rowSteps(gantt)[0];
    expect(leftInContent(gantt, s)).toBeCloseTo(70 * dayWidth, 0);
    expect(width(s)).toBeCloseTo(10 * dayWidth, 0);
  });

  test('steps keep lining up after the container is resized', async () => {
    const gantt = await fixture(props, [step('2020-04-05T00:00:00', '2020-04-10T00:00:00')], { width: 1200 });
    (gantt.parentElement as HTMLElement).style.width = '600px';
    await waitForGantt(gantt);
    await expect.poll(() => width(content(gantt))).toBeCloseTo(600, 0);
    expectSpansBlocks(gantt, rowSteps(gantt)[0], 4, 9);
  });

  test('changing the gantt range repositions the steps', async () => {
    const gantt = await fixture(props, [step('2020-04-05T00:00:00', '2020-04-10T00:00:00')]);
    gantt.start = '2020-04-03';
    await waitForGantt(gantt);
    await expect.poll(() => rowSteps(gantt)[0].stepLeft).toMatch(/^7\.1/); // 2 / 28 days
    expectSpansBlocks(gantt, rowSteps(gantt)[0], 2, 7);
  });

  test('changing step start/end repositions it', async () => {
    const gantt = await fixture(props, [step('2020-04-05T00:00:00', '2020-04-10T00:00:00')]);
    rowSteps(gantt)[0].setAttribute('start', '2020-04-02T00:00:00');
    await waitForGantt(gantt);
    await expect.poll(() => leftInContent(gantt, rowSteps(gantt)[0])).toBeCloseTo(40, 0);
    expectSpansBlocks(gantt, rowSteps(gantt)[0], 1, 9);
  });
});

describe('other resolutions', () => {
  test('Hour: step across the spring-forward DST change spans real hours', async () => {
    // Europe/Helsinki skips 03:00-04:00 on 2020-03-29; the timeline has no block for it.
    const gantt = await fixture(
      { resolution: Resolution.Hour, start: '2020-03-29T00', end: '2020-03-29T11', zone: 'Europe/Helsinki' },
      [step('2020-03-29T02:00:00', '2020-03-29T05:00:00')],
    );
    expect(resolutionBlocks(gantt)).toHaveLength(11);
    expectSpansBlocks(gantt, rowSteps(gantt)[0], 2, 4);
  });

  test('Week: step lines up with day columns', async () => {
    const gantt = await fixture(
      { resolution: Resolution.Week, start: '2020-04-06', end: '2020-05-31', zone: 'UTC', firstDayOfWeek: 2 },
      [step('2020-04-13T00:00:00', '2020-04-27T00:00:00')],
    );
    expectSpansBlocks(gantt, rowSteps(gantt)[0], 1, 3);
  });

  test('Month: step lines up with month blocks of different widths', async () => {
    const gantt = await fixture(
      { resolution: Resolution.Month, start: '2020-01-01', end: '2020-12-31', zone: 'America/New_York' },
      [step('2020-02-01T00:00:00', '2020-04-01T00:00:00')],
    );
    expectSpansBlocks(gantt, rowSteps(gantt)[0], 1, 3);
  });

  test('Year: step lines up with year blocks', async () => {
    const gantt = await fixture(
      { resolution: Resolution.Year, start: '2018-01-01', end: '2023-12-31', zone: 'Asia/Kolkata' },
      [step('2020-01-01T00:00:00', '2022-01-01T00:00:00')],
    );
    expectSpansBlocks(gantt, rowSteps(gantt)[0], 2, 4);
  });
});

describe('sub-steps', () => {
  const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'UTC' };

  test('are positioned relative to the owner step', async () => {
    const gantt = await fixture(props, [
      { ...step('2020-04-01T00:00:00', '2020-04-11T00:00:00'), substeps: [step('2020-04-03T00:00:00', '2020-04-05T00:00:00')] },
    ]);
    const owner = rowSteps(gantt)[0];
    const sub = owner.querySelector('gantt-step-element') as GanttStepElement;
    expect(parseFloat(sub.stepLeft)).toBeCloseTo(20, 3);
    expect(parseFloat(sub.stepWidth)).toBeCloseTo(20, 3);
    expect(leftInContent(gantt, sub)).toBeCloseTo(80, 0);
    expect(width(sub)).toBeCloseTo(80, 0);
  });

  test('sub-step flags, owner and classes', async () => {
    const gantt = await fixture(props, [
      { ...step('2020-04-01T00:00:00', '2020-04-11T00:00:00'), substeps: [step('2020-04-03T00:00:00', '2020-04-05T00:00:00')] },
    ]);
    const [owner, sub] = allSteps(gantt);
    expect(owner.substep).toBe(false);
    expect(owner.hasSubSteps()).toBe(true);
    expect(owner.getSubSteps()).toEqual([sub]);
    expect(sub.substep).toBe(true);
    expect(sub.owner).toBe(owner);
    expect(sub.classList.contains('substep')).toBe(true);
  });

  test('follow the owner when it moves', async () => {
    const gantt = await fixture(props, [
      { ...step('2020-04-01T00:00:00', '2020-04-11T00:00:00'), substeps: [step('2020-04-03T00:00:00', '2020-04-05T00:00:00')] },
    ]);
    const [owner, sub] = allSteps(gantt);
    owner.setAttribute('start', '2020-04-02T00:00:00');
    owner.setAttribute('end', '2020-04-12T00:00:00');
    await waitForGantt(gantt);
    await expect.poll(() => leftInContent(gantt, sub)).toBeCloseTo(80, 0);
    expect(parseFloat(sub.stepLeft)).toBeCloseTo(10, 3);
  });

  test('keep their size on every frame while the owner shrinks', async () => {
    const gantt = await fixture(props, [
      {
        ...step('2020-04-01T00:00:00', '2020-04-11T00:00:00'),
        substeps: [step('2020-04-01T00:00:00', '2020-04-03T00:00:00'), step('2020-04-05T00:00:00', '2020-04-11T00:00:00')],
      },
    ]);
    const [owner, a, b] = allSteps(gantt);
    const widths: number[] = [];
    const sample = (count: number) => {
      widths.push(width(a));
      if (count > 1) requestAnimationFrame(() => sample(count - 1));
    };
    owner.setAttribute('end', '2020-04-09T00:00:00');
    b.setAttribute('start', '2020-04-04T00:00:00');
    b.setAttribute('end', '2020-04-09T00:00:00');
    requestAnimationFrame(() => sample(4));
    await frames(5);
    expect(width(owner)).toBeCloseTo(320, 0);
    for (const w of widths) expect(w).toBeCloseTo(80, 0);
  });
});

describe('rows', () => {
  const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'UTC' };
  const three = [
    step('2020-04-02T00:00:00', '2020-04-05T00:00:00'),
    step('2020-04-03T00:00:00', '2020-04-06T00:00:00'),
    step('2020-04-04T00:00:00', '2020-04-07T00:00:00'),
  ];

  test('each top-level step is on its own row, 30px high by default', async () => {
    const gantt = await fixture(props, three);
    expect(rowSteps(gantt).map((s) => s.style.top)).toEqual(['0px', '30px', '60px']);
    expect(rowSteps(gantt).map((s) => s.getBoundingClientRect().height)).toEqual([30, 30, 30]);
    expect(content(gantt).style.height).toBe('90px');
  });

  test('row height includes vertical margins', async () => {
    const gantt = await fixture(
      props,
      three.map((s) => ({ ...s, style: 'margin: 5px 0;' })),
    );
    expect(rowSteps(gantt).map((s) => s.style.top)).toEqual(['0px', '40px', '80px']);
    expect(content(gantt).style.height).toBe('120px');
  });

  test('positions and uids follow document order', async () => {
    const gantt = await fixture(props, [...three.slice(0, 2), step('2020-04-04T00:00:00', '2020-04-07T00:00:00', { uid: 'custom' })]);
    expect(rowSteps(gantt).map((s) => s.position)).toEqual([0, 1, 2]);
    expect(rowSteps(gantt).map((s) => s.uid)).toEqual(['0', '1', 'custom']);
  });

  test('sub-step uids are prefixed with the owner uid', async () => {
    const gantt = await fixture(props, [
      step('2020-04-01T00:00:00', '2020-04-03T00:00:00'),
      {
        ...step('2020-04-01T00:00:00', '2020-04-11T00:00:00'),
        substeps: [step('2020-04-03T00:00:00', '2020-04-05T00:00:00'), step('2020-04-06T00:00:00', '2020-04-08T00:00:00')],
      },
    ]);
    await expect.poll(() => allSteps(gantt).map((s) => s.uid)).toEqual(['0', '1', '1-0', '1-1']);
  });

  test('appending a step adds a row', async () => {
    const gantt = await fixture(props, three.slice(0, 2));
    const added = document.createElement('gantt-step-element') as GanttStepElement;
    added.setAttribute('start', '2020-04-10T00:00:00');
    added.setAttribute('end', '2020-04-12T00:00:00');
    gantt.appendChild(added);
    await waitForGantt(gantt);
    await expect.poll(() => content(gantt).style.height).toBe('90px');
    expect(added.position).toBe(2);
    expect(added.style.top).toBe('60px');
    expect(gantt.getSteps()).toEqual(rowSteps(gantt));
  });

  test('removing a step removes its row', async () => {
    const gantt = await fixture(props, three);
    rowSteps(gantt)[0].remove();
    await waitForGantt(gantt);
    await expect.poll(() => content(gantt).style.height).toBe('60px');
    expect(rowSteps(gantt).map((s) => s.style.top)).toEqual(['0px', '30px']);
    expect(rowSteps(gantt).map((s) => s.position)).toEqual([0, 1]);
  });
});

describe('background grid', () => {
  const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'UTC' };
  const steps = [step('2020-04-02T00:00:00', '2020-04-05T00:00:00'), step('2020-04-03T00:00:00', '2020-04-06T00:00:00')];

  test('Day: grid cell is one day wide and one row high', async () => {
    const gantt = await fixture(props, steps);
    const container = scrollContainer(gantt);
    expect(container.style.backgroundImage).toBe('');
    const [cellWidth, cellHeight] = container.style.backgroundSize.split(' ');
    expect(parseFloat(cellWidth)).toBeCloseTo((40 / 1200) * 100, 3);
    expect(cellWidth).toMatch(/%$/);
    expect(cellHeight).toBe('30px');
  });

  test('overflowing gantt uses px grid size', async () => {
    const gantt = await fixture({ ...props, end: '2020-09-30' }, steps, { width: 400 });
    const [cellWidth] = scrollContainer(gantt).style.backgroundSize.split(' ');
    expect(cellWidth).toMatch(/px$/);
    expect(parseFloat(cellWidth)).toBeCloseTo(width(resolutionBlocks(gantt)[1]), 0);
  });

  test('Month: grid is hidden because months have different widths', async () => {
    const gantt = await fixture({ resolution: Resolution.Month, start: '2020-01-01', end: '2020-12-31', zone: 'UTC' }, steps);
    expect(scrollContainer(gantt).style.backgroundImage).toBe('none');
  });

  test('backgroundGridEnabled=false hides the grid', async () => {
    const gantt = await fixture({ ...props, backgroundGridEnabled: false }, steps);
    expect(scrollContainer(gantt).style.backgroundImage).toBe('none');
  });

  test('backgroundgridenabled="false" attribute hides the grid', async () => {
    const gantt = await fixture(props, steps, { attrs: { backgroundgridenabled: 'false' } });
    expect(scrollContainer(gantt).style.backgroundImage).toBe('none');
  });
});

describe('height', () => {
  const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'UTC' };
  const steps = Array.from({ length: 10 }, (_, i) => step(`2020-04-${String(i + 2).padStart(2, '0')}T00:00:00`, '2020-04-20T00:00:00'));

  test('auto height: container grows with the rows', async () => {
    const gantt = await fixture(props, steps);
    expect(scrollContainer(gantt).style.height).toBe('auto');
    expect(gantt.isContentOverflowingVertically()).toBe(false);
  });

  test('fixed --gantt-element-height: container is the gantt height minus the timeline', async () => {
    const gantt = await fixture(props, steps, { style: '--gantt-element-height: 200px;' });
    await expect.poll(() => gantt.getBoundingClientRect().height).toBeCloseTo(200, 0);
    const timelineHeight = timelineOf(gantt).getBoundingClientRect().height;
    expect(scrollContainer(gantt).getBoundingClientRect().height).toBeCloseTo(200 - timelineHeight, 0);
    expect(gantt.isContentOverflowingVertically()).toBe(true);
  });

  test('vertical scroll bar: timeline and content are as wide as the area left free of the scroll bar', async () => {
    const gantt = await fixture(props, steps, { style: '--gantt-element-height: 200px;' });
    const container = scrollContainer(gantt);
    const overlayGutter = gantt.scrollbarWidth > 0 ? 0 : 16;
    await expect.poll(() => width(timelineOf(gantt))).toBeCloseTo(container.clientWidth - overlayGutter, 0);
    expect(width(content(gantt))).toBeCloseTo(width(timelineOf(gantt)), 0);
  });
});
