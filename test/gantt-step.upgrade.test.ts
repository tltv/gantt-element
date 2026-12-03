/*
 * Upgrade order: when the page is parsed before the script runs, steps are in
 * the DOM before the custom elements are defined. <gantt-step-element> is
 * defined (and upgraded) before <gantt-element>, so steps must read the
 * gantt's zone from its attribute, or fall back to the default zone.
 *
 * This file must not import the components statically: they are imported
 * after the markup is in place. Module evaluation happens once per file, so
 * all scenarios are set up in the same markup.
 */
import { expect, test } from 'vitest';
import { frames } from './helpers';
import type { GanttElement } from '../src/gantt-element';
import type { GanttStepElement } from '../src/gantt-step-element';

test('steps upgraded before the gantt element parse dates in the gantt zone', async () => {
  document.body.innerHTML = `
    <gantt-element id="ny" zone="America/New_York" resolution="Day" start="2020-04-01" end="2020-04-30">
      <gantt-step-element start="2020-04-05T00:00:00" end="2020-04-10T00:00:00">
        <gantt-step-element start="2020-04-06T00:00:00" end="2020-04-07T00:00:00"></gantt-step-element>
      </gantt-step-element>
    </gantt-element>
    <gantt-element id="default" resolution="Day" start="2020-04-01" end="2020-04-30">
      <gantt-step-element start="2020-04-05T00:00:00" end="2020-04-10T00:00:00"></gantt-step-element>
    </gantt-element>`;
  expect(customElements.get('gantt-element')).toBeUndefined();

  await import('../src/gantt-element');
  await customElements.whenDefined('gantt-element');
  const ny = document.getElementById('ny') as GanttElement;
  const dflt = document.getElementById('default') as GanttElement;
  await ny.updateComplete;
  await dflt.updateComplete;
  await frames(3);

  const [nyStep, nySubstep] = Array.from(ny.querySelectorAll<GanttStepElement>('gantt-step-element'));
  const dfltStep = dflt.querySelector('gantt-step-element') as GanttStepElement;
  expect(nyStep.start.toISOString()).toBe('2020-04-05T04:00:00.000Z');
  expect(nyStep.end.toISOString()).toBe('2020-04-10T04:00:00.000Z');
  expect(nySubstep.start.toISOString()).toBe('2020-04-06T04:00:00.000Z');
  expect(dfltStep.start.toISOString()).toBe('2020-04-04T23:00:00.000Z'); // Europe/London, BST
  expect(nyStep.getAttribute('start')).toBe('2020-04-05T00:00:00');
});
