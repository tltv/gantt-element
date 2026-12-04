# gantt-element

`<gantt-element>` is a Gantt chart web component built with
[Lit](https://lit.dev). Steps (`<gantt-step-element>`) are laid out in rows on
a time zone aware timeline
([tltv-timeline-element](https://github.com/tltv/timeline-element)) and can be
moved and resized with the mouse or touch. It is used by the Vaadin
[Gantt Flow](https://github.com/tltv/gantt-flow) add-on, and was originally
migrated from the GWT Gantt widget of Vaadin Framework 8.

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
