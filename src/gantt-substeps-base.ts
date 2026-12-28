import { PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { GanttStepElement } from './gantt-step-element.js';
import { GanttStepBase } from './gantt-step-base.js';
import { logDebug } from './util/ganttUtil.js';
import * as ElementUtil from 'tltv-timeline-element/dist/src/util/elementUtil.js';
import { TimelineElement } from 'tltv-timeline-element/dist/src/timeline-element.js';


export class GanttSubStepsBase extends GanttStepBase {

    /** True when the step is a sub-step inside another step (read only). */
    @property({ attribute: false }) public substep: boolean = false;
    /** The step that contains this sub-step (read only). */
    @property({ attribute: false }) public owner: GanttStepElement;

    protected _substeps: Array<GanttStepElement> = [];

    constructor() {
        super();
    }

    protected firstUpdated(changedProperties: PropertyValues) {
        super.firstUpdated(changedProperties);
        this._setupForSubStep();
    }

    protected handleSlotchange(e: Event) {
        // handleSlotchange is called before substep's firstUpdated
        const slot: HTMLSlotElement = <HTMLSlotElement>e.target;
        this._substeps = slot.assignedElements({ flatten: true })
                            .filter(element => element instanceof GanttStepElement)
                            .map(element => <GanttStepElement>element);
        this._substeps.forEach((substep, index) => {
            substep._setupForSubStep();
            substep.position = index;
        });
        if(!this._substeps.length) {
            this._setupForSubStep();
        }
        (this.closest('gantt-element') as unknown as { _syncKeyboardFocus?: () => void })?._syncKeyboardFocus?.();
        logDebug(this, `GanttSubStepsBase.handleSlotchange ended with ${this._substeps.length} step(s)`);
    }

    _setupForSubStep() {
        const parent = this.parentElement;
        this.substep = parent instanceof GanttStepElement;
        if (parent instanceof GanttStepElement) {
            this.classList.add("substep");
            this.owner = parent;
            this.owner.classList.add("has-sub-steps");
        } else {
            this.classList.remove("has-sub-steps");
        }
    }

    protected async calculateSubStepLeft(timeline: TimelineElement) {
        await this.owner.updateComplete;
        const ownerStepWidth: number = ElementUtil.getWidth(this.owner);
        return timeline.getLeftPositionPercentageStringForDateRange(this.start, ownerStepWidth, this.owner.start, this.owner.end);
    }

    protected async calculateSubStepWidth(timeline: TimelineElement) {
        await this.owner.updateComplete;
        const range: number = this.owner.end.getTime() - this.owner.start.getTime();
        return timeline.getWidthPercentageStringForDateIntervalForRange(this.end.getTime() - this.start.getTime(), range);
    }

    /** Whether the step contains sub-steps. */
    public hasSubSteps() {
        return this.classList.contains("has-sub-steps");
    }

    /** The sub-steps of the step. */
    public getSubSteps(): Array<GanttStepElement> {
        return this._substeps;
    }
}