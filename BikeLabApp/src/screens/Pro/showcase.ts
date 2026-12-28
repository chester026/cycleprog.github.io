// The pictures on the Pro screen's cards (docs/plans/pro-accounts.md §5):
// a season by week, a race profile with its climbs, a session's blocks on a
// bike computer. Illustrations of what the features look like — fixed
// shapes, not the rider's own plan, route or workout. Pure, so the cards
// only draw.

/** Index into the theme's `workoutZones` palette (0 = zone 1). */
type ZoneIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface SeasonPhase {
  labelKey: string;
  zone: ZoneIndex;
  /** Each week's load as a share of the heaviest week, 0..1. */
  weeks: number[];
}

// Eighteen weeks to a race: three-up-one-down blocks, growing to the peak,
// then the taper.
export const SEASON_PHASES: SeasonPhase[] = [
  {labelKey: 'pro.phaseBase', zone: 1, weeks: [0.4, 0.47, 0.53, 0.36, 0.57, 0.64]},
  {labelKey: 'pro.phaseBuild', zone: 2, weeks: [0.62, 0.7, 0.77, 0.53, 0.81, 0.89, 0.66]},
  {labelKey: 'pro.phasePeak', zone: 4, weeks: [0.94, 1, 0.74]},
  {labelKey: 'pro.phaseRace', zone: 6, weeks: [0.55, 0.38]},
];

export const SEASON_WEEKS = SEASON_PHASES.reduce((sum, phase) => sum + phase.weeks.length, 0);

export const PROFILE_WIDTH = 318;
export const PROFILE_HEIGHT = 92;
const PROFILE_STEP = 3;
// Room above a summit for its numbered dot.
const DOT_LIFT = 9;

// The three climbs of the course, as bumps: where along it (0..1), how
// wide, how high (px).
const CLIMBS = [
  {at: 0.28, width: 0.1, height: 42},
  {at: 0.55, width: 0.07, height: 29},
  {at: 0.8, width: 0.09, height: 53},
] as const;
const VALLEY_FLOOR = 17;
// Where along the course the rider eats: every seventh or so.
const FEEDS = [0.12, 0.26, 0.4, 0.54, 0.68, 0.82, 0.94] as const;

function elevationAt(x: number): number {
  const t = x / PROFILE_WIDTH;
  const climbs = CLIMBS.reduce((sum, climb) => sum + climb.height * Math.exp(-(((t - climb.at) / climb.width) ** 2)), 0);
  // A little unevenness so the valleys are road, not a ruler.
  return VALLEY_FLOOR + climbs + 3 * Math.sin(t * 40);
}

const yAt = (x: number): number => PROFILE_HEIGHT - elevationAt(x);
const round = (n: number): number => Math.round(n * 10) / 10;

export interface RaceProfile {
  /** SVG path of the road. */
  line: string;
  /** The same, closed down to the baseline, for the fill under it. */
  area: string;
  /** The summits, numbered in the order they are ridden. */
  climbs: {n: number; x: number; y: number}[];
  /** x of each feed mark on the baseline. */
  feeds: number[];
}

export function raceProfile(): RaceProfile {
  const points: string[] = [];
  for (let x = 0; x <= PROFILE_WIDTH; x += PROFILE_STEP) {
    points.push(`${x === 0 ? 'M' : 'L'}${x},${round(yAt(x))}`);
  }
  const line = points.join(' ');
  return {
    line,
    area: `${line} L${PROFILE_WIDTH},${PROFILE_HEIGHT} L0,${PROFILE_HEIGHT} Z`,
    climbs: CLIMBS.map((climb, index) => {
      const x = round(climb.at * PROFILE_WIDTH);
      return {n: index + 1, x, y: round(yAt(x) - DOT_LIFT)};
    }),
    feeds: FEEDS.map(at => round(at * PROFILE_WIDTH)),
  };
}

export interface EdgeBlock {
  /** Relative length. */
  flex: number;
  zone: ZoneIndex;
  /** Height as a share of the tallest block, 0..1. */
  level: number;
}

const WARM: EdgeBlock = {flex: 14, zone: 1, level: 0.45};
const WORK: EdgeBlock = {flex: 10, zone: 4, level: 1};
const REST: EdgeBlock = {flex: 5, zone: 0, level: 0.31};
const COOL: EdgeBlock = {flex: 12, zone: 1, level: 0.41};

/** 3×10′ with recoveries between a warm-up and a cool-down. */
export const EDGE_BLOCKS: EdgeBlock[] = [WARM, WORK, REST, WORK, REST, WORK, REST, COOL];

export const MINI_CHART_WIDTH = 96;
export const MINI_CHART_HEIGHT = 60;

export interface AnalysisChart {
  labelKey: string;
  /** Key into the theme's `chart` colours, the same as on the Analysis tab. */
  color: 'powerAccent' | 'series3' | 'series4';
  line: string;
  /** Speed, on the charts that set the metric against it. */
  speed?: string;
}

export const ANALYSIS_CHARTS: AnalysisChart[] = [
  {
    labelKey: 'pro.analysisPower',
    color: 'powerAccent',
    line: 'M0 44 C8 24 14 46 22 32 S36 16 44 30 S58 42 66 24 S82 28 96 10',
  },
  {
    labelKey: 'pro.analysisHeart',
    color: 'series3',
    line: 'M0 16 C10 26 18 12 28 20 S46 30 56 20 S76 28 96 24',
    speed: 'M0 48 C12 42 20 50 32 44 S54 46 64 38 S82 40 96 32',
  },
  {
    labelKey: 'pro.analysisCadence',
    color: 'series4',
    line: 'M0 30 C10 14 20 28 30 22 S48 10 58 20 S78 12 96 14',
    speed: 'M0 46 C12 50 22 38 34 44 S56 34 66 42 S84 34 96 36',
  },
];
