/*
 * Attributes and properties of <gantt-element>, and how they are passed on to
 * the timeline.
 */
import { describe, expect, test } from 'vitest';
import { APRIL_2020, Resolution, fixture, timelineOf, waitForGantt } from './fixture';
import type { GanttElement } from './fixture';

describe('attributes', () => {
  test('resolution attribute is converted to the Resolution enum and reflected', async () => {
    const gantt = await fixture({ ...APRIL_2020 }, [], { attrs: { resolution: 'Week' } });
    expect(gantt.resolution).toBe(Resolution.Week);
    expect(timelineOf(gantt).resolution).toBe(Resolution.Week);
    gantt.resolution = Resolution.Hour;
    await gantt.updateComplete;
    expect(gantt.getAttribute('resolution')).toBe('Hour');
  });

  test('defaults', async () => {
    const gantt = await fixture({ ...APRIL_2020 });
    expect(gantt.resolution).toBe(Resolution.Day);
    expect(gantt.zone).toBe('Europe/London');
    expect(gantt.locale).toBe('en-US');
    expect(gantt.firstDayOfWeek).toBe(1);
    expect(gantt.twelveHourClock).toBe(false);
    expect(gantt.movableSteps).toBe(true);
    expect(gantt.resizableSteps).toBe(true);
    expect(gantt.movableStepsBetweenRows).toBe(true);
    expect(gantt.monthRowVisible).toBe(true);
    expect(gantt.yearRowVisible).toBe(true);
    expect(gantt.backgroundGridEnabled).toBe(true);
  });

  test('start, end, zone and locale attributes', async () => {
    const gantt = await fixture({}, [], { attrs: { start: '2020-04-01', end: '2020-04-30', zone: 'Asia/Tokyo', locale: 'fi-FI' } });
    expect(gantt.start).toBe('2020-04-01');
    expect(gantt.end).toBe('2020-04-30');
    expect(timelineOf(gantt).timeZone).toBe('Asia/Tokyo');
    expect(timelineOf(gantt).locale).toBe('fi-FI');
  });

  test('properties are reflected to attributes', async () => {
    const gantt = await fixture({ ...APRIL_2020, zone: 'Asia/Tokyo', locale: 'fi-FI', twelveHourClock: true, movableSteps: false });
    expect(gantt.getAttribute('start')).toBe('2020-04-01');
    expect(gantt.getAttribute('end')).toBe('2020-04-30');
    expect(gantt.getAttribute('zone')).toBe('Asia/Tokyo');
    expect(gantt.getAttribute('locale')).toBe('fi-FI');
    expect(gantt.getAttribute('twelvehourclock')).toBe('');
    // Options that are on by default reflect "false" instead of removing the attribute.
    expect(gantt.getAttribute('movablesteps')).toBe('false');
    expect(gantt.getAttribute('resizablesteps')).toBe('');
  });

  test.each([
    ['monthrowvisible', 'monthRowVisible'],
    ['yearrowvisible', 'yearRowVisible'],
    ['movablesteps', 'movableSteps'],
    ['resizablesteps', 'resizableSteps'],
    ['movablestepsbetweenrows', 'movableStepsBetweenRows'],
    ['backgroundgridenabled', 'backgroundGridEnabled'],
  ] as const)('%s="false" turns the option off', async (attribute, property) => {
    const gantt = await fixture({ ...APRIL_2020 }, [], { attrs: { [attribute]: 'false' } });
    expect(gantt[property]).toBe(false);
    gantt.setAttribute(attribute, '');
    expect(gantt[property]).toBe(true);
    gantt.removeAttribute(attribute);
    expect(gantt[property]).toBe(true); // a missing attribute keeps the default
  });

  test('row visibility attributes hide the timeline rows', async () => {
    const gantt = await fixture({ ...APRIL_2020 }, [], { attrs: { monthrowvisible: 'false', yearrowvisible: 'false' } });
    expect(timelineOf(gantt).monthRowVisible).toBe(false);
    expect(timelineOf(gantt).yearRowVisible).toBe(false);
  });

  test.each([
    ['twelvehourclock', 'twelveHourClock'],
    ['currenttimevisible', 'currentTimeVisible'],
    ['debug', 'debug'],
    ['usealwayspxsizeinbackground', 'useAlwaysPxSizeInBackground'],
  ] as const)('%s="false" keeps the option off', async (attribute, property) => {
    const gantt = await fixture({ ...APRIL_2020 }, [], { attrs: { [attribute]: 'false' } });
    expect(gantt[property]).toBe(false);
    gantt.setAttribute(attribute, '');
    expect(gantt[property]).toBe(true);
  });

  test('boolean attributes', async () => {
    const gantt = await fixture({ ...APRIL_2020 }, [], { attrs: { twelvehourclock: '' } });
    expect(gantt.twelveHourClock).toBe(true);
    expect(timelineOf(gantt).twelveHourClock).toBe(true);
  });

  test('properties passed on to the timeline', async () => {
    const gantt = await fixture({
      ...APRIL_2020,
      locale: 'de-DE',
      firstDayOfWeek: 2,
      monthRowVisible: false,
      yearRowVisible: false,
      monthNames: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'],
      weekdayNames: ['1', '2', '3', '4', '5', '6', '7'],
    });
    const timeline = timelineOf(gantt);
    expect(timeline.locale).toBe('de-DE');
    expect(timeline.firstDayOfWeek).toBe(2);
    expect(timeline.monthRowVisible).toBe(false);
    expect(timeline.yearRowVisible).toBe(false);
    expect(timeline.monthNames).toEqual(gantt.monthNames);
    expect(timeline.weekdayNames).toEqual(gantt.weekdayNames);
  });

  test('timeline is rendered inside the gantt and scrolls with the content', async () => {
    const gantt = await fixture({ ...APRIL_2020 });
    const timeline = timelineOf(gantt);
    expect(timeline.localName).toBe('timeline-element');
    expect(timeline.getAttribute('scrollContainerId')).toBe('container');
    expect(await gantt.getTimeline()).toBe(timeline);
  });

  test('gantt-element-ready is dispatched after the first render', async () => {
    const gantt = document.createElement('gantt-element') as GanttElement;
    Object.assign(gantt, APRIL_2020);
    let ready = 0;
    gantt.addEventListener('gantt-element-ready', () => ready++);
    document.body.appendChild(gantt);
    await waitForGantt(gantt);
    expect(ready).toBe(1);
  });

  test('firstdayofweek attribute is converted to a number', async () => {
    const gantt = await fixture({ ...APRIL_2020 }, [], { attrs: { firstdayofweek: '3' } });
    expect(gantt.firstDayOfWeek).toBe(3);
    expect(timelineOf(gantt).firstDayOfWeek).toBe(3);
  });
});
