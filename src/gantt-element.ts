import { html, css, nothing, PropertyValues } from 'lit';
import {property, customElement} from 'lit/decorators.js';
import { Resolution } from 'tltv-timeline-element/dist/src/model/Resolution.js';
import * as ElementUtil from 'tltv-timeline-element/dist/src/util/elementUtil.js';
import { GanttStepElement } from './gantt-step-element.js';
import { GanttKeyboardBase } from './gantt-keyboard-base.js';
import { BackgroundGridMixin } from './css-background-grid-mixin.js';
import {getElementHeightWithMargin, DEFAULT_ZONE, formatDateTime, logDebug} from "./util/ganttUtil.js";
import { presentUnlessFalse, trueUnlessFalse } from './util/converters.js';

export type { GanttTarget } from './gantt-events-base.js';
export type { GanttSnapContext, GanttSnapFunction } from './util/snap.js';
export { DEFAULT_KEY_BINDINGS } from './util/keyBindings.js';
export type {
  GanttContentKeyBindings, GanttKeyBinding, GanttKeyBindings, GanttMoveKeyBindings, GanttRowKeyBindings, GanttStepKeyBindings,
} from './util/keyBindings.js';


/**
 * Gantt chart. Lays out its `<gantt-step-element>` children in rows on a time
 * zone aware timeline (`<timeline-element>`), and lets the user move and
 * resize steps with the mouse or touch.
 *
 * Set `start`, `end` and `resolution`. Step dates are wall times in the
 * gantt's time zone (`zone`).
 *
 * @summary Gantt chart with movable and resizable steps on a time zone aware timeline.
 *
 * @slot - Steps (`<gantt-step-element>`), one row each.
 *
 * @fires gantt-element-ready - After the first render.
 * @fires gantt-element-layout-change - Timeline height or horizontal scroll bar height changed, and after the first layout. `detail`: `{ timelineHeight, horizontalScrollbarHeight }`.
 * @fires ganttStepClick - Step clicked or tapped. `detail`: `{ uid, start, end, index, rowUid, date, clickCount, step, event }`, `index` and `rowUid` are the row, `date` the clicked point and `clickCount` 2 for the second click of a double click.
 * @fires ganttBackgroundClick - Empty content area clicked or tapped. `detail`: `{ index, rowUid, date, clickCount, event }`, `index` and `rowUid` are the row, `null` below the rows, and `clickCount` 2 for the second click of a double click.
 * @fires ganttStepMove - Step moved. `detail`: `{ uid, newUid, start, end, step, event }`, `newUid` is the step whose row it was moved to.
 * @fires ganttStepResize - Step resized. `detail`: `{ uid, start, end, step, event }`.
 *
 * @cssprop [--gantt-element-width=100%] - Width of the gantt.
 * @cssprop [--gantt-element-height=auto] - Height of the gantt. With a fixed height the content scrolls vertically.
 * @cssprop [--grid-line-color=#eee] - Color of the background grid lines.
 * @cssprop [--gantt-current-time-color=#e53935] - Color of the current time line (`currentTimeVisible`).
 * @cssprop [--gantt-hierarchy-line-color=#8c8c8c] - Color of the lines from parent steps to their child rows (`hierarchyLinesVisible`), and of the dots where hidden lines enter steps. Dots of moved lines take their line's color.
 * @cssprop [--gantt-hierarchy-line-color-2=#d96f1e] - Color of a line moved next to another line in the same column, to tell them apart. Each move takes the next color, after the fifth the first one again.
 * @cssprop [--gantt-hierarchy-line-color-3=#2f86d6] - Third color of the lines.
 * @cssprop [--gantt-hierarchy-line-color-4=#4c9f38] - Fourth color of the lines.
 * @cssprop [--gantt-hierarchy-line-color-5=#9a6ad6] - Fifth color of the lines.
 * @cssprop [--gantt-hierarchy-line-width=1px] - Width of the hierarchy lines.
 * @cssprop [--gantt-focus-color=#1976d2] - Outline of the focused content, row or step (`keyboardNavigation`).
 * @cssprop [--gantt-focused-row-color=rgba(25, 118, 210, 0.08)] - Background of the focused row.
 */
@customElement('gantt-element')
export class GanttElement extends BackgroundGridMixin(GanttKeyboardBase) {

  /** Resolution of the timeline: `Hour`, `Day` (default), `Week`, `Month` or `Year`. */
  @property({ 
    reflect: true,
    converter: {
      fromAttribute: (value: string | null) => Resolution[value as keyof typeof Resolution],
      toAttribute: (value: Resolution) => Resolution[value],
    }
  }) 
  public resolution: Resolution = Resolution.Day;
  /** Inclusive start of the range, e.g. `2020-04-01` (or `2020-04-01T08` for `Hour`). */
  @property({ 
    reflect: true
  }) 
  public start: string;
  /** Inclusive end of the range, same format as the start. */
  @property({ 
    reflect: true
  }) 
  public end: string;
  /** IANA time zone of the timeline and the step dates. */
  @property({ reflect: true}) 
  public zone: string = DEFAULT_ZONE;
  /** Locale for the timeline. */
  @property({ reflect: true}) 
  public locale: string = "en-US";
  /** First day of the week, 1 (Sunday) to 7 (Saturday). */
  @property({ reflect: true, type: Number }) firstDayOfWeek: number = 1;
  /** Show hours in 12 hour format. */
  @property({ reflect: true, converter: presentUnlessFalse }) twelveHourClock: boolean = false;

  /** Show the month row of the timeline. Hide with `monthrowvisible="false"`. */
  @property({ converter: trueUnlessFalse }) monthRowVisible: boolean = true;
  /** Show the year row of the timeline. Hide with `yearrowvisible="false"`. */
  @property({ converter: trueUnlessFalse }) yearRowVisible: boolean = true;
  /** Custom month names for the timeline, January first. */
  @property({ attribute: false }) monthNames: string[];
  /** Custom weekday names for the timeline, Sunday first. */
  @property({ attribute: false }) weekdayNames: string[];
  /** Log diagnostic messages of the gantt and its steps to the browser console. */
  @property({ converter: presentUnlessFalse }) debug: boolean = false;
  /** Highlight the current day in the timeline and show the current time as a vertical line in the content. */
  @property({ converter: presentUnlessFalse }) currentTimeVisible: boolean = false;
  /**
   * Always show the horizontal scroll bar of the content, e.g. to keep the rows
   * aligned with a grid next to the gantt that shows one.
   */
  @property({ converter: presentUnlessFalse }) alwaysShowHorizontalScrollbar: boolean = false;

  private _currentTimeTimer: number = null;
  private _lastCurrentTimeHour: number = null;

  private _resizeObserver = new ResizeObserver(() => {
    this.updateSize();
  });

  /** Width of the browser's scroll bar in pixels (read only). 0 with overlay scroll bars. */
  scrollbarWidth = 18;

  /*
   * Space kept free for an overlay scroll bar (e.g. Firefox on Windows 11 and
   * macOS), which takes no space and can't be measured. About the width it
   * expands to on hover.
   */
  private static readonly OVERLAY_SCROLLBAR_GUTTER = 16;

  private _horizontalScrollbarHeight = 0;
  private _lastLayout: { timelineHeight: number, horizontalScrollbarHeight: number } = null;

  /**
   * Height in pixels at the bottom of the content area taken by the horizontal
   * scroll bar, or kept free for an overlay scroll bar; 0 without one (read only).
   * A side panel registered with `registerScrollElement()` needs this much
   * extra space below its rows to scroll as far as the gantt.
   */
  get horizontalScrollbarHeight(): number {
    return this._horizontalScrollbarHeight;
  }

  static get styles() {
    return css`
      :host {
        display: block;
        position: relative;

        --grid-line-color: #eee;
        --gantt-element-width: 100%;
        --gantt-element-height: auto;
        --gantt-current-time-color: #e53935;
        --gantt-new-parent-color: rgba(25, 118, 210, 0.22);
        --gantt-new-parent-range-color: rgba(25, 118, 210, 0.07);
        --gantt-moving-branch-color: #1976d2;
        --gantt-moving-branch-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
        /* at least 3:1 against both white and dark backgrounds, neighbors told apart also with color vision deficiencies */
        --gantt-hierarchy-line-color: #8c8c8c;
        --gantt-hierarchy-line-color-2: #d96f1e;
        --gantt-hierarchy-line-color-3: #2f86d6;
        --gantt-hierarchy-line-color-4: #4c9f38;
        --gantt-hierarchy-line-color-5: #9a6ad6;
        --gantt-hierarchy-line-width: 1px;
        --gantt-focus-color: #1976d2;
        --gantt-focused-row-color: rgba(25, 118, 210, 0.08);

        width: var(--gantt-element-width);
        height: var(--gantt-element-height);
        min-width: 0;
      }

      #gantt-container {
        position: relative;
        width: 100%;
        user-select: none;
        overflow: hidden;
      }

      #container {
        position: relative;
        box-sizing: border-box; /* padding for overlay scroll bars, see updateContentWidth() */
        width: 100%;
        height: 100%;
        user-select: none;
        overflow-x: hidden;
        overflow-y: auto;
        
        /* Background grid; its size and position are set by updateContainerStyle(). */
        background: linear-gradient(0deg, var(--grid-line-color) 1px, transparent 0px), linear-gradient(90deg, var(--grid-line-color) 1.1px, transparent 0px);
        
        background-attachment: local;
      }

      #content {
        position: relative;
        overflow: hidden;
      }

      /* The role is set with keyboardNavigation. */
      #container[role]:focus {
        outline: none;
      }
      #container[role]:focus-visible {
        outline: 2px solid var(--gantt-focus-color);
        outline-offset: -2px;
      }

      /* Row focused with the keyboard (keyboardNavigation), behind the steps. */
      #focused-row {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 0;
        box-sizing: border-box;
        z-index: 0;
        outline: none;
        pointer-events: none;
      }
      #container:not([role]) #focused-row {
        display: none;
      }
      #focused-row:focus {
        background: var(--gantt-focused-row-color);
        border: 2px solid var(--gantt-focus-color);
      }

      #current-time {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 0;
        border-left: 1px solid var(--gantt-current-time-color);
        pointer-events: none;
        z-index: 1;
      }

      /* New parent of a dragged step (liveRowReordering), behind the steps. */
      .new-parent {
        position: absolute;
        left: 0;
        right: 0;
        z-index: 0;
        pointer-events: none;
      }
      #new-parent-row {
        background: var(--gantt-new-parent-color);
      }
      #new-parent-range {
        background: var(--gantt-new-parent-range-color);
      }

      /*
       * Lines from parent steps to their child rows (hierarchyLinesVisible),
       * behind the steps, and dots where hidden lines enter the child steps,
       * over the steps (and under moving ones). Shifted right so that the
       * lines start inside the parent's bar and end under the child's.
       */
      #hierarchy-lines,
      #hierarchy-dots,
      #dragged-hierarchy-lines,
      #dragged-hierarchy-dots {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        overflow: visible;
        z-index: 0;
        pointer-events: none;
      }
      #hierarchy-dots {
        z-index: 1;
      }
      /* Lines of a dragged branch: over the other rows and the branch's outline, under the branch's steps. */
      #dragged-hierarchy-lines {
        z-index: 2;
      }
      #dragged-hierarchy-dots {
        z-index: 3;
      }
      #hierarchy-dots path,
      #dragged-hierarchy-dots path {
        fill: none;
        stroke: var(--gantt-hierarchy-line-color);
        stroke-width: 5px;
        stroke-linecap: round;
        vector-effect: non-scaling-stroke;
      }
      #hierarchy-lines path,
      #dragged-hierarchy-lines path {
        fill: none;
        stroke: var(--gantt-hierarchy-line-color);
        stroke-width: var(--gantt-hierarchy-line-width);
        vector-effect: non-scaling-stroke;
        shape-rendering: crispEdges;
      }
      /* Lines moved next to another line in the same column, and their dots: the next colors. */
      #hierarchy-lines path.color-2,
      #hierarchy-dots path.color-2,
      #dragged-hierarchy-lines path.color-2,
      #dragged-hierarchy-dots path.color-2 {
        stroke: var(--gantt-hierarchy-line-color-2);
      }
      #hierarchy-lines path.color-3,
      #hierarchy-dots path.color-3,
      #dragged-hierarchy-lines path.color-3,
      #dragged-hierarchy-dots path.color-3 {
        stroke: var(--gantt-hierarchy-line-color-3);
      }
      #hierarchy-lines path.color-4,
      #hierarchy-dots path.color-4,
      #dragged-hierarchy-lines path.color-4,
      #dragged-hierarchy-dots path.color-4 {
        stroke: var(--gantt-hierarchy-line-color-4);
      }
      #hierarchy-lines path.color-5,
      #hierarchy-dots path.color-5,
      #dragged-hierarchy-lines path.color-5,
      #dragged-hierarchy-dots path.color-5 {
        stroke: var(--gantt-hierarchy-line-color-5);
      }

      /* Outline of a dragged step with its child rows, over the other rows' steps, under the branch's. */
      #moving-branch {
        position: absolute;
        left: 0;
        right: 0;
        box-sizing: border-box;
        border: 2px solid var(--gantt-moving-branch-color);
        border-radius: 4px;
        box-shadow: var(--gantt-moving-branch-shadow);
        z-index: 2;
        pointer-events: none;
      }

      #mv-el {
        position: absolute;
				top: 0;
				box-sizing: border-box;
				z-index: 2;
				background: transparent;
				border-left: 1px dashed #999;
        border-right: 1px dashed #999;
        pointer-events: none;
			}
    `;
  }

  protected render() {
    return html`
    <div id="gantt-container">
      <timeline-element id="timeline" scrollContainerId="container"
          .directlyInsideScrollContainer="${false}"
          .resolution="${this.resolution}" 
          .startDateTime="${this.toTimelineDateTime(this.start, "00")}"
          .endDateTime="${this.toTimelineDateTime(this.end, "23")}"
          .timeZone="${this.zone}"
          .locale="${this.locale}"
          .firstDayOfWeek="${this.firstDayOfWeek}"
          .twelveHourClock="${this.twelveHourClock}"
          .monthRowVisible="${this.monthRowVisible}"
          .yearRowVisible="${this.yearRowVisible}"
          .monthNames="${this.monthNames}"
          .weekdayNames="${this.weekdayNames}"
          .currentDateVisible="${this.currentTimeVisible}">
      </timeline-element>
      <div id="container" role="${this.keyboardNavigation ? 'application' : nothing}" aria-label="${this.keyboardNavigation ? 'Gantt' : nothing}">
        <div id="content">
          <div id="focused-row" role="group" tabindex="-1"></div>
          <div id="new-parent-row" class="new-parent" style="display: none;"></div>
          <div id="new-parent-range" class="new-parent" style="display: none;"></div>
          <svg id="hierarchy-lines" preserveAspectRatio="none" style="display: none;"><path></path><path class="color-2"></path><path class="color-3"></path><path class="color-4"></path><path class="color-5"></path></svg>
          <div id="moving-branch" style="display: none;"></div>
          <svg id="dragged-hierarchy-lines" preserveAspectRatio="none" style="display: none;"><path></path><path class="color-2"></path><path class="color-3"></path><path class="color-4"></path><path class="color-5"></path></svg>
          <slot @slotchange=${this.handleSlotchange}></slot>
          <svg id="hierarchy-dots" preserveAspectRatio="none" style="display: none;"><path></path><path class="color-2"></path><path class="color-3"></path><path class="color-4"></path><path class="color-5"></path></svg>
          <svg id="dragged-hierarchy-dots" preserveAspectRatio="none" style="display: none;"><path></path><path class="color-2"></path><path class="color-3"></path><path class="color-4"></path><path class="color-5"></path></svg>
          <div id="current-time" style="display: none;"></div>
        </div>
      </div>
      <div id="mv-el" style="display: none;"></div>
    </div>
    `;
  }

  constructor() {
    super();
  }

  protected firstUpdated(changedProperties: PropertyValues) {
    this.scrollbarWidth = this.calculateScrollbarWidth();
    this.initGrid(this._container, this._content);
    super.firstUpdated(changedProperties);
    this._resizeObserver.observe(this);
    this.addEventListener('touchstart', this._handleGanttTouchStart, { passive: true });
    this.addEventListener('mousedown', this._handleGanttMouseDown);
    this.dispatchEvent(new Event('gantt-element-ready'));
  }

  protected updated(changedProperties: PropertyValues) {
    if (changedProperties.has('resolution') 
    || changedProperties.has('start') 
    || changedProperties.has('end')
    || changedProperties.has('zone')
    || changedProperties.has('yearRowVisible')
    || changedProperties.has('monthRowVisible')) {
      this.timelineUpdated();
    }
    if (changedProperties.has('zone')) {
      // re-interpret steps' start/end attributes in the new zone (also nested sub-steps)
      // Steps that aren't upgraded yet have no refreshZone(); they read the zone when connected.
      this.querySelectorAll('gantt-step-element').forEach((step) => step.refreshZone?.());
    }
    else if (changedProperties.has('resizableSteps'))  {
      this._steps.forEach(step => step.refresh());
    }
    if (changedProperties.has('currentTimeVisible')) {
      this.updateCurrentTimeTimer();
      this.updateCurrentTimeIndicator();
    }
    if (changedProperties.has('alwaysShowHorizontalScrollbar') && changedProperties.get('alwaysShowHorizontalScrollbar') !== undefined) {
      this.updateHorizontalScrollbar();
    }

    super.updated(changedProperties);
  }

  connectedCallback() {
    super.connectedCallback();
    this.updateCurrentTimeTimer();
    if (this.hasUpdated) {
      // Observing starts in firstUpdated(); resume when the gantt is attached again.
      this._resizeObserver.observe(this);
    }
  }

  disconnectedCallback() {
    this.stopCurrentTimeTimer();
    this._resizeObserver.disconnect();
    super.disconnectedCallback();
  }

  protected handleSlotchange(e: Event) {
    super.handleSlotchange(e);
    this.firePendingMoveEvents();
    
    // to make sure that all steps are rendered before we calculate the height - in case that steps have margins around them
    setTimeout(() => {
      this.updateContentHeight();
    });
  }

  /** Recalculates the layout, e.g. after the size of the gantt changed in a way it can't observe itself. */
  public updateSize() {
    this.getTimeline().then(timeline => {
      timeline.updateWidths();
      this.updateGanttContainerStyle();
      this.updateLayout();
      this.updateCurrentTimeIndicator();
    })
  }

  private async timelineUpdated () {
    await this._timeline.updateComplete;
    // The timeline sets overflow-x: auto on its scroll container on its first update.
    if (this.alwaysShowHorizontalScrollbar) {
      this.updateHorizontalScrollbar();
    }
    this.updateLayout();
    this._steps.forEach(step => step.refresh());
    this.updateCurrentTimeIndicator();
  }

  /*
   * Container height, content width and the background grid, in this order:
   * the content width depends on the vertical scroll bar, which depends on the
   * container height (the timeline is taller in some resolutions).
   */
  private updateLayout() {
    this.updateContainerHeight();
    this.updateContentWidth();
    this.updateContainerStyle();
    this.updateKeyboardMovePosition();
  }

  /*
   * Overflow-x is only changed when alwaysShowHorizontalScrollbar is or was on:
   * released versions of the Gantt Flow add-on set it directly.
   */
  private updateHorizontalScrollbar() {
    if (this._container) {
      this._container.style.overflowX = this.alwaysShowHorizontalScrollbar ? 'scroll' : 'auto';
    }
  }

  /**
   * Update position and visibility of the current time indicator line in the content.
   * Line is hidden when feature is disabled or current time is outside of the timeline range.
   */
  private updateCurrentTimeIndicator() {
    const indicator = <HTMLElement>this.shadowRoot?.getElementById('current-time');
    if (!indicator) {
      return;
    }
    const timeline = this._timeline;
    const now = new Date();
    if (!this.currentTimeVisible || !timeline
      || !timeline.internalInclusiveStartDateTime || !timeline.internalInclusiveEndDateTime
      || now.getTime() < timeline.internalInclusiveStartDateTime.getTime()
      || now.getTime() > timeline.internalInclusiveEndDateTime.getTime()) {
      indicator.style.display = 'none';
      return;
    }
    indicator.style.left = timeline.getLeftPositionPercentageStringForDate(now, this.getContentWidth());
    indicator.style.display = '';
  }

  private updateCurrentTimeTimer() {
    if (this.currentTimeVisible && this.isConnected) {
      if (this._currentTimeTimer == null) {
        this._lastCurrentTimeHour = this.getCurrentHourStamp();
        this._currentTimeTimer = window.setInterval(() => this.onCurrentTimeTick(), 60 * 1000);
      }
    } else {
      this.stopCurrentTimeTimer();
    }
  }

  private stopCurrentTimeTimer() {
    if (this._currentTimeTimer != null) {
      window.clearInterval(this._currentTimeTimer);
      this._currentTimeTimer = null;
    }
  }

  private onCurrentTimeTick() {
    this.updateCurrentTimeIndicator();
    const hourStamp = this.getCurrentHourStamp();
    if (hourStamp !== this._lastCurrentTimeHour) {
      // day or hour has changed, let timeline update its current date/hour highlight
      this._lastCurrentTimeHour = hourStamp;
      if (this._timeline) {
        this._timeline.refreshCurrentDate();
      }
    }
  }

  private getCurrentHourStamp(): number {
    // 15 minute slots so that hour/day changes are noticed also in time zones with 30/45 minute offsets
    return Math.floor(Date.now() / (15 * 60 * 1000));
  }
  

  /*
   * Content is always as wide as the timeline: steps are positioned relative to
   * the content width. Scroll bars must not cover the timeline's last blocks or
   * the last row:
   * - a fitting timeline is narrowed by the vertical scroll bar's width (or the
   *   overlay scroll bar gutter)
   * - an overflowing timeline's right end scrolls into view next to a classic
   *   vertical scroll bar, and the last row above a classic horizontal one. For
   *   overlay scroll bars the container gets padding so that scrolling ends
   *   with the gutters free.
   */
  private updateContentWidth() {
    const timeline = this._timeline;
    if (!timeline?.resolutionDiv) {
      return; // not rendered yet
    }
    const overflowingHorizontally = timeline.isTimelineOverflowingHorizontally();
    const overlay = this.scrollbarWidth <= 0;
    const overlayGutter = GanttElement.OVERLAY_SCROLLBAR_GUTTER;
    // height taken by the horizontal scroll bar, or kept free for it
    const horizontalGutter = overlay
      ? (overflowingHorizontally ? overlayGutter : 0)
      : (overflowingHorizontally || this.alwaysShowHorizontalScrollbar ? this.scrollbarWidth : 0);
    const verticalScrollbar = this.isVerticalScrollbarNeeded(horizontalGutter);
    const verticalGutter = !verticalScrollbar ? 0 : overlay ? overlayGutter : this.scrollbarWidth;

    const timelineWidth = !overflowingHorizontally && verticalGutter > 0 ? `calc(100% - ${verticalGutter}px)` : '';
    if (timeline.style.width !== timelineWidth) {
      timeline.style.width = timelineWidth;
      timeline.updateWidths();
    }
    this._container.style.paddingRight = overlay && overflowingHorizontally && verticalGutter > 0 ? `${verticalGutter}px` : '';
    this._container.style.paddingBottom = overlay && horizontalGutter > 0 ? `${horizontalGutter}px` : '';
    const contentWidth = ElementUtil.getWidth(timeline) + "px";
    if (this.getContent().style.width !== contentWidth) {
      this.getContent().style.width = contentWidth;
      // the hierarchy lines' pixel sizes are drawn in percents of the content width
      this._requestHierarchyLinesUpdate();
    }
    this._horizontalScrollbarHeight = horizontalGutter;
    this.fireLayoutChange();
  }

  /*
   * Lets a side panel next to the gantt (see registerScrollElement()) match
   * the timeline height and the scroll range of the content.
   */
  private fireLayoutChange() {
    const layout = {
      timelineHeight: ElementUtil.getHeight(this._timeline),
      horizontalScrollbarHeight: this._horizontalScrollbarHeight,
    };
    if (this._lastLayout && this._lastLayout.timelineHeight === layout.timelineHeight
      && this._lastLayout.horizontalScrollbarHeight === layout.horizontalScrollbarHeight) {
      return;
    }
    this._lastLayout = layout;
    this.dispatchEvent(new CustomEvent('gantt-element-layout-change', { detail: { ...layout } }));
  }

  /*
   * Whether the content is taller than the container's client area, less the
   * given height for the horizontal scroll bar. Doesn't depend on the scroll
   * bars that are shown at the moment, they may be from the previous layout.
   */
  private isVerticalScrollbarNeeded(horizontalGutter: number): boolean {
    const clientHeight = this._container.offsetHeight - horizontalGutter;
    return Math.round(ElementUtil.getHeight(this.getContent())) > clientHeight;
  }

  private updateContentHeight() {
    const heightOfSteps = this._steps.map(step => getElementHeightWithMargin(step)).reduce((a, b) => a + b);
    logDebug(this, `GanttElement.updateContentHeight calculated ${heightOfSteps}px height for content by steps`);
    this.getContent().style.height = heightOfSteps + 'px';
    // vertical scroll bar may have appeared or disappeared
    this.updateContentWidth();
    this.updateContainerStyle();
  }

  private calculateScrollbarWidth() {
    const outer = document.createElement('div');
    outer.style.visibility = 'hidden';
    outer.style.overflow = 'scroll';
    document.body.appendChild(outer);
  
    const inner = document.createElement('div');
    outer.appendChild(inner);
  
    // Not offsetWidth: scroll bars can have fractional widths (e.g. 17.33px in Firefox).
    const scrollbarWidth = ElementUtil.getWidth(outer) - ElementUtil.getWidth(inner);

    outer.parentNode.removeChild(outer);
    return scrollbarWidth;

  }

  private convertGanttHeightToContainerHeight() {
    const ganttHeight = this.ownerDocument.defaultView.getComputedStyle(this).getPropertyValue("--gantt-element-height");
    if(ganttHeight && (ganttHeight.trim().endsWith("%") || ganttHeight.trim().endsWith("vm"))) {
      return "100%"; // containers should fill whole available height when gantt height is in percentages
    }
    return ganttHeight;
  }

  private updateGanttContainerStyle() {
    // gantt container height should always match with host element's height
    this._ganttContainer.style.height = this.convertGanttHeightToContainerHeight();
  }

  private updateContainerHeight() {
    // update container height based on timeline height
    const ganttHeight = this.convertGanttHeightToContainerHeight();
    const timelineHeight = ElementUtil.getHeight(this._timeline);
    if(ganttHeight === "auto") {
      this._container.style.height = "auto";
    } else {
      this._container.style.height = "calc(" + ganttHeight + " - " + timelineHeight + "px)";
    }
  }

  /* Background grid of the container. */
  private updateContainerStyle() {
    if (!this._timeline?.resolutionDiv) {
      return; // not rendered yet
    }
    if (this.backgroundGridEnabled) {
      this.showGrid();
    } else {
      this.hideGrid();
      return;
    }

    // Container element has a background image that is positioned, sized
    // and repeated to fill the whole container with a nice grid background.

    // Update 'background-size' in container element to match the background
    // grid's cell width and height to match with the timeline and rows.
    // Update also 'background-position' in container to match the first
    // resolution element width in the timeline, IF it's not same as all
    // other resolution element widths.
    const resDivElementCount: number = this._timeline.resolutionDiv.childElementCount;
    if (resDivElementCount == 0) {
      return;
    }
    let secondResolutionBlock: HTMLElement;
    const firstResolutionBlockWidth: number = this._timeline.getFirstResolutionElementWidth();
    if (firstResolutionBlockWidth == null) {
      return;
    }
    let secondResolutionBlockWidth: number = null;
    if (resDivElementCount > 2) {
      secondResolutionBlock = <HTMLElement>this._timeline.resolutionDiv.children[1];
      secondResolutionBlockWidth = ElementUtil.getWidth(secondResolutionBlock);
    }

    if (this.hasVariableWidthResolutionBlocks(resDivElementCount, secondResolutionBlockWidth)) {
      // Repeating background grid can't represent blocks with varying
      // widths (e.g. Month and Year resolutions). Hide it instead of
      // drawing a misaligned grid.
      this.hideGrid();
      return;
    }

    const contentOverflowingHorizontally: boolean = this.isContentOverflowingHorizontally();

    const adjustBgPosition: boolean = secondResolutionBlockWidth != null
      && firstResolutionBlockWidth !== secondResolutionBlockWidth;
    let gridBlockWidthPx: number;
    if (!adjustBgPosition) {
      gridBlockWidthPx = firstResolutionBlockWidth;
    } else {
      gridBlockWidthPx = secondResolutionBlockWidth;
    }

    this.updateContainerBackgroundSize(contentOverflowingHorizontally, gridBlockWidthPx);

    this.updateContainerBackgroundPosition(firstResolutionBlockWidth, contentOverflowingHorizontally, gridBlockWidthPx,
      adjustBgPosition);
  }

  /**
   * Returns true when resolution blocks between the first and the last block
   * don't share the same width. First and last blocks may be partial and are
   * not compared. Trailing spacer block is ignored. Fixed-width resolutions
   * (Hour, Day, Week) are skipped to avoid unnecessary layout reads.
   */
  private hasVariableWidthResolutionBlocks(resDivElementCount: number, secondResolutionBlockWidth: number): boolean {
    if (secondResolutionBlockWidth == null || this.isFixedWidthResolution()) {
      return false;
    }
    const children = this._timeline.resolutionDiv.children;
    let blockCount: number = resDivElementCount;
    if (blockCount > 0 && children[blockCount - 1].classList.contains("spacer")) {
      blockCount--;
    }
    for (let i = 2; i < blockCount - 1; i++) {
      const width: number = ElementUtil.getWidth(<HTMLElement>children[i]);
      if (Math.abs(width - secondResolutionBlockWidth) > 0.5) {
        return true;
      }
    }
    return false;
  }

  /**
   * Hour resolution requires hour accuracy ("yyyy-MM-ddTHH") from the
   * timeline's start and end. Date-only values (e.g. "2020-04-01") are
   * completed with the given default hour, otherwise timeline would build
   * an invalid date from them.
   */
  private toTimelineDateTime(value: string, defaultHour: string): string {
    if (this.resolution === Resolution.Hour && value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return `${value}T${defaultHour}`;
    }
    return value;
  }

  private isFixedWidthResolution(): boolean {
    return this.resolution === Resolution.Hour
      || this.resolution === Resolution.Day
      || this.resolution === Resolution.Week;
  }

  private updateContainerBackgroundSize(contentOverflowingHorizontally: boolean, gridBlockWidthPx: number) {
    let gridBlockWidth: string;
    if (contentOverflowingHorizontally || this.useAlwaysPxSizeInBackground) {
      gridBlockWidth = gridBlockWidthPx + "px";
    } else {
      const contentWidth: number = ElementUtil.getWidth(this.getContent());
      gridBlockWidth = (100.0 / contentWidth) * gridBlockWidthPx + "%";
    }

    const gridBlockHeightPx: number = this.getBgGridCellHeight();
    this.setBackgroundSize(gridBlockWidth, gridBlockWidthPx, gridBlockHeightPx);
  }

  private updateContainerBackgroundPosition(firstResolutionBlockWidth: number,
    contentOverflowingHorizontally: boolean, gridBlockWidthPx: number, adjustBgPosition: boolean) {
    if (adjustBgPosition) {
      const realBgPosXPx: number = firstResolutionBlockWidth - 1.0;

      if (this.useAlwaysPxSizeInBackground || contentOverflowingHorizontally) {
        this.setBackgroundPosition(realBgPosXPx + "px", "0px", realBgPosXPx,
          0);
      } else {
        const timelineWidth: number = this._timeline.calculateTimelineWidth();
        const relativeBgAreaWidth: number = timelineWidth - gridBlockWidthPx;
        const bgPosX: number = (100.0 / relativeBgAreaWidth) * realBgPosXPx;
        this.setBackgroundPosition(bgPosX + "%", "0px", realBgPosXPx, 0);
      }
    } else {
      this.setBackgroundPosition("-1px", "0", -1, 0);
    }
  }

  private getBgGridCellHeight(): number {
    let gridBlockHeightPx: number = 0;
    const firstStepIndex: number = 0;
    if (firstStepIndex < this.getSteps().length) {
      const firstStep: GanttStepElement = this.getSteps()[firstStepIndex];
      gridBlockHeightPx = getElementHeightWithMargin(firstStep);
      if ((this.getContentHeight() % gridBlockHeightPx) != 0) {
        // height is not divided evenly for each bar.
        // Can't use background grid with background-size trick.
        gridBlockHeightPx = 0;
      }
    }
    return gridBlockHeightPx;
  }

  /**
  * Return true, if content is overflowing horizontally. This means also that
  * horizontal scroll bar is visible.
  */
  public isContentOverflowingHorizontally(): boolean {
    // state of horizontal overflow is handled by timeline widget
    if (!this._content || !this._container || !this._timeline) {
      return false;
    }
    return this._timeline.isTimelineOverflowingHorizontally();
  }

  /**
  * Return true, if content is overflowing vertically.This means also that
  * vertical scroll bar is visible.
  */
  public isContentOverflowingVertically(): boolean {
    if (!this._content || !this._container) {
      return false;
    }
    return this._container.scrollHeight > this._container.clientHeight;
  }

  /**
   * Part of the timeline currently visible in the content, e.g. to place a new
   * step where the user can see it. `start` is the date at the left edge and
   * `end` at the right edge of the visible area, as wall times
   * `yyyy-MM-ddTHH:mm:ss` in the gantt's time zone. `null` before the timeline
   * is rendered.
   */
  public getVisibleRange(): { start: string, end: string } | null {
    const timeline = this._timeline;
    if (!this._container || !timeline?.resolutionDiv) {
      return null;
    }
    const contentWidth = ElementUtil.getWidth(this.getContent());
    const left = Math.min(Math.max(0, this._container.scrollLeft), contentWidth);
    const right = Math.min(contentWidth, left + this._container.clientWidth);
    const start = timeline.getDateForLeftPosition(left);
    const end = timeline.getDateForLeftPosition(right);
    if (!start || !end) {
      return null;
    }
    return { start: formatDateTime(start, this.getTimeZone()), end: formatDateTime(end, this.getTimeZone()) };
  }

  private _handleGanttTouchStart(event: TouchEvent) {
    this.handleTouchStart(event);
  }

  private _handleGanttMouseDown(event: MouseEvent) {
    this.handleMouseDown(event);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'gantt-element': GanttElement;
  }
}
