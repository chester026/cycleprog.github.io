/**
 * How much the rider rode this calendar month, and how that compares with
 * the same days of the month before — the numbers at the top of the app's
 * Analysis tab.
 *
 * The month so far is never set against a whole one: on the 3rd every rider
 * would be 90 % down. (Owner, 28.12.2026: these numbers replaced blocks of
 * four weeks scored against a target nobody had set.)
 */
import { fmtDate, isValidDateString, parseDateOnly, startOfMonth, type DateString } from '../calendar/dates.js';

export interface VolumeRide {
  /** The ride's day; a full ISO timestamp is cut to it. */
  date: string;
  seconds: number;
  meters: number;
  elevationM: number;
}

export interface VolumeTotals {
  seconds: number;
  meters: number;
  elevationM: number;
}

export interface MonthVolume {
  /** The last day of last month that is counted: today's, or the month's own last. */
  comparedTo: DateString;
  current: VolumeTotals;
  /** Whole percent against the same days of last month; null where there is nothing fair to compare with. */
  change: { [K in keyof VolumeTotals]: number | null };
}

const percentChange = (now: number, before: number): number | null =>
  before > 0 ? Math.round(((now - before) / before) * 100) : null;

/** Null when the rider has no rides at all. */
export function monthVolume(rides: readonly VolumeRide[], today: DateString): MonthVolume | null {
  const dated = rides
    .map((ride) => ({ ...ride, date: ride.date.slice(0, 10) }))
    .filter((ride) => isValidDateString(ride.date) && ride.date <= today);
  if (dated.length === 0) return null;

  const now = parseDateOnly(today);
  const currentFrom = fmtDate(startOfMonth(now));
  const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousFrom = fmtDate(previousMonth);
  const previousLastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  const comparedDay = Math.min(now.getDate(), previousLastDay);
  const previousTo = fmtDate(new Date(now.getFullYear(), now.getMonth() - 1, comparedDay));

  const totals = (from: DateString, to: DateString): VolumeTotals =>
    dated
      .filter((ride) => ride.date >= from && ride.date <= to)
      .reduce(
        (sum, ride) => ({
          seconds: sum.seconds + ride.seconds,
          meters: sum.meters + ride.meters,
          elevationM: sum.elevationM + ride.elevationM,
        }),
        { seconds: 0, meters: 0, elevationM: 0 },
      );

  const current = totals(currentFrom, today);
  // A history that starts inside last month covers only part of it: a new
  // rider's second month would read as a huge jump.
  const comparable = dated.some((ride) => ride.date <= previousFrom);
  const previous = totals(previousFrom, previousTo);
  const change = (key: keyof VolumeTotals) => (comparable ? percentChange(current[key], previous[key]) : null);

  return {
    comparedTo: previousTo,
    current,
    change: { seconds: change('seconds'), meters: change('meters'), elevationM: change('elevationM') },
  };
}
