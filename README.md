# 7-Day Longevity & Strength Program

[![CI/CD Status](https://github.com/charles2ke/workout/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/charles2ke/workout/actions/workflows/deploy.yml)
[![Mobile Build](https://github.com/charles2ke/workout/actions/workflows/build-mobile.yml/badge.svg?event=release)](https://github.com/charles2ke/workout/actions/workflows/build-mobile.yml)
[![GitHub Pages](https://img.shields.io/website?label=GitHub%20Pages&url=https%3A%2F%2Fcharles2ke.github.io%2Fworkout%2F)](https://charles2ke.github.io/workout/)

A lightweight, dependency-free weekly workout planner. No frameworks, no bundler — just HTML, CSS, and vanilla JavaScript served as a static site via GitHub Pages, and packaged for Android, iOS/iPadOS, and watchOS on every release, with Garmin watches included when `CIQ_SDK_URL` is configured.

## Live Site

[https://charles2ke.github.io/workout/](https://charles2ke.github.io/workout/)

## Pages

- **Workout Program** (`workout.html`) — the 7-day training plan
- **My Fitness** (`fitness.html`) — health dashboard that connects to the Google Health and Garmin APIs (or imports their export files)
- **Settings** (`settings.html`) — display options for the workout program page

## Features

### Workout program

- **7-day program** — structured daily workouts covering upper body push/pull, lower body, active recovery, hypertrophy, posterior chain, full-body conditioning, and rest
- **Exercise cards** — each card shows sets/reps, difficulty, coaching notes, and an animated inline SVG illustration of the movement
- **Workout videos** — choose a movement under **Video demos** on any exercise card to watch without leaving the plan. YouTube loads only when you open a demo and requires an internet connection; the exercise illustrations remain available offline.
- **Rest timer** — a configurable countdown at the top of the page, plus a per-exercise timer on every card that starts the exercise's own rest interval after each round and counts the rounds down to the last one, with an audio notification tone when rest is complete
- **Editable profile** — inline fields for name, age, ethnicity, height, and weight, persisted in `localStorage`
- **Sets & reps counters** — the sets and reps logged for an exercise are stepped up or down with − / + buttons instead of typing
- **Display toggles** — on the settings page: show/hide exercise notes and difficulty labels, and turn exercise animations on/off (animations are also disabled automatically when the system prefers reduced motion)
- **Workout logging** — tick each exercise done and record the sets, reps and weight you actually performed; every day's session is stored in `localStorage` under the local calendar date
- **Progression** — each card shows "Last time: 3×8 @ 20 kg" from your most recent logged session of that exercise, so there is always a number to beat
- **Progress & history** — a per-day "Today: 2 of 6 exercises" line, a current-streak counter, a rolling history of recent sessions, and a "Clear today's log" reset
- **Installable / offline** — a web app manifest with 192×192 and 512×512 raster icons plus a cache-first service worker app shell, so the program works in a gym with no signal and can be installed to the home screen
- **Copy to clipboard** — one-click copy of exercise details for sharing
- **Keyboard navigation** — full arrow-key support on the day tabs (ARIA tablist pattern)
- **Accessibility** — skip link, ARIA roles, live regions, and focus-visible styles throughout
- **Responsive** — mobile-first layout with a print stylesheet

### My Fitness

- **Live API connections** — "Connect API" runs an OAuth 2.0 Authorization Code + PKCE flow straight from the browser and "Sync now" pulls the last 7 days from the provider:
  - **Google Health** — the Google Fit REST API (`dataset:aggregate`) for steps, active calories, resting heart rate, and sleep
  - **Garmin** — the Garmin Health Wellness API (`dailies`, `sleeps`, `userMetrics`) for daily summaries, sleep, and VO2 max
- **API settings** — each source has an "API settings" panel for your OAuth client ID, Garmin also accepts an optional client secret for token authentication, and both sources include optional token endpoint and API base overrides so you can point at your own CORS-enabled proxy when a provider blocks direct browser calls
- **File import** — a Google Health Connect / Google Fit or Garmin Connect export (JSON or CSV) can still be imported without any API setup
- **Sample data** — one-click sample data per source to preview the dashboard
- **Summary metrics** — days tracked, average steps, average resting heart rate, average sleep, total active calories, and latest VO2 max
- **Training load** — sessions logged on the workout page appear as their own source in the daily records table, with "Workouts logged" and "Exercises done" summary cards, so strength work sits next to steps, sleep and VO2 max
- **Daily records table** — merged, newest-first view of the 30 most recent days across both sources
- **Local only** — there is no backend and no client secret in the repository: data is fetched or parsed in the browser, and tokens, settings and records live in `localStorage`. Requests use provider endpoints by default, or your configured token/API override endpoints

### Connecting a provider

1. Register an OAuth client with the provider ([Google Cloud console](https://console.cloud.google.com/apis/credentials) for the Fitness API, the [Garmin developer portal](https://developer.garmin.com/gc-developer-program/health-api/) for the Health API) and add the URL of `fitness.html` as an allowed redirect URI.
2. Open **My Fitness → API settings** for that source and paste the OAuth client ID. For Garmin, also paste the client secret if Garmin requires client authentication for token requests.
3. Click **Connect API**, approve the consent screen, and the dashboard syncs automatically on return.
4. Click **Sync now** at any time to refresh; **Disconnect** clears the stored records and tokens.

Tokens are refreshed automatically while a refresh token is available.

## Tech Stack

| Layer | Tool |
|---|---|
| UI | Vanilla HTML / CSS / JavaScript (ES2020) |
| Lint | [ESLint](https://eslint.org/) (flat config) + [HTMLHint](https://htmlhint.com/) |
| Unit tests | [Jest](https://jestjs.io/) + jsdom |
| E2E tests | [Playwright](https://playwright.dev/) (Chromium) |
| Native shells | [Capacitor 8](https://capacitorjs.com/) (Android, iOS/iPadOS), SwiftUI (watchOS), Monkey C (Garmin Connect IQ) |
| Hosting | GitHub Pages |
| CI/CD | GitHub Actions |

## Project Structure

```
index.html         redirects to workout.html
workout.html, workout.js  7-day training program (UI)
fitness.html, fitness.js  health dashboard (UI)
settings.html, settings.js  display settings for the program page (UI)
common.js          storage, date-key and DOM helpers shared by both pages
workout-log.js     workout log: entries, progression, streak, history (pure)
fitness-core.js    parsing, CSV/JSON import, provider adapters, summaries (pure)
styles.css         shared styles; workout.css / fitness.css are page-specific
manifest.webmanifest, icon.svg, icon-192.png, icon-512.png  PWA icons and metadata
sw.js, sw-register.js  offline app-shell service worker
eslint.config.js, jest.config.js, playwright.config.js  tooling
scripts/           build-dist.mjs, Android/iOS build helpers
tests/e2e/         Playwright specs
garmin/            Connect IQ app (Monkey C)
watchos/           watchOS companion app (SwiftUI + XcodeGen)
.github/workflows/ CI, release and mobile build pipelines
```

## Getting Started

### Prerequisites

- Node.js 22.13+ (CI uses Node 26)

### Install dependencies

```bash
npm install
```

### Run locally

```bash
npm run serve
```

Then open `http://localhost:8080` in your browser. The app redirects from `index.html` to `workout.html` automatically.

### Build the static site

```bash
npm run build
```

Copies the web assets into `dist/`. The CI, release and mobile build pipelines all use this
script, so `dist/` is the single source of truth for what gets packaged and shipped.

## Linting

```bash
npm run lint        # ESLint + HTMLHint
npm run lint:js     # ESLint only
npm run lint:html   # HTMLHint only
```

## Testing

### Unit tests (Jest)

```bash
npm test
```

### Unit tests with coverage

```bash
npm run test:coverage
```

`jest.config.js` enforces 100% line, branch, function and statement coverage for `common.js`,
`workout-log.js`, `fitness-core.js`, `workout.js` and `fitness.js`, so anything extracted into a new
module must be added there too.

### End-to-end tests (Playwright)

```bash
npx playwright install chromium --with-deps   # first time only
npm run test:e2e
```

Playwright screenshots are saved to `playwright-screenshots/` and uploaded as a CI artifact on every push and pull request.

## CI / CD

Every push or pull request to `main` runs `.github/workflows/deploy.yml`:

1. **Lint** — runs `npm run lint` (ESLint over the JavaScript, then `htmlhint` over the HTML) on push and pull request
2. **Unit & E2E Tests** — Jest with coverage, then Playwright, uploading the screenshots and HTML report as artifacts (push and pull request). Both steps are blocking: a failing test stops the deploy.
3. **Post Playwright screenshots** — pull requests only: comments on the pull request with a link to the screenshot artifact
4. **Deploy to GitHub Pages** — pushes to `main` only, after lint + tests pass
5. **Package Site** — pushes to `main` only: runs `npm run build` and uploads `dist/` zipped as the `workout-site` artifact

Two other workflows complete the pipeline:

- **Auto-create Pull Request** (`auto-pr.yml`) — opens a draft PR for any pushed branch that doesn't already have one
- **Release** (`release.yml`) — on a `v*` tag, re-runs the tests, builds the site zip and publishes a GitHub Release

Dependabot (`.github/dependabot.yml`) opens weekly grouped update PRs for the npm dependencies and
the GitHub Actions used by these workflows.

## Native Apps

Publishing a GitHub Release triggers `build-mobile.yml`. The Android and iOS/iPadOS shells wrap the
same `dist/` output; the watchOS and Garmin apps are built from their own native sources:

| Platform | Output | Notes |
|---|---|---|
| Android / Android Auto | `.apk` (+ `.aab` when the release bundle builds) | Capacitor shell; a debug APK is always produced and uploaded/attached — signing with the Android signing secrets is attempted but the unsigned debug APK is still the file uploaded and attached to the release; the AAB is a best-effort `bundleRelease` and is not signed by the workflow |
| iOS / iPadOS | `.ipa` | Capacitor shell; a simulator build always runs, an IPA is archived and attached to the release when the Apple signing secrets are set |
| watchOS | Simulator build only | SwiftUI app in `watchos/`, project generated with XcodeGen; no artifact is uploaded |
| Garmin Connect IQ | `.prg` per device | Monkey C app in `garmin/`; the job runs but skips its build steps unless `CIQ_SDK_URL` is configured, and the `.prg` files are attached to the release only when `GARMIN_DEV_KEY_B64` is also set |

All signing credentials are optional GitHub Actions secrets — the workflow header in
`.github/workflows/build-mobile.yml` documents each one.

## License

[MIT](LICENSE)
