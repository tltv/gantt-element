/*
 * Test helpers that do NOT import the components. Tests that control when the
 * custom elements get defined (upgrade order) import only this module.
 */
import { afterEach, expect, inject } from 'vitest';

/** In `--mode visual`, shows the running test's name above the gantt. */
export function addTestLabel(): void {
  if (inject('slowMo') <= 0) {
    return;
  }
  const label = document.createElement('div');
  label.textContent = expect.getState().currentTestName ?? '';
  label.style.cssText = 'font: 13px system-ui, sans-serif; margin: 12px 0 4px; color: #333;';
  document.body.appendChild(label);
}

/** In `--mode visual`, pauses so the current state can be seen. No-op otherwise. */
export async function slowMo(): Promise<void> {
  const ms = inject('slowMo');
  if (ms > 0) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
}

/** Resolves after the given number of animation frames. */
export async function frames(count = 1): Promise<void> {
  for (let i = 0; i < count; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

/** Resolves after a macrotask, i.e. after `setTimeout(fn)` / `setTimeout(fn, 0)` callbacks queued before it. */
export function macrotask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(async () => {
  await slowMo(); // keep the final state visible before it is removed
  document.body.innerHTML = '';
});
