import * as ElementUtil from 'tltv-timeline-element/dist/src/util/elementUtil.js';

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

/** Resolves on the first animation frame on which isReady() returns a truthy value. */
export function whenReady(isReady: () => unknown): Promise<void> {
    return new Promise((resolve) => {
        const check = () => (isReady() ? resolve() : requestAnimationFrame(check));
        requestAnimationFrame(check);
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

/* Default time zone of the gantt (and its timeline) when the 'zone' property is not given. */
export const DEFAULT_ZONE = "Europe/London";
