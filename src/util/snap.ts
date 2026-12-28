/*
 * Snapping of dragged and resized steps to the timeline's resolution slots:
 * the start of each hour, day, week, month or year in the gantt's time zone.
 */
import { Resolution } from 'tltv-timeline-element/dist/src/model/Resolution.js';
import {
    epochDay,
    fromEpochDay,
    getZonedFields,
    wallClockMs,
    zonedWallTimeToInstant,
} from 'tltv-timeline-element/dist/src/util/zonedTime.js';

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Information passed to a custom `snapFunction` of the gantt. */
export interface GanttSnapContext {
    /** Resolution of the timeline. */
    resolution: Resolution;
    /** IANA time zone of the gantt. */
    zone: string;
    /** First day of the week, 1 (Sunday) to 7 (Saturday). */
    firstDayOfWeek: number;
    /** Snapped edge of the step: `start` when moving or resizing from the left, `end` when resizing from the right. */
    edge: 'start' | 'end';
    /** The default snapping: nearest slot start for the resolution, shifted by `snapOffset`. */
    snap(date: Date): Date;
}

/**
 * Custom snapping: returns the date the step edge snaps to. `date` is the
 * position of the edge under the pointer.
 */
export type GanttSnapFunction = (date: Date, context: GanttSnapContext) => Date;

/** Start of the day (midnight, or the first instant of the day) of the epoch day in the zone. */
function startOfEpochDay(day: number, zone: string): Date {
    return zonedWallTimeToInstant(fromEpochDay(day), zone);
}

/** Start of the slot containing the date. */
function slotStart(date: Date, resolution: Resolution, zone: string, firstDayOfWeek: number): Date {
    const f = getZonedFields(date, zone);
    switch (resolution) {
        case Resolution.Hour:
            // Wall minutes, so also right in zones with a 30 or 45 minute offset and in a repeated hour.
            return new Date(date.getTime() - (f.minute * 60 * 1000 + f.second * 1000 + f.millisecond));
        case Resolution.Week: {
            // dayOfWeek is ISO (Monday = 1 ... Sunday = 7); firstDayOfWeek is Sunday = 1 ... Saturday = 7.
            const dayOfWeek = (f.dayOfWeek % 7) + 1;
            const daysSinceWeekStart = (dayOfWeek - firstDayOfWeek + 7) % 7;
            return startOfEpochDay(epochDay(f.year, f.month, f.day) - daysSinceWeekStart, zone);
        }
        case Resolution.Month:
            return zonedWallTimeToInstant({ year: f.year, month: f.month, day: 1 }, zone);
        case Resolution.Year:
            return zonedWallTimeToInstant({ year: f.year, month: 1, day: 1 }, zone);
        case Resolution.Day:
        default:
            return zonedWallTimeToInstant({ year: f.year, month: f.month, day: f.day }, zone);
    }
}

/** Start of the slot after the one starting at `start`. */
function nextSlotStart(start: Date, resolution: Resolution, zone: string): Date {
    const f = getZonedFields(start, zone);
    switch (resolution) {
        case Resolution.Hour:
            return new Date(start.getTime() + HOUR_MS);
        case Resolution.Week:
            return startOfEpochDay(epochDay(f.year, f.month, f.day) + 7, zone);
        case Resolution.Month:
            return f.month === 12
                ? zonedWallTimeToInstant({ year: f.year + 1, month: 1, day: 1 }, zone)
                : zonedWallTimeToInstant({ year: f.year, month: f.month + 1, day: 1 }, zone);
        case Resolution.Year:
            return zonedWallTimeToInstant({ year: f.year + 1, month: 1, day: 1 }, zone);
        case Resolution.Day:
        default:
            return startOfEpochDay(epochDay(f.year, f.month, f.day) + 1, zone);
    }
}

/** Moves the instant by a wall-clock duration in the zone (e.g. +8 h is 08:00 also on a DST switch day). */
function addWallClock(date: Date, ms: number, zone: string): Date {
    if (!ms) {
        return date;
    }
    const wall = new Date(wallClockMs(date, zone) + ms);
    return zonedWallTimeToInstant({
        year: wall.getUTCFullYear(),
        month: wall.getUTCMonth() + 1,
        day: wall.getUTCDate(),
        hour: wall.getUTCHours(),
        minute: wall.getUTCMinutes(),
        second: wall.getUTCSeconds(),
        millisecond: wall.getUTCMilliseconds(),
    }, zone);
}

/**
 * Nearest slot start of the resolution in the zone: the start of an hour,
 * day (midnight), week (`firstDayOfWeek`, 1 = Sunday), month or year. The
 * slot starts are shifted by `offsetMs` of wall-clock time, e.g. 8 hours
 * snaps to 08:00 in the `Day` resolution.
 */
export function snapToResolution(date: Date, resolution: Resolution, zone: string, firstDayOfWeek: number = 1,
    offsetMs: number = 0): Date {
    const shifted = addWallClock(date, -offsetMs, zone);
    const start = slotStart(shifted, resolution, zone, firstDayOfWeek);
    const next = nextSlotStart(start, resolution, zone);
    const nearest = (shifted.getTime() - start.getTime()) <= (next.getTime() - shifted.getTime()) ? start : next;
    return addWallClock(nearest, offsetMs, zone);
}

/**
 * The date moved by the given number of slots of the resolution (back when
 * negative), keeping the wall-clock time in the zone. In months without the day, e.g. February 30, it's the last day
 * of the month.
 */
export function shiftBySlot(date: Date, resolution: Resolution, zone: string, slots: number): Date {
    if (resolution === Resolution.Hour) {
        return new Date(date.getTime() + slots * HOUR_MS);
    }
    const f = getZonedFields(date, zone);
    if (resolution === Resolution.Month || resolution === Resolution.Year) {
        const months = f.year * 12 + (f.month - 1) + slots * (resolution === Resolution.Year ? 12 : 1);
        const year = Math.floor(months / 12);
        const month = months - year * 12 + 1;
        const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
        return zonedWallTimeToInstant({ ...f, year, month, day: Math.min(f.day, lastDay) }, zone);
    }
    const days = resolution === Resolution.Week ? 7 : 1;
    return zonedWallTimeToInstant({ ...f, ...fromEpochDay(epochDay(f.year, f.month, f.day) + slots * days) }, zone);
}

/**
 * The first snapping point after (`direction` 1) or before (-1) the date, or
 * `null` when there's none. Works with any function that snaps to a nearby
 * point: the date is moved further, a minute at first and then twice as far
 * each time, until it snaps past the original date. Then the shortest such
 * distance is searched, as points may have been skipped when they are unevenly
 * spaced.
 */
export function findNextSnapPoint(date: Date, direction: 1 | -1, snap: (date: Date) => Date): Date | null {
    const MINUTE_MS = 60 * 1000;
    const MAX_DISTANCE_MS = 5 * 366 * DAY_MS;
    const snapPast = (distance: number): Date | null => {
        const snapped = snap(new Date(date.getTime() + direction * distance));
        return (snapped.getTime() - date.getTime()) * direction > 0 ? snapped : null;
    };
    let tooShort = 0;
    let distance = MINUTE_MS;
    let next = snapPast(distance);
    while (!next) {
        tooShort = distance;
        distance *= 2;
        if (distance > MAX_DISTANCE_MS) {
            return null;
        }
        next = snapPast(distance);
    }
    while (distance - tooShort > MINUTE_MS) {
        const middle = Math.floor((tooShort + distance) / 2);
        const snapped = snapPast(middle);
        if (snapped) {
            distance = middle;
            next = snapped;
        } else {
            tooShort = middle;
        }
    }
    return next;
}

const ISO_DURATION = /^([+-])?P(?:(\d+(?:[.,]\d+)?)W)?(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/i;

/**
 * Parses an ISO 8601 duration of weeks, days, hours, minutes and seconds,
 * e.g. `PT8H`, `P1DT12H`, `-PT30M`, to milliseconds (a day is 24 hours).
 * Returns `null` for an invalid value or one with years or months.
 */
export function parseDuration(value: string): number | null {
    const match = ISO_DURATION.exec(value?.trim() ?? '');
    if (!match || /^[+-]?PT?$/i.test(value.trim())) {
        return null;
    }
    const num = (part: string) => (part ? parseFloat(part.replace(',', '.')) : 0);
    const ms = num(match[2]) * 7 * DAY_MS + num(match[3]) * DAY_MS + num(match[4]) * HOUR_MS
        + num(match[5]) * 60 * 1000 + num(match[6]) * 1000;
    return match[1] === '-' ? -ms : ms;
}
