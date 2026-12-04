import { LitElement } from 'lit';
import { Constructor } from './util/mixin.js';
import { query } from 'lit/decorators.js';
import { TimelineElement } from 'tltv-timeline-element/dist/src/timeline-element.js';
import { whenReady } from './util/ganttUtil.js';


export interface GanttTimelineInterface {
    /** @internal */
    _timeline: TimelineElement;
    
    getTimeline(): Promise<TimelineElement>;
    /** @internal */
    getTimeZone(): string;
}

export const GanttTimelineMixin = <T extends Constructor<LitElement>>(base: T) => {
    class GanttTimelineMixin extends base implements GanttTimelineInterface {

        /** @internal */
        @query('#timeline')
        _timeline: TimelineElement;

        /** Resolves to the `<timeline-element>` inside the gantt once it is rendered. */
        public async getTimeline(): Promise<TimelineElement> {
            await whenReady(() => this._timeline);
            return this._timeline;
        }

        /** @internal */
        public getTimeZone(): string {
            return this._timeline.getAttribute("timezone");
        }
    }
    return GanttTimelineMixin as Constructor<GanttTimelineInterface> & T;
};