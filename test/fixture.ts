import { expect, vi } from 'vitest';
import '../src/gantt-element';
import type { GanttElement } from '../src/gantt-element';
import type { GanttStepElement } from '../src/gantt-step-element';
import type { TimelineElement } from 'tltv-timeline-element/dist/src/timeline-element.js';
import { Resolution } from 'tltv-timeline-element/dist/src/model/Resolution.js';
import { addTestLabel, frames, macrotask, slowMo } from './helpers';

export { Resolution, frames, macrotask, slowMo };
export type { GanttElement, GanttStepElement, TimelineElement };

/** A <gantt-step-element> to create. Attributes are set before properties. */
export interface StepSpec {
  /** Attributes, e.g. start="2020-04-01T00:00:00", caption, uid. */
  attrs?: Record<string, string>;
  /** Properties assigned after the attributes, e.g. start/end as Date objects. */
  props?: Partial<GanttStepElement>;
  /** Inline CSS for the step, e.g. margins. */
  style?: string;
  /** Child steps (sub-steps). */
  substeps?: StepSpec[];
}

export interface FixtureOptions {
  /** Width of the block container the gantt is placed in. */
  width?: number;
  /** Extra inline CSS for the container, e.g. custom properties inherited by the gantt. */
  containerStyle?: string;
  /** Attributes set on the gantt before its properties. */
  attrs?: Record<string, string>;
  /** Inline CSS for the gantt element, e.g. `--gantt-element-height: 200px`. */
  style?: string;
}

/** Day range used by most tests: 30 days. With `width: 1200` one day is exactly 40px. */
export const APRIL_2020 = { start: '2020-04-01', end: '2020-04-30' };

export function createStep(spec: StepSpec): GanttStepElement {
  const step = document.createElement('gantt-step-element') as GanttStepElement;
  Object.entries(spec.attrs ?? {}).forEach(([name, value]) => step.setAttribute(name, value));
  Object.assign(step, spec.props ?? {});
  if (spec.style) {
    step.style.cssText = spec.style;
  }
  (spec.substeps ?? []).forEach((sub) => step.appendChild(createStep(sub)));
  return step;
}

/**
 * Creates a <gantt-element> with the given steps inside a fixed-width
 * container, applies the gantt properties before connecting it and waits
 * until the timeline is rendered and every step is positioned.
 */
export async function fixture(
  props: Partial<GanttElement>,
  steps: StepSpec[] = [],
  { width = 1200, containerStyle = '', attrs = {}, style = '' }: FixtureOptions = {},
): Promise<GanttElement> {
  addTestLabel();
  const container = document.createElement('div');
  container.style.cssText = containerStyle;
  container.style.width = `${width}px`;
  document.body.appendChild(container);

  const gantt = document.createElement('gantt-element') as GanttElement;
  Object.entries(attrs).forEach(([name, value]) => gantt.setAttribute(name, value));
  gantt.style.cssText = style;
  Object.assign(gantt, props);
  steps.forEach((spec) => gantt.appendChild(createStep(spec)));
  container.appendChild(gantt);

  await waitForGantt(gantt);
  await slowMo();
  return gantt;
}

/** All step elements of the gantt, including sub-steps, in document order. */
export function allSteps(gantt: GanttElement): GanttStepElement[] {
  return Array.from(gantt.querySelectorAll<GanttStepElement>('gantt-step-element'));
}

/** Top-level steps of the gantt in document order. */
export function rowSteps(gantt: GanttElement): GanttStepElement[] {
  return Array.from(gantt.children).filter((el) => el.localName === 'gantt-step-element') as GanttStepElement[];
}

/**
 * Waits until the gantt and its timeline have rendered, every step has its
 * left/width custom properties and is visible, top-level steps have their
 * 'top' and the content height has been calculated. The gantt does most of
 * this asynchronously (requestAnimationFrame polling and setTimeout), so
 * there is no single promise to await.
 */
export async function waitForGantt(gantt: GanttElement): Promise<void> {
  await gantt.updateComplete;
  const timeline = await gantt.getTimeline();
  await timeline.updateComplete;
  await vi.waitFor(() => {
    for (const step of allSteps(gantt)) {
      expect(step.style.getPropertyValue('--gantt-step-left')).not.toBe('');
      expect(step.style.getPropertyValue('--gantt-step-width')).not.toBe('');
      expect(step.style.visibility).not.toBe('hidden');
      if (!step.substep) {
        expect(step.style.top).not.toBe('');
      }
    }
    if (rowSteps(gantt).length > 0) {
      expect(content(gantt).style.height).not.toBe('');
    }
  });
  // Steps may be refreshed again once more of the layout is known.
  await frames(3);
  await macrotask();
}

export function shadow(gantt: GanttElement, id: string): HTMLElement {
  return gantt.shadowRoot!.getElementById(id) as HTMLElement;
}

export function timelineOf(gantt: GanttElement): TimelineElement {
  return shadow(gantt, 'timeline') as unknown as TimelineElement;
}

/** The content element the steps are positioned in. */
export function content(gantt: GanttElement): HTMLElement {
  return shadow(gantt, 'content');
}

/** The scroll container around the content. */
export function scrollContainer(gantt: GanttElement): HTMLElement {
  return shadow(gantt, 'container');
}

/** Rendered resolution blocks of the timeline (excluding the trailing spacer). */
export function resolutionBlocks(gantt: GanttElement): HTMLElement[] {
  return Array.from(
    timelineOf(gantt).shadowRoot!.querySelectorAll<HTMLElement>('#resolutionDiv > .col:not(.spacer)'),
  );
}

/** Left edge of the element relative to the content's left edge, in px. */
export function leftInContent(gantt: GanttElement, el: Element): number {
  return el.getBoundingClientRect().left - content(gantt).getBoundingClientRect().left;
}

/** Left edges of the rendered resolution blocks relative to the first block, in px. */
export function blockEdges(gantt: GanttElement): number[] {
  const blocks = resolutionBlocks(gantt);
  const left0 = blocks[0].getBoundingClientRect().left;
  return blocks.map((b) => b.getBoundingClientRect().left - left0);
}

/** Instant of the given wall time in the given zone, via Intl (independent of date-fns). */
export function zoned(timeZone: string, wall: string): Date {
  // wall = "yyyy-MM-ddTHH:mm:ss"; find the offset at that wall time by iterating twice.
  const asUtc = Date.parse(`${wall}Z`);
  let instant = asUtc - offsetMs(new Date(asUtc), timeZone);
  instant = asUtc - offsetMs(new Date(instant), timeZone);
  return new Date(instant);
}

/** Wall time "yyyy-MM-ddTHH:mm:ss" of the instant in the given zone, via Intl. */
export function wallTime(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`;
}

function offsetMs(date: Date, timeZone: string): number {
  return Date.parse(`${wallTime(date, timeZone)}Z`) - Math.floor(date.getTime() / 1000) * 1000;
}

export interface MouseOptions {
  /** Element the event is dispatched on. Defaults to the element at the point. */
  target?: EventTarget;
}

/** Dispatches a bubbling, composed mouse event at the given viewport point. */
export function mouse(type: 'mousedown' | 'mousemove' | 'mouseup', x: number, y: number, { target }: MouseOptions = {}): void {
  const el = target ?? document.elementFromPoint(x, y) ?? document.body;
  el.dispatchEvent(
    new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, button: 0, view: window }),
  );
}

/**
 * Drags with the mouse from (x, y) by (dx, dy): mousedown on the element at
 * the start point, mousemoves, then mouseup. Waits between the steps because
 * steps forward mousedown to the gantt asynchronously.
 */
export async function drag(x: number, y: number, dx: number, dy: number, { upTarget }: { upTarget?: EventTarget } = {}): Promise<void> {
  const target = document.elementFromPoint(x, y)!;
  mouse('mousedown', x, y, { target });
  await frames(3);
  const steps = 4;
  for (let i = 1; i <= steps; i++) {
    mouse('mousemove', x + (dx * i) / steps, y + (dy * i) / steps, { target });
    await frames(1);
  }
  mouse('mouseup', x + dx, y + dy, { target: upTarget ?? target });
  await frames(3);
  await macrotask();
}

/** Clicks with the mouse (mousedown + mouseup at the same point). */
export async function click(x: number, y: number): Promise<void> {
  await drag(x, y, 0, 0);
}

/** Center point of the element in viewport coordinates. */
export function center(el: Element): [number, number] {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}

/** Collects the given CustomEvents dispatched by the gantt. */
export function collect<T = Record<string, unknown>>(gantt: GanttElement, type: string): T[] {
  const details: T[] = [];
  gantt.addEventListener(type, (e) => details.push((e as CustomEvent<T>).detail));
  return details;
}
