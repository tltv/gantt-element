/*
 * Element lifecycle and diagnostics: resize observing while attached, debug
 * logging, and properties that are not attributes.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { APRIL_2020, Resolution, fixture, frames, rowSteps, waitForGantt } from './fixture';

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
