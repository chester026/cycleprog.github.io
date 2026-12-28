import { describe, expect, it } from 'vitest';
import { monthVolume, type VolumeRide } from './monthVolume.js';

const TODAY = '2026-12-28';
const ride = (date: string, hours = 1): VolumeRide => ({
  date,
  seconds: hours * 3600,
  meters: hours * 25_000,
  elevationM: hours * 100,
});

describe('monthVolume', () => {
  it('is null without rides, and when no ride has a usable past date', () => {
    expect(monthVolume([], TODAY)).toBeNull();
    expect(monthVolume([ride('not a date'), ride('2026-12-29')], TODAY)).toBeNull();
  });

  it('counts the month so far against the same days of the month before', () => {
    const volume = monthVolume(
      [
        ride('2026-12-28T07:00:00Z', 2), // today
        ride('2026-12-01', 1),
        ride('2026-11-29', 9), // last month, later than today's day
        ride('2026-11-28', 1),
        ride('2026-11-01', 1),
        ride('2026-10-31', 9),
      ],
      TODAY,
    );
    expect(volume).toEqual({
      comparedTo: '2026-11-28',
      current: { seconds: 3 * 3600, meters: 75_000, elevationM: 300 },
      change: { seconds: 50, meters: 50, elevationM: 50 },
    });
  });

  it('compares January with December of the year before', () => {
    const volume = monthVolume([ride('2027-01-02', 2), ride('2026-12-02'), ride('2026-11-01')], '2027-01-03');
    expect(volume?.change.seconds).toBe(100);
  });

  it('takes the whole of a shorter month before', () => {
    const volume = monthVolume([ride('2026-03-31', 2), ride('2026-02-28'), ride('2026-01-10')], '2026-03-31');
    expect(volume?.comparedTo).toBe('2026-02-28');
    expect(volume?.change.seconds).toBe(100);
  });

  it('gives no change while the history does not cover the earlier window', () => {
    const volume = monthVolume([ride('2026-12-20', 5), ride('2026-11-25', 1)], TODAY);
    expect(volume?.change).toEqual({ seconds: null, meters: null, elevationM: null });
  });

  it('gives no change for a total that was zero before', () => {
    const flat = { ...ride('2026-11-10'), elevationM: 0 };
    const volume = monthVolume([ride('2026-12-20', 2), flat, ride('2026-01-01')], TODAY);
    expect(volume?.change).toEqual({ seconds: 100, meters: 100, elevationM: null });
  });

  it('shows zeros and a full drop after a month off the bike', () => {
    const volume = monthVolume([ride('2026-11-10'), ride('2026-01-01')], TODAY);
    expect(volume?.current.seconds).toBe(0);
    expect(volume?.change.seconds).toBe(-100);
  });
});
