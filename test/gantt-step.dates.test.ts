/*
 * Step 'start'/'end' attributes are wall times ("yyyy-MM-ddTHH:mm:ss") in the
 * owning gantt's time zone ('zone'), not in the browser's time zone. The
 * properties are Date instants and are reflected back to the attributes in
 * the gantt's zone.
 */
import { describe, expect, test } from 'vitest';
import { APRIL_2020, Resolution, createStep, fixture, frames, rowSteps, timelineOf, waitForGantt, wallTime, zoned } from './fixture';
import type { GanttStepElement } from './fixture';

const day = { ...APRIL_2020, resolution: Resolution.Day };

function stepAttrs(start: string, end: string) {
  return { attrs: { start, end } };
}

describe('parsing start/end attributes', () => {
  test.each([
    ['Europe/Helsinki', '2020-04-05T00:00:00', '2020-04-04T21:00:00.000Z'],
    ['America/New_York', '2020-04-05T00:00:00', '2020-04-05T04:00:00.000Z'],
    ['Asia/Kolkata', '2020-04-05T10:30:00', '2020-04-05T05:00:00.000Z'],
    ['UTC', '2020-04-05T00:00:00', '2020-04-05T00:00:00.000Z'],
  ])('zone %s: %s is parsed in the gantt zone', async (zone, wall, iso) => {
    const gantt = await fixture({ ...day, zone }, [stepAttrs(wall, '2020-04-10T00:00:00')]);
    expect(rowSteps(gantt)[0].start.toISOString()).toBe(iso);
  });

  test('default zone is Europe/London when the gantt has no zone', async () => {
    const gantt = await fixture({ ...day }, [stepAttrs('2020-04-05T00:00:00', '2020-04-10T00:00:00')]);
    expect(gantt.zone).toBe('Europe/London');
    expect(rowSteps(gantt)[0].start.toISOString()).toBe('2020-04-04T23:00:00.000Z'); // BST +01:00
  });

  test('zone given as an attribute is used', async () => {
    const gantt = await fixture({ ...day }, [stepAttrs('2020-04-05T00:00:00', '2020-04-10T00:00:00')], {
      attrs: { zone: 'Asia/Tokyo' },
    });
    expect(rowSteps(gantt)[0].start.toISOString()).toBe('2020-04-04T15:00:00.000Z');
  });

  test('end attribute is parsed the same way', async () => {
    const gantt = await fixture({ ...day, zone: 'Europe/Helsinki' }, [stepAttrs('2020-04-05T00:00:00', '2020-04-10T12:00:00')]);
    expect(rowSteps(gantt)[0].end.toISOString()).toBe('2020-04-10T09:00:00.000Z');
  });

  test('step outside a gantt parses attributes in the browser time zone', async () => {
    const step = createStep(stepAttrs('2020-04-05T08:00:00', '2020-04-10T00:00:00'));
    document.body.appendChild(step);
    await step.updateComplete;
    expect(step.start.getTime()).toBe(new Date(2020, 3, 5, 8, 0, 0).getTime());
  });

  test('changing the attribute re-parses it', async () => {
    const gantt = await fixture({ ...day, zone: 'Europe/Helsinki' }, [stepAttrs('2020-04-05T00:00:00', '2020-04-10T00:00:00')]);
    const step = rowSteps(gantt)[0];
    step.setAttribute('start', '2020-04-06T06:00:00');
    await step.updateComplete;
    expect(step.start.toISOString()).toBe('2020-04-06T03:00:00.000Z');
  });

  test('removing the attribute clears the date', async () => {
    const step = createStep(stepAttrs('2020-04-05T08:00:00', '2020-04-10T00:00:00'));
    document.body.appendChild(step);
    await step.updateComplete;
    step.removeAttribute('start');
    await step.updateComplete;
    expect(step.start).toBeNull();
  });
});

describe('reflecting start/end properties to attributes', () => {
  test('Date property is reflected as a wall time in the gantt zone', async () => {
    const gantt = await fixture({ ...day, zone: 'Europe/Helsinki' }, [stepAttrs('2020-04-05T00:00:00', '2020-04-10T00:00:00')]);
    const step = rowSteps(gantt)[0];
    step.start = new Date('2020-04-06T09:30:15Z');
    await step.updateComplete;
    expect(step.getAttribute('start')).toBe('2020-04-06T12:30:15');
  });

  test('parsed attribute keeps its value (no reformatting round trip)', async () => {
    const gantt = await fixture({ ...day, zone: 'America/New_York' }, [stepAttrs('2020-04-05T07:15:00', '2020-04-10T00:00:00')]);
    expect(rowSteps(gantt)[0].getAttribute('start')).toBe('2020-04-05T07:15:00');
  });

  test('Date property given before connecting is reflected in the gantt zone', async () => {
    const gantt = await fixture({ ...day, zone: 'Asia/Kolkata' }, [
      { props: { start: new Date('2020-04-05T00:00:00Z'), end: new Date('2020-04-10T00:00:00Z') } },
    ]);
    const step = rowSteps(gantt)[0];
    expect(step.getAttribute('start')).toBe('2020-04-05T05:30:00');
    expect(step.getAttribute('end')).toBe('2020-04-10T05:30:00');
  });

  test('step outside a gantt reflects in the browser time zone', async () => {
    const step = createStep({ props: { start: new Date(2020, 3, 5, 8, 0, 0), end: new Date(2020, 3, 6) } });
    document.body.appendChild(step);
    await step.updateComplete;
    expect(step.getAttribute('start')).toBe('2020-04-05T08:00:00');
  });

  test('null property removes the attribute', async () => {
    const step = createStep(stepAttrs('2020-04-05T08:00:00', '2020-04-10T00:00:00'));
    document.body.appendChild(step);
    await step.updateComplete;
    step.start = null;
    await step.updateComplete;
    expect(step.hasAttribute('start')).toBe(false);
  });
});

describe('changing the gantt zone', () => {
  test('re-interprets start/end attributes as wall times in the new zone', async () => {
    const gantt = await fixture({ ...day, zone: 'Europe/Helsinki' }, [stepAttrs('2020-04-05T00:00:00', '2020-04-10T00:00:00')]);
    gantt.zone = 'America/New_York';
    await gantt.updateComplete;
    const step = rowSteps(gantt)[0];
    await step.updateComplete;
    expect(step.start.toISOString()).toBe('2020-04-05T04:00:00.000Z');
    expect(step.end.toISOString()).toBe('2020-04-10T04:00:00.000Z');
    expect(step.getAttribute('start')).toBe('2020-04-05T00:00:00');
  });

  test('re-interprets sub-step attributes too', async () => {
    const gantt = await fixture({ ...day, zone: 'Europe/Helsinki' }, [
      {
        ...stepAttrs('2020-04-05T00:00:00', '2020-04-15T00:00:00'),
        substeps: [stepAttrs('2020-04-06T00:00:00', '2020-04-08T00:00:00')],
      },
    ]);
    gantt.zone = 'UTC';
    await gantt.updateComplete;
    const substep = rowSteps(gantt)[0].querySelector('gantt-step-element') as GanttStepElement;
    await substep.updateComplete;
    expect(substep.start.toISOString()).toBe('2020-04-06T00:00:00.000Z');
  });

  test('keeps the instant of dates given as properties', async () => {
    const start = new Date('2020-04-05T00:00:00Z');
    const gantt = await fixture({ ...day, zone: 'Europe/Helsinki' }, [{ props: { start, end: new Date('2020-04-10T00:00:00Z') } }]);
    gantt.zone = 'America/New_York';
    await gantt.updateComplete;
    expect(rowSteps(gantt)[0].start.getTime()).toBe(start.getTime());
  });

  // Known issue: the attribute is only reflected when start/end change, so it
  // keeps the wall time of the old zone and no longer matches the property.
  test.fails('re-reflects attributes of dates given as properties in the new zone', async () => {
    const start = new Date('2020-04-05T00:00:00Z');
    const gantt = await fixture({ ...day, zone: 'Europe/Helsinki' }, [{ props: { start, end: new Date('2020-04-10T00:00:00Z') } }]);
    gantt.zone = 'America/New_York';
    await gantt.updateComplete;
    const step = rowSteps(gantt)[0];
    await step.updateComplete;
    expect(step.getAttribute('start')).toBe('2020-04-04T20:00:00');
  });

  test('moves the timeline to the new zone', async () => {
    const gantt = await fixture({ ...day, zone: 'Europe/Helsinki' });
    gantt.zone = 'Asia/Kolkata';
    await waitForGantt(gantt);
    expect(timelineOf(gantt).internalInclusiveStartDateTime.toISOString()).toBe('2020-03-31T18:30:00.000Z');
  });
});

describe('DST in the gantt zone', () => {
  test('wall times on both sides of a DST change get their own offsets', async () => {
    // Europe/Helsinki switches from +02:00 to +03:00 on 2020-03-29 at 03:00.
    const gantt = await fixture({ resolution: Resolution.Day, start: '2020-03-20', end: '2020-04-10', zone: 'Europe/Helsinki' }, [
      stepAttrs('2020-03-28T12:00:00', '2020-03-30T12:00:00'),
    ]);
    const step = rowSteps(gantt)[0];
    expect(step.start.toISOString()).toBe('2020-03-28T10:00:00.000Z');
    expect(step.end.toISOString()).toBe('2020-03-30T09:00:00.000Z');
  });

  test('matches Intl for a range of wall times in a southern hemisphere zone', async () => {
    const zone = 'Australia/Sydney'; // DST ends 2020-04-05 03:00 -> 02:00
    const walls = ['2020-04-04T12:00:00', '2020-04-05T01:00:00', '2020-04-05T04:00:00', '2020-04-06T00:00:00'];
    const gantt = await fixture(
      { ...day, zone },
      walls.map((w) => stepAttrs(w, '2020-04-20T00:00:00')),
    );
    await frames(1);
    rowSteps(gantt).forEach((step, i) => {
      expect(step.start.getTime()).toBe(zoned(zone, walls[i]).getTime());
      expect(wallTime(step.start, zone)).toBe(walls[i]);
    });
  });
});

describe('gantt start/end for the timeline', () => {
  test('date-only start/end get hours T00/T23 for Hour resolution', async () => {
    const gantt = await fixture({ resolution: Resolution.Hour, start: '2020-04-01', end: '2020-04-02', zone: 'UTC' });
    expect(timelineOf(gantt).startDateTime).toBe('2020-04-01T00');
    expect(timelineOf(gantt).endDateTime).toBe('2020-04-02T23');
  });

  test('start/end are passed as-is for Day resolution', async () => {
    const gantt = await fixture({ ...day, zone: 'UTC' });
    expect(timelineOf(gantt).startDateTime).toBe('2020-04-01');
    expect(timelineOf(gantt).endDateTime).toBe('2020-04-30');
  });

  test('timeline gets the gantt zone', async () => {
    const gantt = await fixture({ ...day, zone: 'America/New_York' });
    expect(gantt.getTimeZone()).toBe('America/New_York');
    expect(timelineOf(gantt).internalInclusiveStartDateTime.toISOString()).toBe('2020-04-01T04:00:00.000Z');
  });
});
