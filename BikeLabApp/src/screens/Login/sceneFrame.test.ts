import {sceneFrame} from './sceneFrame';

describe('sceneFrame', () => {
  it('is the screen itself when the screen is at least as tall as the clip', () => {
    expect(sceneFrame(402, 874)).toEqual({top: 0, height: 874});
  });

  it('lifts the scene on a short screen and still covers the bottom edge', () => {
    const {top, height} = sceneFrame(375, 667);
    const centredTop = (667 - height) / 2;
    expect(height).toBeCloseTo(812.5);
    expect(centredTop - top).toBeCloseTo(48.5);
    expect(top + height).toBeGreaterThan(667);
  });
});
