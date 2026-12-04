/*
 * Element lifecycle and diagnostics: resize observing while attached, debug
 * logging, and properties that are not attributes.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { APRIL_2020, Resolution, fixture, frames, rowSteps, scrollContainer, timelineOf, waitForGantt } from './fixture';

const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'UTC' };
const steps = [{ attrs: { start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00' } }];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('resize observing', () => {
  test('resizing the gantt updates its size', async () => {
    const gantt = await fixture(props, steps);
    const updateSize = vi.spyOn(gantt, 'updateSize');
    (gantt.parentElement as HTMLElement).style.width = '600px';
    await vi.waitFor(() => expect(updateSize).toHaveBeenCalled());
  });

  test('a removed gantt is not observed', async () => {
    const gantt = await fixture(props, steps);
    const container = gantt.parentElement as HTMLElement;
    gantt.remove();
    const updateSize = vi.spyOn(gantt, 'updateSize');
    container.appendChild(document.createElement('div')); // keep the container in the layout
    container.style.width = '600px';
    gantt.style.width = '500px';
    await frames(5);
    expect(updateSize).not.toHaveBeenCalled();
  });

  test('a gantt added back is observed again', async () => {
    const gantt = await fixture(props, steps);
    const container = gantt.parentElement as HTMLElement;
    gantt.remove();
    container.appendChild(gantt);
    await waitForGantt(gantt);
    const updateSize = vi.spyOn(gantt, 'updateSize');
    container.style.width = '600px';
    await vi.waitFor(() => expect(updateSize).toHaveBeenCalled());
  });
});

describe('debug logging', () => {
  test('is off by default', async () => {
    const log = vi.spyOn(console, 'log');
    const gantt = await fixture(props, steps);
    expect(gantt.debug).toBe(false);
    expect(log).not.toHaveBeenCalled();
  });

  test('debug attribute logs diagnostics of the gantt and its steps', async () => {
    const log = vi.spyOn(console, 'log');
    const gantt = await fixture(props, [{ ...steps[0], substeps: [{ attrs: { start: '2020-04-06T00:00:00', end: '2020-04-07T00:00:00' } }] }], {
      attrs: { debug: '' },
    });
    expect(gantt.debug).toBe(true);
    const messages = log.mock.calls.map((call) => String(call[0]));
    expect(messages.some((m) => m.startsWith('GanttElement.handleSlotchange'))).toBe(true);
    expect(messages.some((m) => m.startsWith('GanttSubStepsBase.handleSlotchange'))).toBe(true);
  });
});

describe('properties that are not attributes', () => {
  test('monthNames and weekdayNames are set as properties only', async () => {
    const gantt = await fixture(props, [], { attrs: { monthnames: 'x', weekdaynames: 'y' } });
    expect(gantt.monthNames).toBeUndefined();
    expect(gantt.weekdayNames).toBeUndefined();
  });

  test('internal step state is not reflected from attributes', async () => {
    const gantt = await fixture(props, [{ attrs: { ...steps[0].attrs, substep: 'true', position: '7' } }]);
    const step = rowSteps(gantt)[0];
    expect(step.substep).toBe(false);
    expect(step.position).toBe(0);
  });

  test('querySelector is typed by tag name', async () => {
    const gantt = await fixture(props, steps);
    // Compile-time check (HTMLElementTagNameMap): no casts needed.
    const found = document.querySelector('gantt-element');
    const step = found?.querySelector('gantt-step-element');
    expect(found).toBe(gantt);
    expect(step?.getStepHeight()).toBe(30);
  });
});

describe('alwaysShowHorizontalScrollbar', () => {
  test('is off by default: the content scrolls horizontally only when needed', async () => {
    const gantt = await fixture(props, steps);
    expect(gantt.alwaysShowHorizontalScrollbar).toBe(false);
    expect(scrollContainer(gantt).style.overflowX).toBe('auto');
  });

  test('shows the horizontal scroll bar also when the content fits', async () => {
    const gantt = await fixture(props, steps, { attrs: { alwaysshowhorizontalscrollbar: '' } });
    expect(gantt.alwaysShowHorizontalScrollbar).toBe(true);
    const container = scrollContainer(gantt);
    expect(container.style.overflowX).toBe('scroll');
    expect(gantt.isContentOverflowingHorizontally()).toBe(false);
  });

  test('can be toggled', async () => {
    const gantt = await fixture(props, steps);
    gantt.alwaysShowHorizontalScrollbar = true;
    await gantt.updateComplete;
    expect(scrollContainer(gantt).style.overflowX).toBe('scroll');
    gantt.alwaysShowHorizontalScrollbar = false;
    await gantt.updateComplete;
    expect(scrollContainer(gantt).style.overflowX).toBe('auto');
  });
});

describe('compatibility', () => {
  // Internal members that released versions of the Vaadin Gantt Flow add-on use
  // directly. They are not public API, but renaming them would break those versions.
  test('internals used by gantt-flow keep their names', async () => {
    const gantt = await fixture(props, steps);
    const internal = gantt as unknown as { _container: HTMLElement; _timeline: HTMLElement };
    expect(internal._container).toBe(scrollContainer(gantt));
    expect(internal._timeline).toBe(timelineOf(gantt));
    expect(typeof gantt.scrollbarWidth).toBe('number');
  });
});

describe('alwaysShowHorizontalScrollbar compatibility', () => {
  // Released gantt-flow versions set the container's overflow-x directly; a
  // timeline update must not reset it while the property is not used.
  test('timeline updates keep an overflow-x set from outside', async () => {
    const gantt = await fixture(props, steps);
    scrollContainer(gantt).style.overflowX = 'scroll';
    gantt.resolution = Resolution.Week;
    await waitForGantt(gantt);
    expect(scrollContainer(gantt).style.overflowX).toBe('scroll');
  });
});
