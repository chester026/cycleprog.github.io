import {
  getGoalOrFallback,
  percentForPeriod,
  calculate4WeekPeriods,
  monthName,
  trainingGoals,
  toVolumeRides,
  calculateUserHRZones,
} from './lib';
import type {Activity} from '../../types/activity';
import {colors} from '../../theme';

const baseActivity = (overrides: Partial<Activity>): Activity =>
  ({
    id: 1,
    name: 'Ride',
    distance: 30000,
    moving_time: 3600,
    elapsed_time: 3600,
    total_elevation_gain: 50,
    average_speed: 8, // 28.8 km/h
    max_speed: 12,
    start_date: '2024-01-08T08:00:00Z', // ISO week 2, 2024
    type: 'Ride',
    ...overrides,
  } as unknown as Activity);

describe('getGoalOrFallback', () => {
  it('returns the beginner speed_flat goal', () => {
    expect(getGoalOrFallback('speed_flat', 'beginner')).toBe(25);
  });

  it('returns the advanced easy_elevation goal', () => {
    expect(getGoalOrFallback('easy_elevation', 'advanced')).toBe(400);
  });

  it('falls back to the intermediate default for an unknown level', () => {
    expect(getGoalOrFallback('speed_hills', 'unknown')).toBe(17.5);
  });
});

describe('calculate4WeekPeriods', () => {
  it('returns an empty array for no activities', () => {
    expect(calculate4WeekPeriods([])).toEqual([]);
  });

  it('groups activities into a single 4-week cycle', () => {
    const activities = [
      baseActivity({start_date: '2024-01-08T08:00:00Z'}),
      baseActivity({start_date: '2024-01-15T08:00:00Z'}),
    ];
    const periods = calculate4WeekPeriods(activities);
    expect(periods).toHaveLength(1);
    expect(periods[0].activities).toHaveLength(2);
  });

  it('splits activities more than 4 weeks apart into separate cycles', () => {
    const activities = [
      baseActivity({start_date: '2024-01-08T08:00:00Z'}),
      baseActivity({start_date: '2024-03-01T08:00:00Z'}),
    ];
    const periods = calculate4WeekPeriods(activities);
    expect(periods.length).toBeGreaterThan(1);
  });
});

describe('percentForPeriod', () => {
  it('computes a progress breakdown for a mixed set of rides', () => {
    const flat = baseActivity({
      distance: 25000,
      total_elevation_gain: 20,
      average_speed: 8, // 28.8 km/h
      average_heartrate: 140,
    });
    const longRide = baseActivity({distance: 60000, moving_time: 3 * 3600});
    const result = percentForPeriod(
      [flat, longRide],
      new Date('2024-01-01'),
      new Date('2024-01-28'),
      {experience_level: 'intermediate'} as any,
    );
    expect(result.all).toHaveLength(5);
    expect(typeof result.avg).toBe('number');
    expect(result.start).toEqual(new Date('2024-01-01'));
  });

  it('does not divide by zero when a bucket is empty', () => {
    const result = percentForPeriod([], new Date(), new Date(), null);
    expect(Number.isNaN(result.avg)).toBe(false);
  });
});

describe('calculateUserHRZones', () => {
  it('prefers the server-derived hr_zones on the profile', () => {
    const zones = [{id: 1, key: 'z1', nameKey: 'z1', name: 'Z1', min: 0, max: 100, color: colors.black}];
    const result = calculateUserHRZones({hr_zones: {zones, method: 'maxhr', basis: {max_hr: 190}}} as any);
    expect(result.zones).toBe(zones);
  });

  it('falls back to computeHrZones when the profile has none', () => {
    const result = calculateUserHRZones(null);
    expect(result.zones).toHaveLength(5);
  });
});

describe('toVolumeRides', () => {
  it('keeps bike rides only, on the day the rider saw', () => {
    const rides = toVolumeRides([
      baseActivity({start_date: '2026-12-01T23:30:00Z', start_date_local: '2026-12-02T00:30:00Z'}),
      baseActivity({type: 'Run'}),
    ]);
    expect(rides).toEqual([{date: '2026-12-02T00:30:00Z', seconds: 3600, meters: 30000, elevationM: 50}]);
  });
});

describe('trainingGoals', () => {
  const goal = (id: number, over = {}) => ({id, title: `Goal ${id}`, status: 'active', target_date: null, ...over}) as any;
  const session = (goalId: number | null, date: string) => ({goal_id: goalId, start_date: date}) as any;
  const today = '2026-12-28';

  it('takes every open goal with a session ahead, the nearest target first', () => {
    const goals = [goal(1), goal(2, {target_date: '2099-06-01'}), goal(3, {target_date: '2099-03-01'}), goal(4)];
    const sessions = [session(1, today), session(2, '2026-12-29'), session(3, '2027-01-05'), session(null, today)];
    expect(trainingGoals(goals, sessions, today).map(({id}) => id)).toEqual([3, 2, 1]);
  });

  it('leaves out completed and expired goals and those without sessions ahead', () => {
    const goals = [goal(1, {status: 'completed'}), goal(2, {target_date: '2020-01-01'}), goal(3)];
    const sessions = [session(1, '2026-12-30'), session(2, '2026-12-30'), session(3, '2026-12-20')];
    expect(trainingGoals(goals, sessions, today)).toEqual([]);
  });
});

describe('monthName', () => {
  it('names the month in the language of the app', () => {
    expect(monthName('2026-11-28', 'en-US')).toBe('November');
    expect(monthName('2026-11-28', 'ru-RU')).toBe('ноябрь');
  });
});
