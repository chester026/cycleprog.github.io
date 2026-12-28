import {EDGE_BLOCKS, PROFILE_HEIGHT, PROFILE_WIDTH, SEASON_PHASES, SEASON_WEEKS, raceProfile} from './showcase';

describe('the season picture', () => {
  it('is eighteen weeks in four phases, the peak the heaviest', () => {
    expect(SEASON_WEEKS).toBe(18);
    expect(SEASON_PHASES.map(phase => phase.weeks.length)).toEqual([6, 7, 3, 2]);
    const all = SEASON_PHASES.flatMap(phase => phase.weeks);
    expect(Math.max(...all)).toBe(1);
    expect(all.every(share => share > 0 && share <= 1)).toBe(true);
    expect(SEASON_PHASES[2].weeks).toContain(1);
  });
});

describe('the race profile', () => {
  const profile = raceProfile();

  it('runs the whole width and stays inside the picture', () => {
    expect(profile.line.startsWith('M0,')).toBe(true);
    expect(profile.line).toContain(`L${PROFILE_WIDTH},`);
    const ys = profile.line.split(' ').map(point => Number(point.split(',')[1]));
    expect(Math.min(...ys)).toBeGreaterThan(0);
    expect(Math.max(...ys)).toBeLessThan(PROFILE_HEIGHT);
    expect(profile.area.endsWith(`L${PROFILE_WIDTH},${PROFILE_HEIGHT} L0,${PROFILE_HEIGHT} Z`)).toBe(true);
  });

  it('numbers three climbs left to right, the last the highest, each dot above its summit and in the picture', () => {
    expect(profile.climbs.map(climb => climb.n)).toEqual([1, 2, 3]);
    expect(profile.climbs[0].x).toBeLessThan(profile.climbs[1].x);
    expect(profile.climbs[1].x).toBeLessThan(profile.climbs[2].x);
    expect(profile.climbs[2].y).toBeLessThan(profile.climbs[0].y);
    // A dot is 8 px in radius: it must not be cut off at the top.
    expect(Math.min(...profile.climbs.map(climb => climb.y))).toBeGreaterThanOrEqual(8);
  });

  it('marks the feeds along the course', () => {
    expect(profile.feeds).toHaveLength(7);
    expect(profile.feeds.every(x => x > 0 && x < PROFILE_WIDTH)).toBe(true);
  });
});

describe('the Edge session', () => {
  it('is three efforts with recoveries between a warm-up and a cool-down', () => {
    expect(EDGE_BLOCKS.map(block => block.zone)).toEqual([1, 4, 0, 4, 0, 4, 0, 1]);
    expect(Math.max(...EDGE_BLOCKS.map(block => block.level))).toBe(1);
  });
});
