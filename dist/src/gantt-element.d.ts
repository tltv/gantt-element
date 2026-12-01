import { Resolution } from 'tltv-timeline-element/dist/src/model/Resolution.js';
import { GanttEventsBase } from './gantt-events-base';
declare const GanttElement_base: typeof GanttEventsBase & {
    new (...args: any[]): import("./css-background-grid-mixin").BackgroundGridInterface;
    prototype: import("./css-background-grid-mixin").BackgroundGridInterface;
};
export declare class GanttElement extends GanttElement_base {
    resolution: Resolution;
    start: string;
    end: string;
    zone: string;
    locale: string;
    firstDayOfWeek: number;
    twelveHourClock: boolean;
    monthRowVisible: boolean;
    yearRowVisible: boolean;
    monthNames: string[];
    weekdayNames: string[];
    currentTimeVisible: boolean;
    private _currentTimeTimer;
    private _lastCurrentTimeHour;
    _resizeObserver: ResizeObserver;
    scrollbarWidth: number;
    static get styles(): import("lit").CSSResult;
    render(): import("lit-html").TemplateResult<1>;
    constructor();
    firstUpdated(changedProperties: any): void;
    updated(changedProperties: any): void;
    connectedCallback(): void;
    disconnectedCallback(): void;
    handleSlotchange(e: Event): void;
    updateSize(): void;
    timelineUpdated(): Promise<void>;
    /**
     * Update position and visibility of the current time indicator line in the content.
     * Line is hidden when feature is disabled or current time is outside of the timeline range.
     */
    updateCurrentTimeIndicator(): void;
    private updateCurrentTimeTimer;
    private stopCurrentTimeTimer;
    private onCurrentTimeTick;
    private getCurrentHourStamp;
    updateContentWidth(): void;
    updateContentHeight(): void;
    calculateScrollbarWidth(): number;
    private convertGanttHeightToContainerHeight;
    private updateGanttContainerStyle;
    private updateContainerStyle;
    /**
     * Returns true when resolution blocks between the first and the last block
     * don't share the same width. First and last blocks may be partial and are
     * not compared. Trailing spacer block is ignored. Fixed-width resolutions
     * (Hour, Day, Week) are skipped to avoid unnecessary layout reads.
     */
    private hasVariableWidthResolutionBlocks;
    /**
     * Hour resolution requires hour accuracy ("yyyy-MM-ddTHH") from the
     * timeline's start and end. Date-only values (e.g. "2020-04-01") are
     * completed with the given default hour, otherwise timeline would build
     * an invalid date from them.
     */
    private toTimelineDateTime;
    private isFixedWidthResolution;
    private updateContainerBackgroundSize;
    private updateContainerBackgroundPosition;
    private getBgGridCellHeight;
    /**
    * Return true, if content is overflowing horizontally. This means also that
    * horizontal scroll bar is visible.
    */
    isContentOverflowingHorizontally(): boolean;
    /**
    * Return true, if content is overflowing vertically.This means also that
    * vertical scroll bar is visible.
    */
    isContentOverflowingVertically(): boolean;
    private _handleGanttTouchStart;
    private _handleGanttMouseDown;
}
export {};
