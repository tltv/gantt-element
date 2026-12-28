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
    /* Measured when the lines are first drawn for the layout. */
    bars?: BarOffsets,
};

/* Tops and bottoms of the rows' bars, relative to the tops of the rows. */
type BarOffsets = { tops: Array<number>, bottoms: Array<number> };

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
    @query('#dragged-hierarchy-lines') private _draggedHierarchyLines: SVGSVGElement;
    @query('#dragged-hierarchy-dots') private _draggedHierarchyDots: SVGSVGElement;

    /* Pixels the hierarchy lines start inside the parent's bar, and end inside the child's. */
    private static readonly HIERARCHY_LINE_INSET = 8;
    /* A line entering a child from above is drawn as a dot when less of it than this (pixels) is left between the bars. */
    private static readonly HIERARCHY_LINE_MIN_VISIBLE = 2;
    /* Pixels between the vertical lines of a step and its ancestor, when they would overlap. */
    private static readonly HIERARCHY_LINE_SPACING = 4;
    /* Two vertical lines in the same column are told apart only with at least this many pixels of a visible gap between them. */
    private static readonly HIERARCHY_LINE_MIN_GAP = 8;
    /* Colors of the lines, one path each: the line color and the colors of the lines moved next to other lines. */
    private static readonly HIERARCHY_LINE_COLORS = 5;

    protected updated(changedProperties: PropertyValues) {
        super.updated(changedProperties);
        if (changedProperties.has('hierarchyLinesVisible')) {
            if (this.hierarchyLinesVisible) {
                this._requestHierarchyLinesUpdate();
            } else {
                this.getHierarchyLayers().forEach(svg => svg?.style.setProperty('display', 'none'));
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

    /**
     * Index of the row at the given y-position (relative to the content), or
     * null below the rows. Margins of a step belong to its row.
     */
    protected findStepIndexAt(topY: number): number | null {
        const layout: RowLayout | null = this._rowLayout;
        const index: number = layout ? layout.tops.findIndex((top, i) => topY >= top && topY < top + layout.heights[i]) : -1;
        return index < 0 ? null : index;
    }

    /** Step of the given row, in the order last laid out. */
    protected getRowStepAt(index: number | null): GanttStepElement | null {
        return this._rowLayout?.rows[index] ?? null;
    }

    /** Top and height (incl. margins) of the given row in pixels, relative to the content. */
    protected getRowBounds(index: number): { top: number, height: number } | null {
        const layout: RowLayout | null = this._rowLayout;
        return layout?.rows[index] ? { top: layout.tops[index], height: layout.heights[index] } : null;
    }

    /** Sub-step or step of the given row whose bar is at the viewport point, or null when the point is on the background. */
    protected findStepInRowAt(row: GanttStepElement | null, clientX: number, clientY: number): GanttStepElement | null {
        if (!row) {
            return null;
        }
        // the last one is on top
        const candidates = [row, ...Array.from(row.querySelectorAll<GanttStepElement>('gantt-step-element'))].reverse();
        return candidates.find(step => {
            const { left, right, top, bottom } = step.getBoundingClientRect();
            return clientX >= left && clientX < right && clientY >= top && clientY < bottom;
        }) ?? null;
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
        const layout: RowLayout = { rows: [], tops: [], heights: [] };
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

    /*
     * Rows of a branch dragged over the other rows, the dragged step first.
     * Their lines are drawn over the other rows. Empty when not dragging.
     */
    protected getDraggedHierarchyRows(): Array<GanttStepElement> {
        return [];
    }

    /* Uid of the parent the dragged step is connected to while dragging, null for none. */
    protected getDraggedHierarchyParentUid(): string {
        return null;
    }

    private getHierarchyLayers(): Array<SVGSVGElement> {
        return [this._hierarchyLines, this._hierarchyDots, this._draggedHierarchyLines, this._draggedHierarchyDots];
    }

    /*
     * Draws all hierarchy lines as one SVG path behind the steps, and the dots
     * where hidden lines enter the child steps as another one over the steps.
     * A dragged branch gets its own two paths, drawn with the dragged rows.
     * The dragged step is connected to its parent with the other rows, as
     * after the drop, but its dot is drawn over it.
     * X is in percents of the content width (as the steps' left), y in pixels.
     */
    private updateHierarchyLines() {
        const layers: Array<SVGSVGElement> = this.getHierarchyLayers();
        if (layers.some(svg => !svg) || !this.hierarchyLinesVisible || !this._rowLayout) {
            return;
        }
        const rows: Array<GanttStepElement> = this._rowLayout.rows;
        const draggedRows: Array<GanttStepElement> = this.getDraggedHierarchyRows();
        const dragged: Set<GanttStepElement> = new Set(draggedRows);
        const draggedStep: number = draggedRows.length > 0 ? rows.indexOf(draggedRows[0]) : -1;
        // last row of the dragged branch: the row above the next row of the others
        const draggedLast: number = draggedRows.length > 0 ? rows.indexOf(draggedRows[draggedRows.length - 1]) : -1;
        const indexes: Array<number> = rows.map((_, i) => i);
        // measured once per layout, when first drawn: all reads together, after the frame's style changes
        if (!this._rowLayout.bars) {
            const measured: BarOffsets = { tops: [], bottoms: [] };
            rows.forEach(row => {
                const top: number = parseInt(getComputedStyle(row).marginTop, 10) || 0;
                measured.tops.push(top);
                measured.bottoms.push(top + Math.round(ElementUtil.getHeight(row)));
            });
            this._rowLayout.bars = measured;
        }
        const bars: BarOffsets = this._rowLayout.bars;
        const others = this.buildHierarchyPaths(indexes.filter(i => !dragged.has(rows[i]) || i === draggedStep), bars,
            draggedStep, this.getDraggedHierarchyParentUid(), draggedLast);
        const branch = this.buildHierarchyPaths(indexes.filter(i => dragged.has(rows[i])), bars);
        const height: number = this._rowLayout.heights.reduce((sum, h) => sum + h, 0);
        const draggedDots: Array<string> = branch.dots.map((d, color) => d + others.draggedStepDots[color]);
        [others.lines, others.dots, branch.lines, draggedDots].forEach((paths, i) => {
            const svg: SVGSVGElement = layers[i];
            svg.setAttribute('viewBox', `0 0 100 ${height || 1}`);
            svg.style.height = height + 'px';
            svg.style.transform = `translateX(${GanttStepsBase.HIERARCHY_LINE_INSET}px)`;
            // a path for each color
            paths.forEach((d, color) => svg.children[color].setAttribute('d', d));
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
     * enters the child. A dot is drawn there also when the line goes on below
     * the child, as it would look like passing behind it, as it does behind
     * steps that are not children. Dots are zero length lines with round caps, as circles
     * would be scaled with the x axis.
     *
     * Vertical lines in the same column look like one line when they run past
     * the same rows (a child starting with its parent), or when one ends above
     * the other's start with only bars in between (e.g. a parent's line ending
     * in its last child, whose own line starts below it): the lower one is
     * moved next to the other.
     *
     * Drawn for the rows with the given indexes in the row layout, at their
     * current positions: rows and steps being dragged are positioned with
     * 'top', and 'left' and 'width' in pixels. The dragged step, if given, is
     * connected to the given parent, and its dot is returned separately. Its
     * branch is left out, but its last row is above the row after the step.
     */
    private buildHierarchyPaths(indexes: Array<number>, bars: BarOffsets,
        draggedStep: number = -1, draggedStepParentUid: string = null, draggedLast: number = draggedStep)
        : { lines: Array<string>, dots: Array<string>, draggedStepDots: Array<string> } {
        const { rows, heights } = this._rowLayout;
        const tops = (i: number) => parseFloat(rows[i].style.top) || 0;
        const barTops = (i: number) => tops(i) + bars.tops[i];
        const barBottoms = (i: number) => tops(i) + bars.bottoms[i];
        const contentWidth: number = this.getContentWidth();
        // pixels in percents of the content width
        const px = (value: number) => contentWidth > 0 ? value * 100 / contentWidth : 0;
        // the lines are shifted right by the inset
        const inset: number = px(GanttStepsBase.HIERARCHY_LINE_INSET);
        const spacing: number = px(GanttStepsBase.HIERARCHY_LINE_SPACING);
        const round = (v: number) => Math.round(v * 1000) / 1000;
        const percent = (value: string) => value?.endsWith('%') ? parseFloat(value) : NaN;
        // set in pixels while dragged, otherwise from the step's percents; x is unknown until positioned in percents
        const current = (value: string, stepValue: string) => value.endsWith('px') ? px(parseFloat(value)) : percent(value || stepValue);
        const left = (row: GanttStepElement) => current(row.style.left, row.stepLeft);
        const covers = (row: GanttStepElement, x: number) => left(row) <= x && x <= left(row) + current(row.style.width, row.stepWidth);
        /* A parent with its vertical line (x, top to bottom) and the indexes of its child rows. */
        type Parent = { uid: string, parent: Parent, x: number, top: number, bottom: number, children: Array<number>, position: number, moves: number };
        const parents: Array<Parent> = [];
        const open: Array<Parent> = [];
        // the given rows from the top as shown: a step dragged without liveRowReordering is out of the layout order
        const shown: Array<number> = [...indexes].sort((a, b) => tops(a) - tops(b));
        const shownPosition: Map<number, number> = new Map(shown.map((i, n) => [i, n]));
        // index of the row above each row, among the given ones
        const previous: Map<number, number> = new Map();
        indexes.forEach((i, n) => {
            const row: GanttStepElement = rows[i];
            if (n > 0) {
                previous.set(i, indexes[n - 1] === draggedStep ? draggedLast : indexes[n - 1]);
            }
            const parentUid: string = (i === draggedStep ? draggedStepParentUid : row.parentUid) || null;
            while (open.length > 0 && open[open.length - 1].uid !== parentUid) {
                open.pop();
            }
            const x: number = round(left(row));
            const parent: Parent = open[open.length - 1];
            if (parent && !isNaN(parent.x) && !isNaN(x)) {
                parent.children.push(i);
                // a step dragged above its parent (without liveRowReordering) is reached upwards
                const middle: number = tops(i) + heights[i] / 2;
                parent.top = Math.min(parent.top, middle);
                parent.bottom = Math.max(parent.bottom, middle);
            }
            if (row.uid) {
                const node: Parent = { uid: row.uid, parent, x, top: barBottoms(i), bottom: barBottoms(i), children: [], position: shownPosition.get(i), moves: 0 };
                parents.push(node);
                open.push(node);
            }
        });
        // a path for each color
        const colors = () => new Array<string>(GanttStepsBase.HIERARCHY_LINE_COLORS).fill('');
        const lines: Array<string> = colors();
        const dots: Array<string> = colors();
        const draggedStepDots: Array<string> = colors();
        /*
         * Whether the bars between the given y coordinates hide a vertical line
         * at x, except for less than the minimum gap. The rows are walked up
         * from the given position among the rows as shown.
         */
        const hiddenBetween = (x: number, from: number, to: number, position: number): boolean => {
            let covered: number = 0;
            for (let n = position; n >= 0; n--) {
                const i: number = shown[n];
                if (barBottoms(i) <= from) {
                    break;
                }
                if (covers(rows[i], x + inset)) {
                    covered += Math.max(0, Math.min(to, barBottoms(i)) - Math.max(from, barTops(i)));
                }
            }
            return (to - from) - covered < GanttStepsBase.HIERARCHY_LINE_MIN_GAP;
        };
        /*
         * Whether the vertical lines of the parents would look like one: in the
         * same column, running past the same rows, or one ending above where the
         * other one starts with only bars in between.
         */
        const merged = (parent: Parent, earlier: Parent): boolean => {
            if (Math.abs(parent.x - earlier.x) >= spacing - 0.0005) {
                return false;
            }
            if (earlier.top < parent.bottom && parent.top < earlier.bottom) {
                return true;
            }
            return earlier.bottom <= parent.top && hiddenBetween(parent.x, earlier.bottom, parent.top, parent.position);
        };
        /*
         * From the top: a line that would look like the same line as one above
         * it is moved next to it, on the right. Each move takes the next color, so
         * that the next columns differ; after the last color the first one again.
         * The placed lines are kept in columns of the spacing's width, so that
         * only the lines in the columns next to a line's x are compared with it.
         */
        const placed: Map<number, Array<{ parent: Parent, order: number }>> = new Map();
        const column = (x: number) => spacing > 0 ? Math.floor(x / spacing) : 0;
        // the placed lines that may be within the spacing from x, in the order placed
        const near = (x: number) => [-1, 0, 1].flatMap(d => placed.get(column(x) + d) ?? []).sort((a, b) => a.order - b.order);
        let placedCount: number = 0;
        parents.filter(parent => parent.children.length > 0).forEach(parent => {
            let moved: boolean = true;
            while (moved) {
                moved = false;
                // as when comparing with all the placed lines in order: after a move, the ones placed later
                let candidates = near(parent.x);
                for (let n = 0; n < candidates.length; n++) {
                    const earlier = candidates[n];
                    if (merged(parent, earlier.parent)) {
                        parent.x = round(earlier.parent.x + spacing);
                        parent.moves = earlier.parent.moves + 1;
                        moved = true;
                        candidates = near(parent.x).filter(c => c.order > earlier.order);
                        n = -1;
                    }
                }
            }
            const key: number = column(parent.x);
            if (!placed.has(key)) {
                placed.set(key, []);
            }
            placed.get(key).push({ parent, order: placedCount++ });
            const x: number = parent.x;
            const color: number = parent.moves % GanttStepsBase.HIERARCHY_LINE_COLORS;
            if (parent.bottom > parent.top) {
                lines[color] += `M${x} ${parent.top}V${parent.bottom}`;
            }
            parent.children.forEach(i => {
                const childX: number = round(left(rows[i]));
                const middle: number = tops(i) + heights[i] / 2;
                if (childX !== x) {
                    // to the left for a child starting before the line, partly behind the child
                    lines[color] += `M${x} ${middle}H${childX}`;
                }
                const above: number = previous.get(i);
                // right below the bar above: a dragged step may be anywhere
                const hiddenAbove: boolean = above !== undefined && covers(rows[above], x + inset)
                    && Math.abs(barTops(i) - barBottoms(above)) < GanttStepsBase.HIERARCHY_LINE_MIN_VISIBLE;
                // the line goes on below the child: it would look like passing behind it
                const passesThrough: boolean = parent.top < barTops(i) && barBottoms(i) < parent.bottom;
                if (covers(rows[i], x + inset) && (hiddenAbove || passesThrough)) {
                    if (i === draggedStep) {
                        draggedStepDots[color] += `M${x} ${barTops(i)}h0`;
                    } else {
                        dots[color] += `M${x} ${barTops(i)}h0`;
                    }
                }
            });
        });
        return { lines, dots, draggedStepDots };
    }
}