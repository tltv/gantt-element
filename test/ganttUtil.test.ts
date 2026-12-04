import { describe, expect, test } from 'vitest';
import { whenReady } from '../src/util/ganttUtil';

describe('whenReady', () => {
  test('resolves on the first animation frame when already ready', async () => {
    let frames = 0;
    const count = () => {
      frames++;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    await whenReady(() => true);
    expect(frames).toBeLessThanOrEqual(1);
  });

  // getTimeline() used to throw a TypeError when the timeline wasn't ready on the first frame.
  test('keeps checking on each frame until ready', async () => {
    let checks = 0;
    await whenReady(() => ++checks >= 5);
    expect(checks).toBe(5);
  });
});
