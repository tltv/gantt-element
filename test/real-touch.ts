/// <reference types="@vitest/browser-playwright" />
/*
 * Real touch input through the Chrome DevTools Protocol (Chromium only).
 *
 * Synthetic TouchEvents never make the browser scroll. These gestures go
 * through Chromium's input pipeline like a finger would, so native scrolling,
 * touch-action and preventDefault() on touch events all take effect.
 */
import { cdp, server } from 'vitest/browser';

export const canUseRealTouch: boolean = server.browser === 'chromium';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** Converts a point in this test frame's viewport to the top page's viewport (CDP coordinates). */
function toPage(x: number, y: number): { x: number; y: number } {
  const frame = window.frameElement as HTMLElement | null;
  if (!frame) {
    return { x, y };
  }
  const rect = frame.getBoundingClientRect();
  const scale = frame.offsetWidth ? rect.width / frame.offsetWidth : 1;
  return { x: rect.left + x * scale, y: rect.top + y * scale };
}

function dispatchTouch(type: 'touchStart' | 'touchMove' | 'touchEnd', point?: { x: number; y: number }): Promise<unknown> {
  return cdp().send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
}

export async function setTouchEmulation(enabled: boolean): Promise<void> {
  await cdp().send('Emulation.setTouchEmulationEnabled', enabled ? { enabled, maxTouchPoints: 1 } : { enabled });
  if (enabled) {
    // The first touch of a page is acknowledged only after about a second;
    // absorb that delay here so it doesn't look like a long press in a test.
    await dispatchTouch('touchStart', toPage(1, 1));
    await dispatchTouch('touchEnd');
  }
}

export interface SwipeOptions {
  /** Time to hold the finger still before moving (long press), in ms. */
  holdMs?: number;
  /** Number of touchmove events. */
  steps?: number;
  /** Time between touchmove events, in ms. */
  stepMs?: number;
}

export interface SwipeResult {
  /**
   * Time between running the touchstart and the first touchmove handlers, in
   * ms (-1 if no touchmove). Handler time, not event time: Chrome may deliver
   * queued touch events back to back, and the gantt's own timing (Date.now()
   * and timers) follows when its handlers run.
   */
  firstMoveDelay: number;
}

/**
 * Swipes with one finger from (x, y) by (dx, dy), in this frame's viewport
 * coordinates, then waits for scrolling (including any fling) to settle.
 */
export async function swipe(x: number, y: number, dx: number, dy: number, { holdMs = 0, steps = 12, stepMs = 16 }: SwipeOptions = {}): Promise<SwipeResult> {
  let start = -1;
  let firstMove = -1;
  const onStart = () => (start = performance.now());
  const onMove = () => {
    if (firstMove < 0) {
      firstMove = performance.now();
    }
  };
  window.addEventListener('touchstart', onStart, { capture: true, passive: true });
  window.addEventListener('touchmove', onMove, { capture: true, passive: true });
  const stopFrames = keepFramesRunning();
  try {
    await gesture(x, y, dx, dy, { holdMs, steps, stepMs });
  } finally {
    stopFrames();
    window.removeEventListener('touchstart', onStart, { capture: true });
    window.removeEventListener('touchmove', onMove, { capture: true });
  }
  await settle();
  return { firstMoveDelay: firstMove >= 0 && start >= 0 ? firstMove - start : -1 };
}

async function gesture(x: number, y: number, dx: number, dy: number, { holdMs, steps, stepMs }: Required<SwipeOptions>): Promise<void> {
  // Let a few frames run first: input that arrives when the page has been idle
  // waits about 100ms for the next frame.
  await nextFrame();
  await nextFrame();
  const move = (i: number) => dispatchTouch('touchMove', toPage(x + (dx * i) / steps, y + (dy * i) / steps));
  const touchStart = dispatchTouch('touchStart', toPage(x, y));
  // Each CDP call takes tens of milliseconds. Send the first moves one frame
  // after touchstart without waiting for touchstart to be acknowledged, so the
  // finger leaves Chrome's touch slop region (about 15px) after ~16ms, like a
  // real swipe, instead of looking like a long press.
  const burst = holdMs > 0 ? 0 : Math.min(steps, 3);
  if (burst > 0) {
    await sleep(stepMs);
  }
  await Promise.all([touchStart, ...Array.from({ length: burst }, (_, i) => move(i + 1))]);
  if (holdMs > 0) {
    await sleep(holdMs);
  }
  for (let i = burst + 1; i <= steps; i++) {
    await move(i);
    await sleep(stepMs);
  }
  await dispatchTouch('touchEnd');
}

/** Requests animation frames until stopped, so the page keeps producing frames during a gesture. */
function keepFramesRunning(): () => void {
  let running = true;
  const tick = () => {
    if (running) {
      requestAnimationFrame(tick);
    }
  };
  requestAnimationFrame(tick);
  return () => {
    running = false;
  };
}

/** Waits until no scroll position has changed for a few frames (flings included). */
async function settle(): Promise<void> {
  let last = '';
  let stable = 0;
  for (let i = 0; i < 120 && stable < 6; i++) {
    await nextFrame();
    const now = scrollState();
    stable = now === last ? stable + 1 : 0;
    last = now;
  }
  await sleep(50);
}

function scrollState(): string {
  const containers = Array.from(document.querySelectorAll('gantt-element'))
    .map((g) => g.shadowRoot?.getElementById('container'))
    .filter((c): c is HTMLElement => !!c);
  return [document.scrollingElement, ...containers]
    .filter((el): el is Element => !!el)
    .map((el) => `${el.scrollLeft},${el.scrollTop}`)
    .join('|');
}

/** A realistic first touchmove comes at least this long after touchstart (about a frame). */
export const MIN_FIRST_MOVE_DELAY = 8;

export interface TimelySwipe {
  /** The first touchmove must come at least this long after touchstart, in ms. */
  min?: number;
  /** The first touchmove must come sooner than this after touchstart, in ms. */
  max?: number;
}

/**
 * Runs a scenario whose result depends on when the finger starts moving
 * (ignoreTouchTimeWindow). CDP input is occasionally delayed by ~100ms, which
 * looks like a long press, or batched so that touchstart and the first
 * touchmove arrive together, which no finger does. Such attempts are discarded
 * and the scenario runs again on a fresh page state (up to 4 attempts).
 */
export async function withTimelySwipe(
  { min = MIN_FIRST_MOVE_DELAY, max = 1000 }: TimelySwipe,
  scenario: () => Promise<{ swipe: SwipeResult; check: () => void | Promise<void> }>,
): Promise<void> {
  const delays: number[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    const { swipe: result, check } = await scenario();
    if (result.firstMoveDelay >= min && result.firstMoveDelay < max) {
      await check();
      return;
    }
    delays.push(Math.round(result.firstMoveDelay));
    document.body.innerHTML = '';
  }
  throw new Error(`Unrealistic touch timing: first touchmove came ${delays.join(', ')}ms after touchstart (needed ${min}-${max}ms)`);
}
