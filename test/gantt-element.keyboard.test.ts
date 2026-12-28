/*
 * Keyboard navigation with real key presses: content, row, step and move mode.
 *
 * With width 1200 and 30 days, one day is exactly 40px.
 */
import { describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import {
  APRIL_2020, Resolution, allSteps, center, click, collect, fixture, frames, macrotask, mouse, rowSteps, scrollContainer, shadow,
} from './fixture';
import type { GanttElement, StepSpec } from './fixture';

const ZONE = 'Europe/Helsinki';
const props = { ...APRIL_2020, resolution: Resolution.Day, zone: ZONE, keyboardNavigation: true };
const snapped = { ...props, snapToResolution: true };
const steps: StepSpec[] = [
  { attrs: { uid: 'a', caption: 'A', start: '2020-04-05T10:00:00', end: '2020-04-10T10:00:00' } },
  {
    attrs: { uid: 'b', caption: 'B', start: '2020-04-08T00:00:00', end: '2020-04-20T00:00:00' },
    substeps: [
      { attrs: { uid: 'b2', caption: 'B2', start: '2020-04-15T00:00:00', end: '2020-04-18T00:00:00' } },
      { attrs: { uid: 'b1', caption: 'B1', start: '2020-04-09T00:00:00', end: '2020-04-12T00:00:00' } },
    ],
  },
  { attrs: { uid: 'c', caption: 'C', start: '2020-04-12T00:00:00', end: '2020-04-15T00:00:00' } },
];

async function press(keys: string) {
  await userEvent.keyboard(keys);
  await frames(2);
  await macrotask();
}

/** What is focused: 'content', 'row <uid>', the uid of a step, or null. */
function focused(gantt: GanttElement): string | null {
  const inner = gantt.shadowRoot!.activeElement;
  if (inner === scrollContainer(gantt)) {
    return 'content';
  }
  if (inner === shadow(gantt, 'focused-row')) {
    const top = parseFloat((inner as HTMLElement).style.top);
    return `row ${rowSteps(gantt).find((row) => parseFloat(row.style.top) === top)?.uid}`;
  }
  return allSteps(gantt).find((step) => step === document.activeElement)?.uid ?? null;
}

function addButtons(gantt: GanttElement) {
  const [before, after] = ['before', 'after'].map((id) => Object.assign(document.createElement('button'), { id, textContent: id }));
  gantt.parentElement!.prepend(before);
  gantt.parentElement!.append(after);
  return { before, after };
}

/** Focuses the step in the given row and optionally starts its move mode. */
async function focusStep(gantt: GanttElement, row: number, moveMode = false) {
  scrollContainer(gantt).focus();
  await press('{Enter}');
  for (let i = 0; i < row; i++) {
    await press('{ArrowDown}');
  }
  await press(moveMode ? '{Enter}{Enter}' : '{Enter}');
}

describe('focus', () => {
  test('gantt is one tab stop in both directions, also from inside', async () => {
    const gantt = await fixture(props, steps);
    const { before, after } = addButtons(gantt);
    before.focus();
    await userEvent.tab();
    expect(focused(gantt)).toBe('content');
    await userEvent.tab();
    expect(document.activeElement).toBe(after);
    await userEvent.tab({ shift: true });
    expect(focused(gantt)).toBe('content');
    await press('{Enter}');
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(before);

    await focusStep(gantt, 1);
    expect(focused(gantt)).toBe('b');
    await userEvent.tab();
    expect(document.activeElement).toBe(after);
    await userEvent.tab({ shift: true });
    expect(focused(gantt)).toBe('content');
  });

  test('Enter goes deeper, Backspace back and Escape to the content and out', async () => {
    const gantt = await fixture(props, steps);
    scrollContainer(gantt).focus();
    await press('{Enter}');
    expect(focused(gantt)).toBe('row a');
    await press('{ArrowUp}');
    expect(focused(gantt)).toBe('row a');
    await press('{ArrowDown}');
    expect(focused(gantt)).toBe('row b');
    await press('{Enter}');
    expect(focused(gantt)).toBe('b');
    await press('{Backspace}');
    expect(focused(gantt)).toBe('row b');
    await press('{Backspace}');
    expect(focused(gantt)).toBe('content');
    await focusStep(gantt, 0);
    await press('{Escape}');
    expect(focused(gantt)).toBe('content');
    await press('{Escape}');
    expect(focused(gantt)).toBe(null);
  });

  test('Left and Right go through the row by start, Up and Down change the row', async () => {
    const gantt = await fixture(props, steps);
    await focusStep(gantt, 1);
    const visited = [];
    for (const key of ['Right', 'Right', 'Right', 'Left', 'Down', 'Up', 'Up']) {
      await press(`{Arrow${key}}`);
      visited.push(focused(gantt));
    }
    expect(visited).toEqual(['b1', 'b2', 'b2', 'b1', 'c', 'b', 'a']);
  });

  test('scrolls focused rows and steps into view', async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      attrs: { uid: `${i}`, start: '2020-04-25T00:00:00', end: '2020-04-26T00:00:00' },
    }));
    const gantt = await fixture(props, many, { width: 400, style: '--gantt-element-height: 200px' });
    const container = scrollContainer(gantt);
    container.scrollTop = 45;
    container.focus();
    await press('{Enter}');
    expect(focused(gantt)).toBe('row 2');
    expect(container.scrollTop).toBe(45);
    for (let i = 0; i < 6; i++) {
      await press('{ArrowDown}');
    }
    expect(focused(gantt)).toBe('row 8');
    expect(container.scrollTop).toBeGreaterThan(45);
    const row = shadow(gantt, 'focused-row').getBoundingClientRect();
    const view = container.getBoundingClientRect();
    expect(row.bottom).toBeLessThanOrEqual(view.top + container.clientHeight + 1);

    expect(container.scrollLeft).toBe(0);
    await press('{ArrowRight}');
    expect(container.scrollLeft).toBeGreaterThan(0);
    await press('{Enter}');
    const step = rowSteps(gantt)[8].getBoundingClientRect();
    expect(step.left).toBeGreaterThanOrEqual(view.left - 1);
    expect(step.right).toBeLessThanOrEqual(view.left + container.clientWidth + 1);
  });

  test('keys in the content of a step are left to it', async () => {
    const gantt = await fixture(props, steps);
    const input = document.createElement('input');
    rowSteps(gantt)[0].append(input);
    input.focus();
    await press('ab{Backspace}{Enter}');
    expect(input.value).toBe('a');
    expect(document.activeElement).toBe(input);
  });

  test('focus outline of a step is over its sub-steps', async () => {
    const gantt = await fixture(props, steps);
    await focusStep(gantt, 1);
    const outline = getComputedStyle(rowSteps(gantt)[1], '::after');
    expect(outline.borderTopWidth).toBe('2px');
    expect(Number(outline.zIndex)).toBeGreaterThan(Number(getComputedStyle(allSteps(gantt)[2]).zIndex));
  });

  test('clicked step is focused', async () => {
    const gantt = await fixture(props, steps);
    await userEvent.click(rowSteps(gantt)[2]);
    expect(focused(gantt)).toBe('c');
  });

  test('can be turned off while a step is moved', async () => {
    const gantt = await fixture(props, steps);
    const step = rowSteps(gantt)[0];
    rowSteps(gantt)[1].tabIndex = 0; // the application's own
    await focusStep(gantt, 1);
    await focusStep(gantt, 0, true);
    gantt.keyboardNavigation = false;
    await gantt.updateComplete;
    expect(step.moving).toBe(false);
    expect(step.hasAttribute('tabindex')).toBe(false);
    expect(rowSteps(gantt)[1].tabIndex).toBe(0);
    expect(gantt.querySelector('.keyboard-focusable')).toBe(null);
    expect(scrollContainer(gantt).hasAttribute('tabindex')).toBe(false);
  });
});

describe('off by default', () => {
  const defaults = { ...APRIL_2020, resolution: Resolution.Day, zone: ZONE };

  test.each<Record<string, string>>([{}, { keyboardnavigation: 'false' }])('nothing is focusable or announced, attributes %o', async (attrs) => {
    const gantt = await fixture(defaults, steps, { attrs });
    expect(gantt.keyboardNavigation).toBe(false);
    const container = scrollContainer(gantt);
    expect(['tabindex', 'role', 'aria-label'].filter((name) => container.hasAttribute(name))).toEqual([]);
    expect(getComputedStyle(shadow(gantt, 'focused-row')).display).toBe('none');
    const clicks = collect(gantt, 'ganttStepClick');
    await userEvent.click(rowSteps(gantt)[2]);
    expect(clicks).toHaveLength(1);
    expect(focused(gantt)).toBe(null);
    expect(rowSteps(gantt)[2].hasAttribute('tabindex')).toBe(false);
  });

  test("keys and focus of the application's focusable steps are left alone", async () => {
    const gantt = await fixture(defaults, steps);
    const events = ['ganttStepClick', 'ganttBackgroundClick', 'ganttStepMove'].map((type) => collect(gantt, type));
    const keys: Array<[string, boolean]> = [];
    gantt.parentElement!.addEventListener('keydown', (e) => keys.push([e.key, e.defaultPrevented]));
    const step = rowSteps(gantt)[0];
    step.tabIndex = 0;
    step.focus();
    await press('{Enter}{ArrowRight}{Enter} {Escape}');
    expect(keys).toEqual([['Enter', false], ['ArrowRight', false], ['Enter', false], [' ', false], ['Escape', false]]);
    expect(events).toEqual([[], [], []]);
    expect(step.moving).toBeFalsy();
    expect(step.className).not.toContain('keyboard');
  });

  test('can be turned on', async () => {
    const gantt = await fixture(defaults, steps);
    gantt.setAttribute('keyboardnavigation', '');
    await gantt.updateComplete;
    expect(scrollContainer(gantt).tabIndex).toBe(0);
    expect(scrollContainer(gantt).getAttribute('role')).toBe('application');
    await focusStep(gantt, 0);
    expect(focused(gantt)).toBe('a');
  });
});

test('Space clicks the content, row or step', async () => {
  const gantt = await fixture(props, steps);
  const background = collect(gantt, 'ganttBackgroundClick');
  const clicks = collect(gantt, 'ganttStepClick');
  scrollContainer(gantt).focus();
  await press(' {Enter}{ArrowDown} {Enter}{ArrowRight} ');
  expect(background).toMatchObject([
    { index: null, rowUid: null, date: '2020-04-01T00:00:00', clickCount: 1 },
    { index: 1, rowUid: 'b' },
  ]);
  expect(clicks).toMatchObject([{ uid: 'b1', index: 1, rowUid: 'b', date: '2020-04-09T00:00:00', clickCount: 1 }]);
});

describe('move mode', () => {
  test('moves by 5 pixels without snapping, fires one event on Enter', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[0];
    await focusStep(gantt, 0, true);
    expect(step.moving).toBe(true);
    const left = step.getBoundingClientRect().left;
    await press('{ArrowRight}{ArrowRight}{ArrowRight}{ArrowLeft}');
    expect(step.getBoundingClientRect().left).toBeCloseTo(left + 10, 0);
    expect(moves).toEqual([]);
    await press('{Enter}');
    expect(moves).toMatchObject([{ uid: 'a', newUid: 'a', start: '2020-04-05T16:00:00', end: '2020-04-10T16:00:00' }]);
    expect(step.moving).toBe(false);
    expect(step.getBoundingClientRect().left).toBeCloseTo(left + 10, 0);
    expect(focused(gantt)).toBe('a');
  });

  test('moves to the next snapping points', async () => {
    const gantt = await fixture({ ...props, snapToResolution: true, snapOffset: 'PT8H' }, steps);
    const moves = collect(gantt, 'ganttStepMove');
    await focusStep(gantt, 0, true);
    await press('{ArrowLeft}{Enter}');
    expect(moves[0]).toMatchObject({ start: '2020-04-05T08:00:00', end: '2020-04-10T08:00:00' });
    await press('{Enter}{ArrowRight}{ArrowRight}{Enter}');
    expect(moves[1]).toMatchObject({ start: '2020-04-07T08:00:00', end: '2020-04-12T08:00:00' });
  });

  test('uses a snapFunction with points closer than the resolution', async () => {
    const quarter = 6 * 3600 * 1000;
    const snapFunction = (date: Date) => new Date(Math.round(date.getTime() / quarter) * quarter);
    const gantt = await fixture({ ...props, zone: 'UTC', snapToResolution: true, snapFunction }, steps);
    const moves = collect(gantt, 'ganttStepMove');
    await focusStep(gantt, 2, true);
    await press('{ArrowRight}{ArrowRight}{ArrowRight}{Enter}');
    expect(moves[0]).toMatchObject({ start: '2020-04-12T18:00:00', end: '2020-04-15T18:00:00' });
  });

  test('stops at the ends of the timeline', async () => {
    const gantt = await fixture(snapped, [{ attrs: { uid: 'x', start: '2020-04-02T00:00:00', end: '2020-04-29T00:00:00' } }]);
    const moves = collect(gantt, 'ganttStepMove');
    await focusStep(gantt, 0, true);
    await press('{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{Enter}');
    expect(moves[0]).toMatchObject({ start: '2020-04-04T00:00:00', end: '2020-05-01T00:00:00' });
  });

  test('Shift moves the start and Ctrl the end', async () => {
    const gantt = await fixture(snapped, steps);
    const moves = collect(gantt, 'ganttStepMove');
    const resizes = collect(gantt, 'ganttStepResize');
    await focusStep(gantt, 2, true);
    await press('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}{Control>}{ArrowRight}{/Control}{Enter}');
    expect(resizes).toMatchObject([{ uid: 'c', start: '2020-04-10T00:00:00', end: '2020-04-16T00:00:00' }]);
    expect(moves).toEqual([]);
    // the start stays before the end
    await press('{Enter}{Control>}{ArrowLeft>10/}{/Control}{Enter}');
    expect(resizes[1]).toMatchObject({ start: '2020-04-10T00:00:00', end: '2020-04-11T00:00:00' });
  });

  test('resized and moved to another row fires both events', async () => {
    const gantt = await fixture(snapped, steps);
    const moves = collect(gantt, 'ganttStepMove');
    const resizes = collect(gantt, 'ganttStepResize');
    await focusStep(gantt, 2, true);
    await press('{ArrowRight}{Control>}{ArrowRight}{/Control}{ArrowUp}{Enter}');
    const range = { start: '2020-04-13T00:00:00', end: '2020-04-17T00:00:00' };
    expect(resizes).toMatchObject([range]);
    expect(moves).toMatchObject([{ ...range, newUid: 'b' }]);
  });

  test.each([false, true])('moves between rows and keeps the focus, liveRowReordering %s', async (liveRowReordering) => {
    const gantt = await fixture({ ...props, liveRowReordering }, steps);
    const moves = collect(gantt, 'ganttStepMove');
    await focusStep(gantt, 0, true);
    await press('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowUp}{Enter}');
    expect(moves).toMatchObject([{ uid: 'a', newUid: 'b', start: '2020-04-05T10:00:00', end: '2020-04-10T10:00:00' }]);
    expect(rowSteps(gantt).map((s) => s.uid)).toEqual(['b', 'a', 'c']);
    expect(focused(gantt)).toBe('a');
    await press('{Enter}{ArrowUp}{Enter}');
    expect(rowSteps(gantt).map((s) => s.uid)).toEqual(['a', 'b', 'c']);
    await press('{Backspace}');
    expect(focused(gantt)).toBe('row a');
  });

  test.each([false, true])('moves the branch with the step, liveRowReordering %s', async (liveRowReordering) => {
    const at = { start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00' };
    const gantt = await fixture({ ...props, liveRowReordering }, [
      { attrs: { uid: 'p', ...at } }, { attrs: { uid: 'child', parentuid: 'p', ...at } }, { attrs: { uid: 'x', ...at } }, { attrs: { uid: 'y', ...at } },
    ]);
    await focusStep(gantt, 0, true);
    await press('{ArrowDown}{Enter}');
    expect(rowSteps(gantt).map((s) => s.uid)).toEqual(['x', 'p', 'child', 'y']);
    await press('{Enter}{ArrowUp}{Enter}');
    expect(rowSteps(gantt).map((s) => s.uid)).toEqual(['p', 'child', 'x', 'y']);
  });

  test('postponed move: focus is kept when the handler updates the DOM later', async () => {
    const gantt = await fixture({ ...props, posponedMoveDOMChanges: true }, steps);
    const step = rowSteps(gantt)[2];
    await focusStep(gantt, 2, true);
    await press('{ArrowUp}{Enter}');
    expect(rowSteps(gantt).map((s) => s.uid)).toEqual(['a', 'b', 'c']);
    await press('{Enter}');
    expect(step.moving).toBeFalsy(); // waits for the handler
    step.remove();
    gantt.insertBefore(step, rowSteps(gantt)[1]);
    step.style.pointerEvents = 'auto';
    await frames(3);
    expect(focused(gantt)).toBe('c');
    await press('{Enter}');
    expect(step.moving).toBe(true);
  });

  test('sub-step is moved to another row by the handler', async () => {
    const gantt = await fixture(snapped, steps);
    const step = allSteps(gantt).find((s) => s.uid === 'b1')!;
    const moves = collect(gantt, 'ganttStepMove');
    await focusStep(gantt, 1);
    await press('{ArrowRight}{Enter}{ArrowDown}{ArrowRight}{Enter}');
    expect(moves).toMatchObject([{ uid: 'b1', newUid: 'c', start: '2020-04-10T00:00:00', end: '2020-04-13T00:00:00' }]);
    rowSteps(gantt)[2].append(step);
    await frames(3);
    expect(focused(gantt)).toBe('b1');
  });

  test.each(['Escape', 'focus', 'mouse'])('is cancelled by %s', async (by) => {
    const gantt = await fixture(props, steps);
    const { after } = addButtons(gantt);
    const events = [...['ganttStepMove', 'ganttStepResize'].map((type) => collect(gantt, type))];
    const step = rowSteps(gantt)[2];
    const before = step.getBoundingClientRect();
    await focusStep(gantt, 2, true);
    await press('{ArrowRight}{ArrowUp}{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}');
    expect(step.getBoundingClientRect().top).not.toBe(before.top);
    if (by === 'Escape') {
      await press('{Escape}');
      expect(focused(gantt)).toBe('c');
    } else if (by === 'focus') {
      after.focus();
    } else {
      mouse('mousedown', ...center(rowSteps(gantt)[0]));
      mouse('mouseup', ...center(rowSteps(gantt)[0]));
    }
    await frames(3);
    const rect = step.getBoundingClientRect();
    expect([rect.left, rect.top, rect.width]).toEqual([before.left, before.top, before.width]);
    expect(step.moving).toBeFalsy();
    expect(events).toEqual([[], []]);
  });

  test('cannot be started while the step is dragged with the mouse', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect(gantt, 'ganttStepMove');
    await focusStep(gantt, 2);
    const step = rowSteps(gantt)[2];
    const left = step.getBoundingClientRect().left;
    const [x, y] = center(step);
    mouse('mousedown', x, y, { target: step });
    await frames(3);
    mouse('mousemove', x + 40, y, { target: step });
    await press('{Enter}');
    expect(step.classList.contains('keyboard-moving')).toBe(false);
    mouse('mousemove', x + 80, y, { target: step });
    mouse('mouseup', x + 80, y, { target: step });
    await frames(3);
    expect(moves).toMatchObject([{ uid: 'c', start: '2020-04-14T00:00:00', end: '2020-04-17T00:00:00' }]);
    await press('{Escape}');
    expect(step.getBoundingClientRect().left).toBeCloseTo(left + 80, 0);
    // possible again after the drag
    await focusStep(gantt, 2, true);
    expect(step.classList.contains('keyboard-moving')).toBe(true);
  });

  test('ends when the moved sub-step is removed', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect(gantt, 'ganttStepMove');
    await focusStep(gantt, 1);
    await press('{ArrowRight}{Enter}{ArrowRight}');
    const step = allSteps(gantt).find((s) => s.uid === 'b1')!;
    expect(step.moving).toBe(true);
    step.remove();
    await frames(3);
    expect(step.moving).toBe(false);
    scrollContainer(gantt).focus();
    await press('{Enter}');
    expect(focused(gantt)).toBe('row a');
    expect(moves).toEqual([]);
  });

  test('moved and resized back without snapping returns to the original dates', async () => {
    const gantt = await fixture(props, steps, { width: 1234 });
    const events = ['ganttStepMove', 'ganttStepResize'].map((type) => collect(gantt, type));
    await focusStep(gantt, 0, true);
    await press('{ArrowRight}{ArrowRight}{ArrowLeft}{ArrowLeft}{Control>}{ArrowRight}{ArrowLeft}{/Control}{Enter}');
    expect(events).toEqual([[], []]);
  });

  test('resizes by 5 pixels without snapping, down to the minimum width', async () => {
    const gantt = await fixture(props, steps);
    const resizes = collect(gantt, 'ganttStepResize');
    const step = rowSteps(gantt)[2];
    await focusStep(gantt, 2, true);
    await press('{Control>}{ArrowRight}{/Control}{Enter}');
    expect(resizes).toMatchObject([{ start: '2020-04-12T00:00:00', end: '2020-04-15T03:00:00' }]);
    await press('{Enter}{Shift>}{ArrowRight>40/}{/Shift}{Enter}');
    expect(step.getBoundingClientRect().width).toBeCloseTo(10, 0);
  });

  test('step stays at its dates when the gantt is resized', async () => {
    const gantt = await fixture(snapped, steps);
    const moves = collect(gantt, 'ganttStepMove');
    const step = rowSteps(gantt)[2];
    await focusStep(gantt, 2, true);
    await press('{ArrowRight}');
    gantt.parentElement!.style.width = '900px';
    // a day is 30px
    await vi.waitFor(() => {
      const rect = step.getBoundingClientRect();
      expect(rect.left - gantt.getBoundingClientRect().left).toBeCloseTo(12 * 30, 0);
      expect(rect.width).toBeCloseTo(3 * 30, 0);
    });
    await press('{Enter}');
    expect(moves).toMatchObject([{ start: '2020-04-13T00:00:00', end: '2020-04-16T00:00:00' }]);
  });

  test('accepted without changes fires nothing', async () => {
    const gantt = await fixture(props, steps);
    const moves = collect(gantt, 'ganttStepMove');
    await focusStep(gantt, 0, true);
    await press('{ArrowRight}{ArrowLeft}{Enter}');
    expect(moves).toEqual([]);
    expect(rowSteps(gantt)[0].moving).toBe(false);
    await click(...center(rowSteps(gantt)[0]));
    expect(rowSteps(gantt)[0].moving).toBe(false);
  });

  test('respects disabled moving and resizing', async () => {
    const gantt = await fixture({ ...props, movableSteps: false, resizableSteps: false }, steps);
    const step = rowSteps(gantt)[2];
    const left = step.getBoundingClientRect().left;
    await focusStep(gantt, 2, true);
    await press('{ArrowRight}{Shift>}{ArrowLeft}{/Shift}');
    expect(step.getBoundingClientRect().left).toBe(left);
    await press('{Escape}');
    gantt.movableStepsBetweenRows = false;
    await press('{Enter}');
    expect(step.moving).toBeFalsy();
    expect(step.resizing).toBeFalsy();
  });
});

describe('keyBindings', () => {
  test('changed keys replace the defaults, the others stay', async () => {
    const gantt = await fixture({
      ...props,
      keyBindings: {
        content: { enter: 'Ctrl+Shift+Enter' },
        step: { enter: ['F2', 'Alt+m'], click: null },
        move: { right: 'd', endRight: 'Shift+D', accept: 'Ctrl+Enter' },
      },
    }, steps);
    const clicks = collect(gantt, 'ganttStepClick');
    const resizes = collect(gantt, 'ganttStepResize');
    const step = rowSteps(gantt)[0];
    scrollContainer(gantt).focus();
    await press('{Enter}{Shift>}{Enter}{/Shift}{Control>}{Enter}{/Control}');
    expect(focused(gantt)).toBe('content');
    await press('{Control>}{Shift>}{Enter}{/Shift}{/Control}');
    expect(focused(gantt)).toBe('row a');
    await press('{Enter}{Enter} ');
    expect(focused(gantt)).toBe('a');
    expect(step.moving).toBeFalsy();
    expect(clicks).toEqual([]);
    await press('{Alt>}m{/Alt}');
    expect(step.moving).toBe(true);
    await press('{Escape}{F2}');
    expect(step.moving).toBe(true);
    await press('{ArrowRight}d{Shift>}D{/Shift}{Enter}');
    expect(step.moving).toBe(true);
    await press('{Control>}{Enter}{/Control}');
    expect(resizes).toMatchObject([{ start: '2020-04-05T13:00:00', end: '2020-04-10T16:00:00' }]);
  });

  test('a key can be taken from the default of another action, and changed later', async () => {
    const gantt = await fixture({ ...props, keyBindings: { row: { enter: 'ArrowDown' } } }, steps);
    scrollContainer(gantt).focus();
    await press('{Enter}{ArrowDown}');
    expect(focused(gantt)).toBe('a');
    gantt.keyBindings = { step: { back: 'ArrowDown' } };
    await press('{ArrowDown}');
    expect(focused(gantt)).toBe('row a');
    await press('{ArrowDown}');
    expect(focused(gantt)).toBe('row b');
  });

  test('keys without an action are left to the application', async () => {
    const gantt = await fixture({ ...props, keyBindings: { step: { enter: 'F2' } } }, steps);
    const prevented: Record<string, boolean> = {};
    gantt.parentElement!.addEventListener('keydown', (e) => (prevented[e.key] = e.defaultPrevented));
    await focusStep(gantt, 0);
    await press('{Enter}{F2}');
    expect(prevented).toMatchObject({ Enter: false, F2: true });
  });

  test('invalid values are ignored with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const keyBindings = { row: { enter: 'Hyper+Enter', jump: 'j' }, other: {} } as GanttElement['keyBindings'];
      const gantt = await fixture({ ...props, keyBindings }, steps);
      scrollContainer(gantt).focus();
      await press('{Enter}{ArrowDown}');
      expect(focused(gantt)).toBe('row b');
      expect(warn.mock.calls.map(([message]) => message)).toEqual([
        expect.stringContaining('"other"'), expect.stringContaining('"Hyper+Enter" for row.enter'), expect.stringContaining('"row.jump"'),
      ]);
    } finally {
      warn.mockRestore();
    }
  });
});
