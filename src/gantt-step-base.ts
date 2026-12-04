import { LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { toDate, format, formatInTimeZone } from 'date-fns-tz';
import { DEFAULT_ZONE } from './util/ganttUtil.js';

export class GanttStepBase extends LitElement {

    @property({ reflect: true }) public caption: string;
    /* Step level 'resizable' property. Gantt level 'resizableSteps' overrides this, but this property should always keep "user's" value. */
    @property({ reflect: true, type: Boolean }) public resizable: boolean = true;
    @property({ reflect: true, type: Boolean }) public movable: boolean = true;
    /* Unique id. if not given, uid will match position automatically. Substep gets prefix from owner uid: <owner.uid>-<uid> */
    @property() public uid: string;

    /*
     * Inclusive start Date (millisecond accuracy).
     * The 'start' attribute ("yyyy-MM-ddTHH:mm:ss") is interpreted in the owning gantt's time zone ('zone'),
     * not in the browser's local time zone. Attribute is kept in sync with the property (reflected).
     */
    @property({ attribute: false })
    public start: Date;
    /* Inclusive end Date (millisecond accuracy). Attribute handling is the same as with 'start'. */
    @property({ attribute: false })
    public end: Date;

    private static readonly DATE_ATTRIBUTES = ['start', 'end'];
    private static readonly DATE_FORMAT = "yyyy-MM-dd'T'HH:mm:ss";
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
    public refreshZone() {
        const zone = this.getZone();
        GanttStepBase.DATE_ATTRIBUTES.forEach(name => {
            const parsed = this._parsedDates[name];
            if (parsed && parsed.date === (this as any)[name]) {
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
        if (GanttStepBase.DATE_ATTRIBUTES.indexOf(name) >= 0 && value !== this._reflectedDateAttrs[name]) {
            this.parseDateAttribute(name, value);
        }
    }

    updated(changedProperties: any) {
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
    public getZone(): string {
        const gantt: any = this.closest('gantt-element');
        if (!gantt) {
            return undefined;
        }
        return gantt.zone || gantt.getAttribute('zone') || DEFAULT_ZONE;
    }

    private parseDateAttribute(name: string, value: string) {
        const zone = this.getZone();
        const date = (value) ? toDate(value, zone ? { timeZone: zone } : undefined) : null;
        this._parsedDates[name] = { date, zone };
        (this as any)[name] = date;
    }

    private reflectDateAttribute(name: string) {
        const date: Date = (this as any)[name];
        let value: string = null;
        if (date instanceof Date && !isNaN(date.getTime())) {
            const zone = this.getZone();
            value = zone ? formatInTimeZone(date, zone, GanttStepBase.DATE_FORMAT) : format(date, GanttStepBase.DATE_FORMAT);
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

    @property() public backgroundColor = "#fff";
    @property() public stepWidth = "0px";
    @property() public stepLeft = "0px";
    @property() public stepHeight = "30px";
    @property() public position: number;
    @property({ reflect: true, type: Boolean }) public resizing: boolean;
    @property({ reflect: true, type: Boolean }) public moving: boolean;
    /* Should be in sync with Gantt's 'resizableSteps' property. */
    @property({ reflect: true, type: Boolean }) public resizableSteps: boolean = true;

    protected updateLeft() {
        this.style.setProperty('--gantt-step-left', this.stepLeft);
        this.style.removeProperty("left");
        this.style.removeProperty('visibility');
    }

    protected updateWidth() {
        this.style.setProperty('--gantt-step-width', this.stepWidth);
        this.style.removeProperty("width");
    }

    public getStepHeight(): number {
        return parseInt(this.stepHeight, 10);
    }
}