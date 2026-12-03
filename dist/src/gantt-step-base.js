var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { toDate, format, formatInTimeZone } from 'date-fns-tz';
import { DEFAULT_ZONE } from './util/ganttUtil';
export class GanttStepBase extends LitElement {
    constructor() {
        super(...arguments);
        /* Step level 'resizable' property. Gantt level 'resizableSteps' overrides this, but this property should always keep "user's" value. */
        this.resizable = true;
        this.movable = true;
        /* Attribute values last written by this element itself, to ignore them in attributeChangedCallback. */
        this._reflectedDateAttrs = {};
        /* Dates parsed from attributes and the zone used for parsing; used to re-parse when the gantt's zone becomes known. */
        this._parsedDates = {};
        this.backgroundColor = "#fff";
        this.stepWidth = "0px";
        this.stepLeft = "0px";
        this.stepHeight = "30px";
        /* Should be in sync with Gantt's 'resizableSteps' property. */
        this.resizableSteps = true;
    }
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
     * Only for dates that came from attributes; Date objects given directly as properties are kept as they are.
     */
    refreshZone() {
        const zone = this.getZone();
        GanttStepBase.DATE_ATTRIBUTES.forEach(name => {
            const parsed = this._parsedDates[name];
            if (parsed && parsed.date === this[name] && parsed.zone !== zone) {
                this.parseDateAttribute(name, this.getAttribute(name));
            }
        });
    }
    attributeChangedCallback(name, oldValue, value) {
        super.attributeChangedCallback(name, oldValue, value);
        if (GanttStepBase.DATE_ATTRIBUTES.indexOf(name) >= 0 && value !== this._reflectedDateAttrs[name]) {
            this.parseDateAttribute(name, value);
        }
    }
    updated(changedProperties) {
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
    getZone() {
        const gantt = this.closest('gantt-element');
        if (!gantt) {
            return undefined;
        }
        return gantt.zone || gantt.getAttribute('zone') || DEFAULT_ZONE;
    }
    parseDateAttribute(name, value) {
        const zone = this.getZone();
        const date = (value) ? toDate(value, zone ? { timeZone: zone } : undefined) : null;
        this._parsedDates[name] = { date, zone };
        this[name] = date;
    }
    reflectDateAttribute(name) {
        const date = this[name];
        let value = null;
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
        }
        else {
            this.setAttribute(name, value);
        }
        delete this._reflectedDateAttrs[name];
    }
    updateLeft() {
        this.style.setProperty('--gantt-step-left', this.stepLeft);
        this.style.removeProperty("left");
        this.style.removeProperty('visibility');
    }
    updateWidth() {
        this.style.setProperty('--gantt-step-width', this.stepWidth);
        this.style.removeProperty("width");
    }
    getStepHeight() {
        return parseInt(this.stepHeight, 10);
    }
}
GanttStepBase.DATE_ATTRIBUTES = ['start', 'end'];
GanttStepBase.DATE_FORMAT = "yyyy-MM-dd'T'HH:mm:ss";
__decorate([
    property({ reflect: true })
], GanttStepBase.prototype, "caption", void 0);
__decorate([
    property({ reflect: true, type: Boolean })
], GanttStepBase.prototype, "resizable", void 0);
__decorate([
    property({ reflect: true, type: Boolean })
], GanttStepBase.prototype, "movable", void 0);
__decorate([
    property()
], GanttStepBase.prototype, "uid", void 0);
__decorate([
    property({ attribute: false })
], GanttStepBase.prototype, "start", void 0);
__decorate([
    property({ attribute: false })
], GanttStepBase.prototype, "end", void 0);
__decorate([
    property()
], GanttStepBase.prototype, "backgroundColor", void 0);
__decorate([
    property()
], GanttStepBase.prototype, "stepWidth", void 0);
__decorate([
    property()
], GanttStepBase.prototype, "stepLeft", void 0);
__decorate([
    property()
], GanttStepBase.prototype, "stepHeight", void 0);
__decorate([
    property()
], GanttStepBase.prototype, "position", void 0);
__decorate([
    property({ reflect: true, type: Boolean })
], GanttStepBase.prototype, "resizing", void 0);
__decorate([
    property({ reflect: true, type: Boolean })
], GanttStepBase.prototype, "moving", void 0);
__decorate([
    property({ reflect: true, type: Boolean })
], GanttStepBase.prototype, "resizableSteps", void 0);
//# sourceMappingURL=gantt-step-base.js.map