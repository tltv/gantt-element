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
  liveRowReordering: boolean;
  snapOffset: string;
  snapFunction: GanttSnapFunction;
  readonly touching: boolean;
  getTargetAt(clientX: number, clientY: number): GanttTarget | null;
}

/** What is at a point of the gantt's content, see getTargetAt(). */
export interface GanttTarget {
  /** Row index, `null` below the rows. */
  index: number | null;
  /** Uid of the row's step, also when the point is on the background. `null` below the rows. */
  rowUid: string | null;
  /** Uid of the step or sub-step at the point, `null` on the background. */
  uid: string | null;
  /** The step or sub-step at the point, `null` on the background. */
  step: GanttStepElement | null;
  /** Date at the point, a wall time `yyyy-MM-ddTHH:mm:ss` in the gantt's time zone. `null` past the end of the timeline. */
  date: string | null;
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
   * While a step is dragged to another row, the other rows move to make room
   * for it, showing the order after the drop. Otherwise the step is drawn over
   * the other rows. Child rows (see the step's `parentUid`) move with the step either way.
   *
   * The gantt also decides the step's new parent by the rows around it after
   * the drop, shows it while dragging when it changes, and sends it as
   * `newParentUid` in `ganttStepMove`.
   */
  @property({ reflect: true, converter: presentUnlessFalse }) liveRowReordering: boolean = false;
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

  protected _eventTargetStep: GanttStepElement;
  private touchStartTapTimeoutId: ReturnType<typeof setTimeout>;
  private touchStartTimeoutId: ReturnType<typeof setTimeout>;
  private movePoint: [number, number];
  private capturePoint: [number, number];
  protected capturePointLeftPercentage: string;
  protected capturePointWidthPercentage: string;
  private capturePointLeftPx: number;
  protected capturePointTopPx: number;
  private capturePointTopRelativeToContentPx: number;
  private capturePointWidthPx: number;
  private resizingFromLeft: boolean;
  /* Descendant rows (see parentUid) dragged up and down with the moving step, and their tops relative to it. */
  protected movingBranch: Array<GanttStepElement> = [];
  protected movingBranchOffsets: Array<number> = [];
  /* With liveRowReordering, rows in the order shown while dragging, the order after a drop; null until dragged vertically. */
  private liveRowOrder: Array<GanttStepElement> = null;
  /* With liveRowReordering, uid of the parent the step gets on drop, null for a top-level step. */
  private liveNewParentUid: string = null;
  /* True after the captured step has been moved or resized: the hierarchy lines are redrawn while dragging. */
  private draggedSinceCapture: boolean = false;
  /* Dates of the step being moved or resized with snapToResolution, null without snapping. */
  protected snappedStart: Date;
  protected snappedEnd: Date;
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
  // highlights of the new parent while a step is dragged with liveRowReordering
  @query('#new-parent-row')
  private newParentRowElement: HTMLDivElement;
  @query('#new-parent-range')
  private newParentRangeElement: HTMLDivElement;
  // outline of the dragged branch
  @query('#moving-branch')
  private movingBranchElement: HTMLDivElement;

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

  /* Called when a mouse button or touch is pressed on the gantt, before a step is captured. */
  protected pointerPressed() {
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
    this.pointerPressed();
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
    this.pointerPressed();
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

  /**
   * Row, step and date at the given viewport point (`clientX` and `clientY` of
   * an event), e.g. for a context menu: a long touch doesn't fire click events.
   * `null` when the point isn't on the visible content: on the timeline, on a
   * scroll bar that takes space, outside the gantt or before it's rendered.
   */
  public getTargetAt(clientX: number, clientY: number): GanttTarget | null {
    if (!this._container || !this._timeline?.resolutionDiv) {
      return null;
    }
    const container = this._container.getBoundingClientRect();
    const x = clientX - container.left - this._container.clientLeft;
    const y = clientY - container.top - this._container.clientTop;
    // client size doesn't include scroll bars
    if (x < 0 || y < 0 || x >= this._container.clientWidth || y >= this._container.clientHeight) {
      return null;
    }
    const left = x + this._container.scrollLeft;
    const index = this.findStepIndexAt(y + this._container.scrollTop);
    const row = this.getRowStepAt(index);
    const step = this.findStepInRowAt(row, clientX, clientY);
    const date = left < this.getContentWidth() ? this._timeline.getDateForLeftPosition(left) : null;
    return {
      index,
      rowUid: row?.uid ?? null,
      uid: step?.uid ?? null,
      step,
      date: date ? formatDateTime(date, this.getTimeZone()) : null
    };
  }

  private _handleTap(event: Event) {
    const date = formatDateTime(this._timeline.getDateForLeftPosition(GanttUtil.getPageX(event, this._container) - this.getContainerPageLeft()), this.getTimeZone());
    // mouseup's detail is the browser's click count: 2 for the second click of a double click. Taps are always single.
    const clickCount = event instanceof MouseEvent ? Math.max(1, event.detail) : 1;
    if(event.target instanceof GanttStepElement) {
      this.fireStepClick(event.target, date, clickCount, event);
    } else {
      const index = this.findStepIndexAt(GanttUtil.getPageY(event, this._container) - this.getContainerPageTop());
      this.fireBackgroundClick(index, date, clickCount, event);
    }
    this.hideMoveElement();
  }

  protected fireStepClick(step: GanttStepElement, date: string, clickCount: number, event: Event) {
    const row: GanttStepElement = step.substep ? step.owner : step;
    this.dispatchEvent(new CustomEvent("ganttStepClick", {
      detail: {
        uid: step.uid,
        start: formatDateTime(step.start, this.getTimeZone()),
        end: formatDateTime(step.end, this.getTimeZone()),
        index: this.getRowSteps().indexOf(row),
        rowUid: row.uid,
        date,
        clickCount,
        step,
        event
      }
    }));
  }

  protected fireBackgroundClick(index: number | null, date: string, clickCount: number, event: Event) {
    this.dispatchEvent(new CustomEvent("ganttBackgroundClick", {
      detail: {
        index,
        rowUid: this.getRowStepAt(index)?.uid ?? null,
        date,
        clickCount,
        event
      }
    }));
  }

  private handleMoveOrResize(event: Event): boolean {
    this.movePoint = GanttUtil.getPointForEvent(event, this._container);

    if (!this._eventTargetStep) { return false; }

    // calculate delta x and y by original position and the current one.
    const deltax: number = GanttUtil.getPageX(event, this._container) - this.capturePoint[0];
    const deltay: number = GanttUtil.getPageY(event, this._container) - this.capturePoint[1];

    if (this._eventTargetStep.resizing) {
      this.updateHierarchyLinesWhileDragging();
      if (this.resizingFromLeft) {
        this.updateStepResizingLeft(this._eventTargetStep, deltax);
      } else {
        this.updateStepResizingRight(this._eventTargetStep, deltax);
      }
      this.updateMoveElementFor(this._eventTargetStep);
      return true;

    } else if (this._eventTargetStep.moving) {
      this.updateHierarchyLinesWhileDragging();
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

  protected resetStepPosition(step: GanttStepElement) {
    if (!step) { 
      return; 
    }
    // step.style.backgroundColor = this.capturePointBgColor;
    step.style.setProperty("left", this.capturePointLeftPercentage);
    step.style.setProperty("width", this.capturePointWidthPercentage);
    this.resetBarYPosition(step);
  }

  private resetBarYPosition(step: GanttStepElement) {
    if (!step.substep && (this.movingBranch.length > 0 || this.liveRowOrder)) {
      // other rows were moved too: lay out all rows again
      this.updateStepsYPosition(this.getRowSteps());
    } else if(!step.substep) {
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
    this.clearMovingBranch();
    this._eventTargetStep = step;
    this.capturePoint = GanttUtil.getPointForEvent(event, this._container);
    this.movePoint = null;
    this.snappedStart = null;
    this.snappedEnd = null;
    if (!step) {
      return;
    }
    this.captureStepPosition(step);

    this.movePoint = [this.capturePoint[0], this.capturePoint[1]];
    if (this.detectResizing(step)) {
      step.resizing = true;
      this.resizingFromLeft = this.isResizingLeft(step);
    } else {
      step.moving = (this.movableSteps || this.movableStepsBetweenRows) && step.movable;
      if (step.moving && this.movableStepsBetweenRows && !step.substep) {
        this.captureMovingBranch(step);
      }
    }
  }

  /* Remembers the position of the step to be moved or resized. */
  protected captureStepPosition(step: GanttStepElement) {
    this.capturePointLeftPercentage = step.style.left;
    this.capturePointWidthPercentage = step.style.width;
    this.capturePointTopPx = this.getOffsetTop(step);
    this.capturePointTopRelativeToContentPx = this.getOffsetTopContentElement(step);
    this.capturePointLeftPx = step.offsetLeft;
    this.capturePointWidthPx = step.clientWidth;
  }

  /* Descendant rows of the step are dragged up and down with it, not in time. */
  protected captureMovingBranch(step: GanttStepElement) {
    this.movingBranch = this.getDescendantRows(step);
    this.liveNewParentUid = step.parentUid || null;
    const stepTop: number = parseInt(step.style.top, 10) || 0;
    this.movingBranchOffsets = this.movingBranch.map(row => (parseInt(row.style.top, 10) || 0) - stepTop);
    this.movingBranch.forEach(row => row.classList.add('branch-moving'));
  }

  protected clearMovingBranch() {
    this.movingBranch.forEach(row => row.classList.remove('branch-moving'));
    this.movingBranch = [];
    this.movingBranchOffsets = [];
    this.liveRowOrder = null;
    this.liveNewParentUid = null;
    this.hideNewParentIndicator();
    if (this.movingBranchElement) {
      this.movingBranchElement.style.display = 'none';
    }
  }

  /* Outlines the rows of the dragged step and its descendants, when it has any. */
  protected showMovingBranchOutline(step: GanttStepElement) {
    if (this.movingBranch.length === 0) {
      return;
    }
    const lastMoved: GanttStepElement = this.movingBranch[this.movingBranch.length - 1];
    const top: number = parseInt(step.style.top, 10) || 0;
    const bottom: number = (parseInt(lastMoved.style.top, 10) || 0) + getElementHeightWithMargin(lastMoved);
    this.movingBranchElement.style.removeProperty('display');
    this.movingBranchElement.style.top = top + 'px';
    this.movingBranchElement.style.height = (bottom - top) + 'px';
  }

  /*
   * Rows right below the step that are its descendants by parentUid, in row
   * order. Empty when the step has no child rows.
   */
  protected getDescendantRows(step: GanttStepElement): Array<GanttStepElement> {
    const rows: Array<GanttStepElement> = this.getRowSteps();
    const index: number = rows.indexOf(step);
    const branch: Array<GanttStepElement> = [];
    if (index < 0 || !step.uid) {
      return branch;
    }
    const branchUids: Set<string> = new Set([step.uid]);
    for (let i = index + 1; i < rows.length; i++) {
      const row: GanttStepElement = rows[i];
      if (!row.parentUid || !branchUids.has(row.parentUid)) {
        break;
      }
      branch.push(row);
      if (row.uid) {
        branchUids.add(row.uid);
      }
    }
    return branch;
  }

  protected updateHierarchyLinesWhileDragging() {
    this.draggedSinceCapture = true;
    this._requestHierarchyLinesUpdate();
  }

  /* A step dragged to other rows, with its branch. */
  protected getDraggedHierarchyRows(): Array<GanttStepElement> {
    const step: GanttStepElement = this._eventTargetStep;
    if (!this.draggedSinceCapture || !step || step.substep || !step.moving || !this.movableStepsBetweenRows) {
      return super.getDraggedHierarchyRows();
    }
    return [step, ...this.movingBranch];
  }

  /* The parent decided while dragging with liveRowReordering, otherwise the current one. */
  protected getDraggedHierarchyParentUid(): string {
    const step: GanttStepElement = this.getDraggedHierarchyRows()[0];
    if (!step) {
      return super.getDraggedHierarchyParentUid();
    }
    return this.liveRowReordering ? this.liveNewParentUid : (step.parentUid || null);
  }

  protected clearEventCapturePoint() {
    if (this.draggedSinceCapture) {
      this.draggedSinceCapture = false;
      this._requestHierarchyLinesUpdate();
    }
    this.clearMovingBranch();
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
      const end: Date = deltax === 0 ? step.end : this.getSnappedEndForStart(start, step.start, step.end);
      this.setSnappedStepRange(step, start, end, true);
      return;
    }
    step.style.left = this.capturePointLeftPx + deltax + "px";
  }

  /* End for the range from oldStart to oldEnd moved to the given start: the duration is kept, or an end on a snapping point. */
  protected getSnappedEndForStart(start: Date, oldStart: Date, oldEnd: Date): Date {
    const end: Date = new Date(start.getTime() + (oldEnd.getTime() - oldStart.getTime()));
    if (this.snapDate(oldEnd, 'end').getTime() === oldEnd.getTime()) {
      // End on a snapping point stays on one, e.g. a month long step is moved to the start of the next month.
      const snappedEnd: Date = this.snapDate(end, 'end');
      return snappedEnd.getTime() > start.getTime() ? snappedEnd : end;
    }
    return end;
  }

  /*
   * Snapped date for a step edge: the default snapping or snapFunction. The
   * date is returned as is when snapping fails.
   */
  protected snapDate(date: Date, edge: 'start' | 'end'): Date {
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
  protected setSnappedStepRange(step: GanttStepElement, start: Date, end: Date, allowEmpty: boolean = false) {
    if (end.getTime() < start.getTime() || (!allowEmpty && end.getTime() === start.getTime())) {
      return;
    }
    const left: number = this.getStepLeftForDate(step, start);
    step.style.left = left + "px";
    step.style.width = (this.getStepLeftForDate(step, end) - left) + "px";
    this.snappedStart = start;
    this.snappedEnd = end;
  }

  protected updateMoveElementFor(step: GanttStepElement) {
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

  protected hideMoveElement() {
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
    if (!step.substep && this.movableStepsBetweenRows && this.liveRowReordering) {
      return this.findLiveRowOrderDropTarget(step);
    }
    if (!step.substep && this.movableStepsBetweenRows && this.movingBranch.length > 0) {
      return this.findBranchDropTarget(step, y - this.getContainerPageTop());
    }
    const deltay: number = this.movableStepsBetweenRows ? y - this.capturePoint[1] : 0;
    return this.findStepElement(step, this.capturePointTopRelativeToContentPx,
      (this.capturePointTopRelativeToContentPx + getElementHeightWithMargin(step)), y - this.getContainerPageTop(),
      deltay);
  }

  /*
   * With liveRowReordering, row to move the step with its branch to, by the
   * order shown while dragging: the row after the branch when moved up, the
   * row before it when moved down. Returns the step itself when the branch
   * stays in place.
   */
  protected findLiveRowOrderDropTarget(step: GanttStepElement): GanttStepElement {
    const order: Array<GanttStepElement> = this.liveRowOrder;
    if (!order) {
      return step;
    }
    const from: number = this.getRowSteps().indexOf(step);
    const at: number = order.indexOf(step);
    if (at < from) {
      return order[at + 1 + this.movingBranch.length];
    }
    return at > from ? order[at - 1] : step;
  }

  /*
   * Without liveRowReordering, row to move the step with its branch to, for
   * the pointer at the given y (relative to the content). The step is shown
   * at the row under the pointer, in the layout without the move. Moving
   * down, the target is the row the last row of the branch is shown over, as
   * the branch is moved after it. Returns the step itself when the branch
   * stays in place.
   */
  private findBranchDropTarget(step: GanttStepElement, y: number): GanttStepElement {
    const rows: Array<GanttStepElement> = this.getRowSteps();
    const from: number = rows.indexOf(step);
    const to: number = from + this.movingBranch.length;
    let index: number = rows.length - 1;
    let rowBottom: number = 0;
    for (let i = 0; i < rows.length; i++) {
      rowBottom += getElementHeightWithMargin(rows[i]);
      if (y < rowBottom) {
        index = i;
        break;
      }
    }
    if (index > from) {
      index = Math.min(index + this.movingBranch.length, rows.length - 1);
    }
    return (index < from || index > to) ? rows[index] : step;
  }

  protected internalMoveOrResizeCompleted(step: GanttStepElement, newPosition: GanttStepElement, move: boolean, event: Event) {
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
      // the parent decided while dragging with liveRowReordering, undefined otherwise
      const newParentUid: string | null | undefined = this.liveRowReordering && this.movableStepsBetweenRows && !step.substep
        ? (step.uid !== newStepUid ? this.liveNewParentUid : (step.parentUid || null))
        : undefined;
      if (this.movableStepsBetweenRows) {
        if(step.substep) {
          this.resetBarYPosition(step);
        } else if (step.uid !== newStepUid) {
          movingBetweenRows = true;
          if(!this.posponedMoveDOMChanges) {
            this.moveStepPosition(step, newStepUid);
            if (newParentUid !== undefined) {
              step.parentUid = newParentUid;
            }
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
          ...(newParentUid !== undefined ? { newParentUid } : {}),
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
      const moved: Array<GanttStepElement> = [step, ...this.movingBranch];
      const next: GanttStepElement = steps[steps.indexOf(moved[moved.length - 1]) + 1] ?? null;
      moved.forEach(row => {
        this.removeChild(row);
        this.insertBefore(row, next);
      });
      // Position the rows in the new order right away. Otherwise they keep the
      // old positions until slotchange, and a step moved up is painted under
      // the step it was moved over (DOM order), which then jumps a row down.
      this.updateStepsYPosition(steps);
    }
  }

  /*
   * Rows in the order after the step, with its branch, is moved to the row of
   * the step with the given uid: before it when moving up, after it when
   * moving down. Returns null if there's no such step outside the branch.
   */
  private getRowStepsAfterMove(step: GanttStepElement, newStepUid: string): Array<GanttStepElement> {
    const steps = this.getRowSteps();
    const target = steps.find(s => s.uid === newStepUid);
    const moved: Array<GanttStepElement> = [step, ...this.movingBranch];
    if (!target || moved.includes(target)) {
      return null;
    }
    const down: boolean = steps.indexOf(target) > steps.indexOf(step);
    const rows = steps.filter(s => !moved.includes(s));
    rows.splice(rows.indexOf(target) + (down ? 1 : 0), 0, ...moved);
    return rows;
  }

  private updateStepYPosition(step: GanttStepElement, deltay: number) {
    if (step.substep) {
      this.updateSubStepYPosition(step, deltay);
      return;
    }
    if (this.liveRowReordering) {
      this.updateLiveRowOrder(step, deltay);
    } else {
      this.updateBranchYPosition(step, deltay);
    }
    this.showMovingBranchOutline(step);
  }

  /* Without liveRowReordering, moves the step with its branch a row up or down when dragged past its edge. */
  private updateBranchYPosition(step: GanttStepElement, deltay: number) {
    const stepHeight: number = getElementHeightWithMargin(step);
    const stepTop: number = parseInt(step.style.top, 10) || 0;
    const maxStepEdgeDeltaUp: number = stepTop - this._getRelativeCapturePointY();
    const maxStepEdgeDeltaDown: number = stepHeight + maxStepEdgeDeltaUp;
    // the branch moves with the step and has to fit in the content too
    const branchHeight: number = this.movingBranch.reduce((height, row) => height + getElementHeightWithMargin(row), stepHeight);

    let newTop: number = stepTop;
    if (deltay <= maxStepEdgeDeltaUp) {
      // move up
      if ((stepTop - stepHeight) >= 0) {
        newTop = stepTop - stepHeight;
      }
    } else if (deltay >= maxStepEdgeDeltaDown) {
      // move down
      newTop = Math.max(stepTop, Math.min(this.getContent().clientHeight - branchHeight, stepTop + stepHeight));
    }
    if (newTop !== stepTop) {
      step.style.top = newTop + "px";
      this.movingBranch.forEach((row, i) => row.style.top = newTop + this.movingBranchOffsets[i] + "px");
    }
  }

  /*
   * With liveRowReordering, shows the rows in the order they get when the
   * dragged step, with its branch, is dropped: the step is placed where its
   * top is nearest to the dragged position and the other rows make room for
   * it. Below the last row it becomes the last.
   */
  private updateLiveRowOrder(step: GanttStepElement, deltay: number) {
    const moved: Array<GanttStepElement> = [step, ...this.movingBranch];
    const order: Array<GanttStepElement> = this.getRowSteps().filter(row => !moved.includes(row));
    const draggedTop: number = this.capturePointTopPx + deltay;
    let index: number = 0;
    let top: number = 0;
    let nearest: number = Infinity;
    for (let i = 0; i <= order.length; i++) {
      if (Math.abs(top - draggedTop) < nearest) {
        nearest = Math.abs(top - draggedTop);
        index = i;
      }
      if (i < order.length) {
        top += getElementHeightWithMargin(order[i]);
      }
    }
    order.splice(index, 0, ...moved);
    this.showLiveRowOrder(step, order);
  }

  /* With liveRowReordering, shows the rows in the order they get when the dragged step is dropped. */
  protected showLiveRowOrder(step: GanttStepElement, order: Array<GanttStepElement>) {
    this.liveRowOrder = order;
    this.updateStepsYPosition(order);
    this.liveNewParentUid = this.findNewParentUid(step, order);
    this.showNewParentIndicator(step, order);
  }

  /*
   * Uid of the parent the step gets when dropped in the given row order, null
   * for a top-level step. Decided by the rows right above (previous) and below
   * (next) the moved branch:
   * - first or last row: top-level step
   * - previous row is the old parent, or the parent of the next row: child of the previous row
   * - otherwise: sibling of the previous row
   * A step left in its row keeps its parent.
   */
  private findNewParentUid(step: GanttStepElement, order: Array<GanttStepElement>): string {
    const oldParentUid: string = step.parentUid || null;
    const at: number = order.indexOf(step);
    if (at === this.getRowSteps().indexOf(step)) {
      return oldParentUid;
    }
    const previous: GanttStepElement = order[at - 1];
    const next: GanttStepElement = order[at + 1 + this.movingBranch.length];
    if (!previous || !next) {
      return null;
    }
    if ((oldParentUid && previous.uid === oldParentUid) || (next.parentUid && next.parentUid === previous.uid)) {
      return previous.uid;
    }
    return previous.parentUid || null;
  }

  /*
   * When the dragged step would get a new parent, highlights the parent's row
   * and the rows from it to the end of the dragged branch, and labels the step
   * (newParent): "child", or "root" for a top-level step.
   */
  private showNewParentIndicator(step: GanttStepElement, order: Array<GanttStepElement>) {
    if (this.liveNewParentUid === (step.parentUid || null)) {
      this.hideNewParentRows();
      return;
    }
    step.newParent = this.liveNewParentUid ? 'child' : 'root';
    const parent: GanttStepElement = this.liveNewParentUid ? order.find(row => row.uid === this.liveNewParentUid) : null;
    if (!parent) {
      this.newParentRowElement.style.display = 'none';
      this.newParentRangeElement.style.display = 'none';
      return;
    }
    const lastMoved: GanttStepElement = this.movingBranch[this.movingBranch.length - 1] ?? step;
    const parentTop: number = parseInt(parent.style.top, 10) || 0;
    const parentBottom: number = parentTop + getElementHeightWithMargin(parent);
    const rangeBottom: number = (parseInt(lastMoved.style.top, 10) || 0) + getElementHeightWithMargin(lastMoved);
    this.newParentRowElement.style.removeProperty('display');
    this.newParentRowElement.style.top = parentTop + 'px';
    this.newParentRowElement.style.height = (parentBottom - parentTop) + 'px';
    this.newParentRangeElement.style.removeProperty('display');
    this.newParentRangeElement.style.top = parentBottom + 'px';
    this.newParentRangeElement.style.height = Math.max(0, rangeBottom - parentBottom) + 'px';
  }

  private hideNewParentIndicator() {
    this.hideNewParentRows();
  }

  private hideNewParentRows() {
    this.getSteps().forEach(row => {
      if (row.newParent) {
        row.newParent = undefined;
      }
    });
    if (this.newParentRowElement) {
      this.newParentRowElement.style.display = 'none';
      this.newParentRangeElement.style.display = 'none';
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
    this.showSubStepOverRow(step, this.findRowStepAt(this._getRelativeCapturePointY() + deltay));
  }

  protected showSubStepOverRow(step: GanttStepElement, row: GanttStepElement) {
    const owner: GanttStepElement = step.owner;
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