import * as ElementUtil from 'tltv-timeline-element/dist/src/util/elementUtil.js';
import { formatInZone, parseWallTime, zonedWallTimeToInstant } from 'tltv-timeline-element/dist/src/util/zonedTime.js';

/**
 * Return x and y coordinates from the given event. Supports mouse and touch event.
 * @param event target Event
 */
export function getPointForEvent(event: Event, container: HTMLDivElement): [number, number] {
    if (event instanceof MouseEvent) {
        return [event.pageX + container.scrollLeft, event.pageY + container.scrollTop];
    } else if (event instanceof TouchEvent) {
        if(event.touches.length > 0) {
            return [event.touches[0].pageX + container.scrollLeft, event.touches[0].pageY + container.scrollTop];
        } else if(event.changedTouches.length > 0) {
            return [event.changedTouches[0].pageX + container.scrollLeft, event.changedTouches[0].pageY + container.scrollTop];
        }
    }
    return null;
}


export function getPageX(event: Event, container: HTMLDivElement) {
    return getPointForEvent(event, container)[0];
}

export function getPageY(event: Event, container: HTMLDivElement) {
    return getPointForEvent(event, container)[1];
}

export function getElementHeightWithMargin(div: HTMLElement): number {
    const height: number = Math.round(ElementUtil.getHeight(div));
    const marginHeight: number = getMarginByComputedStyle(div);
    return height + Math.round(marginHeight);
}

/** Resolves as soon as isReady() returns a truthy value: right away if it already does, otherwise on the first animation frame on which it does. */
export function whenReady(isReady: () => unknown): Promise<void> {
    return new Promise((resolve) => {
        const check = () => (isReady() ? resolve() : requestAnimationFrame(check));
        check();
    });
}

function getMarginByComputedStyle(elem: HTMLElement): number {
    const cs = elem.ownerDocument.defaultView.getComputedStyle(elem);
    let size: number;
    if (cs) {
        size = parseInt(cs.getPropertyValue('margin-top'))
            + parseInt(cs.getPropertyValue('margin-bottom'));
    } else {
        size = 0;
    }
    return size;
}

/** Logs a diagnostic message when the gantt element containing the given element (or the gantt itself) has `debug` set. */
export function logDebug(element: Element, message: string): void {
    const gantt = element.closest('gantt-element') as (Element & { debug?: boolean }) | null;
    if (gantt?.debug) {
        console.log(message);
    }
}

/* Default time zone of the gantt (and its timeline) when the 'zone' property is not given. */
export const DEFAULT_ZONE = "Europe/London";

/* Format of step dates in attributes and event details: a wall time without offset. */
export const DATE_TIME_FORMAT = "yyyy-MM-dd'T'HH:mm:ss";

const EXPLICIT_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;

function browserTimeZone(): string {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * Parses a wall time "yyyy-MM-dd[THH[:mm[:ss[.SSS]]]]" in the given time zone
 * (the browser's time zone when not given). A value with an explicit offset
 * ("Z", "+03:00") is parsed as that instant. Returns an Invalid Date for an
 * invalid value.
 */
export function parseDateTime(value: string, timeZone?: string): Date {
    if (EXPLICIT_OFFSET.test(value)) {
        return new Date(value);
    }
    try {
        return zonedWallTimeToInstant(parseWallTime(value), timeZone ?? browserTimeZone());
    } catch {
        return new Date(NaN);
    }
}

/** Milliseconds of the date's wall time in the given time zone, counted as if it were UTC. */
function wallTimeMs(date: Date, timeZone?: string): number {
    return Date.parse(`${formatDateTime(date, timeZone)}Z`);
}

/**
 * The date moved by the change of wall time from 'from' to 'to' in the given
 * time zone, e.g. a day later at the same time of day across a DST change.
 */
export function shiftByWallTime(date: Date, from: Date, to: Date, timeZone?: string): Date {
    const shifted = wallTimeMs(date, timeZone) + wallTimeMs(to, timeZone) - wallTimeMs(from, timeZone);
    return parseDateTime(new Date(shifted).toISOString().substring(0, 19), timeZone);
}

/** Formats the instant as a wall time "yyyy-MM-ddTHH:mm:ss" in the given time zone (the browser's time zone when not given). */
export function formatDateTime(date: Date, timeZone?: string): string {
    return formatInZone(date, timeZone ?? browserTimeZone(), DATE_TIME_FORMAT);
}
