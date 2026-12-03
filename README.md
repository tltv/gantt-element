Gantt LitElement TypeScript web component

Partly migrated from GWTGantt widget for Gantt component (Java/Vaadin Framework 8).

Guide to how to use LitElements:
https://lit-element.polymer-project.org/guide/use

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

Tests marked `test.fails` document known issues; they start failing (and
should be turned into normal tests) once the issue is fixed.
