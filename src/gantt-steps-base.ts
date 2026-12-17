import { LitElement } from 'lit';
import { query } from 'lit/decorators.js';
import { GanttStepElement } from './gantt-step-element.js';
import { GanttSubStepsBase } from './gantt-substeps-base.js';
import * as ElementUtil from 'tltv-timeline-element/dist/src/util/elementUtil.js';
import 'tltv-timeline-element/dist/src/timeline-element.js';
import { GanttScrollerMixin } from './gantt-scroller-mixin.js';
import {getElementHeightWithMargin, logDebug} from "./util/ganttUtil.js";

/** Public step access of the gantt. */
export interface GanttStepsInterface {
    getSteps(): Array<GanttStepElement>;
}

export class GanttStepsBase extends GanttScrollerMixin(LitElement) implements GanttStepsInterface {

    protected _steps: Array<GanttStepElement> = [];
    
    @query('#gantt-container') protected _ganttContainer: HTMLDivElement;
    @query('#content') protected _content: HTMLDivElement;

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
        this._steps.forEach((step, index) => step.position = index);
        this.initStepsYPosition();
        logDebug(this, `GanttElement.handleSlotchange ended with ${this._steps.length} step(s)`);
    }

    protected findStepIndexAt(topY: number): number {
        let step: GanttStepElement;
        for (let index = 0; index < this._steps.length; index++) {
            step = this._steps[index];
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
        const startIndex: number = this._steps.indexOf(startFromStep);
        let stepCandidate: GanttStepElement;
        let i: number = startIndex;
        if (deltay > 0) {
            i++;
            for (; i < this._steps.length; i++) {
                stepCandidate = this._steps[i];
                if (this.isBetween(newY, this.getOffsetTop(stepCandidate),
                    (this.getOffsetTop(stepCandidate) + stepCandidate.offsetHeight))) {
                    return stepCandidate;
                }
            }
        } else if (deltay < 0) {
            i--;
            for (; i >= 0; i--) {
                stepCandidate = this._steps[i];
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
        setTimeout(() => this.updateStepsYPosition(this._steps), 0);
    }

    /** Sets the top positions of the given steps, in the given row order. */
    protected updateStepsYPosition(steps: Array<GanttStepElement>) {
        let currentTopPosition: number = 0;
        steps.forEach((step) => {
            if (!step.substep) {
                step.style.top = currentTopPosition + "px";
                currentTopPosition += getElementHeightWithMargin(step);
            }
        });
    }
}