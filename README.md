# gantt-element

`<gantt-element>` is a Gantt chart web component built with
[Lit](https://lit.dev). Steps (`<gantt-step-element>`) are laid out in rows on
a time zone aware timeline
([tltv-timeline-element](https://github.com/tltv/timeline-element)) and can be
moved and resized with the mouse or touch.

## Installation

```sh
npm install tltv-gantt-element lit
```

[Lit](https://lit.dev) is a peer dependency: Lit 2.8+ and Lit 3 are supported, so
the gantt shares the Lit version of your application instead of bundling its
own copy.

## Usage

```js
import 'tltv-gantt-element'; // registers <gantt-element> and <gantt-step-element>
```

```html
<gantt-element resolution="Day" start="2020-04-01" end="2020-04-30" zone="Europe/Helsinki">
  <gantt-step-element caption="Design" start="2020-04-02T00:00:00" end="2020-04-08T00:00:00"></gantt-step-element>
  <gantt-step-element caption="Build" start="2020-04-08T00:00:00" end="2020-04-20T00:00:00"
                      backgroundColor="lightgreen">
    <gantt-step-element caption="Part 1" start="2020-04-08T00:00:00" end="2020-04-14T00:00:00"></gantt-step-element>
  </gantt-step-element>
</gantt-element>
```

Step `start`/`end` attributes are wall times in the gantt's time zone (`zone`,
default `Europe/London`). The gantt dispatches `ganttStepClick`,
`ganttBackgroundClick`, `ganttStepMove` and `ganttStepResize` events. Set the
`debug` attribute to log diagnostic messages to the browser console.

The package is published as ES modules with TypeScript declarations in
`dist/src`. Modules can also be imported directly, e.g.
`tltv-gantt-element/dist/src/gantt-element.js`.

## API

The attributes, properties, methods and events below are the public API.
Other members of the elements are internal and may change in any release.

Boolean options that are on by default are turned off with the value
`"false"`, e.g. `movablesteps="false"`.

### `<gantt-element>`

Attributes and properties:

| Attribute | Property | Description |
| --- | --- | --- |
| `resolution` | `resolution` | `Hour`, `Day` (default), `Week`, `Month` or `Year`. |
| `start` | `start` | Inclusive start of the range, e.g. `2020-04-01` (or `2020-04-01T08` for `Hour`). |
| `end` | `end` | Inclusive end of the range, same format as the start. |
| `zone` | `zone` | IANA time zone of the timeline and the step dates. Default `Europe/London`. |
| `locale` | `locale` | Locale for the timeline. Default `en-US`. |
| `firstdayofweek` | `firstDayOfWeek` | First day of the week, `1` (Sunday, default) to `7` (Saturday). |
| `twelvehourclock` | `twelveHourClock` | Show hours in 12 hour format. |
| `currenttimevisible` | `currentTimeVisible` | Highlight the current day in the timeline and show the current time as a line. |
| `yearrowvisible`, `monthrowvisible` | `yearRowVisible`, `monthRowVisible` | Show the year and month rows of the timeline (default). |
| `movablesteps` | `movableSteps` | Steps can be moved in time (default). |
| `resizablesteps` | `resizableSteps` | Steps can be resized (default). |
| `movablestepsbetweenrows` | `movableStepsBetweenRows` | Steps can be moved to another row (default). |
| `keyboardnavigation` | `keyboardNavigation` | Rows and steps can be focused, and steps moved and resized, with the keyboard (default `false`). See [Keyboard navigation](#keyboard-navigation). |
| | `keyBindings` | Keys of the keyboard navigation, see [Changing the keys](#changing-the-keys). |
| `snaptoresolution` | `snapToResolution` | Moved and resized steps snap to the start of the nearest hour, day (midnight), week (`firstDayOfWeek`), month or year, depending on the resolution (default `false`). |
| `liverowreordering` | `liveRowReordering` | While a step is dragged to another row, the other rows make room for it, showing the order after the drop (default `false`). The step's new parent (see the step's `parentUid`) is decided by the rows around it and shown while dragging, see below. |
| `hierarchylinesvisible` | `hierarchyLinesVisible` | Show the tree of steps (see the step's `parentUid`) with lines from each parent step to its child rows right below it (default `false`). A dot marks where a line enters a step when the step above covers it, or when the line goes on below the step. |
| `snapoffset` | `snapOffset` | Shifts the snapping points by an ISO 8601 duration of wall-clock time, e.g. `PT8H` snaps to 08:00 in the `Day` resolution and `-P1D` to the last day of the month in `Month`. Weeks, days, hours, minutes and seconds are supported. |
| | `snapFunction` | Custom snapping: `(date, context) => Date` returns the date a moved or resized step edge snaps to. `context`: `{ resolution, zone, firstDayOfWeek, edge, snap }`; `edge` is `'start'` or `'end'`, `snap(date)` is the default snapping. |
| `alwaysshowhorizontalscrollbar` | `alwaysShowHorizontalScrollbar` | Always show the horizontal scroll bar of the content, e.g. to keep the rows aligned with a grid next to the gantt that shows one. |
| `backgroundgridenabled` | `backgroundGridEnabled` | Show the background grid (default). |
| `usealwayspxsizeinbackground` | `useAlwaysPxSizeInBackground` | Size the background grid in pixels also when the timeline fits (default `false`). |
| `debug` | `debug` | Log diagnostic messages of the gantt and its steps to the browser console. |
| | `monthNames`, `weekdayNames` | Custom month (January first) and weekday (Sunday first) names for the timeline. |
| | `ignoreTouchTimeWindow` | Milliseconds a touch on a step must be held before it moves or resizes the step; moving sooner scrolls. Default `200`; `0` moves the step at once (fast touch mode). |
| | `tapTimeWindow` | Maximum touch length in milliseconds that counts as a tap. Default `400`. |
| | `ignoreMouseEventsMaxTime` | Milliseconds after a touch during which mouse events (emulated by the browser) are ignored. Default `1000`. |
| | `autoScrollStepSize`, `autoScrollAreaSize` | When a step is dragged within `autoScrollAreaSize` pixels (default `5`) of the content edge, the content scrolls by `autoScrollStepSize` pixels (default `10`). |
| | `posponedMoveDOMChanges` | When `true`, a step moved to another row is not moved in the DOM; the `ganttStepMove` handler does it (and sets the step's `pointer-events` back to `auto`). Default `false`. |
| `touching` | `touching` | Read only: `true` while a touch on the gantt is active. |

Methods and read-only properties:

| Member | Description |
| --- | --- |
| `updateSize()` | Recalculates the layout, e.g. after the size of the gantt changed in a way it can't observe itself. |
| `registerScrollElement(element)` | Keeps the vertical scroll position of `element` (e.g. a grid of step captions next to the gantt) and the gantt in sync. `null` removes it. |
| `getTimeline()` | Promise of the `<timeline-element>` inside the gantt. |
| `getSteps()` | The top-level steps in row order. |
| `getVisibleRange()` | `{ start, end }`: dates at the left and right edge of the visible part of the timeline, e.g. to place a new step in view. Wall times `yyyy-MM-ddTHH:mm:ss` in the gantt's time zone; `null` before the timeline is rendered. |
| `getTargetAt(clientX, clientY)` | `{ index, rowUid, uid, step, date }` at a viewport point, e.g. of a `contextmenu` event (a long touch fires no click event). `index` and `rowUid`: the row, `null` below the rows. `uid` and `step`: the step or sub-step at the point, `null` on the background. `date`: `null` past the end of the timeline. Returns `null` when the point isn't on the visible content, e.g. on the timeline or a scroll bar. |
| `isContentOverflowingHorizontally()`, `isContentOverflowingVertically()` | Whether the content scrolls horizontally or vertically. |
| `scrollbarWidth` | Width of the browser's scroll bar in pixels; `0` with overlay scroll bars. |
| `horizontalScrollbarHeight` | Height in pixels at the bottom of the content taken by the horizontal scroll bar (or kept free for an overlay one); `0` without one. A panel registered with `registerScrollElement()` needs this much extra space below its rows to scroll as far as the gantt. |

Events (dates are wall times `yyyy-MM-ddTHH:mm:ss` in the gantt's time zone):

| Event | `detail` |
| --- | --- |
| `ganttStepClick` | `{ uid, start, end, index, rowUid, date, clickCount, step, event }` for a clicked or tapped step or sub-step. `index` and `rowUid`: its row (for a sub-step, the owner step's). `date`: date of the clicked point. `clickCount`: see below. |
| `ganttBackgroundClick` | `{ index, rowUid, date, clickCount, event }`: row index and uid of the row's step (`null` below the rows), and date of the clicked point. `clickCount`: see below. |
| `ganttStepMove` | `{ uid, newUid, newParentUid, start, end, step, event }`; `newUid` is the step whose row the step was moved to. `newParentUid` is the step's new parent (`null` for a top-level step), only with `liveRowReordering`. |
| `ganttStepResize` | `{ uid, start, end, step, event }`. |
| `gantt-element-ready` | After the first render. |
| `gantt-element-layout-change` | `{ timelineHeight, horizontalScrollbarHeight }` after the first layout and when either changes, e.g. with the resolution. Use it to align a panel next to the gantt. |

A double click fires the click event twice, with `clickCount` 1 and then 2. Taps always have `clickCount` 1.

```js
gantt.addEventListener('ganttStepClick', (event) => {
  if (event.detail.clickCount === 2) {
    openEditor(event.detail.uid);
  }
});
```

#### Keyboard navigation

Turn on with `keyboardnavigation`. The gantt is then one tab stop. `Enter` goes from the content to a row, a step and
the step's move mode; `Backspace` goes back.

| Focus | Action | Default key | Description |
| --- | --- | --- | --- |
| `content` | `enter` | `Enter` | Focus the first visible row. |
| | `click` | `Space` | `ganttBackgroundClick` with `null` as `index` and `rowUid`. |
| | `leave` | `Escape` | Leave the gantt. |
| `row` | `up`, `down` | `ArrowUp`, `ArrowDown` | Focus the previous or next row. |
| | `left`, `right` | `ArrowLeft`, `ArrowRight` | Scroll. |
| | `enter` | `Enter` | Focus the row's step. |
| | `click` | `Space` | `ganttBackgroundClick` for the row. |
| | `back` | `Backspace`, `Escape` | Focus the content. |
| `step` | `left`, `right` | `ArrowLeft`, `ArrowRight` | Focus the previous or next step in the row: the row's step, then its sub-steps by start. |
| | `up`, `down` | `ArrowUp`, `ArrowDown` | Focus the step of the previous or next row. |
| | `enter` | `Enter` | Start move mode, if the step can be moved or resized. |
| | `click` | `Space` | `ganttStepClick`. |
| | `back` | `Backspace` | Focus the row. |
| | `leave` | `Escape` | Focus the content. |
| `move` | `left`, `right` | `ArrowLeft`, `ArrowRight` | Move in time. |
| | `up`, `down` | `ArrowUp`, `ArrowDown` | Move to the previous or next row. |
| | `startLeft`, `startRight` | `Shift+ArrowLeft`, `Shift+ArrowRight` | Move the start. |
| | `endLeft`, `endRight` | `Ctrl+ArrowLeft`, `Ctrl+ArrowRight` (or `Meta`, the Cmd key) | Move the end. |
| | `accept` | `Enter` | Accept: fires `ganttStepMove`, or `ganttStepResize` when the step was resized. Both when it was also moved to another row. |
| | `cancel` | `Escape` | Cancel. Also moving the focus away cancels. |

Arrow keys scroll the focused content; the browser does that, so they are not in the table.

In move mode, dates move to the next snapping point with `snapToResolution`,
otherwise by 5 pixels, so the time moved depends on the width of the timeline.

`event` in the details is then a `KeyboardEvent`, without pointer coordinates.
`date` in click details is the step's start, or the date at the left edge of
the visible content for `ganttBackgroundClick`.

#### Changing the keys

Set `keyBindings` when the default keys conflict with the application's:

```js
gantt.keyBindings = {
  step: {
    enter: 'Ctrl+Shift+Enter',  // instead of Enter
    click: ['Space', 'F2'],     // alternatives
    leave: null,                // disabled
  },
  move: { accept: 'Ctrl+S' },
};
```

- Actions left out keep their default keys. Set a new object to change the keys
  later; changes inside the object are not noticed.
- A combination is any of `Ctrl`, `Shift`, `Alt` and `Meta` (Cmd on macOS), and
  a key: a character or a
  [key name](https://developer.mozilla.org/docs/Web/API/UI_Events/Keyboard_event_key_values)
  such as `Enter`, `F2` or `PageUp`, `Space` for the space bar and `Plus` for
  `+`. Case doesn't matter. The modifiers have to match exactly.
- A key set for an action is taken from the action that has it by default at
  the same focus level.
- Invalid values are ignored with a warning in the console.
- Some combinations, such as `Ctrl+W`, are reserved by the browser or the
  operating system.

`DEFAULT_KEY_BINDINGS` and the `GanttKeyBindings` type are exported from the
package. Keys the gantt uses are marked with `preventDefault()`, and it ignores
events on which that was already called.

CSS custom properties:

| Property | Default | Description |
| --- | --- | --- |
| `--gantt-element-width` | `100%` | Width of the gantt. |
| `--gantt-element-height` | `auto` | Height of the gantt. With a fixed height the content scrolls vertically. |
| `--grid-line-color` | `#eee` | Color of the background grid lines. |
| `--gantt-current-time-color` | `#e53935` | Color of the current time line. |
| `--gantt-hierarchy-line-color` | `#8c8c8c` | Color of the lines from parent steps to their child rows (`hierarchyLinesVisible`). Dots take the color of their line. |
| `--gantt-hierarchy-line-color-2` ... `-5` | `#d96f1e`, `#2f86d6`, `#4c9f38`, `#9a6ad6` | Colors of the lines moved next to another line in the same column, to tell them apart. Each move takes the next color, after the fifth the first one again. The defaults work on light and dark backgrounds. |
| `--gantt-hierarchy-line-width` | `1px` | Width of the hierarchy lines. |
| `--gantt-focus-color` | `#1976d2` | Outline of the focused content, row or step. |
| `--gantt-focused-row-color` | `rgba(25, 118, 210, 0.08)` | Background of the focused row. |
| `--gantt-new-parent-color` | `rgba(25, 118, 210, 0.22)` | With `liveRowReordering`, highlight of the new parent's row while a step is dragged. |
| `--gantt-new-parent-range-color` | `rgba(25, 118, 210, 0.07)` | Highlight of the rows from the new parent to the end of the dragged branch. |
| `--gantt-moving-branch-color` | `#1976d2` | Outline of a dragged step's branch: the step and its child rows (see the step's `parentUid`). |
| `--gantt-moving-branch-shadow` | `0 2px 8px rgba(0, 0, 0, 0.2)` | Shadow of the dragged branch's outline, `none` for no shadow. |
| `--gantt-new-parent-label-color` | `#1976d2` | Background of the label next to the dragged step: `↳` child of the highlighted row, `⇤` top level. |
| `--gantt-new-parent-label-symbol-color` | `#fff` | Color of the symbol in that label. |

The default slot takes the steps, one row each.

With `snapToResolution`, a moved step's start snaps and its duration is kept;
if its end was on a snapping point, the end snaps too (e.g. a month long step
moved to the next month ends at the start of the month after it). A step
moved only to another row keeps its dates. Resizing snaps the dragged edge.

### `<gantt-step-element>`

| Attribute | Property | Description |
| --- | --- | --- |
| `start`, `end` | `start`, `end` | Inclusive start and end. Attributes are wall times `yyyy-MM-ddTHH:mm:ss` in the gantt's time zone; properties are `Date` objects. |
| `caption` | `caption` | Text shown in the step. |
| `backgroundcolor` | `backgroundColor` | Background color. Default `#fff`. |
| `uid` | `uid` | Unique id used in event details. Defaults to the row position; sub-steps get `<owner uid>-<position>`. |
| `parentuid` | `parentUid` | Uid of the parent step in a tree of steps. A step dragged to another row takes its descendants right below it along; they move only vertically. |
| `stepheight` | `stepHeight` | Height of the step. Default `30px`. |
| `movable`, `resizable` | `movable`, `resizable` | The step can be moved or resized (default), if the gantt allows it. |
| `moving`, `resizing` | `moving`, `resizing` | Read only: `true` while the step is being moved or resized, e.g. for styling. |
| `new-parent` | `newParent` | Read only: while dragged with `liveRowReordering`, `child` when the step gets a new parent, `root` when it becomes a top-level step. |

Read-only properties and methods: `substep` (the step is inside another step),
`owner` (the step containing a sub-step), `hasSubSteps()` and `getSubSteps()`.

A step inside another step is a sub-step, positioned within its owner. Slots:
the default slot takes sub-steps or other content, `step-content` additional
content such as a progress bar. The caption can be styled with the
`step-label` part.

## Development

```sh
npm install
npm start        # demo page (index.html) on the Vite dev server
npm run build    # library build with tsc to dist/src, and custom-elements.json
npm run watch    # tsc in watch mode
npm run lint     # ESLint (TypeScript, Lit and web component rules)
```

`dist/` and `custom-elements.json` are build output and are not committed;
`npm pack` and `npm publish` build them automatically (`prepack`).

The [Custom Elements Manifest](https://custom-elements-manifest.open-wc.org/)
(`custom-elements.json`) describes the elements' attributes, properties,
events, slots and CSS custom properties for IDEs and documentation tools.

## Continuous integration

The CI workflow (`.github/workflows/ci.yml`) runs lint, build and the tests on
every pull request.

## Testing

Tests run with [Vitest](https://vitest.dev) browser mode in real browsers (the
gantt depends on real layout, slots and shadow DOM):

```bash
npm run test:install-browsers   # once: downloads Chromium, Firefox and WebKit
npm test                        # full matrix
npm run test:quick              # Chromium in one time zone
npm run test:watch              # watch mode
npm run test:visual             # visible browser, pauses 1s after each render
npm run test:typecheck          # type-check tests
```

Every test runs in Chromium under several *browser* time zones (UTC,
Europe/Helsinki, America/New_York, Australia/Sydney, Asia/Kolkata), and in
Firefox and WebKit in Europe/Helsinki. Step dates are wall times in the
gantt's own time zone (`zone`), and the results must not depend on the
browser's time zone. See `vitest.config.mts`.

Touch tests run only in Chromium: synthetic touch events need the `Touch`
and `TouchEvent` constructors, which WebKit and desktop Firefox don't
provide. They are skipped in those browsers. Touch scrolling is tested with
real touch input through the Chrome DevTools Protocol (`test/real-touch.ts`),
also in Chromium only.

Tests marked `test.fails` document known issues; they start failing (and
should be turned into normal tests) once the issue is fixed.

## Background

The component is used by the Vaadin
[Gantt Flow](https://github.com/tltv/gantt-flow) add-on. It was originally
migrated from the GWT Gantt widget of Vaadin Framework 8.

## License

[MIT](LICENSE)
