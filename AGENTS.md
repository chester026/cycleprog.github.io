# BikeLab — guide for AI agents and humans

Cycling-training product: iOS app (React Native), web app (React SPA) and one Node/Postgres API,
all in this monorepo. Read this file before changing anything. Deeper docs are linked per section;
the architecture rationale lives in `docs/audit/00-AUDIT-AND-PLAN.md` (7-phase migration, done 09/2026).
**How code should read — comments, naming, cleanup, tests — is in `CODE_STYLE.md`; follow it.**

## Layout

| Path | What | Stack |
|---|---|---|
| `packages/shared` | `@bikelab/shared` — zod types, **API contract**, pure calc, constants | TS, tsup, vitest |
| `server` | API + serves the web build. `server.js` only wires things | Express 4, pg, node-pg-migrate, pino, vitest |
| `react-spa` | Web app | Vite, React 19, react-router 7, TanStack Query, JS/JSX |
| `BikeLabApp` | iOS/Android app (NOT an npm workspace — own `node_modules`/lockfile) | RN 0.83, TS strict, TanStack Query, react-i18next, Skia |
| `packages/garmin-ciq` | Garmin Connect IQ device app for Edge (NOT an npm workspace — no `package.json`; built by the Connect IQ SDK, see its README) | Monkey C |
| `docs/audit` | Plan, findings, quality-gate numbers | |

Root is npm workspaces (`packages/*`, `server`, `react-spa`); one `package-lock.json`. `BikeLabApp`
depends on shared via `file:../packages/shared` and needs `packages/shared/dist` built
(`npm run build -w packages/shared`; the app's `prestart/preios` do it).

## Non-negotiable rules

1. **Every HTTP route is in the contract.** `packages/shared/src/api/contract/<domain>.ts` declares
   method, path, zod `params/query/body/response` via `defineEndpoint`. Server routes use
   `contract(c.<domain>.<name>)` (`server/middleware/contract.js`); the only exceptions are marked
   `uncontracted('reason')` (SSE stream, binary proxy). Clients never write API paths as strings:
   app → `api.call(goals.list, {params, query, body})` (`BikeLabApp/src/data/api.ts`), web →
   `call(goals.list, …)` (`react-spa/src/data/api.js`). `server/test/contract.inventory.test.js`
   fails CI on any route without a contract entry or entry without a route. Adding an endpoint =
   contract file + route + client hook, in that order. `npm -w server run routes` lists everything.
2. **Do not rename API paths or response fields** while `LEGACY_MOBILE_COMPAT` exists (the App Store
   build depends on today's shapes). Response fields are snake_case (DB rows), paths kebab-case.
3. **Server data lives in TanStack Query only.** Hooks in `src/data/hooks/<useThing>.ts|js`, keys in
   `src/data/keys.*`. No `useEffect`+`useState`+fetch in screens/pages, no AsyncStorage/localStorage
   for server data (the query persister handles offline).
4. **Auth goes through one place.** App: `src/utils/api.ts` (Keychain token pair, refresh on 401).
   Web: `src/auth/AuthProvider.jsx` (`useAuth()`; access token in memory, refresh in localStorage).
   Never read tokens elsewhere; never build an `Authorization` header by hand.
5. **Server layering:** `routes/<domain>.js` (HTTP only) → `services/<domain>.js` (logic) →
   `repositories/<domain>.js` (SQL). Errors via `ApiError` (`lib/apiError.js`) →
   `{error, code}` envelope. Async handlers are auto-wrapped (`patchAsyncRoutes`). Schema changes =
   a new file in `server/migrations/` (node-pg-migrate, run on boot). Any SQL change needs an
   integration test on real Postgres, not a mocked pool. Strava/OpenAI calls only through
   `services/strava/*` and `aiCoach.js`/`aiAnalysis.js` (quota- and budget-aware); OpenAI only via `lib/openaiResponses.js`; never raw axios.
   Logging via `lib/logger` (pino) — no `console.*`.
6. **Calc lives in shared.** Anything numeric (skills, FTP, VO2max, zones, goal progress, units) is
   in `packages/shared/src/calc` with 100 % coverage enforced. Don't reimplement in a client.
7. **App UI:** every user-visible string via `t('ns.key')`, keys in BOTH `src/i18n/en.json` and
   `ru.json` (eslint `i18next/no-literal-string` is an error). Colors/spacing/typography from
   `src/theme` (`useTheme()`, `makeStyles`) — hex literals outside the theme fail lint (0 warnings
   required). `useWindowDimensions`, not `Dimensions.get`. Typed navigation
   (`src/navigation`, `RootStackParamList`). Screens < 600 lines: extract into
   `src/screens/<Screen>/*` + `lib.ts` for pure logic. Skia `BlobOrb` stays as is (owner decision).
8. **Web UI:** English only. New UI is built from `src/ui` primitives — this is mandatory, not a
   preference: `Button` (variants `primary|secondary|outline|ghost|danger`, sizes `md|sm`, `block`)
   for every action button, `Modal` (dark legacy pages) or `Sheet` (light app-style pages: Maintenance,
   Checklist, Calendar) for every dialog, `ConfirmDialog`/`useConfirm` instead of `confirm`, `useToast`
   instead of `alert`, `ErrorMessage` instead of a page-local `.error-message`. A bespoke dialog shell
   needs an owner decision written in the file (today only `OnboardingModal`). Charts via
   `src/components/charts/TrendChart`. jsx-a11y recommended is an error: clickable things are
   `<button>` or `role="button"` + keyboard handler; inputs have labels. Fonts self-hosted
   (`src/fonts.js`). Pages < 600 lines, pieces in `src/pages/<page>/`. Page-level CSS is scoped under
   the page's root class (no bare `* {}` / `.main {}`); breakpoints are 600 / 990 (sidebar collapses) /
   1250; no `!important`. `errorElement` on routes. `console.*` in web `src` is an eslint error
   (`no-console`; prod builds strip it anyway): report through `logError` in `src/lib/log.js`, which
   reaches Sentry when `VITE_SENTRY_DSN` is set (`src/lib/sentry.js`, release = build hash) and prints
   in dev. e2e lives in `react-spa/e2e` (Playwright, real API on a scratch DB, coach SSE mocked —
   see `e2e/global-setup.cjs`); a new user flow gets a spec there, kept under ~15 s.
9. **Config:** server env is validated in `server/config/index.js` (zod, fail-fast) — add new vars
   there and in `server/.env.example`. Never commit secrets.
10. **Tests along the way:** new pure function → unit test in the same change; new route →
    integration test; new component → RTL/RNTL test. Keep comments that explain *why*
    (audit refs like `T-7.1`, `W-18`); delete code you replace — no dual paths.

## Verify before you finish (what CI runs)

```
npm -w packages/shared run build && npm -w packages/shared run test:coverage && npm -w packages/shared run typecheck
npm -w server run lint && npm -w server test
CONTRACT_VALIDATE_RESPONSES=1 npm -w server run test:integration      # needs Postgres (PG* env)
npm -w react-spa exec -- eslint . --max-warnings 0 && npm -w react-spa test && npm -w react-spa run build
npm -w react-spa run test:e2e                                          # Playwright smoke, needs Postgres
cd BikeLabApp && npm run typecheck && npx eslint src --max-warnings 0 && npm test
npm run lint:dup                                                       # jscpd, threshold 6 %
```
`docs/audit/quality-gates.md` has current numbers and the report-only gates (knip, npm audit).

## Environments

- Production: Render, autodeploy from `main`, `npm run build` / `npm run start` at repo root, Node 22
  (`.node-version`). Web and API share the host `bikelab.app`. Env: `PG*`, `JWT_SECRET` (≥32 chars),
  `STRAVA_*`, `OPENAI_API_KEY`, `COACH_MODEL` (default `gpt-6-luna`, must be enabled on the OpenAI
  account; Responses API, one model for all users) + `COACH_REASONING_EFFORT` (default `low`; chosen with
  `server/scripts/bench-coach.js`), `LEGACY_MOBILE_COMPAT=true` (until the new app build is in the
  store — then remove it, delete the `legacyMobile*` branches and set `ACCESS_TOKEN_TTL=1h`).
  Optional: `REDIS_URL`, `SENTRY_DSN`, the sign-in providers (`APPLE_*`, `GOOGLE_CLIENT_IDS`,
  `IDENTITY_TOKEN_ENC_KEY` — see `server/.env.example`).
- Local dev: `server` with `.env` (the owner's local server points at the production DB — be
  careful with destructive scripts), `react-spa` on Vite 5173, app via Metro. Strava OAuth only
  works against the production callback URL.
- App: `SENTRY_DSN` in `src/config.ts` enables Sentry (`docs/sentry.md`); Maestro flows in
  `.maestro/` (`docs/maestro.md`).

## Working conventions

- Small, focused changes; one concern per commit. Commit messages say *why*.
- Don't add npm dependencies casually; when you do, root `npm install` (or `BikeLabApp npm install` +
  `pod install` for native modules) and mention it in the PR/report.
- Never add binary files through an agent; never touch `react-spa/src/assets/img/**` programmatically.
- Account plans (Free / Pro, `docs/plans/pro-accounts.md`, 12/2026): what a plan allows is ONE table,
  `PLAN_LIMITS` in `packages/shared/src/constants/plans.ts` — never a number in a route or a screen. A
  new limited feature = a row there, a gate from `server/middleware/plan.js` (or
  `services/coachPlanGuard.js` for a coach tool), and a refusal through `entitlements.planLimitError`
  (402 `PLAN_LIMIT_REACHED`). Clients only draw what `GET /api/account/plan` says; they never decide.
  Integration tests that need more than Free allows create the rider with `createUser(…, {pro: true})`.
- Owner decisions already made (don't relitigate): sign-in moves to Apple / Google with Strava as an
  integration (`docs/plans/auth-providers.md`, 11/2026) — until that plan's cutover the Strava login
  flow stays exactly as it is, the store build depends on it;
  web legacy pages Rides/Events/Weather kept; Nutrition page removed; Checklist is a Garage block
  (web + app) linking to its own page/screen; admin is a lazy chunk behind `is_admin`; no feature
  transfers between web and app unless asked.

## Where to start for common tasks

- New/changed endpoint: `packages/shared/src/api/contract/<domain>.ts` → `server/routes/<domain>.js`
  (+ service/repo) → integration test → `src/data/hooks/useX` in the client(s).
- New app screen: `src/screens/<Name>Screen.tsx` (+ `src/screens/<Name>/` pieces), route in
  `src/navigation/types.ts` + `App.tsx`, i18n keys, data via `src/data/hooks`.
- New web page: `src/pages/<Name>Page.jsx` (lazy in `src/App.jsx`), CSS next to it, hooks from
  `src/data/hooks`, primitives from `src/ui`.
- Restyling (e.g. the Checklist section): the data hooks and contract stay; change only the
  screen/page and its pieces; keep testIDs used by `.maestro/*.yaml`.
