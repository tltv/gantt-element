# Changelog

All notable changes to `tltv-gantt-element` are documented here. The format
is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.1.6] - 2026-12-28

### Added

- `getTargetAt(clientX, clientY)`: row, step and date at a point, e.g. for a
  context menu.
- `index`, `rowUid` and `date` in `ganttStepClick` details, `rowUid` in
  `ganttBackgroundClick` details.
- `clickCount` in click event details, `2` for a double click.
- Keyboard navigation: focus rows and steps, and move and resize steps with the
  keyboard. Turn on with `keyboardnavigation`, change the keys with `keyBindings`.

### Fixed

- `ganttBackgroundClick` between two rows no longer has a `null` index.

## [1.1.5] - 2026-12-25

### Added

- `parentUid` step property: a step dragged to another row takes its child
  rows along.
- `liveRowReordering` option: while a step is dragged to another row, the
  other rows make room for it, and a new parent of the step is highlighted.
- `newParentUid` in `ganttStepMove` details with `liveRowReordering`.
- A dragged step with child rows is outlined together with them.
- `hierarchyLinesVisible` option: lines show the tree of steps.

## [1.1.4] - 2026-12-18

### Fixed

- Step moved up to another row no longer flickers.
- With `posponedMoveDOMChanges`, sub-steps move with their step at once
  instead of flickering at their old dates.

## [1.1.3] - 2026-12-15

### Added

- `snapToResolution` option: moved and resized steps snap to the start of the
  nearest hour, day, week, month or year.
- `snapOffset` and `snapFunction` for adjusting the snapping points.

### Changed

- Requires `tltv-timeline-element` 1.1.5.

## [1.1.2] - 2026-12-09

### Added

- `getVisibleRange()` method for the visible part of the timeline.

### Changed

- Requires `tltv-timeline-element` 1.1.3.

### Fixed

- Sub-step dragged to another row is shown slightly offset from that row's
  step, consistently, and above it.
- Sub-steps no longer flicker when their owner step changes size.

## [1.1.1] - 2026-12-08

### Added

- `horizontalScrollbarHeight` property and `gantt-element-layout-change` event
  for aligning a panel next to the gantt.

### Fixed

- Vertical scroll bar no longer covers the end of the timeline, also after
  changing the resolution and with overlay scroll bars (e.g. Firefox).
- Horizontal overlay scroll bar (e.g. Firefox) no longer covers the last row.

## [1.1.0] - 2026-12-04

### Changed

- **`lit` is now a peer dependency** (`^2.8.0 || ^3.0.0`).
- Requires `tltv-timeline-element` 1.1.2.
- Diagnostic console logging is off by default.
- `monthNames` and `weekdayNames` are properties only, not attributes.
- **The public API is explicit:** members not listed in the README's API
  section are internal.
- Options that are on by default reflect `"false"` when turned off, instead of
  removing the attribute.

### Added

- `debug` attribute and property.
- TypeScript: `document.querySelector('gantt-element')` returns a `GanttElement`.
- API reference in the README.
- `alwaysShowHorizontalScrollbar` attribute and property.

### Fixed

- Moving a step by whole days reported times like 23:59:59.
- The gantt kept observing its size after it was removed from the page.
- Boolean attributes such as `movablesteps="false"` or `twelvehourclock="false"`
  did not turn the option off.

### Development

- Releases are published to npm from version tags by a GitHub workflow.

### Upgrading from 1.0.x

- Install `lit` if your project doesn't have it (npm 7 and later install it
  automatically).
- Set `monthNames` and `weekdayNames` as properties.
- Code that used undocumented members must switch to the public API. The
  Vaadin Gantt Flow add-on keeps working.
- CSS attribute selectors such as `[movablesteps]` now also match the value
  `"false"`.

## [1.0.37] - 2026-12-04

### Changed

- **Package is ES modules only** (`"type": "module"`) with an `exports` map;
  deep imports from `dist/src/*` keep working.
- `date-fns` and `date-fns-tz` are no longer dependencies.
- Step dates in an hour skipped by a DST switch move forward, and in a repeated
  hour resolve to the earlier time, like `java.time`.

### Added

- Custom Elements Manifest (`custom-elements.json`).

### Fixed

- Clicks, resizing and moving between rows were off inside a positioned or
  scrolled parent element.
- A long press on a step without moving threw an error.
- Moving a step slightly shortened it in Safari.
- A short touch drag was reported as a click and left the step out of place.
- Swiping up or down over a step could move the step instead of scrolling.
- Swiping sideways over a step did not scroll.
- In fast touch mode (`ignoreTouchTimeWindow` 0), swiping over a step did not
  always move it, and did not scroll when the step can't be moved.
- `backgroundgridenabled="false"` and `usealwayspxsizeinbackground="false"`
  did not turn the options off.
- `firstdayofweek` set as an attribute was a string.
- Step `start`/`end` attributes were not updated when the gantt's `zone`
  changed.
- `getTimeline()` could throw when the timeline was not ready yet.

### Development

- Real browser tests with Vitest and Playwright; Vite and `tsc` instead of
  Webpack; ESLint; CI for pull requests. `dist/` is no longer committed.

## [1.0.36] - 2026-12-03

### Changed

- Step `start`/`end` attributes are parsed and written in the gantt's time
  zone (`zone`) instead of the browser's.
- Requires `tltv-timeline-element` 1.0.26.

### Fixed

- Steps upgraded before the gantt element ignored the gantt's time zone.

## [1.0.35] - 2026-12-01

### Added

- `Month` and `Year` resolutions.

## [1.0.34] - 2026-11-30

### Added

- `currentTimeVisible`: highlights the current day in the timeline and shows
  the current time as a line.

## Earlier versions

Changes before 1.0.34 are not listed here; see the
[commit history](https://github.com/tltv/gantt-element/commits/master).

[Unreleased]: https://github.com/tltv/gantt-element/compare/v1.1.6...HEAD
[1.1.6]: https://github.com/tltv/gantt-element/compare/v1.1.5...v1.1.6
[1.1.5]: https://github.com/tltv/gantt-element/compare/v1.1.4...v1.1.5
[1.1.4]: https://github.com/tltv/gantt-element/compare/v1.1.3...v1.1.4
[1.1.3]: https://github.com/tltv/gantt-element/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/tltv/gantt-element/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/tltv/gantt-element/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/tltv/gantt-element/compare/v1.0.37...v1.1.0
[1.0.37]: https://github.com/tltv/gantt-element/compare/v1.0.36...v1.0.37
[1.0.36]: https://github.com/tltv/gantt-element/compare/v1.0.35...v1.0.36
[1.0.35]: https://github.com/tltv/gantt-element/compare/v1.0.34...v1.0.35
[1.0.34]: https://github.com/tltv/gantt-element/compare/v1.0.33...v1.0.34
