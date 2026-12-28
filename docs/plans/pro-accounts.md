# Account plans: Free and Pro

**Date:** 2026-12-28 · **Scope:** two plans for an account, the limits of the free one, how an account becomes Pro
before there are purchases, and the place a store purchase will land. Server, app, web admin and the Edge app.
Purchases themselves (StoreKit, receipts, the Pro screen's buy button) are the next piece of work — §7.

## 0. Decisions (owner, 2026-12-28)

| Topic | Decision |
|---|---|
| Coach on Free | 20 messages a calendar month. |
| Goals on Free | 2 active goals at a time. |
| Plans on Free | 4 training plans in the calendar a month, each at most a week ahead. |
| Pro only | Race plan from a route file (GPX / FIT); workouts on the Garmin Edge. |
| How an account becomes Pro now | By hand, from the admin panel. No trial, no Pro for existing riders. |

Decided while building (say if any should go the other way):

- **Pro has no monthly limits.** The daily AI token budget and the hourly rate limit stay for everyone, as a fuse.
- **An admin is Pro** without an entitlement (`source: 'staff'`).
- **A month is the UTC calendar month**, like the daily AI budget's UTC day. Counters start again on the 1st.
- **A message counts once it is answered.** A reply that failed costs nothing.
- **One plan = one coach reply that schedules sessions**, however many tool calls it took. Re-planning counts.
- **The horizon is for training sessions the coach schedules** (`planned_ride`). A race, a rest day or a note can go on
  any date, and what the rider adds to the calendar by hand is not limited.
- **Nothing a rider already has is taken away.** A third active goal or a plan that runs for months stays; the limit
  applies to the next one (an account over the limit shows "3 of 2").
- **Reopening a completed goal** takes a goal slot, like a new one.
- **The Edge app's other pages** (garage, goals, last ride) and pairing are for every plan; only the week of workouts
  and the workout file are Pro.

## Status

| Step | State |
|---|---|
| 1 Limits table, plan schema, contract | ✅ `packages/shared`: `constants/plans.ts`, `calc/accountPlan.ts`, `types/plan.ts`, `api/planLimit.ts`, `coach/planLimit.ts`, `coach/streamError.ts`, contract `account.plan`, `admin.grantPro` / `revokePro` |
| 2 Entitlements and counters | ✅ migration `1758000000025_account-plans.sql`, `repositories/entitlements.js`, `services/entitlements.js` |
| 3 Route gates | ✅ `middleware/plan.js` on coach chat, goals, race courses, Garmin sessions |
| 4 Inside a coach reply | ✅ `services/coachPlanGuard.js`, wired in `routes/coach.js` |
| 5 Admin: give / take back Pro | ✅ server routes, web `pages/admin/ProDialog.jsx`, Plan column in Users |
| 6 App | ✅ `useAccountPlan`, `ProScreen`, chat meter and limit card, the row under a reply, locks — not seen on a device |
| 7 Edge app | ✅ "Workouts are part of Pro" on a locked week — **not compiled**, needs a build with the Connect IQ SDK |
| 8 Tests | ✅ `server/test/integration/accountPlans.test.js` (real Postgres, model faked), shared, app and web unit tests |
| 9 With the real model | ⏳ owner — how the coach words the limits in a Free account's chat (§4) |
| 10 Purchases | ⏳ §7 |

## 1. The limits — one table

`packages/shared/src/constants/plans.ts`, `PLAN_LIMITS`. The server enforces it; the app draws its meters and the
Free column of the Pro screen from the same numbers. Changing a limit is a deploy, not a migration.

| | Free | Pro |
|---|---|---|
| `coachMessagesPerMonth` | 20 | — |
| `activeGoals` | 2 | — |
| `trainingPlansPerMonth` | 4 | — |
| `planHorizonDays` | 7 | — |
| `racePlan` | no | yes |
| `garminWorkouts` | no | yes |
| `analysisCharts` | no | yes |

`analysisCharts` has no route gate and no refusal: the app draws the power, heart-rate-vs-speed and cadence-vs-speed
charts from activities it already holds. On Free it neither computes nor mounts them; a fixed drawing sits under the blur.

## 2. Who is Pro

An account is Pro while it holds an entitlement in force, or is an admin. There is no plan column on `users`: the
answer is read when needed (`services/entitlements.js` `getPlan`).

`user_entitlements` — one row per thing that makes an account Pro:

- `source`: `admin` today; `app_store` / `google_play` from the purchase flow.
- `external_id`: the store's stable id of the subscription, unique per source — a renewal updates its row.
- `expires_at` (null = no end date), `revoked_at` (taken back or refunded; the row stays as the record).
- In force = not revoked, started, and not past `expires_at`.

`plan_usage (user_id, metric, period_start, used)` — `coach_messages` and `training_plans` per month. A counter of its
own, not `COUNT(*)` over `coach_messages`: deleting a conversation must not give the messages back. Counted for Pro
too — nothing limits it, the admin panel shows it.

When a fresh Apple / Google account is merged into an older Strava account (`services/accountMerge.js`), its
entitlements move with it: a purchase made right after signing in survives connecting Strava.

## 3. What a refusal looks like

**A route** answers `402` with the usual envelope:

```json
{ "error": "The Free plan holds 2 active goals at a time. Complete or delete one, or go Pro for more.",
  "code": "PLAN_LIMIT_REACHED",
  "details": { "limit": "active_goals", "tier": "free", "used": 2, "max": 2 } }
```

`limit` is one of `coach_messages`, `active_goals`, `training_plans`, `plan_horizon`, `race_plan`, `garmin_workouts`;
`reset_at` is there for the monthly ones. The `error` text is English and complete in itself, because the App Store
build knows nothing of plans and shows it as it is. Newer clients go by `code` and `details.limit`
(`planLimitOfError`, `classifyStreamError` → `plan_limit`).

| Route | Gate |
|---|---|
| `POST /api/coach/chat` | month's messages — refused before the stream opens, nothing is stored |
| `POST /api/meta-goals`, `POST /api/meta-goals/ai-generate` | a free goal slot |
| `POST /api/meta-goals/:id/reopen`, `PUT /api/meta-goals/:id` with `status: active` on a completed goal | a free goal slot |
| `POST /api/race-courses` | Pro — refused before the file is read |
| `GET /api/garmin/sessions/:id`, `…/fit` | Pro |
| `GET /api/garmin/week` | not an error: an empty week with `lock: 1`, so the device can say why |

`GET /api/account/plan` returns the tier, its limits and features, and this month's use — what the clients draw from.

The coach-message check fails open, like the AI budget: if the plan cannot be read, the reply runs without plan limits
and is not counted, rather than the coach going down.

## 4. Inside a coach reply

`services/coachPlanGuard.js`. The tools in `aiCoach.js` know nothing of plans; the chat loop asks the guard before
each tool call.

**The model is told** — a paragraph appended to the system prompt on Free (last, so the shared prefix stays a
prompt-cache hit): the dates sessions can be scheduled on, plans left this month, goals held, messages left, that race
plans are Pro, and how to behave — still coach a longer build-up in a few lines, schedule the coming week in full, say
once that Pro puts the whole plan in the calendar, no long apology, no workaround.

**Refused tool calls** come back to the model as the tool's result, and the tool does not run:

```json
{ "error": "Nothing was done. On the Free plan a training session can be scheduled from … to … only …",
  "code": "PLAN_LIMIT", "limit": "plan_horizon", "tier": "free", "max": 7, "horizon_end": "2027-01-04" }
```

| Tool | Refused when |
|---|---|
| `schedule_training_plan` | any session is past the horizon (the whole call — the model resends the week); or the month's plans are used |
| `create_calendar_event` | a training session past the horizon; or `race_course_id` on Free |
| `update_calendar_event` | moving a training session past the horizon; or `race_course_id` on Free |
| `create_goal` | no free goal slot — before the goal generator (a model call of its own) runs |
| `update_goal` `status: active` | reopening with no free slot |
| `plan_race` | Free |

The refusal is stored with the reply like any tool result, so the clients show the way to Pro under that reply, also
when the chat is reopened (`planLimitsOfReply`).

Not verified with the real model: the wording of those replies. Worth one chat on a Free account — "plan my next two
months", then "add it to the calendar".

## 5. The app

- `useAccountPlan()` — `GET /api/account/plan`; invalidated after every coach reply and every failed one.
- **Pro screen** (`ProScreen`, a root modal, route `Pro` with `highlight`; owner's choice of 2026-12-28 after three
  rounds — "it should impress and make one want to read into it", dark): the whole screen dark; the coach orb's colours
  behind the header (`Pro/ProHero` `ProGlow` — SVG radial gradients, not the Skia orb), the plan as a badge, the
  headline "Your whole season, coached."; the month as one strip of three numbers with the day they start again; then
  a card per feature with the feature in miniature (`Pro/ProCards`, shapes in `Pro/showcase.ts`): the season as
  eighteen weekly bars by phase with Free's first week ringed, Coach and Goals as Free's number struck through beside
  ∞, a race profile with numbered climbs, watt chips and feed marks, a session's blocks on an Edge, the three
  Analysis charts Pro opens (`Pro/AnalysisCard`). The three features
  Free lacks carry a solid accent PRO tag; the card of the limit that brought the rider there has an accent border. A
  pinned button, inactive today ("Subscriptions open soon") — where the purchase goes. On Pro: the same cards without
  counters, Free marks, tags or the button. The pictures are illustrations, not the rider's own plan, route or workout.
  Each section plays once as it scrolls into view (`Pro/Reveal`, `Pro/motion.ts`; opacity and transforms on the native
  driver; finished at once under Reduce Motion): weeks rise in turn, Free's number is struck and ∞ comes in, the race
  profile is uncovered start to finish, the session's blocks rise. The screen scrolls itself to the marked card. No
  stepped tour (owner, 2026-12-28: "not for now").
- **Coach chat:** a quiet line above the input, "17 of 20 messages left this month · Pro". With none left the input
  gives way to a card: when they come back, and "See BikeLab Pro". Sending from a chip or the home prompt with none
  left opens the Pro screen instead of a request that would be refused.
- **Under a reply the plan cut short:** one tinted row per limit ("On Free the coach plans a week ahead…  Pro ›").
- **Paperclip:** on Free the route-file option reads "· Pro" and opens the Pro screen.
- **Ride screen** (opened from the last-ride card on the main screen): above "Discuss with Coach" a line with the
  messages left; with none left the button opens the Pro screen on the coach card — unless a chat about that ride
  already exists, which is reopened as before (it costs nothing).
- **Analysis tab:** on Free the three charts of `analysisCharts` are a blurred drawing with "Go Pro"
  (`components/analysis/LockedChart`), which opens the Pro screen on its Analysis card. The stat cards stay.
- **Goal screen:** reopening a goal with no free slot opens the Pro screen.
- **Garmin screen:** on Free a card says workouts on the Edge are part of Pro.
- **Profile:** a "BikeLab Pro" row on top with the plan and the messages left.

The Pro screen was chosen from a mockup; the rest (chat line, limit card, row under a reply) is a first version in
the app's existing language and was not drawn first.

## 6. Giving Pro by hand

Admin → Users: a Plan column (Free / Pro, until when, or "admin"), this month's coach messages, and a star button that
opens a dialog — 1 month, 3 months, 1 year, no end date, and "Take Pro back" for hand-given Pro.

- `PUT /api/admin/users/:userId/pro` `{expires_at?: ISO | null, note?}` — one `admin` row per account; giving again
  replaces the end date.
- `DELETE /api/admin/users/:userId/pro` — sets `revoked_at`. A store subscription is not touched.

**Seeing both plans on a phone (TestFlight).** An admin is always Pro, so an admin's profile in the app has a Free / Pro
switch right under the plan card. `PUT /api/account/plan/preview` `{tier}` sets `users.preview_free_plan`; while it is
on, `getPlan` answers Free for that one account, with the real limits and this month's real counters, even over an
entitlement. It is ignored once the account is not an admin, and `DEV_FORCE_PLAN` wins over it.

To see the other plan while debugging, set `DEV_FORCE_PLAN=free` or `pro` in `server/.env` and restart
the server: every account is on that plan, admins included, and the entitlements stay as they are. The
server refuses to start with it in production.

## 7. Purchases — what is ready and what is not

Ready: `entitlements.applyStoreSubscription({userId, source, externalId, productId, expiresAt, revokedAt})`. One row
per subscription, keyed by `(source, external_id)`: the first purchase inserts, a renewal moves `expires_at`, a refund
sets `revoked_at`, a re-subscribe clears it. Everything else already reads from that table.

To build:

1. **Products** in App Store Connect (a subscription group; monthly and yearly). Price and whether there is an intro
   offer are open.
2. **App:** StoreKit 2 through a library; the Pro screen shows the products, buys, and has "Restore purchases". After a
   purchase the app sends the signed transaction to the server; set `appAccountToken` to a per-account UUID so server
   notifications can be tied to the account.
3. **Server:** a route that verifies the signed transaction with Apple and calls `applyStoreSubscription`; and the App
   Store Server Notifications V2 endpoint (renewed, expired, refunded, revoked) calling the same function.
4. **Web:** Pro bought in the app applies to the account everywhere; selling on the web is a separate decision.

Open before selling:

- **Garmin.** The Developer Program terms noted in `garmin-connect-api.md` say income from the API needs written
  permission. Whether charging for workouts on the Edge (the Connect IQ app, a different program) falls under that or
  under Connect IQ's own rules was not checked.
- **Strava.** The API agreement's terms on paid features were not re-read for this.
- **The App Store build** shares the backend: from the deploy on, its riders are on Free too and see the server's
  English text on a refusal. If that build must stay as it is until the new one ships, the limits need a switch
  (not built — say if wanted).
- **Price of a Free rider.** 20 messages a month is under a dollar at today's cost of a reply; the daily token budget
  (`AI_DAILY_TOKEN_BUDGET`, 2M) is far above what 20 messages use and could be lowered for Free.

## 8. Known limits

- Two requests at the same instant can both pass a check and go one over a limit.
- "Today" for the horizon is the server's date, like the coach's own.
- The web app shows no plan, meter or Pro page: a refusal there is the server's text in a toast or the chat's error
  line. The web has no route-file upload, so nothing to lock.
- `plan_usage` rows of past months are kept; nothing prunes them (two small rows per rider per month).
