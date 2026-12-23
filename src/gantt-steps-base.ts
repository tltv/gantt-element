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

type RowLayout = {
    rows: Array<GanttStepElement>,
    tops: Array<number>,
    heights: Array<number>,
    barTops: Array<number>,
    barBottoms: Array<number>,
};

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
    /* Rows in the order last laid out: tops and heights (with margins) of the rows and tops and bottoms of the bars, in pixels. */
    private _rowLayout: RowLayout = null;
    private _hierarchyLinesFrame: number = null;
    /**
     * Rows shown in the order expected after a move between rows whose DOM
     * changes are postponed (posponedMoveDOMChanges), until the DOM is updated.
     */
    private _pendingRowOrder: Array<GanttStepElement> = null;

    @query('#gantt-container') protected _ganttContainer: HTMLDivElement;
    @query('#content') protected _content: HTMLDivElement;
    @query('#hierarchy-lines') private _hierarchyLines: SVGSVGElement;
    @query('#hierarchy-dots') private _hierarchyDots: SVGSVGElement;

    /* Pixels the hierarchy lines start inside the parent's bar, and end inside the child's. */
    private static readonly HIERARCHY_LINE_INSET = 8;
    /* A line entering a child from above is drawn as a dot when less of it than this (pixels) is left between the bars. */
    private static readonly HIERARCHY_LINE_MIN_VISIBLE = 2;
    /* Pixels between the vertical lines of a step and its ancestor, when they would overlap. */
    private static readonly HIERARCHY_LINE_SPACING = 4;

    protected updated(changedProperties: PropertyValues) {
        super.updated(changedProperties);
        if (changedProperties.has('hierarchyLinesVisible')) {
            if (this.hierarchyLinesVisible) {
                this._requestHierarchyLinesUpdate();
            } else {
                [this._hierarchyLines, this._hierarchyDots].forEach(svg => svg?.style.setProperty('display', 'none'));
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
        const layout: RowLayout = { rows: [], tops: [], heights: [], barTops: [], barBottoms: [] };
        let currentTopPosition: number = 0;
        steps.forEach((step) => {
            if (!step.substep) {
                const height: number = getElementHeightWithMargin(step);
                step.style.top = currentTopPosition + "px";
                layout.rows.push(step);
                layout.tops.push(currentTopPosition);
                layout.heights.push(height);
                // read right after getElementHeightWithMargin(): no new style or layout calculation
                const barTop: number = currentTopPosition + (parseInt(getComputedStyle(step).marginTop, 10) || 0);
                layout.barTops.push(barTop);
                layout.barBottoms.push(barTop + Math.round(ElementUtil.getHeight(step)));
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
     * Draws all hierarchy lines as one SVG path behind the steps, and the dots
     * where hidden lines enter the child steps as another one over the steps.
     * X is in percents of the content width (as the steps' left), y in pixels.
     */
    private updateHierarchyLines() {
        const lines = this._hierarchyLines;
        const dots = this._hierarchyDots;
        if (!lines || !dots || !this.hierarchyLinesVisible || !this._rowLayout) {
            return;
        }
        const height: number = this._rowLayout.heights.reduce((sum, h) => sum + h, 0);
        const paths = this.buildHierarchyPaths();
        [[lines, paths.lines], [dots, paths.dots]].forEach(([svg, d]: [SVGSVGElement, string]) => {
            svg.setAttribute('viewBox', `0 0 100 ${height || 1}`);
            svg.style.height = height + 'px';
            svg.style.transform = `translateX(${GanttStepsBase.HIERARCHY_LINE_INSET}px)`;
            svg.firstElementChild.setAttribute('d', d);
            svg.style.removeProperty('display');
        });
    }

    /*
     * Paths of the lines from each parent to its child rows: a vertical line
     * down from the parent's start to the last child, and a horizontal line to
     * the start of each child that starts at another time. Only children in
     * the rows right below the parent (with its other descendants) are
     * connected, as they are dragged with it.
     *
     * A child over the vertical line hides the line's end. The line is seen
     * entering it from above, unless the bar above covers the line too and
     * there's no space between them: then a dot is drawn at the point the line
     * enters the child. Dots are zero length lines with round caps, as circles
     * would be scaled with the x axis.
     *
     * The vertical line of a child starting with its parent would overlap the
     * parent's line: it's moved next to it.
     */
    private buildHierarchyPaths(): { lines: string, dots: string } {
        const { rows, tops, heights, barTops, barBottoms } = this._rowLayout;
        const hidden: Set<GanttStepElement> = this.getRowsHiddenFromHierarchyLines();
        const contentWidth: number = this.getContentWidth();
        // pixels in percents of the content width
        const px = (value: number) => contentWidth > 0 ? value * 100 / contentWidth : 0;
        // the lines are shifted right by the inset
        const inset: number = px(GanttStepsBase.HIERARCHY_LINE_INSET);
        const spacing: number = px(GanttStepsBase.HIERARCHY_LINE_SPACING);
        const round = (v: number) => Math.round(v * 1000) / 1000;
        const percent = (value: string) => value?.endsWith('%') ? parseFloat(value) : NaN;
        // x is unknown until the step is positioned in percents
        const left = (row: GanttStepElement) => percent(row.stepLeft);
        const covers = (row: GanttStepElement, x: number) => left(row) <= x && x <= left(row) + percent(row.stepWidth);
        /* A parent with its vertical line (x, top to bottom) and the indexes of its child rows. */
        type Parent = { uid: string, parent: Parent, x: number, top: number, bottom: number, children: Array<number> };
        const parents: Array<Parent> = [];
        const open: Array<Parent> = [];
        rows.forEach((row, i) => {
            if (hidden.has(row)) {
                return;
            }
            const parentUid: string = row.parentUid || null;
            while (open.length > 0 && open[open.length - 1].uid !== parentUid) {
                open.pop();
            }
            const x: number = round(left(row));
            const parent: Parent = open[open.length - 1];
            if (parent && !isNaN(parent.x) && !isNaN(x)) {
                parent.children.push(i);
                parent.bottom = tops[i] + heights[i] / 2;
            }
            if (row.uid) {
                const node: Parent = { uid: row.uid, parent, x, top: barBottoms[i], bottom: barBottoms[i], children: [] };
                parents.push(node);
                open.push(node);
            }
        });
        let lines: string = '';
        let dots: string = '';
        // ancestors first: a line overlapping an ancestor's line is moved next to it, on the right
        parents.filter(parent => parent.children.length > 0).forEach(parent => {
            let moved: boolean = true;
            while (moved) {
                moved = false;
                for (let ancestor = parent.parent; ancestor; ancestor = ancestor.parent) {
                    if (ancestor.children.length > 0 && ancestor.top < parent.bottom && parent.top < ancestor.bottom
                        && Math.abs(parent.x - ancestor.x) < spacing - 0.0005) {
                        parent.x = round(ancestor.x + spacing);
                        moved = true;
                    }
                }
            }
            const x: number = parent.x;
            if (parent.bottom > parent.top) {
                lines += `M${x} ${parent.top}V${parent.bottom}`;
            }
            parent.children.forEach(i => {
                const childX: number = round(left(rows[i]));
                const middle: number = tops[i] + heights[i] / 2;
                if (childX !== x) {
                    // to the left for a child starting before the line, partly behind the child
                    lines += `M${x} ${middle}H${childX}`;
                }
                if (i > 0 && covers(rows[i], x + inset) && covers(rows[i - 1], x + inset)
                    && barTops[i] - barBottoms[i - 1] < GanttStepsBase.HIERARCHY_LINE_MIN_VISIBLE) {
                    dots += `M${x} ${barTops[i]}h0`;
                }
            });
        });
        return { lines, dots };
    }
}