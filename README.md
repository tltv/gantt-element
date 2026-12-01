Gantt LitElement TypeScript web component

Partly migrated from GWTGantt widget for Gantt component (Java/Vaadin Framework 8).

Supported `resolution` values: `Hour`, `Day`, `Week`, `Month` and `Year`.
`Month` and `Year` need a `tltv-timeline-element` version that supports them.
In these resolutions the timeline blocks have different widths (months and
years are not all the same length), so the background grid is hidden.

Guide to how to use LitElements:
https://lit-element.polymer-project.org/guide/use

