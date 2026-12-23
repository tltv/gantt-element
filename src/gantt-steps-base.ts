import { LitElement } from 'lit';
import { PropertyValues } from 'lit';
import { property, query } from 'lit/decorators.js';
import { GanttStepElement } from './gantt-step-element.js';
import { GanttSubStepsBase } from './gantt-substeps-base.js';
import * as ElementUtil from 'tltv-timeline-element/dist/src/util/elementUtil.js';
import 'tltv-timeline-element/dist/src/timeline-element.js';
import { GanttScrollerMixin } from './gantt-scroller-mixin.js';
import {getElementHeightWithMargin, logDebug} from "./util/ganttUtil.js";
import { presentUnlessFalse } from './util/converters.js';

/** Public step access of the gantt. */
export interface GanttStepsInterface {
    getSteps(): Array<GanttStepElement>;
}

export class GanttStepsBase extends GanttScrollerMixin(LitElement) implements GanttStepsInterface {

    /**
     * Show the tree of steps (see the step's `parentUid`) with lines from each
     * parent step to its child rows right below it.
     */
    @property({ converter: presentUnlessFalse }) hierarchyLinesVisible: boolean = false;

    protected _steps: Array<GanttStepElement> = [];
    /* Rows in the order last laid out, with their tops and heights (incl. margins) in pixels. */
    private _rowLayout: { rows: Array<GanttStepElement>, tops: Array<number>, heights: Array<number> } = null;
    private _hierarchyLinesFrame: number = null;
    /**
     * Rows shown in the order expected after a move between rows whose DOM
     * changes are postponed (posponedMoveDOMChanges), until the DOM is updated.
     */
    private _pendingRowOrder: Array<GanttStepElement> = null;

    @query('#gantt-container') protected _ganttContainer: HTMLDivElement;
    @query('#content') protected _content: HTMLDivElement;
    @query('#hierarchy-lines') private _hierarchyLines: SVGSVGElement;

    protected updated(changedProperties: PropertyValues) {
        super.updated(changedProperties);
        if (changedProperties.has('hierarchyLinesVisible')) {
            if (this.hierarchyLinesVisible) {
                this._requestHierarchyLinesUpdate();
            } else if (this._hierarchyLines) {
                this._hierarchyLines.style.display = 'none';
            }
        }
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        if (this._hierarchyLinesFrame !== null) {
            cancelAnimationFrame(this._hierarchyLinesFrame);
            this._hierarchyLinesFrame = null;
        }
    }

    /** @internal */
    getContentWidth() {
        return ElementUtil.getWidth(this.getContent());
    }

    protected getContentHeight() {
        return ElementUtil.getHeight(this.getContent());
    }

    protected getContent() {
        return this._content;
    }

    /** Returns offset top in pixels relative to content top edge. */
    protected getOffsetTopContentElement(element: HTMLElement): number {
        if(element instanceof GanttSubStepsBase && element.substep) {
            return this.getOffsetTop(element.owner);
        }
        return this.getOffsetTop(element);
    }

    protected getOffsetTop(element: HTMLElement): number {
        if ((element instanceof GanttSubStepsBase && element.substep) || element.offsetParent === this._content) {
            return element.offsetTop;
        } else if (element.offsetParent === this) {
            // FireFox reports root element as offsetParent for slotted steps
            return element.offsetTop - this._container.offsetTop;
        } else {
            throw "element.offsetParent should be either content or gantt element";
        }
    }

    /** Returns offset left in pixels relative to content left edge. */
    protected getOffsetLeftContentElement(element: HTMLElement): number {
        if(element instanceof GanttSubStepsBase && element.substep) {
            return this.getOffsetLeft(element.owner);
        }
        return this.getOffsetLeft(element);
    }

    protected getOffsetLeft(element: HTMLElement): number {
        if ((element instanceof GanttSubStepsBase && element.substep) || element.offsetParent === this._content) {
            return element.offsetLeft;
        } else if (element.offsetParent === this) {
            // FireFox reports root element as offsetParent for slotted steps
            return element.offsetLeft - this._container.offsetLeft;
        } else {
            throw "element.offsetParent should be either content or gantt element";
        }
    }

    protected handleSlotchange(e: Event) {
        const slot: HTMLSlotElement = <HTMLSlotElement>e.target;
        this._steps = slot.assignedElements({ flatten: true }).map(element => <GanttStepElement>element);
        // the DOM order decides the rows again, also when a postponed move was handled differently
        this._pendingRowOrder = null;
        this._steps.forEach((step, index) => step.position = index);
        this.initStepsYPosition();
        logDebug(this, `GanttElement.handleSlotchange ended with ${this._steps.length} step(s)`);
    }

    protected findStepIndexAt(topY: number): number {
        const steps: Array<GanttStepElement> = this.getRowSteps();
        let step: GanttStepElement;
        for (let index = 0; index < steps.length; index++) {
            step = steps[index];
            if (this.isBetween(topY, this.getOffsetTop(step),
                (this.getOffsetTop(step) + step.offsetHeight))) {
                return index;
            }
        };
        return null;
    }

    /**
    * Helper method to find Step element by given starting point and y-position
    * and delta-y. Starting point is there to optimize performance a bit as
    * there's no need to iterate through every single step element.
    *
    * @param startFromStep
    *            Starting point element
    * @param startTopY
    * @param startBottomY
    * @param newY
    *            target y-axis position (relative to scroll container)
    * @param deltay
    *            delta-y relative to starting point element.
    * @return Step element at y-axis position. May be same element as given
    *         startFromBar element.
    */
    protected findStepElement(startFromStep: GanttStepElement, startTopY: number, startBottomY: number, newY: number, deltay: number): GanttStepElement {
        const substep: boolean = startFromStep.substep;
        if (substep) {
            startFromStep = startFromStep.owner;
        }

        if (this.isBetween(newY, startTopY, startBottomY)) {
            logDebug(this, "findStepElement returns same: Y " + newY + " between " + startTopY + "-" + startBottomY);
            return startFromStep;
        }
        const steps: Array<GanttStepElement> = this.getRowSteps();
        const startIndex: number = steps.indexOf(startFromStep);
        let stepCandidate: GanttStepElement;
        let i: number = startIndex;
        if (deltay > 0) {
            i++;
            for (; i < steps.length; i++) {
                stepCandidate = steps[i];
                if (this.isBetween(newY, this.getOffsetTop(stepCandidate),
                    (this.getOffsetTop(stepCandidate) + stepCandidate.offsetHeight))) {
                    return stepCandidate;
                }
            }
        } else if (deltay < 0) {
            i--;
            for (; i >= 0; i--) {
                stepCandidate = steps[i];
                if (this.isBetween(newY, this.getOffsetTop(stepCandidate),
                    (this.getOffsetTop(stepCandidate) + stepCandidate.offsetHeight))) {
                    return stepCandidate;
                }
            }
        }
        return startFromStep;
    }

    private isBetween(v: number, includeMin: number, includeMax: number): boolean {
        return v >= includeMin && v <= includeMax;
    }

    /** The top-level steps in row order. */
    public getSteps(): Array<GanttStepElement> {
        return this._steps;
    }

    private initStepsYPosition() {
        // set top positions for steps
        // do it in next event loop to make sure all steps are rendered at right positions, taking into account margins
        // row order is read when run, so that a postponed move made meanwhile is not undone
        setTimeout(() => this.updateStepsYPosition(this.getRowSteps()), 0);
    }

    /**
     * The top-level steps in the order of the rows shown. Same as getSteps(),
     * except after a move between rows whose DOM changes are postponed: then
     * the rows are shown in the expected new order until the DOM is updated.
     */
    protected getRowSteps(): Array<GanttStepElement> {
        return this._pendingRowOrder ?? this._steps;
    }

    /**
     * Shows the rows in the given order without changing the DOM, which is left
     * to the handler of a postponed move. The next slotchange resets the order.
     */
    protected showPendingRowOrder(steps: Array<GanttStepElement>) {
        this._pendingRowOrder = steps;
        this.updateStepsYPosition(steps);
    }

    /** Sets the top positions of the given steps, in the given row order. */
    protected updateStepsYPosition(steps: Array<GanttStepElement>) {
        const layout = { rows: [] as Array<GanttStepElement>, tops: [] as Array<number>, heights: [] as Array<number> };
        let currentTopPosition: number = 0;
        steps.forEach((step) => {
            if (!step.substep) {
                const height: number = getElementHeightWithMargin(step);
                step.style.top = currentTopPosition + "px";
                layout.rows.push(step);
                layout.tops.push(currentTopPosition);
                layout.heights.push(height);
                currentTopPosition += height;
            }
        });
        this._rowLayout = layout;
        this._requestHierarchyLinesUpdate();
    }

    /** Redraws the hierarchy lines (hierarchyLinesVisible) on the next animation frame. */
    _requestHierarchyLinesUpdate() {
        if (!this.hierarchyLinesVisible || this._hierarchyLinesFrame !== null) {
            return;
        }
        this._hierarchyLinesFrame = requestAnimationFrame(() => {
            this._hierarchyLinesFrame = null;
            this.updateHierarchyLines();
        });
    }

    /* Rows left out of the hierarchy lines, e.g. while dragged. */
    protected getRowsHiddenFromHierarchyLines(): Set<GanttStepElement> {
        return new Set();
    }

    /*
     * Draws all hierarchy lines as one SVG path. X is in percents of the
     * content width (as the steps' left), so a width change needs no redraw;
     * y is in pixels.
     */
    private updateHierarchyLines() {
        const svg = this._hierarchyLines;
        if (!svg || !this.hierarchyLinesVisible || !this._rowLayout) {
            return;
        }
        const { heights } = this._rowLayout;
        const height: number = heights.reduce((sum, h) => sum + h, 0);
        svg.setAttribute('viewBox', `0 0 100 ${height || 1}`);
        svg.style.height = height + 'px';
        svg.firstElementChild.setAttribute('d', this.buildHierarchyPath());
        svg.style.removeProperty('display');
    }

    /*
     * Path of the lines from each parent to its child rows: a vertical line
     * down from the parent's start to the last child, and a horizontal line to
     * the start of each child that starts at another time. Only children in the rows
     * right below the parent (with its other descendants) are connected, as
     * they are dragged with it.
     */
    private buildHierarchyPath(): string {
        const { rows, tops, heights } = this._rowLayout;
        const hidden: Set<GanttStepElement> = this.getRowsHiddenFromHierarchyLines();
        const round = (v: number) => Math.round(v * 1000) / 1000;
        type Parent = { uid: string, x: number, top: number, bottom: number };
        const open: Array<Parent> = [];
        let d: string = '';
        const close = (parent: Parent) => {
            if (parent.bottom > parent.top) {
                d += `M${parent.x} ${parent.top}V${parent.bottom}`;
            }
        };
        rows.forEach((row, i) => {
            if (hidden.has(row)) {
                return;
            }
            const parentUid: string = row.parentUid || null;
            while (open.length > 0 && open[open.length - 1].uid !== parentUid) {
                close(open.pop());
            }
            // x is unknown until the step is positioned in percents
            const x: number = row.stepLeft?.endsWith('%') ? round(parseFloat(row.stepLeft)) : NaN;
            const barHeight: number = Math.min(row.getStepHeight() || heights[i], heights[i]);
            const barTop: number = tops[i] + (heights[i] - barHeight) / 2;
            const parent: Parent = open[open.length - 1];
            if (parent && !isNaN(parent.x) && !isNaN(x)) {
                const middle: number = tops[i] + heights[i] / 2;
                if (x !== parent.x) {
                    // to the left for a child starting before the parent, partly behind the child
                    d += `M${parent.x} ${middle}H${x}`;
                }
                parent.bottom = middle;
            }
            if (row.uid) {
                open.push({ uid: row.uid, x, top: barTop + barHeight, bottom: barTop + barHeight });
            }
        });
        while (open.length > 0) {
            close(open.pop());
        }
        return d;
    }
}