// Account plans: Free and Pro (docs/plans/pro-accounts.md), on real Postgres.
// Who is on which plan, what Free refuses — on the routes and inside a coach
// reply — what is counted, and how Pro is given, taken back and renewed.
const request = require('supertest');
const { bootstrap } = require('./setup');
const { createUser } = require('./helpers');
const { asStream, RAW_USAGE, completed, toolCallEvents, textStream, textResponse } = require('../fakeResponses');
const { AccountPlanSchema } = require('@bikelab/shared/types');
const { usagePeriod } = require('@bikelab/shared/calc');

const pad = (n) => String(n).padStart(2, '0');
const localISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const weekdayOf = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();

describe('account plans', () => {
  let app, pool, coach, entitlements, admin, free, pro;
  const today = localISO(new Date());
  const thisMonday = addDays(today, weekdayOf(today) === 0 ? -6 : 1 - weekdayOf(today));
  const period = usagePeriod(new Date());
  const as = (user) => (req) => req.set('Authorization', `Bearer ${user.token}`);
  const planOf = async (user) => (await as(user)(request(app).get('/api/account/plan'))).body;
  const setUsage = (user, metric, used) =>
    pool.query(
      `INSERT INTO plan_usage (user_id, metric, period_start, used) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, metric, period_start) DO UPDATE SET used = EXCLUDED.used`,
      [user.id, metric, period.start, used]
    );
  const addGoal = async (user, title, status = 'active') =>
    (await pool.query(`INSERT INTO meta_goals (user_id, title, status) VALUES ($1, $2, $3) RETURNING id`, [user.id, title, status])).rows[0].id;
  const steady = (minutes) => [
    { kind: 'warmup', minutes: 10, zone: 1 },
    { kind: 'steady', minutes: minutes - 15, zone: 2, watts_low: 102, watts_high: 137, cue: 'Easy, in the range.' },
    { kind: 'cooldown', minutes: 5, zone: 1 },
  ];
  // One session on the given date, the way schedule_training_plan takes it.
  const sessionOn = (date, title = '60′ Z2') => ({
    weeks: [1 + Math.floor((new Date(`${date}T00:00:00Z`) - new Date(`${thisMonday}T00:00:00Z`)) / (7 * 86400000))],
    weekday: WEEKDAYS[weekdayOf(date)],
    title,
    description: 'Steady aerobic ride.',
    workout_steps: steady(60),
  });

  beforeAll(async () => {
    ({ app, pool } = await bootstrap());
    ({ coach } = require('../../services/coach'));
    entitlements = require('../../services/entitlements');
    admin = await createUser(pool, app, request, { isAdmin: true });
    free = await createUser(pool, app, request);
    pro = await createUser(pool, app, request);
  }, 30000);

  describe('GET /api/account/plan', () => {
    it('needs a session', async () => {
      expect((await request(app).get('/api/account/plan')).status).toBe(401);
    });

    it('a new account is Free: 20 messages, 2 goals, 4 plans a month, a week ahead, no race plans or Edge workouts', async () => {
      const res = await as(free)(request(app).get('/api/account/plan'));
      expect(res.status).toBe(200);
      expect(AccountPlanSchema.safeParse(res.body).success).toBe(true);
      expect(res.body).toEqual({
        tier: 'free',
        source: null,
        expires_at: null,
        limits: { coach_messages_per_month: 20, active_goals: 2, training_plans_per_month: 4, plan_horizon_days: 7 },
        features: { race_plan: false, garmin_workouts: false, analysis_charts: false },
        usage: {
          coach_messages: { used: 0, max: 20, reset_at: period.resetAt },
          training_plans: { used: 0, max: 4, reset_at: period.resetAt },
          active_goals: { used: 0, max: 2 },
        },
      });
    });

    it('an admin is Pro without an entitlement', async () => {
      expect(await planOf(admin)).toMatchObject({
        tier: 'pro',
        source: 'staff',
        expires_at: null,
        limits: { coach_messages_per_month: null, active_goals: null, training_plans_per_month: null, plan_horizon_days: null },
        features: { race_plan: true, garmin_workouts: true, analysis_charts: true },
      });
    });
  });

  describe('an admin previewing a plan', () => {
    const preview = (user, tier) => as(user)(request(app).put('/api/account/plan/preview')).send({ tier });

    it('is admin only', async () => {
      expect((await request(app).put('/api/account/plan/preview').send({ tier: 'free' })).status).toBe(401);
      expect((await preview(free, 'pro')).status).toBe(403);
      expect((await planOf(free)).tier).toBe('free');
      expect((await preview(admin, 'gold')).status).toBe(400);
    });

    it('is held to the Free limits, even with an entitlement, until switched back', async () => {
      const staff = await createUser(pool, app, request, { isAdmin: true });
      await entitlements.grantPro(staff.id);
      const shown = await preview(staff, 'free');
      expect(shown.status).toBe(200);
      expect(shown.body).toMatchObject({ tier: 'free', source: null, features: { analysis_charts: false } });
      expect((await planOf(staff)).tier).toBe('free');
      await addGoal(staff, 'one');
      await addGoal(staff, 'two');
      await expect(entitlements.assertCanAddGoal(staff.id)).rejects.toMatchObject({ status: 402 });
      // Nobody else's plan moved.
      expect((await planOf(admin)).tier).toBe('pro');

      expect((await preview(staff, 'pro')).body).toMatchObject({ tier: 'pro', source: 'admin' });
      await expect(entitlements.assertCanAddGoal(staff.id)).resolves.toBeUndefined();
    });

    it('means nothing once the account is no longer an admin', async () => {
      const former = await createUser(pool, app, request, { isAdmin: true });
      await preview(former, 'free');
      await pool.query('UPDATE users SET is_admin = false WHERE id = $1', [former.id]);
      await entitlements.grantPro(former.id);
      expect((await planOf(former)).tier).toBe('pro');
    });
  });

  describe('Pro by hand (admin panel)', () => {
    const grant = (user, body) => as(admin)(request(app).put(`/api/admin/users/${user.id}/pro`)).send(body);
    const revoke = (user) => as(admin)(request(app).delete(`/api/admin/users/${user.id}/pro`));

    it('is admin only', async () => {
      expect((await request(app).put(`/api/admin/users/${pro.id}/pro`).send({})).status).toBe(401);
      expect((await as(free)(request(app).put(`/api/admin/users/${free.id}/pro`)).send({})).status).toBe(403);
      expect((await as(free)(request(app).delete(`/api/admin/users/${pro.id}/pro`))).status).toBe(403);
    });

    it('gives Pro until a date, moves the date, and makes it open-ended — one row throughout', async () => {
      const until = new Date(Date.now() + 30 * 86400000).toISOString();
      const first = await grant(pro, { expires_at: until, note: 'beta tester' });
      expect(first.status).toBe(200);
      expect(first.body).toEqual({ success: true, plan: 'pro', pro_source: 'admin', pro_expires_at: until });
      expect(await planOf(pro)).toMatchObject({ tier: 'pro', source: 'admin', expires_at: until });

      const later = new Date(Date.now() + 90 * 86400000).toISOString();
      expect((await grant(pro, { expires_at: later })).body.pro_expires_at).toBe(later);
      expect((await grant(pro, {})).body).toEqual({ success: true, plan: 'pro', pro_source: 'admin', pro_expires_at: null });

      const rows = await pool.query(`SELECT granted_by, expires_at, revoked_at FROM user_entitlements WHERE user_id = $1`, [pro.id]);
      expect(rows.rows).toEqual([{ granted_by: admin.id, expires_at: null, revoked_at: null }]);
    });

    it('refuses an end date in the past, a bare date and an unknown rider', async () => {
      const past = await grant(pro, { expires_at: new Date(Date.now() - 1000).toISOString() });
      expect(past.status).toBe(400);
      expect(past.body.code).toBe('VALIDATION_ERROR');
      expect((await grant(pro, { expires_at: '2030-01-01' })).status).toBe(400);
      const nobody = await as(admin)(request(app).put('/api/admin/users/99999999/pro')).send({});
      expect(nobody.status).toBe(404);
      expect(nobody.body.code).toBe('USER_NOT_FOUND');
      expect((await as(admin)(request(app).delete('/api/admin/users/99999999/pro'))).status).toBe(404);
    });

    it('takes it back, and gives it again', async () => {
      const temp = await createUser(pool, app, request);
      await grant(temp, {});
      expect((await revoke(temp)).body).toEqual({ success: true, plan: 'free', pro_source: null, pro_expires_at: null });
      expect((await planOf(temp)).tier).toBe('free');
      // Nothing to take back is not an error.
      expect((await revoke(temp)).body.plan).toBe('free');
      expect((await grant(temp, {})).body.plan).toBe('pro');
      expect((await pool.query(`SELECT COUNT(*)::int AS n FROM user_entitlements WHERE user_id = $1`, [temp.id])).rows[0].n).toBe(1);
    });

    it('Pro that has run out is Free again', async () => {
      await pool.query(
        `INSERT INTO user_entitlements (user_id, source, starts_at, expires_at) VALUES ($1, 'admin', NOW() - interval '40 days', NOW() - interval '1 day')`,
        [free.id]
      );
      expect((await planOf(free)).tier).toBe('free');
      await pool.query(`DELETE FROM user_entitlements WHERE user_id = $1`, [free.id]);
    });

    it('the users list shows each account’s plan and this month’s coach messages', async () => {
      await setUsage(pro, 'coach_messages', 37);
      const res = await as(admin)(request(app).get('/api/admin/users'));
      expect(res.status).toBe(200);
      const row = (user) => res.body.users.find((u) => Number(u.id) === user.id);
      expect(row(pro)).toMatchObject({ plan: 'pro', pro_source: 'admin', pro_expires_at: null, coach_messages_month: 37 });
      expect(row(free)).toMatchObject({ plan: 'free', pro_source: null, pro_expires_at: null, coach_messages_month: 0 });
      expect(row(admin)).toMatchObject({ plan: 'pro', pro_source: 'staff' });
    });
  });

  describe('a store subscription (the purchase flow’s entry point)', () => {
    it('one row per subscription: bought, renewed, refunded, bought again', async () => {
      const buyer = await createUser(pool, app, request);
      const sub = { userId: buyer.id, source: 'app_store', externalId: 'orig-tx-1', productId: 'bikelab.pro.monthly' };
      const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString();

      const firstEnd = inDays(30);
      await entitlements.applyStoreSubscription({ ...sub, expiresAt: firstEnd });
      expect(await planOf(buyer)).toMatchObject({ tier: 'pro', source: 'app_store', expires_at: firstEnd });

      await entitlements.applyStoreSubscription({ ...sub, expiresAt: inDays(60) });
      expect(new Date((await planOf(buyer)).expires_at).getTime()).toBeGreaterThan(Date.now() + 59 * 86400000);

      await entitlements.applyStoreSubscription({ ...sub, expiresAt: inDays(60), revokedAt: new Date().toISOString() });
      expect((await planOf(buyer)).tier).toBe('free');

      await entitlements.applyStoreSubscription({ ...sub, expiresAt: inDays(30) });
      expect((await planOf(buyer)).tier).toBe('pro');
      expect((await pool.query(`SELECT COUNT(*)::int AS n FROM user_entitlements WHERE user_id = $1`, [buyer.id])).rows[0].n).toBe(1);

      await expect(entitlements.applyStoreSubscription({ ...sub, externalId: '' })).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('goals', () => {
    const create = (user, title) => as(user)(request(app).post('/api/meta-goals')).send({ title });

    it('Free holds two active goals; the third is a 402 that says which limit', async () => {
      expect((await create(free, 'First')).status).toBe(200);
      const second = await create(free, 'Second');
      expect(second.status).toBe(200);
      const third = await create(free, 'Third');
      expect(third.status).toBe(402);
      expect(third.body).toEqual({
        error: 'The Free plan holds 2 active goals at a time. Complete or delete one, or go Pro for more.',
        code: 'PLAN_LIMIT_REACHED',
        details: { limit: 'active_goals', tier: 'free', used: 2, max: 2 },
      });
      expect((await planOf(free)).usage.active_goals).toEqual({ used: 2, max: 2 });

      // The old goal generator makes a goal too.
      const generated = await as(free)(request(app).post('/api/meta-goals/ai-generate')).send({ userGoalDescription: 'Ride 100 km' });
      expect(generated.status).toBe(402);
      expect(generated.body.details.limit).toBe('active_goals');

      // Completing one frees the slot; reopening it needs the slot back.
      const completed = await as(free)(request(app).put(`/api/meta-goals/${second.body.id}`)).send({ status: 'completed' });
      expect(completed.status).toBe(200);
      const replacement = await create(free, 'Replacement');
      expect(replacement.status).toBe(200);
      expect((await as(free)(request(app).post(`/api/meta-goals/${second.body.id}/reopen`))).status).toBe(402);
      expect((await as(free)(request(app).put(`/api/meta-goals/${second.body.id}`)).send({ status: 'active' })).status).toBe(402);
      // An active goal can still be edited, and "reopened" as the no-op it is.
      expect((await as(free)(request(app).put(`/api/meta-goals/${replacement.body.id}`)).send({ status: 'active', title: 'Renamed' })).status).toBe(200);
      expect((await as(free)(request(app).post(`/api/meta-goals/${replacement.body.id}/reopen`))).status).toBe(200);
      expect((await as(free)(request(app).post('/api/meta-goals/99999999/reopen'))).status).toBe(404);
    });

    it('Pro has no such limit; goals a rider already had stay when the account is Free', async () => {
      for (const title of ['A', 'B', 'C']) expect((await create(pro, title)).status).toBe(200);
      const veteran = await createUser(pool, app, request);
      for (const title of ['Old 1', 'Old 2', 'Old 3']) await addGoal(veteran, title);
      expect((await planOf(veteran)).usage.active_goals).toEqual({ used: 3, max: 2 });
      expect((await create(veteran, 'One more')).status).toBe(402);
      expect((await as(veteran)(request(app).get('/api/meta-goals'))).body).toHaveLength(3);
    });
  });

  describe('race plans and Edge workouts are Pro', () => {
    const gpx = Buffer.from('<?xml version="1.0"?><gpx><trk><name>x</name><trkseg></trkseg></trk></gpx>');

    it('a route file is refused on Free before it is read', async () => {
      const res = await as(free)(request(app).post('/api/race-courses')).attach('file', gpx, 'race.gpx');
      expect(res.status).toBe(402);
      expect(res.body).toEqual({
        error: 'Race plans from a route file are part of BikeLab Pro.',
        code: 'PLAN_LIMIT_REACHED',
        details: { limit: 'race_plan', tier: 'free' },
      });
      // Pro gets as far as the file itself.
      expect((await as(pro)(request(app).post('/api/race-courses')).attach('file', gpx, 'race.gpx')).body.code).toMatch(/^COURSE_/);
    });

    it('the Edge gets an empty, locked week on Free and no session or workout file', async () => {
      const pair = async (user) => {
        const start = await request(app).post('/api/garmin/pair/start').send({ device_id: `edge-${user.id}`, device_name: 'Edge 1040' });
        await as(user)(request(app).post('/api/garmin/pair/confirm')).send({ code: start.body.code });
        return (await request(app).post('/api/garmin/pair/poll').send({ poll_key: start.body.poll_key })).body.token;
      };
      const event = async (user) =>
        (await pool.query(
          `INSERT INTO calendar_events (user_id, type, title, start_date, source) VALUES ($1, 'planned_ride', 'Z2 hour', $2, 'coach') RETURNING id`,
          [user.id, today]
        )).rows[0].id;
      const device = (token) => (req) => req.set('Authorization', `Bearer ${token}`);

      const freeToken = await pair(free);
      const freeEvent = await event(free);
      const week = await device(freeToken)(request(app).get('/api/garmin/week')).query({ from: today });
      expect(week.status).toBe(200);
      expect(week.body).toEqual({ v: 1, from: today, days: [], lock: 1 });
      const session = await device(freeToken)(request(app).get(`/api/garmin/sessions/${freeEvent}`));
      expect(session.status).toBe(402);
      expect(session.body.details).toEqual({ limit: 'garmin_workouts', tier: 'free' });
      expect((await device(freeToken)(request(app).get(`/api/garmin/sessions/${freeEvent}/fit`))).status).toBe(402);
      // The rest of the device app is for everyone.
      expect((await device(freeToken)(request(app).get('/api/garmin/home'))).status).toBe(200);

      const proToken = await pair(pro);
      const proEvent = await event(pro);
      const proWeek = await device(proToken)(request(app).get('/api/garmin/week')).query({ from: today });
      expect(proWeek.body.lock).toBeUndefined();
      expect(proWeek.body.days[0].ev.map((s) => s.id)).toEqual([Number(proEvent)]);
      expect((await device(proToken)(request(app).get(`/api/garmin/sessions/${proEvent}`))).status).toBe(200);
    });
  });

  describe('the coach', () => {
    let createSpy, rider, goalId;
    const chat = (user, message) =>
      as(user)(request(app).post('/api/coach/chat'))
        .send({ message })
        .buffer(true)
        .parse((res, callback) => {
          let raw = '';
          res.on('data', (chunk) => { raw += chunk; });
          res.on('end', () => callback(null, raw));
        });
    const sseEvents = (res) => res.body.split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)));
    const call = (n, name, args) => toolCallEvents({ itemId: `fc_${n}`, callId: `call_${n}`, name, argumentsJson: JSON.stringify(args) });
    // The streamed rounds the fake model plays, in order; the suggestions call gets none.
    const playRounds = (rounds) => {
      let round = 0;
      createSpy = vi.spyOn(coach.openai.responses, 'create').mockImplementation(async (params) => {
        if (!params.stream) return textResponse('[]');
        return rounds[Math.min(round++, rounds.length - 1)]();
      });
    };
    const streamed = () => createSpy.mock.calls.map(([params]) => params).filter((params) => params.stream);
    const toolOutputs = (roundIndex) =>
      streamed()[roundIndex].input.filter((item) => item.type === 'function_call_output').map((item) => JSON.parse(item.output));
    const sessionsOf = async (user) =>
      (await pool.query(
        `SELECT to_char(start_date, 'YYYY-MM-DD') AS date, type FROM calendar_events WHERE user_id = $1 AND source = 'coach' AND title <> 'Z2 hour' ORDER BY start_date`,
        [user.id]
      )).rows;

    beforeAll(async () => {
      rider = await createUser(pool, app, request);
      goalId = await addGoal(rider, 'Spring fitness');
    });
    afterEach(() => createSpy?.mockRestore());

    it('tells the model what Free allows, with what is left; says nothing on Pro', async () => {
      await setUsage(rider, 'coach_messages', 3);
      playRounds([() => textStream('Hi.', RAW_USAGE)]);
      expect((await chat(rider, 'Hello')).status).toBe(200);
      const instructions = streamed()[0].instructions;
      expect(instructions).toContain('## Account plan: Free');
      expect(instructions).toContain(`from ${today} to ${addDays(today, 7)} (7 days ahead)`);
      expect(instructions).toContain('Training plans in the calendar: 4 of 4 left this month');
      expect(instructions).toContain('at most 2 at a time; the rider has 1.');
      expect(instructions).toContain('Coach messages: 17 of 20 left this month');
      // The plan's paragraph comes last, after everything riders share.
      expect(instructions.indexOf('## Account plan: Free')).toBeGreaterThan(instructions.length / 2);
      createSpy.mockRestore();

      playRounds([() => textStream('Hi.', RAW_USAGE)]);
      await chat(pro, 'Hello');
      expect(streamed()[0].instructions).not.toContain('Account plan');
    });

    it('counts a message once it is answered — for Pro too, where nothing limits it', async () => {
      // The reply above was the rider's fourth this month.
      expect((await planOf(rider)).usage.coach_messages).toEqual({ used: 4, max: 20, reset_at: period.resetAt });
      expect((await planOf(pro)).usage.coach_messages).toMatchObject({ used: 38, max: null });
    });

    it('a reply that failed is not counted', async () => {
      createSpy = vi.spyOn(coach.openai.responses, 'create').mockRejectedValue(new Error('upstream down'));
      const res = await chat(rider, 'Hello again');
      expect(sseEvents(res).some((e) => e.type === 'error')).toBe(true);
      expect((await planOf(rider)).usage.coach_messages.used).toBe(4);
    });

    it('the twentieth message is answered, the twenty-first is a 402 before any stream', async () => {
      await setUsage(rider, 'coach_messages', 19);
      playRounds([() => textStream('Last one.', RAW_USAGE)]);
      expect((await chat(rider, 'One more')).status).toBe(200);
      const calls = createSpy.mock.calls.length;

      const refused = await as(rider)(request(app).post('/api/coach/chat')).send({ message: 'And another' });
      expect(refused.status).toBe(402);
      expect(refused.headers['content-type']).toMatch(/application\/json/);
      expect(refused.body).toEqual({
        error: 'You have used all 20 coach messages of this month on the Free plan. BikeLab Pro has no monthly limit.',
        code: 'PLAN_LIMIT_REACHED',
        details: { limit: 'coach_messages', tier: 'free', used: 20, max: 20, reset_at: period.resetAt },
      });
      // No model call, no message stored.
      expect(createSpy.mock.calls.length).toBe(calls);
      const stored = await pool.query(
        `SELECT COUNT(*)::int AS n FROM coach_messages m JOIN coach_conversations c ON c.id = m.conversation_id WHERE c.user_id = $1 AND m.content = 'And another'`,
        [rider.id]
      );
      expect(stored.rows[0].n).toBe(0);
      await setUsage(rider, 'coach_messages', 5);
    });

    it('last month’s messages do not count', async () => {
      const lastMonth = usagePeriod(new Date(Date.now() - 32 * 86400000)).start;
      await pool.query(`INSERT INTO plan_usage (user_id, metric, period_start, used) VALUES ($1, 'coach_messages', $2, 20)`, [rider.id, lastMonth]);
      expect((await planOf(rider)).usage.coach_messages.used).toBe(5);
    });

    it('schedules the coming week and counts it as one plan, however many calls it took', async () => {
      const first = { goal_id: goalId, week1_start: thisMonday, sessions: [sessionOn(addDays(today, 1), 'Tempo'), sessionOn(addDays(today, 3))] };
      const second = { goal_id: goalId, week1_start: thisMonday, sessions: [sessionOn(addDays(today, 7), 'Long ride')] };
      playRounds([
        () => asStream([...call(1, 'schedule_training_plan', first), completed(RAW_USAGE)]),
        () => asStream([...call(2, 'schedule_training_plan', second), completed(RAW_USAGE)]),
        () => textStream('Your week is in the calendar.'),
      ]);
      const res = await chat(rider, 'Plan my week');
      expect(res.status).toBe(200);
      expect(toolOutputs(1)[0]).toMatchObject({ scheduled: 2 });
      expect((await sessionsOf(rider)).map((s) => s.date)).toEqual([addDays(today, 1), addDays(today, 3), addDays(today, 7)]);
      expect((await planOf(rider)).usage.training_plans).toEqual({ used: 1, max: 4, reset_at: period.resetAt });
    });

    it('refuses a session past the week — nothing of that call goes in, and the reply carries the limit', async () => {
      const args = {
        goal_id: goalId,
        week1_start: thisMonday,
        sessions: [sessionOn(addDays(today, 2), 'In reach'), sessionOn(addDays(today, 8), 'Too far'), sessionOn(addDays(today, 15), 'Far too far')],
      };
      const before = await sessionsOf(rider);
      playRounds([
        () => asStream([...call(1, 'schedule_training_plan', args), completed(RAW_USAGE)]),
        () => textStream('On Free I plan a week at a time.'),
      ]);
      const res = await chat(rider, 'Plan my month');
      const refusal = toolOutputs(1)[0];
      expect(refusal).toMatchObject({ code: 'PLAN_LIMIT', limit: 'plan_horizon', tier: 'free', max: 7, horizon_end: addDays(today, 7) });
      expect(refusal.error).toContain(`from ${today} to ${addDays(today, 7)} only`);
      expect(refusal.error).toContain(`${addDays(today, 8)} … ${addDays(today, 15)}`);
      expect(await sessionsOf(rider)).toEqual(before);
      expect((await planOf(rider)).usage.training_plans.used).toBe(1);

      // Clients find the limit on the stored reply and add the way to Pro under it.
      const conversationId = sseEvents(res).find((e) => e.type === 'done').conversation_id;
      const detail = await as(rider)(request(app).get(`/api/coach/conversations/${conversationId}`));
      const stored = detail.body.messages.find((m) => m.role === 'assistant');
      expect(stored.tool_calls).toHaveLength(1);
      expect(stored.tool_calls[0]).toMatchObject({ name: 'create_calendar_event', status: 'done', result: { code: 'PLAN_LIMIT', limit: 'plan_horizon' } });
    });

    it('a single session follows the same horizon; a race, a rest day or a note does not', async () => {
      const single = (n, date, extra = {}) => call(n, 'create_calendar_event', { title: `Event ${n}`, start_date: date, ...extra });
      playRounds([
        () => asStream([
          ...single(1, addDays(today, 30), { type: 'event', outputIndex: 0 }),
          ...single(2, addDays(today, 30), { type: 'planned_ride' }),
          ...single(3, addDays(today, 30)),
          ...single(4, addDays(today, 7), { type: 'planned_ride' }),
          ...single(5, addDays(today, 40), { type: 'note' }),
          completed(RAW_USAGE),
        ]),
        () => textStream('Done.'),
      ]);
      await chat(rider, 'Add my race and a few rides');
      const outputs = toolOutputs(1);
      expect(outputs.map((o) => o.code ?? 'ok')).toEqual(['ok', 'PLAN_LIMIT', 'PLAN_LIMIT', 'ok', 'ok']);
      expect(outputs[1]).toMatchObject({ limit: 'plan_horizon' });
      expect(outputs[1].error).toContain(`one on ${addDays(today, 30)}`);

      // Moving an existing session past the horizon is the same thing; moving the race is not.
      const rows = await pool.query(`SELECT id, type FROM calendar_events WHERE user_id = $1 AND title IN ('Event 1', 'Event 4')`, [rider.id]);
      const idOf = (type) => rows.rows.find((r) => r.type === type).id;
      createSpy.mockRestore();
      playRounds([
        () => asStream([
          ...call(1, 'update_calendar_event', { event_id: idOf('planned_ride'), start_date: addDays(today, 20) }),
          ...call(2, 'update_calendar_event', { event_id: idOf('event'), start_date: addDays(today, 31) }),
          ...call(3, 'update_calendar_event', { event_id: idOf('planned_ride'), start_date: addDays(today, 5) }),
          completed(RAW_USAGE),
        ]),
        () => textStream('Done.'),
      ]);
      await chat(rider, 'Move them');
      expect(toolOutputs(1).map((o) => o.code ?? 'ok')).toEqual(['PLAN_LIMIT', 'ok', 'ok']);
    });

    it('four plans a month: the fifth is refused, with the date the count starts again', async () => {
      await setUsage(rider, 'training_plans', 4);
      const args = { goal_id: goalId, week1_start: thisMonday, sessions: [sessionOn(addDays(today, 4), 'Fifth plan')] };
      playRounds([
        () => asStream([...call(1, 'schedule_training_plan', args), completed(RAW_USAGE)]),
        () => textStream('Here is the week as text.'),
      ]);
      await chat(rider, 'Plan next week');
      expect(streamed()[0].instructions).toContain(`none left this month (4 a month; the count starts again on ${period.resetAt.slice(0, 10)})`);
      const refusal = toolOutputs(1)[0];
      expect(refusal).toMatchObject({ code: 'PLAN_LIMIT', limit: 'training_plans', used: 4, max: 4, reset_at: period.resetAt });
      expect((await sessionsOf(rider)).some((s) => s.date === addDays(today, 4))).toBe(false);
      await setUsage(rider, 'training_plans', 1);
    });

    it('a third goal, a reopened one and a race plan are refused inside a reply as well', async () => {
      const second = await addGoal(rider, 'Second goal');
      const done = await addGoal(rider, 'Done long ago', 'completed');
      const generate = vi.spyOn(require('../../aiGoals'), 'generateGoalsWithAI');
      playRounds([
        () => asStream([
          ...call(1, 'create_goal', { description: 'Ride a gran fondo' }),
          ...call(2, 'update_goal', { goal_id: done, status: 'active' }),
          ...call(3, 'update_goal', { goal_id: second, status: 'active' }),
          ...call(4, 'plan_race', { course_id: 1 }),
          ...call(5, 'create_calendar_event', { title: 'Race', start_date: addDays(today, 3), type: 'event', race_course_id: 1 }),
          completed(RAW_USAGE),
        ]),
        () => textStream('That needs Pro.'),
      ]);
      await chat(rider, 'New goal and a race plan');
      const outputs = toolOutputs(1);
      expect(outputs.map((o) => [o.code ?? 'ok', o.limit ?? null])).toEqual([
        ['PLAN_LIMIT', 'active_goals'],
        ['PLAN_LIMIT', 'active_goals'],
        ['ok', null],
        ['PLAN_LIMIT', 'race_plan'],
        ['PLAN_LIMIT', 'race_plan'],
      ]);
      expect(outputs[0]).toMatchObject({ used: 2, max: 2 });
      // Refused before the goal generator (a model call of its own) ran.
      expect(generate).not.toHaveBeenCalled();
      generate.mockRestore();
      expect((await pool.query(`SELECT status FROM meta_goals WHERE id = $1`, [done])).rows[0].status).toBe('completed');
    });

    it('Pro schedules as far ahead as the plan goes, and the plan is still counted', async () => {
      const proGoal = await addGoal(pro, 'Season');
      const args = {
        goal_id: proGoal,
        week1_start: thisMonday,
        sessions: [sessionOn(addDays(today, 2), 'Week 1'), sessionOn(addDays(today, 60), 'Week 9'), sessionOn(addDays(today, 120), 'Week 18')],
      };
      playRounds([
        () => asStream([...call(1, 'schedule_training_plan', args), completed(RAW_USAGE)]),
        () => textStream('The season is in.'),
      ]);
      await chat(pro, 'Plan my season');
      expect(toolOutputs(1)[0]).toMatchObject({ scheduled: 3 });
      expect((await planOf(pro)).usage.training_plans).toMatchObject({ used: 1, max: null });
    });

    it('a failed plan lookup does not take the coach down: the reply runs, unlimited and uncounted', async () => {
      const used = (await planOf(rider)).usage.coach_messages.used;
      const lookup = vi.spyOn(require('../../repositories/entitlements'), 'findActive').mockRejectedValueOnce(new Error('db hiccup'));
      playRounds([() => textStream('Still here.', RAW_USAGE)]);
      const res = await chat(rider, 'Are you there?');
      expect(res.status).toBe(200);
      expect(sseEvents(res).some((e) => e.type === 'done')).toBe(true);
      expect(streamed()[0].instructions).not.toContain('Account plan');
      expect((await planOf(rider)).usage.coach_messages.used).toBe(used);
      lookup.mockRestore();
    });
  });
});
