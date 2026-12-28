import { html, css, nothing, PropertyValues } from 'lit';
import { customElement } from 'lit/decorators.js';
import { GanttElement } from './gantt-element.js';
import { GanttSubStepsBase } from './gantt-substeps-base.js';
import { whenReady } from './util/ganttUtil.js';

/**
 * A step (bar) in a `<gantt-element>`. A step inside another step is a
 * sub-step, positioned within its owner step.
 *
 * @summary Step of a gantt chart.
 *
 * @attr start - Inclusive start, a wall time "yyyy-MM-ddTHH:mm:ss" in the gantt's time zone. Reflected from the `start` property (Date).
 * @attr end - Inclusive end, a wall time "yyyy-MM-ddTHH:mm:ss" in the gantt's time zone. Reflected from the `end` property (Date).
 *
 * @slot - Sub-steps (`<gantt-step-element>`) or other content.
 * @slot step-content - Additional content, e.g. a progress bar.
 *
 * @csspart step-label - The caption.
 */
@customElement('gantt-step-element')
export class GanttStepElement extends GanttSubStepsBase {

    /** @internal */
    static RESIZE_WIDTH: number = 10

    /** @internal Pixels a sub-step moved over another row is offset toward the row it came from. */
    static SUBSTEP_MOVE_OFFSET: number = 5

    static get styles() {
        return css`
        :host {
            position: absolute;
            height: var(--gantt-step-height);
            z-index: 1;
            -webkit-touch-callout: none;
            /* Swipes over a step scroll both ways; within ignoreTouchTimeWindow touch
               moves are left to the browser, after it the gantt moves the step. */
            touch-action: pan-x pan-y;
            border-radius: 3px;
            box-shadow: 2px 0 3px rgba(0, 0, 0, 0.14), 0 0 0 1px rgba(0, 0, 0, 0.07);
            background-color: var(--gantt-step-background-color);
            left: var(--gantt-step-left);
            width: var(--gantt-step-width);
            user-select: none;
        }

        :host([moving]) {
            cursor: move;
        }

        /* The class is set with the gantt's keyboardNavigation. */
        :host(.keyboard-focusable:focus) {
            outline: none;
        }
        :host(.keyboard-focusable:focus-visible),
        :host(.keyboard-moving) {
            outline: 2px solid var(--gantt-focus-color, #1976d2);
            outline-offset: -2px;
        }
        /* Arrow keys move or resize the step. */
        :host(.keyboard-moving) {
            outline-style: dashed;
        }
        /* The outline is under the sub-steps, which may cover the whole step: drawn over them too. */
        :host(.has-sub-steps.keyboard-focusable:focus-visible)::after,
        :host(.has-sub-steps.keyboard-moving)::after {
            content: "";
            position: absolute;
            inset: 0;
            z-index: 2;
            border: 2px solid var(--gantt-focus-color, #1976d2);
            border-radius: inherit;
            pointer-events: none;
        }
        :host(.has-sub-steps.keyboard-moving)::after {
            border-style: dashed;
        }

        /* A moving step with its branch, or a step with a moving sub-step, is shown above the other rows. */
        :host([moving]),
        :host(.sub-step-moving),
        :host(.branch-moving) {
            z-index: 3;
        }

        /* Dragged step getting a new parent (liveRowReordering): child of the highlighted row, or top level. */
        .new-parent-label {
            position: absolute;
            right: 100%;
            top: 50%;
            transform: translateY(-50%);
            margin-right: 4px;
            min-width: 20px;
            padding: 0 4px;
            box-sizing: border-box;
            border-radius: 4px;
            background: var(--gantt-new-parent-label-color, #1976d2);
            color: var(--gantt-new-parent-label-symbol-color, #fff);
            font: bold 14px/20px sans-serif;
            text-align: center;
            white-space: nowrap;
            pointer-events: none;
        }

        :host([resizing]) {
            cursor: e-resize;
        }

        .step-label {
            text-overflow: ellipsis;
            white-space: nowrap;
            overflow: hidden;
            margin: 3px;
        }
        :host(.has-sub-steps:hover) > .step-label {
            width: 100%;
            background-color: rgba(246, 255, 99, 0.3);
            border-radius: 6px;
            transform: translate(0,-22px);
        }
        :host(.has-sub-steps:first-child:hover) {
            z-index: 2;
        }
        :host(.has-sub-steps:first-child:hover) > .step-label {
            transform: translate(0, 22px);
        }
        :host(.has-sub-steps:hover) > .step-label:hover {
            cursor: move;
        }
        :host(.has-sub-steps) {
            background-color: rgba(246, 255, 99, 0.3) !important;
        }
        :host(.has-sub-steps) > .step-label {
            position: absolute;
            max-width: 100%;
        }

        :host([resizablesteps]:not([resizablesteps="false"])[resizable]:not([resizable="false"]):not(.has-sub-steps)):before,
        :host([resizablesteps]:not([resizablesteps="false"])) ::slotted(gantt-step-element[resizable]:not([resizable="false"])):before {
            content: "";
            position: absolute;
            top: 0;
            left: 0;
            width: 10px;
            height: 100%;
            cursor: e-resize;
          }
          :host([resizablesteps]:not([resizablesteps="false"])[resizable]:not([resizable="false"]):not(.has-sub-steps)):after,
          :host([resizablesteps]:not([resizablesteps="false"])) ::slotted(gantt-step-element[resizable]:not([resizable="false"])):after {
              content: "";
              position: absolute;
              right: 0;
              top: 0;
              width: 10px;
              height: 100%;
              cursor: e-resize;
          }
          
        :host(.step.invalid) {
            visibility: hidden;
        }
        `;
    }

    constructor() {
        super();
    }

    protected firstUpdated(changedProperties: PropertyValues) {
        super.firstUpdated(changedProperties);
        // The 'step' class is part of the element's styling API (e.g. :host(.step.invalid)).
        // eslint-disable-next-line wc/no-self-class
        this.classList.add("step");
        this.style.visibility = 'hidden';
        this.style.setProperty('--gantt-step-height', this.stepHeight);
        this.addEventListener('touchstart', this._handleTouchStart);
        this.addEventListener('mousedown', this._handleMouseDown);
    }

    protected render() {
        this.style.setProperty('--gantt-step-background-color', this.backgroundColor);
        this.style.setProperty('--gantt-step-height', this.stepHeight);

        return html`
        <div class="step-label" part="step-label">${this.caption}</div>
        ${this.newParent ? html`<div class="new-parent-label" part="new-parent-label">${this.newParent === 'root' ? '⇤' : '↳'}</div>` : nothing}
        <slot @slotchange=${this.handleSlotchange}></slot>
        <slot name="step-content" @slotchange=${this.handleSlotchange}></slot>
        `;
    }

    protected update(changedProperties: PropertyValues) {
        if (changedProperties.has("start") || changedProperties.has("end")) {
            this.recalculateLeft();
            this.recalculateWidth();
        }
        if (changedProperties.has('position')) {
            this.initUidByPosition();
        }
        if ((changedProperties.has('parentUid') || changedProperties.has('uid')) && !this.substep) {
            this.requestGanttHierarchyLinesUpdate();
        }
        if (changedProperties.has('moving') && this.substep) {
            this.owner.classList.toggle('sub-step-moving', !!this.moving);
        }
        super.update(changedProperties);
    }

    /* The gantt may not be upgraded yet; it draws the lines after its first layout anyway. */
    private requestGanttHierarchyLinesUpdate() {
        (<GanttElement>this.parentElement)?._requestHierarchyLinesUpdate?.();
    }

    private initUidByPosition() {
        if (this.uid) { return; }
        if (this.substep) {
            if (!this.owner.uid) {
                this.ownerUidUpdated();
                return;
            }
        }
        this.updateUid();
    }

    private async ownerUidUpdated() {
        await this.owner.updateComplete;
        this.uid = `${this.owner.uid}-${this.position}`;
    }

    private updateUid() {
        this.uid = (this.substep) ? `${this.owner.uid}-${this.position}` : `${this.position}`;
    }

    /** Synchronize properties from the gantt that are not handled automatically and are required by css, e.g. resize icon. */
    private syncPropertiesFromGantt() {
        this.getGanttElement().then(gantt => {
            this.resizableSteps = gantt.resizableSteps;
        });
    }

    private recalculateLeft() {
        this.getGanttElement().then(gantt => gantt.getTimeline()
            .then(timeline => {
                if (this.substep) {
                    this.calculateSubStepLeft(timeline).then(newLeft => {
                        this.stepLeft = newLeft;
                        this.updateLeft();
                    });
                } else {
                    this.stepLeft = timeline.getLeftPositionPercentageStringForDate(this.start, gantt.getContentWidth());
                    this._substeps.forEach(substep => substep.refresh());
                    this.updateLeft();
                    gantt._requestHierarchyLinesUpdate();
                }
            }));
    }

    private recalculateWidth() {
        this.getGanttElement().then(gantt => gantt.getTimeline()
            .then(timeline => {
                if (this.substep) {
                    this.calculateSubStepWidth(timeline).then(newWidth => {
                        this.stepWidth = newWidth;
                        this.updateWidth();
                    });
                } else {
                    if(gantt.isContentOverflowingVertically()) {
                        const rangeEnd = timeline.getDateForLeftPosition(gantt.getContentWidth());
                        this.stepWidth = timeline.getWidthPercentageStringForDateIntervalForRange(this.end.getTime() - this.start.getTime(),
                            rangeEnd.getTime() - timeline.internalInclusiveStartDateTime.getTime());
                    } else {
                        this.stepWidth = timeline.getWidthPercentageStringForDateInterval(this.end.getTime() - this.start.getTime());
                    }
                    this._substeps.forEach(substep => substep.refresh());
                    this.updateWidth();
                    // the width decides which lines the step covers
                    gantt._requestHierarchyLinesUpdate();
                }
                
            }));
    }

    /** @internal */
    refresh() {
        this.syncPropertiesFromGantt();
        this.recalculateLeft();
        this.recalculateWidth();
    }

    private async getGanttElement(): Promise<GanttElement> {
        let getEl = () => <GanttElement>this.parentElement;
        let test = () => {
            const el = <GanttElement>this.parentElement;
            const result = el && el.isConnected;
            return result && el.getTimeline;
        };
        if (this.substep) {
            getEl = () => <GanttElement>this.parentElement.parentElement;
            test = () => {
                let el = this.parentElement;
                let result = el && el.isConnected;
                if(result) {
                    el = el.parentElement;
                    result = el && el.isConnected;
                }
                return result && (<GanttElement>el).getTimeline;
            };
        }
        await whenReady(test);
        return getEl();
    }

    private _handleTouchStart(event: TouchEvent) {
        this.getGanttElement().then(gantt => gantt.handleTouchStart(event));
    }

    private _handleMouseDown(event: MouseEvent) {
        this.getGanttElement().then(gantt => gantt.handleMouseDown(event));
    }
    
}

declare global {
  interface HTMLElementTagNameMap {
    'gantt-step-element': GanttStepElement;
  }
}
