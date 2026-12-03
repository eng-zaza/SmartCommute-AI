# SmartCommute AI

**A private, local-first, self-learning university commute planner for Cairo.**

**Live app:** [https://eng-zaza.github.io/SmartCommute-AI/](https://eng-zaza.github.io/SmartCommute-AI/)

SmartCommute AI answers one question every university morning: **“What time should I leave home?”**
It learns from your real Uber Scooter, Monorail, Metro, walking and Microbus journeys, predicts the
latest safe departure, tracks the journey stage by stage, and adjusts live — entirely on your phone.

No account. No ads. No tracking. No paid API. No backend. No credit card.

## Preview

| Dashboard (dark) | Live tracking |
| --- | --- |
| ![Dashboard dark](docs/screenshots/home-dark.png) | ![Live tracking](docs/screenshots/tracker.png) |

| Analytics | Arabic RTL |
| --- | --- |
| ![Analytics](docs/screenshots/analytics.png) | ![Arabic dashboard](docs/screenshots/home-arabic-rtl.png) |

| Light theme | Routes |
| --- | --- |
| ![Light dashboard](docs/screenshots/home-light.png) | ![Routes](docs/screenshots/routes.png) |

---

## What is implemented

### Personalized departure planning
- Target arrival is **10 minutes before the first active lecture** by default (configurable).
- Evaluates many candidate departure times against predicted time-of-day travel duration and a
  learned delay buffer, then chooses the **latest departure that satisfies the selected reliability**.
- Shows recommended wake-up, preparation time, target arrival, predicted journey, delay buffer,
  route, prediction confidence and late-arrival risk.
- Three reliability preferences: **Balanced**, **High reliability**, **Maximum practical reliability**.
- Never promises an exact arrival; predictions and probabilities are evidence-based only.

### A real, local learning engine
- **Cold start:** 60-minute total baseline, 15-minute walking, 5-minute Microbus ride. Unknown Uber,
  Monorail and Metro durations remain genuinely unknown unless you enter them or record journeys.
- **Early learning:** route means, recency-weighted means and exponentially weighted moving averages.
- **Personalization:** weekday-specific medians, time-of-day nearest-neighbour regression, local
  departure-time regression, stage-level waiting/riding/walking models and empirical quantiles.
- **Continuous optimization:** chronological (no future leakage) rolling validation compares
  route-average, weekday, EWMA, nearest-neighbour, regression and ensemble forecasts using MAE.
  The best-performing blend is selected per route.
- Delay buffers are learned from signed prediction residuals per reliability preference.
- Numerical on-time probabilities appear only after at least five completed journeys; otherwise the
  UI uses qualitative confidence labels.
- Every completed/edited journey triggers a new model version with a visible update history.
- All learning runs in TypeScript in the browser. No model download, external AI API or server.

### Tracking made for moving safely
- Large one-tap event buttons generated from the selected route:
  request/arrive/start/finish Uber, enter/board/exit Monorail and Metro, wait/board/exit Microbus,
  start/finish walking, transfers and waiting stages.
- Timestamps are persisted immediately and elapsed time is calculated from saved timestamps — not a
  fragile running timer. Closing the app or locking the phone does not lose progress.
- Undo, edit timestamps, skip a stage, change the route, finish early, cancel, complete, and add past
  journeys manually.
- Live remaining-journey and expected-arrival recalculation as stages slip, including an explanation
  of the largest completed-stage delay.
- Alternative route and walking-vs-Microbus comparisons are recalculated while the journey runs.
- Deliberately no interaction required while riding; a safety notice is shown in the tracker.

### Routes and transportation
- Unlimited routes with independent historical learning.
- Create, rename, edit, reorder stages, duplicate, delete, mark preferred/alternative, and enter EGP
  costs.
- Unlimited stages: Uber Scooter, Monorail, Metro, walking, Microbus, transfer, waiting and other.
- Station names, lines, from/to, expected wait, riding/walking duration and extra walking after exit.
- Optional external Google Maps links for a Metro leg; never required, no API key.
- Monorail is modelled entirely from your own station/stage data and recorded journeys.

### Walking vs Microbus
- Compares the final walking leg against `Microbus wait + ride + extra walk`.
- Uses learned stage values when available, never assumes Microbus is always faster, and explains
  the exact arithmetic and confidence.
- Route-level reliability and alternative-route availability are considered in the recommendation.

### University schedule
- Seven-day recurring timetable with multiple lectures per day, start/end, subject, location,
  preferred route, preparation duration and per-lecture cancellation.
- Date-specific overrides: day off/holiday, cancel a lecture, modify a lecture, add an extra lecture.
- Automatically finds the earliest active lecture and next university day.
- All plans are recalculated when schedules, routes, overrides or journeys change.

### Dashboard, history and analytics
- Premium mobile dashboard with a visually dominant departure time, countdown, wake-up plan,
  route and transportation breakdown, walking-vs-Microbus card, alternatives, today's lectures,
  last journey accuracy and tomorrow's smart plan.
- Complete history with search, weekday/route/date filters, detail view, stage timeline, edits,
  deletion, CSV export, and manual journey entry.
- Recharts analytics: average by weekday, duration vs departure time, waiting times by mode,
  stage breakdown, on-time rate, MAE, error trend, weekly/monthly averages, cost and data-backed
  insights. No insight is fabricated when evidence is insufficient.

### Privacy, backup and offline
- All schedules, routes, journeys, model state and settings stay in IndexedDB on the device.
- JSON full backup, journey CSV, statistics CSV, validated restore with safe merge/replace.
- Learning-engine reset and complete local data deletion.
- Request for persistent browser storage and storage-usage display.
- Installable PWA with production service worker, offline startup and cached assets.
- No external network requests during normal operation. Optional Google Maps open in a new tab.

### Localization and accessibility
- English and Arabic, including full RTL layout.
- Africa/Cairo timezone handling, including daylight-saving offsets.
- EGP currency, 12/24-hour clocks, dark/light/system theme, reduced-motion preference.
- Large touch targets, bottom navigation, safe-area support, focus-visible styles and no page-level
  horizontal scrolling on supported mobile widths.

---

## Tech stack

| Layer | Choice |
| --- | --- |
| UI | React 19 + TypeScript + Vite |
| Styling | Tailwind CSS (mobile-first, custom design system) |
| Local database | IndexedDB via Dexie |
| Charts | Recharts (lazy-loaded analytics chunk) |
| Icons | Lucide |
| PWA | `vite-plugin-pwa` + Workbox |
| Prediction / ML | Custom TypeScript statistics and chronological validation |
| Unit tests | Vitest + Testing Library + fake-indexeddb |
| E2E tests | Playwright (mobile Chromium) |
| Hosting | GitHub Pages (static, free) |

No runtime server, paid database, cloud API, account system or external LLM is used.

---

## Quick start

### Requirements
- Node.js 20+ (Node 22 recommended)
- pnpm 9+ (the project declares pnpm 11; npm also works if you remove `packageManager`)

### Install and run

```bash
git clone <your-repository-url>
cd smartcommute-ai
pnpm install
pnpm dev
```

Open the printed local URL. On first load you will see the 9-step onboarding wizard.

If pnpm reports that the esbuild build script was ignored, run:

```bash
pnpm rebuild esbuild
```

### Production build

```bash
pnpm build
pnpm preview
```

The static output is in `dist/`.

### Tests

```bash
pnpm test          # 44 unit/integration tests
pnpm test:watch
pnpm typecheck
pnpm e2e           # Playwright mobile end-to-end suite
```

Playwright needs Chromium once:

```bash
pnpm exec playwright install chromium
```

The E2E config builds and previews the production app automatically. The first run can take a while.

---

## Free deployment on GitHub Pages

The included workflow `.github/workflows/deploy.yml` builds the PWA, computes the correct repository
base path, and deploys it to GitHub Pages on every push to `main`.

### One-time setup
1. Create a **public** GitHub repository and push this project to the `main` branch.
2. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push a commit (or run the workflow manually from **Actions → Deploy SmartCommute AI → Run workflow**).
4. Wait for the green deployment. The app URL will be:
   `https://<your-username>.github.io/<repository-name>/`
5. Open that URL on your phone.

No GitHub token, paid service, server or credit card is needed. The only remaining step that requires
your authorization is pushing to your repository and enabling Pages (GitHub cannot do that for you).

### Important GitHub Pages details
- Vite’s `VITE_BASE_PATH` is set automatically by the workflow for project pages.
- User/organisation pages (`username.github.io`) are detected and deployed at `/`.
- All routing is client-side only (no server rewrites needed).
- The deployed PWA works without your laptop remaining on.

### Alternative free static hosts
The `dist/` directory is fully static and can also be uploaded to Cloudflare Pages, Netlify, Vercel’s
free tier, or any static HTTPS host. For a project subpath you must set `VITE_BASE_PATH` at build time.

---

## Install on your phone

### Android (Chrome / Edge)
1. Open the deployed HTTPS URL.
2. Open the browser menu.
3. Choose **Install app** or **Add to Home screen**.
4. Launch from the home screen. Core features work offline after the first successful load.

### iPhone / iPad (Safari)
1. Open the deployed HTTPS URL in Safari.
2. Tap the **Share** button.
3. Choose **Add to Home Screen**.
4. Launch the standalone app.

> **iOS notification limitation:** iOS does not guarantee web push or background notifications for
> PWAs, especially when the app is fully closed. SmartCommute AI is transparent about this. Use the
> built-in **ICS calendar export** for reliable OS-level reminders. Android notification support also
> depends on the browser and installed state.

### Reliability of reminders
In-app local notification timers run only while the PWA is alive. This is an operating-system/browser
constraint, not simulated behaviour. Calendar export (`.ics`) is provided as the dependable free
alternative.

---

## How to use it

1. **Onboarding** — choose language and theme, add your real lectures, set preparation/arrival buffers,
   create your first route and enter only the durations you genuinely know.
2. **Before leaving** — open **Home**, check the recommended departure and wake-up time. Tap
   **START JOURNEY** as you leave.
3. **During the journey** — when safely stationary, tap the next large action. The app stores each
   timestamp and continuously updates expected arrival.
4. **At university** — tap **Arrived at university · Complete journey**. The model learns automatically.
5. **Later** — review History, Analytics and AI Insights. Edit mistakes; predictions update.

### Demo mode
Settings → Demo mode loads a completely separate IndexedDB database with synthetic journeys. It never
touches your real data. Exporting/importing while in demo mode applies only to the demo database.

### Backup
Settings → Backup & restore:
- Download a full JSON backup and keep it outside the browser.
- Export journeys or aggregate statistics as CSV.
- Restore with safe merge (duplicate IDs skipped) or replace.
- Clearing browser storage can erase local data; periodic backups are strongly recommended.

---

## Prediction engine summary

For each route at a candidate departure time, the engine builds forecasts from only **earlier**
journeys:

1. Route weighted mean.
2. Exponentially weighted moving average.
3. Weekday median with shrinkage toward the route mean when few weekday samples exist.
4. Time-of-day nearest neighbours with weekdays weighted more strongly than other days.
5. Ridge-regularized local regression over cyclical departure time and weekday indicators.
6. An ensemble whose weights come from rolling chronological MAE performance.

Candidate departures are scanned minute by minute over a practical window. A route-level delay buffer
is derived from empirical residual quantiles at the selected reliability level. The latest departure
whose predicted arrival plus buffer stays within the target is selected. If no candidate can satisfy
the target, the earliest evaluated departure is shown with an explicit late-risk warning.

Stage predictions are learned per saved stage (with mode-level fallback for newly copied routes).
If stage forecasts sum above the route ensemble, the breakdown is proportionally scaled so it can
never misleadingly exceed the total.

Evaluation persists MAE, RMSE, bias, on-time rate, method performance and residual history in the
`modelStats` table.

---

## Database schema (IndexedDB)

| Table | Purpose | Key indexes |
| --- | --- | --- |
| `settings` | Preferences and model version | `id` |
| `scheduleEntries` | Recurring weekly lectures | `weekday`, `startTime`, `routeId` |
| `scheduleOverrides` | Date-specific holidays/cancellations/changes | `date`, `lectureId`, `action` |
| `routes` | Routes with embedded ordered stages | `name`, `isPreferred`, `updatedAt` |
| `stations` | Station names discovered from routes | `name`, `mode`, compound `[mode+name]` |
| `journeys` | Original prediction + actual outcome | `date`, `routeId`, `status`, `weekday`, `actualDeparture` |
| `journeyStages` | Persisted stage events and planned values | `journeyId`, `stageId`, `order`, `mode`, compound `[journeyId+order]` |
| `predictions` | Immutable prediction snapshots | `createdAt`, `journeyId`, `routeId`, `date` |
| `modelStats` | Current validation metrics | `modelVersion` |
| `modelVersions` | Self-learning update history | `version`, `createdAt` |
| `backupMeta` | Export/restore metadata | `id` |

The Dexie schema is versioned (`version(1)` and a data-preserving `version(2)` migration that
backfills newer preferences). Future migrations should follow the same additive pattern.

---

## Project structure

```text
src/
  components/       UI primitives, bottom nav, route editor, timestamp editor, icons
  db/               Dexie schema, demo seed, repository functions
  hooks/            App data provider, theme/i18n/online state
  i18n/             English + Arabic dictionaries and translator
  lib/
    prediction.ts   Route forecasts, ensembles, departure optimization, recommendations
    learning.ts     Stage actual derivation, sample construction, confidence, model metrics
    schedule.ts     Weekly timetable/overrides and next-day detection
    journey.ts      Start/complete/edit/manual journeys, model refresh
    tracker.ts      Stage actions, live projection, undo helpers
    backup.ts       JSON/CSV export, validation and safe restore
    notifications.ts Browser notification helpers
    ics.ts          Calendar export
    time.ts         Africa/Cairo conversion, DST-safe formatting
    routes.ts       Route validation and helpers
    stats.ts        Statistical primitives
  pages/            Dashboard, onboarding, schedule, routes, history, analytics, tracker, settings, backup
  test/             Test setup, factories, DB integration tests
e2e/                Playwright mobile tests
.github/workflows/  GitHub Pages deploy workflow
public/             PWA icons, favicon
```

---

## Testing status

Automated tests cover:
- Cold-start plan = target − 60 min − learned/default buffer, wake-up calculation.
- Different reliability buffers.
- Weekday- and departure-time-specific prediction improvement.
- Chronological learning/confidence and no invented probabilities.
- Walking-vs-Microbus decisions both ways.
- Route priority recommendations.
- Stage wait/ride derivation.
- Africa/Cairo summer/winter offsets and DST transition boundaries.
- Schedule holidays, cancellations, modifications, extras, days off, next university day.
- IndexedDB persistence and model version updates.
- JSON backup, validation, restore and duplicate-safe merge.
- Active journey persistence/restart, timestamp validation, undo.
- Mobile navigation, Arabic RTL, small phone widths, PWA manifest, offline startup.
- Onboarding, schedule/route creation, history editing and backup download.

**All tests are browser/automation tests. Physical-device testing on Android and iOS remains a manual
verification step**, especially for installation UX, notification delivery, backgrounding and OS-specific
safe-area behaviour. The app is designed for and responsive at 320–430 px widths, but this repository
does not claim to have been executed on physical hardware.

### Latest local results
- `pnpm typecheck` — passed
- `pnpm test` — 44 tests passed
- `pnpm e2e` — 7 tests passed
- Production build — passed; service worker and 26 precached assets generated
- Offline reload verified through Playwright with the production service worker

Synthetic demo journeys are isolated in a separate database (`smartcommute-ai-demo`). They are never
mixed with real records.

---

## Known limitations / honest notes

- **No official live Monorail or Metro schedules are bundled.** The app uses station/stage information
  you provide and learns from your journeys. It does not fabricate schedule data.
- **Google Maps is optional and external.** There is no Google Maps API integration, key, or quota.
- **Background reminders are best-effort.** Browsers/OSes may throttle or suspend background web apps.
  Calendar `.ics` export is the reliable free path.
- **Clearing browser data deletes local records.** Export a JSON backup periodically. Persistent storage
  is requested where supported but cannot be guaranteed.
- **No GPS tracking.** Location permission is not requested; privacy is preserved.
- Numerical arrival probabilities need at least five journeys. Small datasets show confidence only.
- The app is a decision aid. Traffic, weather, service disruptions and safety conditions are outside
  its control; never trade safety for a predicted arrival time.

---

## Privacy statement

SmartCommute AI collects no analytics, advertising identifiers, account data or email addresses. It
makes no background network calls. The only optional external action is opening a Google Maps link or
opening an external calendar/backup file that you explicitly request. All personal records can be
exported or permanently deleted from Settings.

## License

MIT. See [LICENSE](LICENSE).
