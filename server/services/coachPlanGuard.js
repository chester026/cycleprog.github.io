// What the account's plan means inside one coach reply
// (docs/plans/pro-accounts.md §4): the paragraph the model is told, the tool
// calls the plan refuses, and the counting of a scheduled training plan.
//
// The tools themselves (aiCoach.js) know nothing of plans. routes/coach.js
// asks `before` ahead of every tool call and `after` once it has run; a
// refusal goes to the model as the tool's result, with `code: 'PLAN_LIMIT'`
// and the limit it hit, so the reply explains it and the client can add the
// way to Pro under that reply (shared coach/planLimit.ts).
const { PLAN_LIMIT_TOOL_CODE } = require('@bikelab/shared/constants');
const { limitReached, usageLeft } = require('@bikelab/shared/calc');
const { fmtDate } = require('@bikelab/shared/calendar');
const { expandPlanSessions, mondayOfISO } = require('../aiCoach');
const entitlements = require('./entitlements');
const repo = require('../repositories/entitlements');
const { pool } = require('../db');

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// create_calendar_event files anything that is not one of these as a
// planned ride (aiCoach.js) — the horizon applies to those.
const NOT_A_SESSION = new Set(['rest_day', 'maintenance', 'purchase', 'event', 'note']);

function refusal(limit, plan, text, extra = {}) {
  return { error: text, code: PLAN_LIMIT_TOOL_CODE, limit, tier: plan.tier, ...extra };
}

const NOTHING_DONE = 'Nothing was done.';

/**
 * @param {{userId: number, plan: object, usage: {coach_messages: number, training_plans: number, resetAt: string}, now?: Date}} turn
 *   `plan` from entitlements.getPlan, `usage` from entitlements.getMonthlyUsage, both read before the reply started.
 */
function createTurnGuard({ userId, plan, usage, now = new Date() }) {
  const { limits } = plan;
  const today = fmtDate(now);
  const horizon = entitlements.horizonEnd(plan, now);
  const resetDay = usage.resetAt.slice(0, 10);
  let plansUsed = usage.training_plans;
  // One plan = one reply that schedules sessions, however many calls the
  // model splits it into.
  let planCounted = false;

  const pastHorizon = (date) => horizon != null && typeof date === 'string' && ISO_DATE_RE.test(date) && date > horizon;

  const horizonRefusal = (dates) =>
    refusal(
      'plan_horizon',
      plan,
      `${NOTHING_DONE} On the Free plan a training session can be scheduled from ${today} to ${horizon} only, and this call has ` +
        `${dates.length === 1 ? `one on ${dates[0]}` : `sessions after that (${dates[0]} … ${dates[dates.length - 1]})`}. ` +
        `Send the call again with only the sessions dated ${today} to ${horizon}, and tell the rider in one sentence that the later ` +
        'weeks are planned week by week on Free and that Pro puts the whole plan in the calendar.',
      { max: limits.planHorizonDays, horizon_end: horizon }
    );

  const racePlanRefusal = () =>
    refusal(
      'race_plan',
      plan,
      `${NOTHING_DONE} Race plans from a route file are part of BikeLab Pro, and this rider is on the Free plan. Say so in one ` +
        'sentence, do not pace the course yourself segment by segment, and offer what you can do without it: general advice for the ' +
        'course from its length and climbing.'
    );

  async function goalRefusal() {
    if (limits.activeGoals == null) return null;
    const used = await repo.countActiveGoals(userId);
    if (!limitReached(used, limits.activeGoals)) return null;
    return refusal(
      'active_goals',
      plan,
      `${NOTHING_DONE} The Free plan holds ${limits.activeGoals} active goals at a time and the rider has ${used}. Tell them one has ` +
        'to be completed or deleted first (name the ones they have, from get_goals_progress), or that Pro has no such limit. Do not ' +
        'delete or complete a goal for them unless they ask.',
      { used, max: limits.activeGoals }
    );
  }

  async function before(name, args = {}) {
    if (name === 'plan_race' && !limits.racePlan) return racePlanRefusal();

    if (name === 'create_goal') return goalRefusal();

    if (name === 'update_goal' && args.status === 'active' && args.goal_id != null && limits.activeGoals != null) {
      const goal = await pool.query('SELECT status FROM meta_goals WHERE id = $1 AND user_id = $2', [args.goal_id, userId]);
      // Reopening a completed goal makes one more active goal.
      if (goal.rows[0] && goal.rows[0].status !== 'active') return goalRefusal();
      return null;
    }

    if (name === 'schedule_training_plan') {
      if (!planCounted && limitReached(plansUsed, limits.trainingPlansPerMonth)) {
        return refusal(
          'training_plans',
          plan,
          `${NOTHING_DONE} The Free plan includes ${limits.trainingPlansPerMonth} training plans in the calendar a month and all are ` +
            `used; the count starts again on ${resetDay}. Tell the rider that, give the week's sessions as text in your reply instead ` +
            '(they can add them to the calendar by hand), and mention once that Pro has no monthly limit. Do not add the sessions one ' +
            'by one with create_calendar_event to get around this.',
          { used: plansUsed, max: limits.trainingPlansPerMonth, reset_at: usage.resetAt }
        );
      }
      if (horizon != null && typeof args.week1_start === 'string' && ISO_DATE_RE.test(args.week1_start) && Array.isArray(args.sessions)) {
        const expanded = expandPlanSessions(args.sessions, mondayOfISO(args.week1_start));
        // A list the tool itself would refuse is left to the tool: its
        // message tells the model what to fix.
        const late = expanded.error ? [] : expanded.rows.map((row) => row.date).filter(pastHorizon).sort();
        if (late.length > 0) return horizonRefusal(late);
      }
      return null;
    }

    if (name === 'create_calendar_event') {
      if (args.race_course_id != null && !limits.racePlan) return racePlanRefusal();
      if (!NOT_A_SESSION.has(args.type) && pastHorizon(args.start_date)) return horizonRefusal([args.start_date]);
      return null;
    }

    if (name === 'update_calendar_event') {
      if (args.race_course_id != null && !limits.racePlan) return racePlanRefusal();
      if (args.event_id != null && pastHorizon(args.start_date)) {
        const event = await pool.query('SELECT type FROM calendar_events WHERE id = $1 AND user_id = $2', [args.event_id, userId]);
        if (event.rows[0]?.type === 'planned_ride') return horizonRefusal([args.start_date]);
      }
      return null;
    }

    return null;
  }

  async function after(name, result) {
    if (name !== 'schedule_training_plan' || planCounted) return;
    if (!result || result.error || !(result.scheduled > 0 || result.replaced > 0)) return;
    planCounted = true;
    plansUsed = await entitlements.recordUsage(userId, 'training_plans', now);
  }

  /** The paragraph appended to the system prompt; empty on a plan without limits. */
  function instructions(activeGoals) {
    if (plan.tier !== 'free') return '';
    const messagesLeft = usageLeft(usage.coach_messages, limits.coachMessagesPerMonth);
    const plansLeft = usageLeft(plansUsed, limits.trainingPlansPerMonth);
    const goalsFull = limitReached(activeGoals, limits.activeGoals);
    return [
      '## Account plan: Free',
      'This rider is on BikeLab\'s Free plan. What it allows, and what you do about it:',
      `- Calendar horizon: a training session can be scheduled from ${today} to ${horizon} (${limits.planHorizonDays} days ahead) and no ` +
        'later — schedule_training_plan and create_calendar_event refuse one after that date. So a plan you put in the calendar covers ' +
        'that window. When the rider asks for more (a month, a season, the build-up to a race), still do the coaching: give the shape of ' +
        'the whole build-up in a few lines — phases, hours a week, what each phase is for — then write and schedule the coming week in ' +
        'full, and say once, in one sentence, that on Free the next weeks are planned week by week and that Pro puts the whole plan in ' +
        'the calendar. A race or another event (type "event"), a rest day or a note can go on any date.',
      plansLeft > 0
        ? `- Training plans in the calendar: ${plansLeft} of ${limits.trainingPlansPerMonth} left this month. One plan = one reply in which ` +
          'you schedule sessions with schedule_training_plan, so put the whole week in at once, not in parts over several replies.'
        : `- Training plans in the calendar: none left this month (${limits.trainingPlansPerMonth} a month; the count starts again on ` +
          `${resetDay}). Do not call schedule_training_plan: give the week's sessions as text, and say why once.`,
      `- Active goals: at most ${limits.activeGoals} at a time; the rider has ${activeGoals}.` +
        (goalsFull
          ? ' create_goal will be refused — when a new goal comes up, say that one of the current ones has to be completed or deleted first.'
          : ''),
      '- Race plans from a route file (plan_race) are part of Pro. If the rider attaches a route, say so in one sentence and help with ' +
        'what you can see of the course (its length and climbing) without pacing it segment by segment.',
      `- Coach messages: ${messagesLeft} of ${limits.coachMessagesPerMonth} left this month, this one included. Make the reply count: ` +
        'answer in full, and do not spend the rider\'s next message on a question their data or their own words already answer.',
      'When a tool answers with code "PLAN_LIMIT", nothing was done. Tell the rider plainly what the Free plan does not cover and what ' +
        'you did instead, name Pro once, and move on — the app shows the way to Pro under your reply, so do not explain where to find ' +
        'it. No long apology, no repeating the offer in later replies, and no workaround that defeats the limit.',
    ].join('\n');
  }

  return { before, after, instructions, horizon };
}

module.exports = { createTurnGuard };
