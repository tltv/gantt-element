import { LitElement, PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { DEFAULT_ZONE, formatDateTime, parseDateTime } from './util/ganttUtil.js';
import { trueUnlessFalse } from './util/converters.js';

/* Step attributes holding dates: wall times in the gantt's time zone. */
type DateAttribute = 'start' | 'end';

function isDateAttribute(name: string): name is DateAttribute {
    return name === 'start' || name === 'end';
}

export class GanttStepBase extends LitElement {

    /** Text shown in the step. */
    @property({ reflect: true }) public caption: string;
    /** The step can be resized, if the gantt allows it (`resizableSteps`). Disable with `resizable="false"`. */
    @property({ reflect: true, converter: trueUnlessFalse }) public resizable: boolean = true;
    /** The step can be moved, if the gantt allows it. Disable with `movable="false"`. */
    @property({ reflect: true, converter: trueUnlessFalse }) public movable: boolean = true;
    /** Unique id used in event details. Defaults to the row position; sub-steps get `<owner uid>-<position>`. */
    @property() public uid: string;
    /**
     * Uid of the parent step in a tree of steps, e.g. a tree grid next to the
     * gantt. Rows of a branch (the step and its descendants right below it)
     * are dragged up and down together. Only for top-level steps.
     */
    @property({ reflect: true }) public parentUid: string;

    /**
     * Inclusive start. The `start` attribute ("yyyy-MM-ddTHH:mm:ss") is a wall
     * time in the gantt's time zone (`zone`) and is kept in sync with the property.
     */
    @property({ attribute: false })
    public start: Date;
    /** Inclusive end. The `end` attribute works the same way as `start`. */
    @property({ attribute: false })
    public end: Date;

    private static readonly DATE_ATTRIBUTES: readonly DateAttribute[] = ['start', 'end'];
    /* Attribute values last written by this element itself, to ignore them in attributeChangedCallback. */
    private _reflectedDateAttrs: { [name: string]: string } = {};
    /* Dates parsed from attributes and the zone used for parsing; used to re-parse when the gantt's zone becomes known. */
    private _parsedDates: { [name: string]: { date: Date, zone: string } } = {};

    static get observedAttributes() {
        return [...super.observedAttributes, ...GanttStepBase.DATE_ATTRIBUTES];
    }

    connectedCallback() {
        super.connectedCallback();
        // Attributes may have been parsed before the element was attached to a gantt (zone unknown at that time).
        this.refreshZone();
    }

    /*
     * Re-parses start/end attributes in the gantt's current zone, if they were parsed in another zone.
     * Date objects given directly as properties keep their instant; their attributes are reflected
     * again as wall times in the current zone.
     */
    /** @internal */
    refreshZone() {
        const zone = this.getZone();
        GanttStepBase.DATE_ATTRIBUTES.forEach(name => {
            const parsed = this._parsedDates[name];
            if (parsed && parsed.date === this[name]) {
                if (parsed.zone !== zone) {
                    this.parseDateAttribute(name, this.getAttribute(name));
                }
            } else if (this.hasUpdated) {
                this.reflectDateAttribute(name);
            }
        });
    }

    attributeChangedCallback(name: string, oldValue: string, value: string) {
        super.attributeChangedCallback(name, oldValue, value);
        if (isDateAttribute(name) && value !== this._reflectedDateAttrs[name]) {
            this.parseDateAttribute(name, value);
        }
    }

    protected updated(changedProperties: PropertyValues) {
        super.updated(changedProperties);
        GanttStepBase.DATE_ATTRIBUTES.forEach(name => {
            if (changedProperties.has(name)) {
                this.reflectDateAttribute(name);
            }
        });
    }

    /*
     * Time zone of the owning gantt element, or undefined (browser's local time zone) when not inside a gantt.
     * The gantt may not be upgraded yet (e.g. steps are defined before the gantt when the page is parsed
     * before the script runs), so fall back to its 'zone' attribute and then to the gantt's default zone.
     */
    private getZone(): string {
        const gantt = this.closest('gantt-element');
        if (!gantt) {
            return undefined;
        }
        // zone is undefined while the gantt element isn't upgraded yet
        return gantt.zone || gantt.getAttribute('zone') || DEFAULT_ZONE;
    }

    private parseDateAttribute(name: DateAttribute, value: string) {
        const zone = this.getZone();
        const date = (value) ? parseDateTime(value, zone) : null;
        this._parsedDates[name] = { date, zone };
        this[name] = date;
    }

    private reflectDateAttribute(name: DateAttribute) {
        const date: Date = this[name];
        let value: string = null;
        if (date instanceof Date && !isNaN(date.getTime())) {
            const zone = this.getZone();
            value = formatDateTime(date, zone);
        }
        if (value === this.getAttribute(name)) {
            return;
        }
        this._reflectedDateAttrs[name] = value;
        if (value === null) {
            this.removeAttribute(name);
        } else {
            this.setAttribute(name, value);
        }
        delete this._reflectedDateAttrs[name];
    }

    /** Background color of the step. */
    @property() public backgroundColor = "#fff";
    /** @internal */
    @property() stepWidth = "0px";
    /** @internal */
    @property() stepLeft = "0px";
    /** Height of the step. */
    @property() public stepHeight = "30px";
    /** @internal */
    @property({ attribute: false }) position: number;
    /** True while the step is being resized (read only). */
    @property({ reflect: true, type: Boolean }) public resizing: boolean;
    /** True while the step is being moved (read only). */
    @property({ reflect: true, type: Boolean }) public moving: boolean;
    /**
     * Read only: while the step is dragged with the gantt's `liveRowReordering`,
     * "child" when it would get a new parent, "root" when it would become a
     * top-level step. Not set otherwise.
     */
    @property({ reflect: true, attribute: 'new-parent' }) public newParent: 'child' | 'root';
    /* Should be in sync with Gantt's 'resizableSteps' property. */
    /** @internal */
    @property({ reflect: true, converter: trueUnlessFalse }) resizableSteps: boolean = true;

    protected updateLeft() {
        this.style.setProperty('--gantt-step-left', this.stepLeft);
        this.style.removeProperty("left");
        this.style.removeProperty('visibility');
    }

    protected updateWidth() {
        this.style.setProperty('--gantt-step-width', this.stepWidth);
        this.style.removeProperty("width");
    }

    /** @internal */
    getStepHeight(): number {
        return parseInt(this.stepHeight, 10);
    }
}