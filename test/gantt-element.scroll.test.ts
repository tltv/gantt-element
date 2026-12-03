/*
 * registerScrollElement(): keeps scrollTop of an external element (e.g. a
 * grid next to the gantt) and the gantt's scroll container in sync.
 */
import { describe, expect, test } from 'vitest';
import { APRIL_2020, Resolution, fixture, frames, scrollContainer } from './fixture';
import type { GanttElement } from './fixture';

const props = { ...APRIL_2020, resolution: Resolution.Day, zone: 'UTC' };
const steps = Array.from({ length: 20 }, () => ({ attrs: { start: '2020-04-05T00:00:00', end: '2020-04-10T00:00:00' } }));

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function setup(): Promise<{ gantt: GanttElement; scroller: HTMLElement }> {
  const gantt = await fixture(props, steps, { style: '--gantt-element-height: 200px;' });
  const scroller = document.createElement('div');
  scroller.style.cssText = 'height: 150px; overflow-y: auto;';
  scroller.innerHTML = '<div style="height: 600px"></div>';
  document.body.appendChild(scroller);
  gantt.registerScrollElement(scroller);
  await gantt.updateComplete;
  return { gantt, scroller };
}

describe('registerScrollElement', () => {
  test('gantt content scrolls vertically with a fixed height', async () => {
    const gantt = await fixture(props, steps, { style: '--gantt-element-height: 200px;' });
    expect(gantt.isContentOverflowingVertically()).toBe(true);
  });

  test('scrolling the registered element scrolls the gantt', async () => {
    const { gantt, scroller } = await setup();
    scroller.scrollTop = 120;
    await expect.poll(() => scrollContainer(gantt).scrollTop).toBe(120);
  });

  test('scrolling the gantt scrolls the registered element', async () => {
    const { gantt, scroller } = await setup();
    scrollContainer(gantt).scrollTop = 90;
    await expect.poll(() => scroller.scrollTop).toBe(90);
  });

  test('syncs both ways in turn', async () => {
    const { gantt, scroller } = await setup();
    scroller.scrollTop = 120;
    await expect.poll(() => scrollContainer(gantt).scrollTop).toBe(120);
    await sleep(100); // listeners of the other side are paused for 50ms after a sync
    scrollContainer(gantt).scrollTop = 30;
    await expect.poll(() => scroller.scrollTop).toBe(30);
  });

  test('registering null stops syncing', async () => {
    const { gantt, scroller } = await setup();
    gantt.registerScrollElement(null);
    scroller.scrollTop = 120;
    await frames(5);
    await sleep(100);
    expect(scrollContainer(gantt).scrollTop).toBe(0);
  });
});
