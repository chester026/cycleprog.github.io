import {REVEAL_MARGIN_PX, isRevealed, scrollTargetFor, staggerWindow} from './motion';

describe('isRevealed', () => {
  it('waits until the card is a margin into the viewport', () => {
    expect(isRevealed(900, 844)).toBe(false);
    expect(isRevealed(800, 844)).toBe(false);
    expect(isRevealed(844 - REVEAL_MARGIN_PX, 844)).toBe(true);
    expect(isRevealed(0, 844)).toBe(true);
  });
});

describe('staggerWindow', () => {
  it('spreads the parts over the play: the first starts at once, the last ends with it', () => {
    expect(staggerWindow(0, 18)).toEqual([0, 0.45]);
    const last = staggerWindow(17, 18);
    expect(last[0]).toBeCloseTo(0.55);
    expect(last[1]).toBeCloseTo(1);
    const middle = staggerWindow(9, 18);
    expect(middle[0]).toBeGreaterThan(0);
    expect(middle[1]).toBeLessThan(1);
  });

  it('every window is a real interval, also for a single part', () => {
    expect(staggerWindow(0, 1)).toEqual([0, 0.45]);
    for (let i = 0; i < 8; i++) {
      const [start, end] = staggerWindow(i, 8, 0.3);
      expect(end).toBeGreaterThan(start);
      expect(end).toBeLessThanOrEqual(1.0000001);
    }
  });
});

describe('scrollTargetFor', () => {
  it('leaves a gap above the card and never scrolls above the start', () => {
    expect(scrollTargetFor(900)).toBe(812);
    expect(scrollTargetFor(40)).toBe(0);
  });
});
