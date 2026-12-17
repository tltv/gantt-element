import { property, query } from 'lit/decorators.js';
import { GanttTimelineMixin } from './gantt-timeline-mixin.js';
import { GanttStepElement } from './gantt-step-element.js';
import * as GanttUtil from './util/ganttUtil.js';
import * as ElementUtil from 'tltv-timeline-element/dist/src/util/elementUtil.js';
import { GanttStepsBase } from './gantt-steps-base.js';
import { formatDateTime, getElementHeightWithMargin, logDebug } from './util/ganttUtil.js';
import { presentUnlessFalse, trueUnlessFalse } from './util/converters.js';
import { GanttSnapContext, GanttSnapFunction, parseDuration, snapToResolution } from './util/snap.js';

/** Public step interaction options of the gantt. */
export interface GanttEventsInterface {
  movableSteps: boolean;
  resizableSteps: boolean;
  movableStepsBetweenRows: boolean;
  snapToResolution: boolean;
  snapOffset: string;
  snapFunction: GanttSnapFunction;
  readonly touching: boolean;
}

declare global {
  interface Window { GanttElementEvents: GanttEventsBase; }
}

export class GanttEventsBase extends GanttTimelineMixin(GanttStepsBase) implements GanttEventsInterface {

  /** Steps can be moved in time. Disable with `movablesteps="false"`. */
  @property({ reflect: true, converter: trueUnlessFalse }) movableSteps: boolean = true;
  /** Steps can be resized. Disable with `resizablesteps="false"`. */
  @property({ reflect: true, converter: trueUnlessFalse }) resizableSteps: boolean = true;
  /** Steps can be moved to another row. Disable with `movablestepsbetweenrows="false"`. */
  @property({ reflect: true, converter: trueUnlessFalse }) movableStepsBetweenRows: boolean = true;
  /**
   * Moved and resized steps snap to the start of the nearest hour, day, week,
   * month or year, depending on the resolution.
   */
  @property({ reflect: true, converter: presentUnlessFalse }) snapToResolution: boolean = false;
  /**
   * Shifts the snapping points (`snapToResolution`) from the slot starts by an
   * ISO 8601 duration of wall-clock time, e.g. `PT8H` snaps to 08:00 in the
   * `Day` resolution and `-P1D` to the last day of the month in `Month`.
   * Weeks, days, hours, minutes and seconds are supported.
   */
  @property({ reflect: true }) snapOffset: string;
  /**
   * Custom snapping for `snapToResolution`: called with the date under a
   * moved or resized step edge, returns the date to snap to.
   * `context.snap(date)` gives the default snapping.
   */
  @property({ attribute: false }) snapFunction: GanttSnapFunction;
  /** True while a touch on the gantt is active (read only). */
  @property({ reflect: true, type: Boolean }) touching: boolean = false;

  /** Tap time window defines the maximum time in milliseconds to detect a touch as a tap after touchStart event is triggered. */
  tapTimeWindow: number = 400; // ms
  /** ignoreTouchTimeWindow defines time window in milliseconds to wait before allowing step move/resize/tap to happen for benefit of scrolling. */
  ignoreTouchTimeWindow: number = 200; // ms
  /** ignoreMouseEventsMaxTime defines time in milliseconds to wait after touchEnd and touchCancel to re-enable mouse events. 
   * Touch start does not call preventDefault() to allow native scrolling work smoothly. Mouse events that are initiated by touch events as a 
   * backup are handled with ignoreMouseEvents boolean flag. */
  ignoreMouseEventsMaxTime: number = 1000; // ms
  private ignoreMouseEvents: boolean = false;
  private ignoreMouseEventsId: ReturnType<typeof setTimeout>;

  /** autoScrollStepSize defiens how many pixels to scroll automatically when moving to container edges. */
  autoScrollStepSize: number = 10;
  /** autoScrollAreaSize defines size of the area in pixels that enables automatic scrolling. */
  autoScrollAreaSize: number = 5;

  private _eventTargetStep: GanttStepElement;
  private touchStartTapTimeoutId: ReturnType<typeof setTimeout>;
  private touchStartTimeoutId: ReturnType<typeof setTimeout>;
  private movePoint: [number, number];
  private capturePoint: [number, number];
  private capturePointLeftPercentage: string;
  private capturePointWidthPercentage: string;
  private capturePointLeftPx: number;
  private capturePointTopPx: number;
  private capturePointTopRelativeToContentPx: number;
  private capturePointWidthPx: number;
  private resizingFromLeft: boolean;
  /* Dates of the step being moved or resized with snapToResolution, null without snapping. */
  private snappedStart: Date;
  private snappedEnd: Date;
  private _invalidSnapOffsetWarned: string;
  private insideTapTimeWindow: boolean = true;
  private touchStartTime: number;
  private _lastTouchStartEvent: TouchEvent;
  private _lastMouseDownEvent: MouseEvent;
  private pendingMoveEvents: Array<CustomEvent> = [];
  /** true: DOM changes on move events (move metween rows) are postponed for client-server roudtrip. Default: false. 
   * When true, step.style.pointerEvents is set to = 'none' to avoid user interaction with the step until DOM structure 
   * is updated after move event is dispatched and handled. Handler should set it back to 'auto'.
   */
  posponedMoveDOMChanges: boolean = false;

  // additional element that appears when moving or resizing
  @query('#mv-el')
  private moveElement: HTMLDivElement;

  /** True when a move/resize has changed the pointer position since touchstart/mousedown. */
  private hasMovedSinceCapture(): boolean {
    return !!this.capturePoint && !!this.movePoint
      && (this.capturePoint[0] !== this.movePoint[0] || this.capturePoint[1] !== this.movePoint[1]);
  }

  private isInsideTouchTimeWindow(): boolean {
    return this.ignoreTouchTimeWindow > 0 && (Date.now() - this.touchStartTime) <= this.ignoreTouchTimeWindow;
  }

  protected firePendingMoveEvents() {
    const events: Array<CustomEvent> = [];
    events.push(...this.pendingMoveEvents);
    events.forEach(event => {
      this.pendingMoveEvents.splice(this.pendingMoveEvents.indexOf(event), 1);
    });
    events.forEach(event => {
      this.dispatchEvent(event);
    });
  }

  // touchstart is fired before mousedown
  /** @internal */
  handleTouchStart(event: TouchEvent) {
    if (event.touches.length != 1) { return; }
    // Steps forward their touchstart asynchronously, after it has already bubbled to the gantt.
    if (event === this._lastTouchStartEvent) {
      return;
    }
    this._lastTouchStartEvent = event;
    clearTimeout(this.touchStartTimeoutId);
    clearTimeout(this.touchStartTapTimeoutId);
    clearTimeout(this.ignoreMouseEventsId);
    this.ignoreMouseEvents = true;
    this.touchStartTime = Date.now();
    this.insideTapTimeWindow = true;
    if (event.target instanceof GanttStepElement) {
      this.setEventCapturePoint(event, <GanttStepElement>event.target);
      this.addEventListener('touchend', this._handleTouchEnd);
      // Listen to touchmove at once to notice scrolling inside ignoreTouchTimeWindow.
      this.addEventListener('touchmove', this._handleTouchMove);
      if (this.ignoreTouchTimeWindow > 0) {
        this.touchStartTimeoutId = setTimeout(() => this.activateStepTouch(), this.ignoreTouchTimeWindow);
      } else {
        // No time window: the step reacts to the very first touchmove.
        this.activateStepTouch();
      }
      this.touchStartTapTimeoutId = setTimeout(() => {
        this.insideTapTimeWindow = false;
      }, this.tapTimeWindow);

    } else if(event.target === this) {
      this.touching = true;
      this.setEventCapturePoint(event, null);
      this.addEventListener('touchend', this._handleTouchEnd);
      this.touchStartTapTimeoutId = setTimeout(() => {
        this.insideTapTimeWindow = false;
      }, this.tapTimeWindow);
      this.addEventListener('touchmove', this._handleTouchMove);
      this.addEventListener('touchcancel', this._handleTouchCancel);
    }
  }

  /*
   * Step touch becomes active (move/resize allowed) after ignoreTouchTimeWindow.
   * Called by a timer, or by the next touch event if that comes first: the
   * browser runs input before timers, so the timer may be late.
   */
  private activateStepTouch() {
    clearTimeout(this.touchStartTimeoutId);
    if (this.touching || !this._eventTargetStep) {
      return;
    }
    this.touching = true;
    this.addEventListener('touchcancel', this._handleTouchCancel);
    this.updateMoveElementFor(this._eventTargetStep);
  }

  private _handleTouchEnd(event: TouchEvent) {
    if (!this.touching && !this.isInsideTouchTimeWindow()) {
      this.activateStepTouch();
    }
    if(!this.touching || this.isInsideTouchTimeWindow()) {
      this._doHandleTouchEnd(() => {});
    } else {
      this._doHandleTouchEnd(() => {
        if (this.insideTapTimeWindow && !this.hasMovedSinceCapture() && (!(event.target instanceof GanttStepElement)
          || this._eventTargetStep === this.findStepByAnotherStepEvent(this._eventTargetStep, event))) {
            this._handleTap(event);
        } else if(!this.isInsideTouchTimeWindow()) {
          if(this.insideTapTimeWindow && event.target instanceof GanttStepElement) {
            // this is not done yet at this point because move event handler is not enabled when insideTapTimeWindow=true
            this.handleMoveOrResize(event);
          }
          this.handleMouseOrTouchUp(event);
        }
      });
    }
  }

  private _doHandleTouchEnd(operation: () => void) {
    clearTimeout(this.touchStartTimeoutId);
    clearTimeout(this.touchStartTapTimeoutId);

    this.removeEventListener('touchend', this._handleTouchEnd);
    this.removeEventListener('touchmove', this._handleTouchMove);
    this.removeEventListener('touchcancel', this._handleTouchCancel);
    try {
      operation();
    } finally {
      this.touching = false;
      this.insideTapTimeWindow = true;
      this.deferredResetIgnoreMouseEvents();
      this.clearEventCapturePoint();
      this.hideMoveElement();
    }
  }

  private _handleTouchMove(event: TouchEvent) {
    if(this.isInsideTouchTimeWindow()) {
      // Moving inside ignoreTouchTimeWindow is scrolling: end this touch.
      // Over a step, let the browser scroll (step has touch-action: pan-x pan-y).
      const overStep = !!this._eventTargetStep;
      this.touchStartTime = Date.now();
      this._doHandleTouchEnd(() => {});
      if (!overStep) {
        event.preventDefault();
      }
      return;
    }
    if (!this.touching) {
      this.activateStepTouch();
    }
    if(this.handleMoveOrResize(event)) {
      // Prevent the browser from processing emulated mouse events.
      event.preventDefault();
    }
  }

  private _handleTouchCancel(event: TouchEvent) {
    clearTimeout(this.touchStartTimeoutId);
    clearTimeout(this.touchStartTapTimeoutId);
    this.touching = false;
    this.deferredResetIgnoreMouseEvents();
    this.clearEventCapturePoint();
    this.hideMoveElement();
    
  }

  /** @internal */
  handleMouseDown(event: MouseEvent) {
    if(this.ignoreMouseEvents) {
       return;
    }
    // Steps forward their mousedown asynchronously, after it has already bubbled to the gantt.
    if (event === this._lastMouseDownEvent) {
      return;
    }
    this._lastMouseDownEvent = event;
    if (event.target instanceof GanttStepElement) {
      this.setEventCapturePoint(event, <GanttStepElement>event.target);
      this.addEventListener('mouseup', this._handleMouseUp);
      this.addEventListener('mousemove', this._handleMouseMove);
      window.addEventListener('mouseup', this._handleMouseUpOutside);
      window.GanttElementEvents = this;
    } else if(event.target === this) {
      this.setEventCapturePoint(event, null);
      this.addEventListener('mouseup', this._handleMouseUp);
      window.addEventListener('mouseup', this._handleMouseUpOutside);
      window.GanttElementEvents = this;
    }
  }

  private _handleMouseUp(event: MouseEvent) {
    if(this.ignoreMouseEvents) {
      return;
    }
    if(!this.movePoint) {
      this.movePoint = GanttUtil.getPointForEvent(event, this._container);
    }
    if(this.capturePoint && this.movePoint && this.capturePoint[0] == this.movePoint[0] && this.capturePoint[1] == this.movePoint[1])  {
      this._handleTap(event);
    } else {
      this.handleMouseOrTouchUp(event);
    }
    this.endMouseEvent();
    event.stopPropagation();
  }

  private _handleMouseUpOutside(event: MouseEvent) {
    if(!window.GanttElementEvents) {
      console.warn("Attempted to end Gantt mouse events without window.GanttElementEvents target gantt element");
      return;
    }
    const target = window.GanttElementEvents;
    target.resetStepPosition(target._eventTargetStep);
    target.hideMoveElement();
    target.endMouseEvent();
  }

  private _handleMouseMove(event: MouseEvent) {
    if(this.ignoreMouseEvents) {
      return;
    }
    this.handleMoveOrResize(event);
  }

  private _handleTap(event: Event) {
    if(event.target instanceof GanttStepElement) {
      this.dispatchEvent(new CustomEvent("ganttStepClick", {
        detail: {
          uid: event.target.uid,
          start: formatDateTime(event.target.start, this.getTimeZone()),
          end: formatDateTime(event.target.end, this.getTimeZone()),
          step: event.target,
          event: event
        }
      }));
    } else {
      this.dispatchEvent(new CustomEvent("ganttBackgroundClick", {
        detail: {
          index: this.findStepIndexAt(GanttUtil.getPageY(event, this._container) - this.getContainerPageTop()),
          date: formatDateTime(this._timeline.getDateForLeftPosition(GanttUtil.getPageX(event, this._container) - this.getContainerPageLeft()), this.getTimeZone()),
          event: event
        }
      }));
    }
    this.hideMoveElement();
  }

  private handleMoveOrResize(event: Event): boolean {
    this.movePoint = GanttUtil.getPointForEvent(event, this._container);

    if (!this._eventTargetStep) { return false; }

    // calculate delta x and y by original position and the current one.
    const deltax: number = GanttUtil.getPageX(event, this._container) - this.capturePoint[0];
    const deltay: number = GanttUtil.getPageY(event, this._container) - this.capturePoint[1];

    if (this._eventTargetStep.resizing) {
      if (this.resizingFromLeft) {
        this.updateStepResizingLeft(this._eventTargetStep, deltax);
      } else {
        this.updateStepResizingRight(this._eventTargetStep, deltax);
      }
      this.updateMoveElementFor(this._eventTargetStep);
      return true;

    } else if (this._eventTargetStep.moving) {
      if(this.movableSteps) {
        this.moveStepHorizontally(this._eventTargetStep, deltax);
        this.updateMoveElementFor(this._eventTargetStep);
      }
      if (this.movableStepsBetweenRows) {
        this.updateStepYPosition(this._eventTargetStep, deltay);
      }

      this.autoScroll();
      return true;
    }

    // Step can't be moved or resized: let the browser scroll.
    return false;
  }

  private handleMouseOrTouchUp(event: Event) {
    if (!this._eventTargetStep) { 
      this.hideMoveElement();
      return; 
    }

    if (this._eventTargetStep.resizing) {
      logDebug(this, "Resizing done");
      this.internalMoveOrResizeCompleted(this._eventTargetStep, null, false, event);
    } else if (this._eventTargetStep.moving) {
      logDebug(this, "Moving done");
      this.moveCompleted(this._eventTargetStep, GanttUtil.getPageY(event, this._container), event);
    } else {
      this.resetStepPosition(this._eventTargetStep);
    }

    this.hideMoveElement();
  }

  private autoScroll() {
    if(this._container.scrollTop > 0 && this._getRelativeMovePointY() <= (this._container.scrollTop + this.autoScrollAreaSize)) {
      this._container.scrollTop = Math.max(0, this._container.scrollTop - this.autoScrollStepSize);
      return;
    }
    if(this._getRelativeMovePointY() >= (this._container.clientHeight + this._container.scrollTop - this.autoScrollAreaSize)) {
      this._container.scrollTop = Math.min(this._container.scrollHeight - this._container.clientHeight, this._container.scrollTop + this.autoScrollStepSize);
      return;
    }
    if(this._container.scrollLeft > 0 && this._getRelativeMovePointX() <= (this._container.scrollLeft + this.autoScrollAreaSize)) {
      this._container.scrollLeft = Math.max(0, this._container.scrollLeft - this.autoScrollStepSize);
      return;
    }
    if(this._getRelativeMovePointX() >= (this._container.clientWidth + this._container.scrollLeft - this.autoScrollAreaSize)) {
      this._container.scrollLeft = Math.min(this._container.scrollWidth - this._container.clientWidth, this._container.scrollLeft + this.autoScrollStepSize);
      return;
    }
  }

  private deferredResetIgnoreMouseEvents() {
    clearTimeout(this.ignoreMouseEventsId);
    this.ignoreMouseEventsId = setTimeout(() => this.ignoreMouseEvents = false, this.ignoreMouseEventsMaxTime);
  }

  private endMouseEvent() {
    this.clearEventCapturePoint();
    this.removeEventListener('mouseup', this._handleMouseUp);
    this.removeEventListener('mousemove', this._handleMouseMove);
    window.removeEventListener('mouseup', this._handleMouseUpOutside);
    window.GanttElementEvents = null;
  }

  private resetStepPosition(step: GanttStepElement) {
    if (!step) { 
      return; 
    }
    // step.style.backgroundColor = this.capturePointBgColor;
    step.style.setProperty("left", this.capturePointLeftPercentage);
    step.style.setProperty("width", this.capturePointWidthPercentage);
    this.resetBarYPosition(step);
  }

  private resetBarYPosition(step: GanttStepElement) {
    if(!step.substep) {
      step.style.top = this.calculateNewStepYPosition(step) + "px";
    } else {
      // capturePointTopPx may be wrong sometimes, don't know why. TODO check this.getOffsetTop(step) for substeps.
      step.style.top = this.capturePointTopPx + "px";
    }
  }

  private calculateNewStepYPosition(step: GanttStepElement) {
    // calculate current 'top' value based on other steps.
    const rowIndex = this.getRowSteps().indexOf(step);
    if(rowIndex > 0) {
      return parseInt(this.getRowSteps()[rowIndex-1].style.top, 10) + getElementHeightWithMargin(this.getRowSteps()[rowIndex-1]);
    } else if(this.getRowSteps().length > 1) {
      return parseInt(this.getRowSteps()[rowIndex+1].style.top, 10) - getElementHeightWithMargin(step);
    } else {
      return 0;
    }
  }

  private setEventCapturePoint(event: Event, step: GanttStepElement) {
    this._eventTargetStep = step;
    this.capturePoint = GanttUtil.getPointForEvent(event, this._container);
    this.movePoint = null;
    this.snappedStart = null;
    this.snappedEnd = null;
    if (!step) {
      return;
    }
    this.capturePointLeftPercentage = step.style.left;
    this.capturePointWidthPercentage = step.style.width;
    this.capturePointTopPx = this.getOffsetTop(step);
    this.capturePointTopRelativeToContentPx = this.getOffsetTopContentElement(step);
    this.capturePointLeftPx = step.offsetLeft;
    this.capturePointWidthPx = step.clientWidth;

    this.movePoint = [this.capturePoint[0], this.capturePoint[1]];
    if (this.detectResizing(step)) {
      step.resizing = true;
      this.resizingFromLeft = this.isResizingLeft(step);
    } else {
      step.moving = (this.movableSteps || this.movableStepsBetweenRows) && step.movable;
    }
  }

  private clearEventCapturePoint() {
    if (this._eventTargetStep) {
      if (this._eventTargetStep.moving) this._eventTargetStep.moving = false;
      if (this._eventTargetStep.resizing) this._eventTargetStep.resizing = false;
      this._eventTargetStep = null;
    }
  }

  private detectResizing(step: GanttStepElement): boolean {
    return this.resizableSteps && step.resizable && !step.classList.contains("has-sub-steps") && (this.isResizingLeft(step) || this.isResizingRight(step));
  }

  private isResizingLeft(step: GanttStepElement): boolean {
    if (step.substep) {
      return this.movePoint[0] <= (this.getStepOffsetLeft(step) + GanttStepElement.RESIZE_WIDTH);
    }
    return this.movePoint[0] <= (this.getStepOffsetLeft(step) + GanttStepElement.RESIZE_WIDTH);
  }

  private isResizingRight(step: GanttStepElement): boolean {
    if(step.substep) {
      return this.movePoint[0] >= (this.getStepOffsetLeft(step)
                            + step.offsetWidth
                            + -GanttStepElement.RESIZE_WIDTH);
    }
    return this.movePoint[0] >= (this.getStepOffsetLeft(step) + step.offsetWidth + -GanttStepElement.RESIZE_WIDTH);
  }

  private getStepOffsetLeft(step: GanttStepElement): number {
    if(step.substep) {
      return this.getContainerPageLeft() + step.owner.offsetLeft + step.offsetLeft;
    }
    return this.getContainerPageLeft() + step.offsetLeft;
  }

  private moveStepHorizontally(step: GanttStepElement, deltax: number) {
    if (this.snapToResolution) {
      // Not moved horizontally (e.g. only to another row) keeps the dates.
      const start: Date = deltax === 0 ? step.start
        : this.snapDate(this.getDateForStepLeft(step, this.capturePointLeftPx + deltax), 'start');
      let end: Date = new Date(start.getTime() + (step.end.getTime() - step.start.getTime()));
      if (deltax !== 0 && this.snapDate(step.end, 'end').getTime() === step.end.getTime()) {
        // End on a snapping point stays on one, e.g. a month long step is moved to the start of the next month.
        const snappedEnd: Date = this.snapDate(end, 'end');
        end = snappedEnd.getTime() > start.getTime() ? snappedEnd : end;
      }
      this.setSnappedStepRange(step, start, end, true);
      return;
    }
    step.style.left = this.capturePointLeftPx + deltax + "px";
  }

  /*
   * Snapped date for a step edge: the default snapping or snapFunction. The
   * date is returned as is when snapping fails.
   */
  private snapDate(date: Date, edge: 'start' | 'end'): Date {
    if (!date) {
      return date;
    }
    const resolution = this._timeline.resolution;
    const zone = this.getTimeZone();
    const firstDayOfWeek = this._timeline.firstDayOfWeek;
    const offset = this.snapOffset ? parseDuration(this.snapOffset) : 0;
    if (offset === null && this._invalidSnapOffsetWarned !== this.snapOffset) {
      this._invalidSnapOffsetWarned = this.snapOffset;
      console.warn(`Invalid snapOffset "${this.snapOffset}", expected an ISO 8601 duration like "PT8H"`);
    }
    const context: GanttSnapContext = {
      resolution, zone, firstDayOfWeek, edge,
      snap: (d: Date) => snapToResolution(d, resolution, zone, firstDayOfWeek, offset ?? 0),
    };
    const snapped = this.snapFunction ? this.snapFunction(date, context) : context.snap(date);
    return snapped instanceof Date && !isNaN(snapped.getTime()) ? snapped : date;
  }

  /* Date at the given 'left' of the step: relative to the content, or to the owner for a sub-step. */
  private getDateForStepLeft(step: GanttStepElement, left: number): Date {
    return this._timeline.getDateForLeftPosition(step.substep ? left + step.owner.offsetLeft : left);
  }

  /* 'left' of the step for the given date, see getDateForStepLeft(). */
  private getStepLeftForDate(step: GanttStepElement, date: Date): number {
    const left = this._timeline.getLeftPositionForDate(date);
    return step.substep ? left - step.owner.offsetLeft : left;
  }

  /*
   * Positions the step being moved or resized with snapToResolution between
   * the given dates, if the end is after the start (or equal to it, when
   * allowed). Otherwise keeps the last position.
   */
  private setSnappedStepRange(step: GanttStepElement, start: Date, end: Date, allowEmpty: boolean = false) {
    if (end.getTime() < start.getTime() || (!allowEmpty && end.getTime() === start.getTime())) {
      return;
    }
    const left: number = this.getStepLeftForDate(step, start);
    step.style.left = left + "px";
    step.style.width = (this.getStepLeftForDate(step, end) - left) + "px";
    this.snappedStart = start;
    this.snappedEnd = end;
  }

  private updateMoveElementFor(step: GanttStepElement) {
    if (!step) {
      this.hideMoveElement();
      return;
    }
    this.moveElement.style.removeProperty('display');

    const styleLeft: string = step.style.left;
    // use capturePointLeftPx as default
    let left: number = this.capturePointLeftPx;
    if (styleLeft && styleLeft.length > 2 && styleLeft.endsWith("px")) {
      // if target's 'left' is pixel value like '123px', use that.
      // When target is already moved, then it's using pixel values. If
      // it's not moved yet, it may use percentage value.
      left = parseInt(styleLeft, 10);
    }
    if (step.substep) {
      left += step.owner.offsetLeft;
    }
    left -= this._container.scrollLeft;

    this.moveElement.style.left = left + "px";
    this.moveElement.style.width = step.clientWidth + "px";
    this.moveElement.style.height = this._ganttContainer.clientHeight + "px";
  }

  private hideMoveElement() {
    this.moveElement.style.display = "none";
  }

  /*
  * This is called when target step element is moved successfully. Element's
  * CSS attributes 'left' and 'width' are updated (unit in pixels).
  */
  private moveCompleted(step: GanttStepElement, y: number, event: Event) {
    const newPosition: GanttStepElement = this.findStepByAnotherStepEvent(step, event);
    this.internalMoveOrResizeCompleted(step, newPosition, true, event);
  }

  private findStepByAnotherStepEvent(step: GanttStepElement, event: Event) :GanttStepElement {
    const y = GanttUtil.getPageY(event, this._container);
    if (step.substep && this.movableStepsBetweenRows) {
      // same row as the one the sub-step was shown over while moving
      return this.findRowStepAt(y - this.getContainerPageTop());
    }
    const deltay: number = this.movableStepsBetweenRows ? y - this.capturePoint[1] : 0;
    return this.findStepElement(step, this.capturePointTopRelativeToContentPx,
      (this.capturePointTopRelativeToContentPx + getElementHeightWithMargin(step)), y - this.getContainerPageTop(),
      deltay);
  }

  private internalMoveOrResizeCompleted(step: GanttStepElement, newPosition: GanttStepElement, move: boolean, event: Event) {
    let newStepUid: string = step.uid;
    if (newPosition && step !== newPosition) {
      newStepUid = newPosition.uid;
    }

    let startDate: Date = step.start;
    let endDate: Date = step.end;
    // 'left' is set in px only when the step was actually moved or resized; otherwise
    // it's positioned with CSS custom properties and the dates stay as they are.
    const positionedByPointer: boolean = step.style.left.endsWith('px');
    if(positionedByPointer && ((move && this.movableSteps) || (!move && this.resizableSteps))) {
      // calculate new start/end dates for moved/resized step
      if (this.snappedStart) {
        // snapToResolution: positions are calculated from the snapped dates, not the other way round
        startDate = this.snappedStart;
        endDate = this.snappedEnd;
      } else {
        const left: number = parseFloat(step.style.left);
        startDate = this.getDateForStepLeft(step, left);
        if (move) {
          // keep the duration; the rendered width is rounded by layout (e.g. 1/64 px in WebKit)
          endDate = new Date(startDate.getTime() + (step.end.getTime() - step.start.getTime()));
        } else {
          endDate = this.getDateForStepLeft(step, left + ElementUtil.getWidth(step));
        }
      }
      const previousStart: Date = step.start;
      step.start = startDate;
      step.end = endDate;
      if (move && this.posponedMoveDOMChanges) {
        this.shiftSubStepsWithOwner(step, previousStart);
      }
    }

    if (move) {
      let movingBetweenRows: boolean = false;
      if (this.movableStepsBetweenRows) {
        if(step.substep) {
          this.resetBarYPosition(step);
        } else if (step.uid !== newStepUid) {
          movingBetweenRows = true;
          if(!this.posponedMoveDOMChanges) {
            this.moveStepPosition(step, newStepUid);
          } else {
            // disable pointer events on step to avoid user interaction with it until
            // DOM structure is updated after move event is dispatched and handled.
            step.style.pointerEvents = 'none';
            // Show the rows in the expected order meanwhile, without touching the
            // DOM (e.g. Vaadin Flow keeps its own order of the elements). Otherwise
            // a step moved up is painted under the step it was moved over.
            const steps = this.getRowStepsAfterMove(step, newStepUid);
            if (steps) {
              this.showPendingRowOrder(steps);
            }
          }
        } else {
          this.resetBarYPosition(step);
        }
      }
      const moveEvent = new CustomEvent("ganttStepMove", {
        detail: {
          uid: step.uid,
          newUid: newStepUid,
          start: formatDateTime(startDate, this.getTimeZone()),
          end: formatDateTime(endDate, this.getTimeZone()),
          step: step,
          event: event
        }
      });
      if (movingBetweenRows && !this.posponedMoveDOMChanges) {
        // postpone event dispatching until Lit Element has updated the DOM structure.
        this.pendingMoveEvents.push(moveEvent);
      } else {
        this.dispatchEvent(moveEvent);
      }
    } else {
      this.dispatchEvent(new CustomEvent("ganttStepResize", {
        detail: {
          uid: step.uid,
          start: formatDateTime(startDate, this.getTimeZone()),
          end: formatDateTime(endDate, this.getTimeZone()),
          step: step,
          event: event
        }
      }));
    }
  }

  /*
   * Moves the sub-steps of a moved step by the same wall time as the step, as
   * the handler of a postponed move is expected to do (e.g. gantt-flow). They
   * move with the step while it's dragged; otherwise they would be shown at
   * their old dates until the handler updates them.
   */
  private shiftSubStepsWithOwner(step: GanttStepElement, previousStart: Date) {
    if (step.substep || !previousStart || previousStart.getTime() === step.start.getTime()) {
      return;
    }
    const zone = this.getTimeZone();
    step.getSubSteps().forEach(substep => {
      substep.start = GanttUtil.shiftByWallTime(substep.start, previousStart, step.start, zone);
      substep.end = GanttUtil.shiftByWallTime(substep.end, previousStart, step.start, zone);
    });
  }

  private moveStepPosition(step: GanttStepElement, newStepUid: string) {
    // avoid editing this._steps directly here (let LitElement do it automatically when DOM structure changes)
    const steps = this.getRowStepsAfterMove(step, newStepUid);
    if (steps) {
      this.removeChild(step);
      this.insertBefore(step, steps[steps.indexOf(step) + 1] ?? null);
      // Position the rows in the new order right away. Otherwise they keep the
      // old positions until slotchange, and a step moved up is painted under
      // the step it was moved over (DOM order), which then jumps a row down.
      this.updateStepsYPosition(steps);
    }
  }

  /*
   * Rows in the order after the step is moved to the row of the step with the
   * given uid, or null if there's no such step.
   */
  private getRowStepsAfterMove(step: GanttStepElement, newStepUid: string): Array<GanttStepElement> {
    const steps = [...this.getRowSteps()];
    const toIndex = steps.findIndex(s => s.uid === newStepUid);
    if (toIndex < 0) {
      return null;
    }
    steps.splice(steps.indexOf(step), 1);
    steps.splice(toIndex, 0, step);
    return steps;
  }

  private updateStepYPosition(step: GanttStepElement, deltay: number) {
    if (step.substep) {
      this.updateSubStepYPosition(step, deltay);
      return;
    }
    const stepHeight: number = getElementHeightWithMargin(step);
    const stepTop: number = parseInt(step.style.top, 10) || 0;
    const maxStepEdgeDeltaUp: number = stepTop - this._getRelativeCapturePointY();
    const maxStepEdgeDeltaDown: number = stepHeight + maxStepEdgeDeltaUp;

    if (deltay <= maxStepEdgeDeltaUp) {
      // move up
      if ((stepTop - stepHeight) >= 0) {
        step.style.top = stepTop - stepHeight + "px";
      }
    } else if (deltay >= maxStepEdgeDeltaDown) {
      // move down
      step.style.top = Math.min(this.getContent().clientHeight - stepHeight, stepTop + stepHeight) + "px";
    }
  }

  /*
   * Shows the moving sub-step over the row under the pointer. Rows are
   * positioned by the top-level steps (including their margins), so the
   * sub-step is aligned with the row's step, not moved by its own height.
   * Over another row than its owner's it's offset slightly toward the row it
   * came from, so that it's seen as a sub-step and the row's step stays visible.
   */
  private updateSubStepYPosition(step: GanttStepElement, deltay: number) {
    const owner: GanttStepElement = step.owner;
    const row: GanttStepElement = this.findRowStepAt(this._getRelativeCapturePointY() + deltay);
    let top: number = this.capturePointTopPx;
    if (row !== owner) {
      const movingDown: boolean = this.getRowSteps().indexOf(row) > this.getRowSteps().indexOf(owner);
      top += this.getOffsetTop(row) - this.getOffsetTop(owner)
        + (movingDown ? -GanttStepElement.SUBSTEP_MOVE_OFFSET : GanttStepElement.SUBSTEP_MOVE_OFFSET);
    }
    step.style.top = top + "px";
  }

  /*
   * Top-level step of the row at the given y (relative to the content). A row
   * is the step with its margins. Returns the first or the last row when y is
   * above or below the rows.
   */
  private findRowStepAt(y: number): GanttStepElement {
    const steps: Array<GanttStepElement> = this.getRowSteps();
    for (const step of steps) {
      if (y < (parseInt(step.style.top, 10) || 0) + getElementHeightWithMargin(step)) {
        return step;
      }
    }
    return steps[steps.length - 1];
  }

  private updateStepResizingRight(step: GanttStepElement, deltax: number) {
    if (this.snapToResolution) {
      const end: Date = deltax === 0 ? step.end
        : this.snapDate(this.getDateForStepLeft(step, this.capturePointLeftPx + this.capturePointWidthPx + deltax), 'end');
      this.setSnappedStepRange(step, step.start, end);
      return;
    }
    const newWidth: number = this.capturePointWidthPx + deltax;
    if (newWidth >= GanttStepElement.RESIZE_WIDTH) {
      step.style.left = this.capturePointLeftPx + "px";
      step.style.width = newWidth + "px";
    }
  }

  private updateStepResizingLeft(step: GanttStepElement, deltax: number) {
    if (this.snapToResolution) {
      const start: Date = deltax === 0 ? step.start
        : this.snapDate(this.getDateForStepLeft(step, this.capturePointLeftPx + deltax), 'start');
      this.setSnappedStepRange(step, start, step.end);
      return;
    }
    const newLeft: number = this.capturePointLeftPx + deltax;
    const newWidth: number = this.capturePointWidthPx - deltax;
    if (newWidth >= GanttStepElement.RESIZE_WIDTH) {
      step.style.left = newLeft + "px";
      step.style.width = newWidth + "px";
    }
  }

  /*
   * Page coordinates of the scroll container's top-left corner. Event points
   * are page coordinates (see GanttUtil.getPointForEvent), so they are made
   * relative to the content with these. Bounding rect is used instead of
   * offsetLeft/offsetTop, which are relative to the offset parent and miss
   * positioned or scrolled ancestors.
   */
  private getContainerPageLeft(): number {
    return this._container.getBoundingClientRect().left + window.scrollX;
  }

  private getContainerPageTop(): number {
    return this._container.getBoundingClientRect().top + window.scrollY;
  }

  private _getRelativeCapturePointY(): number {
    return this.capturePoint[1] - this.getContainerPageTop();
  }

  private _getRelativeMovePointY(): number {
    return this.movePoint[1] - this.getContainerPageTop();
  }

  private _getRelativeMovePointX(): number {
    return this.movePoint[0] - this.getContainerPageLeft();
  }
}