import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import type { BrowserInstanceOption } from 'vitest/node';

/*
 * The gantt parses and formats step dates in its own time zone ('zone'),
 * while some code paths still depend on the *browser's* time zone (native
 * Date getters, date-fns). Every test runs in Chromium under several browser
 * time zones; Firefox and WebKit run once in a DST zone to catch engine
 * differences (e.g. offsetParent of slotted steps in Firefox).
 *
 * Run a single project with e.g. `npx vitest --project chromium-utc`.
 */
const BROWSER_TIME_ZONES: Record<string, string> = {
  utc: 'UTC',
  helsinki: 'Europe/Helsinki', // EU DST
  newyork: 'America/New_York', // US DST, different switch dates
  sydney: 'Australia/Sydney', // southern hemisphere DST
  kolkata: 'Asia/Kolkata', // +05:30 offset, no DST
};

function instance(browser: 'chromium' | 'firefox' | 'webkit', tzKey: string): BrowserInstanceOption {
  return {
    browser,
    name: `${browser}-${tzKey}`,
    provider: playwright({
      // Headless Chromium hides scroll bars by default; show them so that the
      // layout is tested with scroll bars that take space (scrollbarWidth > 0).
      launchOptions: browser === 'chromium' ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {},
      contextOptions: {
        timezoneId: BROWSER_TIME_ZONES[tzKey],
        locale: 'en-US',
      },
    }),
  };
}

/*
 * `vitest --mode visual` opens visible browser windows and pauses after each
 * gantt renders so you can watch the tests. Pause length defaults to 1000ms
 * and can be changed with the SLOWMO environment variable.
 */
export default defineConfig(({ mode }) => {
  const visual = mode === 'visual';
  const slowMo = visual ? Number(process.env.SLOWMO ?? 1000) : 0;

  return {
    test: {
      include: ['test/**/*.test.ts'],
      // The component logs heavily; only show console output for failing tests.
      silent: 'passed-only',
      provide: { slowMo },
      // Leave room for the pauses; vi.waitFor timeouts are unaffected.
      testTimeout: visual ? 60_000 : 10_000,
      browser: {
        enabled: true,
        headless: !visual,
        viewport: { width: 1280, height: 800 },
        instances: [
          ...Object.keys(BROWSER_TIME_ZONES).map((tz) => instance('chromium', tz)),
          instance('firefox', 'helsinki'),
          instance('webkit', 'helsinki'),
        ],
      },
    },
  };
});
