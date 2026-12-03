var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { Resolution } from 'tltv-timeline-element/dist/src/model/Resolution.js';
import * as ElementUtil from 'tltv-timeline-element/dist/src/util/elementUtil.js';
import { GanttEventsBase } from './gantt-events-base';
import { BackgroundGridMixin } from './css-background-grid-mixin';
import { getElementHeightWithMargin, DEFAULT_ZONE } from "./util/ganttUtil";
export let GanttElement = class GanttElement extends BackgroundGridMixin(GanttEventsBase) {
    static get styles() {
        return css `
      :host {
        display: block;
        position: relative;

        --grid-line-color: #eee;
        --gantt-element-width: 100%;
        --gantt-element-height: auto;
        --gantt-current-time-color: #e53935;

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
        width: 100%;
        height: 100%;
        user-select: none;
        overflow-x: hidden;
        overflow-y: auto;
        
        background: var(--grid-line-color);
        /* Webkit (Safari/Chrome 10) */
        background: -webkit-gradient(linear, left top, right top, color-stop(1px, var(--grid-line-color)), color-stop(0, transparent)), -webkit-gradient(linear, left top, left bottom, color-stop(1px, var(--grid-line-color)), color-stop(0, transparent));
        /* Webkit (Chrome 11+) */
        background: -webkit-linear-gradient(var(--grid-line-color) 1px, transparent 0px), -webkit-linear-gradient(0deg, var(--grid-line-color) 1px, transparent 0px);
        /* Mozilla Firefox */
        background: -moz-linear-gradient(var(--grid-line-color) 1px, transparent 0px), -moz-linear-gradient(0deg, var(--grid-line-color) 1px, transparent 0px);
        /* IE10 Consumer Preview */
        background: -ms-linear-gradient(0deg, var(--grid-line-color) 1.1px, transparent 0px), -ms-linear-gradient(90deg, var(--grid-line-color) 1.1px, transparent 0px);
        /* Opera */
        background: -o-linear-gradient(var(--grid-line-color) 1px, transparent 0px), -o-linear-gradient(90deg, var(--grid-line-color) 1px, transparent 0px);
        /* W3C Markup, IE10 Release Preview */
        background: linear-gradient(0deg, var(--grid-line-color) 1px, transparent 0px), linear-gradient(90deg, var(--grid-line-color) 1.1px, transparent 0px);
        
        background-attachment: local;
      }

      #content {
        position: relative;
        overflow: hidden;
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
    render() {
        return html `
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
      <div id="container">
        <div id="content">
          <slot @slotchange=${this.handleSlotchange}></slot>
          <div id="current-time" style="display: none;"></div>
        </div>
      </div>
      <div id="mv-el" style="display: none;"></div>
    </div>
    `;
    }
    constructor() {
        super();
        this.resolution = Resolution.Day;
        this.zone = DEFAULT_ZONE;
        this.locale = "en-US";
        this.firstDayOfWeek = 1; // sunday;
        this.twelveHourClock = false;
        this.monthRowVisible = true;
        this.yearRowVisible = true;
        /* Show current day highlighted in the timeline and current time as a vertical line in the content. */
        this.currentTimeVisible = false;
        this._currentTimeTimer = null;
        this._lastCurrentTimeHour = null;
        this._resizeObserver = new ResizeObserver(() => {
            this.updateSize();
        });
        this.scrollbarWidth = 18;
    }
    firstUpdated(changedProperties) {
        this.scrollbarWidth = this.calculateScrollbarWidth();
        this.initGrid(this._container, this._content);
        super.firstUpdated(changedProperties);
        this._resizeObserver.observe(this);
        this.addEventListener('touchstart', this._handleGanttTouchStart, { passive: true });
        this.addEventListener('mousedown', this._handleGanttMouseDown);
        this.dispatchEvent(new Event('gantt-element-ready'));
    }
    updated(changedProperties) {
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
            this.querySelectorAll('gantt-step-element').forEach((step) => step.refreshZone && step.refreshZone());
        }
        else if (changedProperties.has('resizableSteps')) {
            this._steps.forEach(step => step.refresh());
        }
        if (changedProperties.has('currentTimeVisible')) {
            this.updateCurrentTimeTimer();
            this.updateCurrentTimeIndicator();
        }
        super.updated(changedProperties);
    }
    connectedCallback() {
        super.connectedCallback();
        this.updateCurrentTimeTimer();
    }
    disconnectedCallback() {
        this.stopCurrentTimeTimer();
        super.disconnectedCallback();
    }
    handleSlotchange(e) {
        super.handleSlotchange(e);
        this.firePendingMoveEvents();
        // to make sure that all steps are rendered before we calculate the height - in case that steps have margins around them
        setTimeout(() => {
            this.updateContentHeight();
        });
    }
    updateSize() {
        let self = this;
        this.getTimeline().then(timeline => {
            timeline.updateWidths();
            self.updateGanttContainerStyle();
            self.updateContainerStyle();
            self.updateContentWidth();
            self.updateCurrentTimeIndicator();
        });
    }
    async timelineUpdated() {
        await this._timeline.updateComplete;
        this.updateContentWidth();
        this._steps.forEach(step => step.refresh());
        this.updateContainerStyle();
        this.updateCurrentTimeIndicator();
    }
    /**
     * Update position and visibility of the current time indicator line in the content.
     * Line is hidden when feature is disabled or current time is outside of the timeline range.
     */
    updateCurrentTimeIndicator() {
        var _a;
        const indicator = (_a = this.shadowRoot) === null || _a === void 0 ? void 0 : _a.getElementById('current-time');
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
    updateCurrentTimeTimer() {
        if (this.currentTimeVisible && this.isConnected) {
            if (this._currentTimeTimer == null) {
                this._lastCurrentTimeHour = this.getCurrentHourStamp();
                this._currentTimeTimer = window.setInterval(() => this.onCurrentTimeTick(), 60 * 1000);
            }
        }
        else {
            this.stopCurrentTimeTimer();
        }
    }
    stopCurrentTimeTimer() {
        if (this._currentTimeTimer != null) {
            window.clearInterval(this._currentTimeTimer);
            this._currentTimeTimer = null;
        }
    }
    onCurrentTimeTick() {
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
    getCurrentHourStamp() {
        // 15 minute slots so that hour/day changes are noticed also in time zones with 30/45 minute offsets
        return Math.floor(Date.now() / (15 * 60 * 1000));
    }
    updateContentWidth() {
        if ((ElementUtil.getHeight(this.getContent()) > ElementUtil.getHeight(this._container))) {
            this.getContent().style.width = ElementUtil.getWidth(this._timeline) - this.scrollbarWidth + "px";
        }
        else {
            this.getContent().style.width = ElementUtil.getWidth(this._timeline) + "px";
        }
    }
    updateContentHeight() {
        let heightOfSteps = this._steps.map(step => getElementHeightWithMargin(step)).reduce((a, b) => a + b);
        console.log(`GanttElement.updateContentHeight calculated ${heightOfSteps}px height for content by steps`);
        this.getContent().style.height = heightOfSteps + 'px';
    }
    calculateScrollbarWidth() {
        const outer = document.createElement('div');
        outer.style.visibility = 'hidden';
        outer.style.overflow = 'scroll';
        document.body.appendChild(outer);
        const inner = document.createElement('div');
        outer.appendChild(inner);
        const scrollbarWidth = (outer.offsetWidth - inner.offsetWidth);
        outer.parentNode.removeChild(outer);
        return scrollbarWidth;
    }
    convertGanttHeightToContainerHeight() {
        let ganttHeight = this.ownerDocument.defaultView.getComputedStyle(this).getPropertyValue("--gantt-element-height");
        if (ganttHeight && (ganttHeight.trim().endsWith("%") || ganttHeight.trim().endsWith("vm"))) {
            return "100%"; // containers should fill whole available height when gantt height is in percentages
        }
        return ganttHeight;
    }
    updateGanttContainerStyle() {
        // gantt container height should always match with host element's height
        this._ganttContainer.style.height = this.convertGanttHeightToContainerHeight();
    }
    updateContainerStyle() {
        // update container height based on timeline height
        let ganttHeight = this.convertGanttHeightToContainerHeight();
        let timelineHeight = ElementUtil.getHeight(this._timeline);
        if (ganttHeight === "auto") {
            this._container.style.height = "auto";
        }
        else {
            this._container.style.height = "calc(" + ganttHeight + " - " + timelineHeight + "px)";
        }
        if (this.backgroundGridEnabled) {
            this.showGrid();
        }
        else {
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
        let resDivElementCount = this._timeline.resolutionDiv.childElementCount;
        if (resDivElementCount == 0) {
            return;
        }
        let secondResolutionBlock = null;
        let firstResolutionBlockWidth = this._timeline.getFirstResolutionElementWidth();
        if (firstResolutionBlockWidth == null) {
            return;
        }
        let secondResolutionBlockWidth = null;
        if (resDivElementCount > 2) {
            secondResolutionBlock = this._timeline.resolutionDiv.children[1];
            secondResolutionBlockWidth = ElementUtil.getWidth(secondResolutionBlock);
        }
        if (this.hasVariableWidthResolutionBlocks(resDivElementCount, secondResolutionBlockWidth)) {
            // Repeating background grid can't represent blocks with varying
            // widths (e.g. Month and Year resolutions). Hide it instead of
            // drawing a misaligned grid.
            this.hideGrid();
            return;
        }
        let contentOverflowingHorizontally = this.isContentOverflowingHorizontally();
        let adjustBgPosition = secondResolutionBlockWidth != null
            && firstResolutionBlockWidth !== secondResolutionBlockWidth;
        let gridBlockWidthPx = 0.0;
        if (!adjustBgPosition) {
            gridBlockWidthPx = firstResolutionBlockWidth;
        }
        else {
            gridBlockWidthPx = secondResolutionBlockWidth;
        }
        this.updateContainerBackgroundSize(contentOverflowingHorizontally, gridBlockWidthPx);
        this.updateContainerBackgroundPosition(firstResolutionBlockWidth, contentOverflowingHorizontally, gridBlockWidthPx, adjustBgPosition);
    }
    /**
     * Returns true when resolution blocks between the first and the last block
     * don't share the same width. First and last blocks may be partial and are
     * not compared. Trailing spacer block is ignored. Fixed-width resolutions
     * (Hour, Day, Week) are skipped to avoid unnecessary layout reads.
     */
    hasVariableWidthResolutionBlocks(resDivElementCount, secondResolutionBlockWidth) {
        if (secondResolutionBlockWidth == null || this.isFixedWidthResolution()) {
            return false;
        }
        const children = this._timeline.resolutionDiv.children;
        let blockCount = resDivElementCount;
        if (blockCount > 0 && children[blockCount - 1].classList.contains("spacer")) {
            blockCount--;
        }
        for (let i = 2; i < blockCount - 1; i++) {
            const width = ElementUtil.getWidth(children[i]);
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
    toTimelineDateTime(value, defaultHour) {
        if (this.resolution === Resolution.Hour && value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return `${value}T${defaultHour}`;
        }
        return value;
    }
    isFixedWidthResolution() {
        return this.resolution === Resolution.Hour
            || this.resolution === Resolution.Day
            || this.resolution === Resolution.Week;
    }
    updateContainerBackgroundSize(contentOverflowingHorizontally, gridBlockWidthPx) {
        let gridBlockWidth = null;
        if (contentOverflowingHorizontally || this.useAlwaysPxSizeInBackground) {
            gridBlockWidth = gridBlockWidthPx + "px";
        }
        else {
            let contentWidth = ElementUtil.getWidth(this.getContent());
            gridBlockWidth = (100.0 / contentWidth) * gridBlockWidthPx + "%";
        }
        let gridBlockHeightPx = this.getBgGridCellHeight();
        this.setBackgroundSize(gridBlockWidth, gridBlockWidthPx, gridBlockHeightPx);
    }
    updateContainerBackgroundPosition(firstResolutionBlockWidth, contentOverflowingHorizontally, gridBlockWidthPx, adjustBgPosition) {
        if (adjustBgPosition) {
            let realBgPosXPx = firstResolutionBlockWidth - 1.0;
            if (this.useAlwaysPxSizeInBackground || contentOverflowingHorizontally) {
                this.setBackgroundPosition(realBgPosXPx + "px", "0px", realBgPosXPx, 0);
            }
            else {
                let timelineWidth = this._timeline.calculateTimelineWidth();
                let relativeBgAreaWidth = timelineWidth - gridBlockWidthPx;
                let bgPosX = (100.0 / relativeBgAreaWidth) * realBgPosXPx;
                this.setBackgroundPosition(bgPosX + "%", "0px", realBgPosXPx, 0);
            }
        }
        else {
            this.setBackgroundPosition("-1px", "0", -1, 0);
        }
    }
    getBgGridCellHeight() {
        let gridBlockHeightPx = 0;
        let firstStepIndex = 0;
        if (firstStepIndex < this.getSteps().length) {
            let firstStep = this.getSteps()[firstStepIndex];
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
    isContentOverflowingHorizontally() {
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
    isContentOverflowingVertically() {
        if (!this._content || !this._container) {
            return false;
        }
        return this._container.scrollHeight > this._container.clientHeight;
    }
    _handleGanttTouchStart(event) {
        this.handleTouchStart(event);
    }
    _handleGanttMouseDown(event) {
        this.handleMouseDown(event);
    }
};
__decorate([
    property({
        reflect: true,
        converter: {
            fromAttribute: (value, type) => {
                return Resolution[value];
            },
            toAttribute: (value, type) => {
                return Resolution[value];
            }
        }
    })
], GanttElement.prototype, "resolution", void 0);
__decorate([
    property({
        reflect: true
    })
], GanttElement.prototype, "start", void 0);
__decorate([
    property({
        reflect: true
    })
], GanttElement.prototype, "end", void 0);
__decorate([
    property({ reflect: true })
], GanttElement.prototype, "zone", void 0);
__decorate([
    property({ reflect: true })
], GanttElement.prototype, "locale", void 0);
__decorate([
    property({ reflect: true })
], GanttElement.prototype, "firstDayOfWeek", void 0);
__decorate([
    property({ reflect: true, type: Boolean })
], GanttElement.prototype, "twelveHourClock", void 0);
__decorate([
    property({ type: Boolean })
], GanttElement.prototype, "monthRowVisible", void 0);
__decorate([
    property({ type: Boolean })
], GanttElement.prototype, "yearRowVisible", void 0);
__decorate([
    property()
], GanttElement.prototype, "monthNames", void 0);
__decorate([
    property()
], GanttElement.prototype, "weekdayNames", void 0);
__decorate([
    property({ type: Boolean })
], GanttElement.prototype, "currentTimeVisible", void 0);
GanttElement = __decorate([
    customElement('gantt-element')
], GanttElement);
//# sourceMappingURL=gantt-element.js.map