import { PropertyValues } from 'lit';
import { property, query } from 'lit/decorators.js';
import { GanttEventsBase } from './gantt-events-base.js';
import { GanttStepElement } from './gantt-step-element.js';
import { formatDateTime } from './util/ganttUtil.js';
import { presentUnlessFalse } from './util/converters.js';
import { GanttKeyBindings, KeyAction, KeyLevel, ParsedKeyBindings, matchesKey, parseKeyBindings } from './util/keyBindings.js';
import { findNextSnapPoint } from './util/snap.js';

type Direction = 1 | -1;
type StepEdge = 'start' | 'end';

/* Step moved and resized with the arrow keys. The dates shown are in snappedStart and snappedEnd. */
type KeyboardMove = {
  step: GanttStepElement,
  /* Range the step is moved from: its dates, or the dates after it was last resized. */
  baseStart: Date,
  baseEnd: Date,
  resized: boolean,
  /* Row index of the step (the owner's for a sub-step), and the one it's moved to. */
  fromRow: number,
  toRow: number,
};

/*
 * Keyboard navigation. The gantt is one tab stop, the content. Enter goes
 * deeper: content, row, step, and move mode for the step. Backspace goes back.
 */
export class GanttKeyboardBase extends GanttEventsBase {

  /**
   * The content, rows and steps can be focused and steps moved with the
   * keyboard. Off by default.
   */
  @property({ reflect: true, converter: presentUnlessFalse }) keyboardNavigation: boolean = false;

  /**
   * Keys of the keyboard navigation, by what is focused (`content`, `row`,
   * `step`, or `move` for a step in move mode) and action, e.g.
   * `{ step: { enter: 'Ctrl+Shift+Enter', click: ['Space', 'F2'], leave: null } }`.
   * `null` disables an action, the ones left out keep their default keys.
   * Set a new object to change the keys.
   */
  @property({ attribute: false }) keyBindings: GanttKeyBindings;

  /* Actions repeated while the key is held down. */
  private static readonly REPEATED_ACTIONS: ReadonlySet<KeyAction> = new Set<KeyAction>([
    'row.up', 'row.down', 'row.left', 'row.right',
    'step.up', 'step.down', 'step.left', 'step.right',
    'move.up', 'move.down', 'move.left', 'move.right',
    'move.startLeft', 'move.startRight', 'move.endLeft', 'move.endRight',
  ]);

  /* Pixels an arrow key scrolls horizontally when a row is focused. */
  private static readonly KEYBOARD_SCROLL_STEP = 40;

  /* Pixels an arrow key moves a step or its edge without snapToResolution. */
  private static readonly KEYBOARD_MOVE_STEP = 5;

  @query('#focused-row') private focusedRowElement: HTMLDivElement;

  private focusedRowStep: GanttStepElement = null;
  private focusedRowIndex: number = 0;
  private keyboardMove: KeyboardMove = null;
  private parsedKeyBindings: ParsedKeyBindings = null;
  /* The keyBindings that were parsed. */
  private parsedKeyBindingsSource: GanttKeyBindings = null;
  /* Step moved to another row: focused again if the handler of the move event detaches it. */
  private refocusStep: GanttStepElement = null;
  /* Steps given a tabindex by the gantt, not by the application. */
  private readonly stepsWithTabIndex: Set<GanttStepElement> = new Set();

  protected firstUpdated(changedProperties: PropertyValues) {
    super.firstUpdated(changedProperties);
    this.addEventListener('keydown', this._handleKeyDown);
    this.addEventListener('focusin', this._handleFocusIn);
    this.addEventListener('focusout', this._handleFocusOut);
    // Runs before the browser moves the focus: a pressed step is focused instead of the content.
    this.addEventListener('mousedown', event => {
      if (this.keyboardNavigation && event.target instanceof GanttStepElement) {
        this.makeFocusable(event.target);
      }
    });
    // The host doesn't get focus events when the focus moves inside its shadow root.
    this.focusedRowElement.addEventListener('focus', () => this.updateTabStop());
    this.focusedRowElement.addEventListener('blur', () => this.updateTabStop());
    this._container.addEventListener('scroll', () => {
      if (this.keyboardMove) {
        this.updateMoveElementFor(this.keyboardMove.step);
      }
    });
  }

  protected updated(changedProperties: PropertyValues) {
    super.updated(changedProperties);
    if (changedProperties.has('keyboardNavigation')) {
      if (!this.keyboardNavigation) {
        this.cancelKeyboardMove();
        this.focusedRowElement.blur();
        this.refocusStep = null;
        this.stepsWithTabIndex.forEach(step => step.removeAttribute('tabindex'));
        this.stepsWithTabIndex.clear();
        this.querySelectorAll('.keyboard-focusable').forEach(step => step.classList.remove('keyboard-focusable'));
      }
      this.updateTabStop();
    }
  }

  disconnectedCallback() {
    this.cancelKeyboardMove();
    super.disconnectedCallback();
  }

  protected handleSlotchange(e: Event) {
    // the rows the step is moved between have changed
    this.cancelKeyboardMove();
    super.handleSlotchange(e);
    this._syncKeyboardFocus();
  }

  protected updateStepsYPosition(steps: Array<GanttStepElement>) {
    super.updateStepsYPosition(steps);
    if (this.isRowFocused()) {
      const index: number = this.getRowSteps().indexOf(this.focusedRowStep);
      this.placeFocusedRow(index >= 0 ? index : Math.min(this.focusedRowIndex, this.getRowSteps().length - 1));
    }
  }

  protected pointerPressed() {
    super.pointerPressed();
    this.cancelKeyboardMove();
  }

  /** Called when steps or sub-steps are added or removed: a focused step may have been moved in the DOM, or removed. */
  _syncKeyboardFocus() {
    // Not all browsers fire focusout when the focused element is removed.
    if (this.keyboardMove && !this.contains(this.keyboardMove.step)) {
      this.cancelKeyboardMove();
    }
    const step: GanttStepElement = this.refocusStep;
    if (step && this.contains(step)) {
      this.refocusStep = null;
      const active: Element = this.getActiveElement();
      if (!active || active === this.ownerDocument.body) {
        this.focusStep(step);
      }
    }
    this.updateTabStop();
  }

  private getActiveElement(): Element {
    return (this.getRootNode() as Document | ShadowRoot).activeElement;
  }

  private isRowFocused(): boolean {
    return !!this.focusedRowElement && this.shadowRoot.activeElement === this.focusedRowElement;
  }

  /*
   * The content is the tab stop of the gantt, but not while something inside it
   * is focused: then Shift+Tab leaves the gantt like Tab does.
   */
  private updateTabStop() {
    if (!this._container) {
      return;
    }
    if (!this.keyboardNavigation) {
      this._container.removeAttribute('tabindex');
      return;
    }
    const active: Element = this.getActiveElement();
    const focusInside: boolean = this.isRowFocused() || (active !== this && this.contains(active));
    this._container.tabIndex = focusInside ? -1 : 0;
  }

  private _handleFocusIn(event: FocusEvent) {
    if (this.refocusStep && event.target !== this.refocusStep) {
      this.refocusStep = null;
    }
    this.updateTabStop();
  }

  private _handleFocusOut() {
    this.updateTabStop();
    // The step stays focused when the browser window loses the focus.
    if (this.keyboardMove && this.getActiveElement() !== this.keyboardMove.step) {
      this.cancelKeyboardMove();
    }
    const step: GanttStepElement = this.refocusStep;
    if (step) {
      // Not detached: the user moved the focus elsewhere.
      setTimeout(() => {
        if (this.refocusStep === step && this.contains(step) && this.getActiveElement() !== step) {
          this.refocusStep = null;
        }
      });
    }
  }

  private getParsedKeyBindings(): ParsedKeyBindings {
    if (!this.parsedKeyBindings || this.parsedKeyBindingsSource !== this.keyBindings) {
      this.parsedKeyBindingsSource = this.keyBindings;
      this.parsedKeyBindings = parseKeyBindings(this.keyBindings);
    }
    return this.parsedKeyBindings;
  }

  private _handleKeyDown(event: KeyboardEvent) {
    if (!this.keyboardNavigation || event.defaultPrevented || event.isComposing) {
      return;
    }
    // Keys pressed in other content, e.g. a button inside a step, are left to it.
    const target: EventTarget = event.composedPath()[0];
    const step: GanttStepElement = target instanceof GanttStepElement ? target : null;
    if (!step && target !== this._container && target !== this.focusedRowElement) {
      return;
    }
    const level: KeyLevel = this.keyboardMove ? 'move' : step ? 'step' : target === this.focusedRowElement ? 'row' : 'content';
    const action: KeyAction = this.getParsedKeyBindings()[level].find(({ combination }) => matchesKey(event, combination))?.action;
    if (!action) {
      if (level === 'move' && !event.ctrlKey && !event.altKey && !event.metaKey && /^( |Arrow.*)$/.test(event.key)) {
        event.preventDefault(); // no scrolling while moving
      }
      return;
    }
    // A key held down must not go through all the levels.
    if (!event.repeat || GanttKeyboardBase.REPEATED_ACTIONS.has(action)) {
      this.runKeyAction(action, step, event);
    }
    if (event.key === 'Escape') {
      if (level === 'content') {
        return; // e.g. a dialog around the gantt may close
      }
      event.stopPropagation(); // the dialog stays open
    }
    event.preventDefault();
  }

  private runKeyAction(action: KeyAction, step: GanttStepElement, event: KeyboardEvent) {
    switch (action) {
      case 'content.enter':
        return this.focusRow(this.findFirstVisibleRow());
      case 'content.click':
        return this.fireBackgroundClick(null, this.getFirstVisibleDate(), 1, event);
      case 'content.leave':
        return this._container.blur();

      case 'row.up':
        return this.focusRow(this.focusedRowIndex - 1);
      case 'row.down':
        return this.focusRow(this.focusedRowIndex + 1);
      case 'row.left':
        this._container.scrollLeft -= GanttKeyboardBase.KEYBOARD_SCROLL_STEP;
        return;
      case 'row.right':
        this._container.scrollLeft += GanttKeyboardBase.KEYBOARD_SCROLL_STEP;
        return;
      case 'row.enter':
        return this.focusStep(this.getFocusableSteps(this.focusedRowStep)[0]);
      case 'row.click':
        return this.fireBackgroundClick(this.focusedRowIndex, this.getFirstVisibleDate(), 1, event);
      case 'row.back':
        return this.focusContent();

      case 'step.up':
        return this.focusStepOfNextRow(step, -1);
      case 'step.down':
        return this.focusStepOfNextRow(step, 1);
      case 'step.left':
        return this.focusNextStepInRow(step, -1);
      case 'step.right':
        return this.focusNextStepInRow(step, 1);
      case 'step.enter':
        return this.startKeyboardMove(step);
      case 'step.click':
        return this.fireStepClick(step, formatDateTime(step.start, this.getTimeZone()), 1, event);
      case 'step.back':
        return this.focusRow(this.getRowSteps().indexOf(this.getRowOf(step)));
      case 'step.leave':
        return this.focusContent();

      case 'move.up':
        return this.moveToRowByKey(-1);
      case 'move.down':
        return this.moveToRowByKey(1);
      case 'move.left':
        return this.moveInTimeByKey(-1);
      case 'move.right':
        return this.moveInTimeByKey(1);
      case 'move.startLeft':
        return this.resizeByKey('start', -1);
      case 'move.startRight':
        return this.resizeByKey('start', 1);
      case 'move.endLeft':
        return this.resizeByKey('end', -1);
      case 'move.endRight':
        return this.resizeByKey('end', 1);
      case 'move.accept':
        return this.acceptKeyboardMove(event);
      case 'move.cancel':
        return this.cancelKeyboardMove();
    }
  }

  private focusNextStepInRow(step: GanttStepElement, direction: Direction) {
    const steps: Array<GanttStepElement> = this.getFocusableSteps(this.getRowOf(step));
    this.focusStep(steps[steps.indexOf(step) + direction]);
  }

  private focusStepOfNextRow(step: GanttStepElement, direction: Direction) {
    const rows: Array<GanttStepElement> = this.getRowSteps();
    this.focusStep(this.getFocusableSteps(rows[rows.indexOf(this.getRowOf(step)) + direction])[0]);
  }

  private getRowOf(step: GanttStepElement): GanttStepElement {
    return step.substep ? step.owner : step;
  }

  /* The row's step and then its sub-steps by their start. */
  private getFocusableSteps(row: GanttStepElement): Array<GanttStepElement> {
    if (!row) {
      return [];
    }
    const substeps = [...row.getSubSteps()].sort((a, b) => (a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0));
    return [row, ...substeps].filter(step => getComputedStyle(step).visibility !== 'hidden');
  }

  /* First row that is completely visible, or partly when there's none. */
  private findFirstVisibleRow(): number {
    const top: number = this._container.scrollTop;
    const bottom: number = top + this._container.clientHeight;
    let partlyVisible: number = 0;
    for (let i = this.getRowSteps().length - 1; i >= 0; i--) {
      const row = this.getRowBounds(i);
      if (row && row.top < bottom && row.top + row.height > top) {
        partlyVisible = i;
      }
    }
    const next = this.getRowBounds(partlyVisible + 1);
    const cutFromTop: boolean = this.getRowBounds(partlyVisible)?.top < top;
    return cutFromTop && next && next.top + next.height <= bottom ? partlyVisible + 1 : partlyVisible;
  }

  private getFirstVisibleDate(): string {
    return formatDateTime(this._timeline.getDateForLeftPosition(this._container.scrollLeft), this.getTimeZone());
  }

  private focusContent() {
    this._container.focus({ preventScroll: true });
    this.updateTabStop();
  }

  private placeFocusedRow(index: number): boolean {
    const bounds = this.getRowBounds(index);
    const step: GanttStepElement = this.getRowStepAt(index);
    if (!bounds || !step) {
      return false;
    }
    this.focusedRowIndex = index;
    this.focusedRowStep = step;
    this.focusedRowElement.style.top = bounds.top + 'px';
    this.focusedRowElement.style.height = bounds.height + 'px';
    this.focusedRowElement.setAttribute('aria-label', step.caption ?? '');
    return true;
  }

  /* Does nothing when there's no such row. */
  private focusRow(index: number) {
    if (this.placeFocusedRow(index)) {
      this.focusedRowElement.focus({ preventScroll: true });
      this.scrollToElement(this.focusedRowElement, null);
    }
  }

  private focusStep(step: GanttStepElement) {
    if (!step) {
      return;
    }
    this.makeFocusable(step);
    step.focus({ preventScroll: true });
    this.scrollToElement(step, 'start');
  }

  private makeFocusable(step: GanttStepElement) {
    if (!step.hasAttribute('tabindex')) {
      step.tabIndex = -1;
      this.stepsWithTabIndex.add(step);
    }
    step.classList.add('keyboard-focusable');
  }

  /**
   * Scrolls the element into view: the content, and also the page around the
   * gantt. When the element is wider than the view, the given edge is shown.
   * Doesn't scroll horizontally when the edge is null.
   */
  private scrollToElement(element: HTMLElement, edge: StepEdge | null) {
    const container: HTMLDivElement = this._container;
    const view: DOMRect = container.getBoundingClientRect();
    const rect: DOMRect = element.getBoundingClientRect();
    const top: number = rect.top - view.top - container.clientTop;
    if (top < 0 || rect.height > container.clientHeight) {
      container.scrollTop += top;
    } else if (top + rect.height > container.clientHeight) {
      container.scrollTop += top + rect.height - container.clientHeight;
    }
    if (edge) {
      const viewWidth: number = container.clientWidth;
      const left: number = rect.left - view.left - container.clientLeft;
      const right: number = left + rect.width;
      const wide: boolean = rect.width > viewWidth;
      if (wide ? edge === 'start' && (left < 0 || left > viewWidth) : left < 0) {
        container.scrollLeft += left;
      } else if (wide ? edge === 'end' && (right < 0 || right > viewWidth) : right > viewWidth) {
        container.scrollLeft += right - viewWidth;
      }
    }
    // Scrolls the page. The gantt's own scroll position is already right.
    const { scrollLeft, scrollTop } = container;
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this._content.scrollLeft = 0;
    this._content.scrollTop = 0;
    container.scrollLeft = scrollLeft;
    container.scrollTop = scrollTop;
  }

  private canMoveInTime(step: GanttStepElement): boolean {
    return this.movableSteps && step.movable;
  }

  private canMoveBetweenRows(step: GanttStepElement): boolean {
    return this.movableStepsBetweenRows && step.movable;
  }

  private canResize(step: GanttStepElement): boolean {
    return this.resizableSteps && step.resizable && !step.hasSubSteps();
  }

  private startKeyboardMove(step: GanttStepElement) {
    const movable: boolean = this.canMoveInTime(step) || this.canMoveBetweenRows(step);
    if ((!movable && !this.canResize(step)) || !step.start || !step.end
      // being dragged with the mouse or touch
      || this._eventTargetStep
      // waiting for the handler of a postponed move, see posponedMoveDOMChanges
      || step.style.pointerEvents === 'none') {
      return;
    }
    this.clearMovingBranch();
    this._eventTargetStep = step;
    this.captureStepPosition(step);
    this.snappedStart = step.start;
    this.snappedEnd = step.end;
    const row: number = this.getRowSteps().indexOf(this.getRowOf(step));
    this.keyboardMove = { step, baseStart: step.start, baseEnd: step.end, resized: false, fromRow: row, toRow: row };
    if (movable) {
      step.moving = true;
      if (this.canMoveBetweenRows(step) && !step.substep) {
        this.captureMovingBranch(step);
      }
    } else {
      step.resizing = true;
    }
    step.classList.add('keyboard-moving');
    this.updateMoveElementFor(step);
  }

  /* Keeps the step at its dates when the width of the content changes. */
  protected updateKeyboardMovePosition() {
    if (this.keyboardMove) {
      this.setSnappedStepRange(this.keyboardMove.step, this.snappedStart, this.snappedEnd, true);
      this.updateMoveElementFor(this.keyboardMove.step);
    }
  }

  /* Time the given pixels take on the timeline, in whole seconds as the dates in events. */
  private getDurationForWidth(width: number): number {
    const from: Date = this._timeline.getDateForLeftPosition(0);
    const to: Date = this._timeline.getDateForLeftPosition(width);
    return from && to ? Math.max(1, Math.round((to.getTime() - from.getTime()) / 1000)) * 1000 : 0;
  }

  /* The date of the edge moved to the next snapping point, or by a few pixels without snapToResolution. */
  private getNextDate(edge: StepEdge, direction: Direction): Date | null {
    const date: Date = edge === 'start' ? this.snappedStart : this.snappedEnd;
    return this.snapToResolution
      ? findNextSnapPoint(date, direction, d => this.snapDate(d, edge))
      : new Date(date.getTime() + direction * this.getDurationForWidth(GanttKeyboardBase.KEYBOARD_MOVE_STEP));
  }

  private isBeforeTimeline(date: Date): boolean {
    return date.getTime() < this._timeline.internalInclusiveStartDateTime.getTime();
  }

  private isAfterTimeline(date: Date): boolean {
    return date.getTime() > this._timeline.internalInclusiveEndDateTime.getTime() + 1;
  }

  private moveInTimeByKey(direction: Direction) {
    const { step, baseStart, baseEnd } = this.keyboardMove;
    const start: Date = this.canMoveInTime(step) ? this.getNextDate('start', direction) : null;
    if (!start) {
      return;
    }
    const end: Date = this.snapToResolution
      ? this.getSnappedEndForStart(start, baseStart, baseEnd)
      : new Date(start.getTime() + (baseEnd.getTime() - baseStart.getTime()));
    if (direction < 0 ? this.isBeforeTimeline(start) : this.isAfterTimeline(end)) {
      return;
    }
    this.setSnappedStepRange(step, start, end, true);
    this.stepMovedByKey(direction < 0 ? 'start' : 'end');
  }

  private resizeByKey(edge: StepEdge, direction: Direction) {
    const move: KeyboardMove = this.keyboardMove;
    const date: Date = this.canResize(move.step) ? this.getNextDate(edge, direction) : null;
    if (!date || (direction < 0 ? this.isBeforeTimeline(date) : this.isAfterTimeline(date))) {
      return;
    }
    const start: Date = edge === 'start' ? date : this.snappedStart;
    const end: Date = edge === 'end' ? date : this.snappedEnd;
    if (end.getTime() <= start.getTime()) {
      return;
    }
    const shrinks: boolean = (edge === 'start') === (direction > 0);
    if (!this.snapToResolution && shrinks
      && end.getTime() - start.getTime() < this.getDurationForWidth(GanttStepElement.RESIZE_WIDTH)) {
      return; // same minimum width as with the mouse
    }
    this.setSnappedStepRange(move.step, start, end);
    move.baseStart = start;
    move.baseEnd = end;
    move.resized = true;
    this.stepMovedByKey(edge);
  }

  private moveToRowByKey(direction: Direction) {
    const move: KeyboardMove = this.keyboardMove;
    const step: GanttStepElement = move.step;
    const toRow: number = move.toRow + direction;
    const rows: Array<GanttStepElement> = this.getRowSteps();
    if (!this.canMoveBetweenRows(step) || toRow < 0 || toRow >= rows.length - this.movingBranch.length) {
      return;
    }
    move.toRow = toRow;
    if (step.substep) {
      this.showSubStepOverRow(step, rows[toRow]);
    } else if (this.liveRowReordering) {
      const moved: Array<GanttStepElement> = [step, ...this.movingBranch];
      const order: Array<GanttStepElement> = rows.filter(row => !moved.includes(row));
      order.splice(toRow, 0, ...moved);
      this.showLiveRowOrder(step, order);
    } else {
      const top: number = this.getRowBounds(toRow).top;
      step.style.top = top + 'px';
      this.movingBranch.forEach((row, i) => row.style.top = top + this.movingBranchOffsets[i] + 'px');
    }
    if (!step.substep) {
      this.showMovingBranchOutline(step);
    }
    this.stepMovedByKey(null);
  }

  private stepMovedByKey(edge: StepEdge | null) {
    this.updateHierarchyLinesWhileDragging();
    this.scrollToElement(this.keyboardMove.step, edge);
    this.updateMoveElementFor(this.keyboardMove.step);
  }

  /* Row to drop the step on, as when it's dragged with the mouse: the step itself when it stays in its row. */
  private findKeyboardDropTarget({ step, fromRow, toRow }: KeyboardMove): GanttStepElement {
    const rows: Array<GanttStepElement> = this.getRowSteps();
    if (step.substep) {
      return rows[toRow];
    }
    if (this.liveRowReordering) {
      return this.findLiveRowOrderDropTarget(step);
    }
    // moved down, the branch is placed after the row its last row is shown over
    return rows[toRow > fromRow ? toRow + this.movingBranch.length : toRow];
  }

  private acceptKeyboardMove(event: KeyboardEvent) {
    const move: KeyboardMove = this.keyboardMove;
    const step: GanttStepElement = move.step;
    const datesChanged: boolean = this.snappedStart.getTime() !== step.start.getTime()
      || this.snappedEnd.getTime() !== step.end.getTime();
    const rowChanged: boolean = move.toRow !== move.fromRow;
    if (!datesChanged && !rowChanged) {
      this.cancelKeyboardMove();
      return;
    }
    if (!datesChanged) {
      // moved back to the original dates: not positioned in pixels any more
      step.style.left = this.capturePointLeftPercentage;
      step.style.width = this.capturePointWidthPercentage;
    }
    // Moving the step in the DOM blurs it, which would cancel the move.
    this.keyboardMove = null;
    step.classList.remove('keyboard-moving');
    this.refocusStep = rowChanged ? step : null;
    try {
      const target: GanttStepElement = this.findKeyboardDropTarget(move);
      if (datesChanged && move.resized) {
        this.internalMoveOrResizeCompleted(step, null, false, event);
      }
      if (rowChanged || !move.resized) {
        this.internalMoveOrResizeCompleted(step, target, true, event);
      }
    } finally {
      this.hideMoveElement();
      this.clearEventCapturePoint();
    }
    // The event's handler may have moved the focus, e.g. to a dialog.
    const active: Element = this.getActiveElement();
    if (this.contains(step) && (!active || active === this.ownerDocument.body)) {
      this.focusStep(step);
    }
  }

  private cancelKeyboardMove() {
    if (!this.keyboardMove) {
      return;
    }
    const step: GanttStepElement = this.keyboardMove.step;
    this.keyboardMove = null;
    step.classList.remove('keyboard-moving');
    if (this.contains(step)) {
      this.resetStepPosition(step);
    }
    this.hideMoveElement();
    this.clearEventCapturePoint();
  }
}
