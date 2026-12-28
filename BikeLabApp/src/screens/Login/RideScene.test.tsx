import React from 'react';
import {AppState} from 'react-native';
import {act, render, screen} from '@testing-library/react-native';
import {useVideo} from '@shopify/react-native-skia';
import {useReducedMotion} from 'react-native-reanimated';
import {RideScene} from './RideScene';

jest.mock('react-native-linear-gradient', () => 'LinearGradient');

jest.mock('@shopify/react-native-skia', () => {
  const {View} = require('react-native');
  return {Canvas: View, Image: () => null, useVideo: jest.fn()};
});

jest.mock('react-native-reanimated', () => {
  const {useRef} = require('react');
  const {View} = require('react-native');
  return {
    __esModule: true,
    default: {View},
    FadeIn: {duration: () => undefined},
    useReducedMotion: jest.fn(),
    useSharedValue: (value: unknown) => useRef({value}).current,
  };
});

const mockedUseVideo = useVideo as jest.Mock;
const mockedReducedMotion = useReducedMotion as jest.Mock;
const HIDDEN = {includeHiddenElements: true};

const isHeld = () => mockedUseVideo.mock.calls.at(-1)?.[1].paused.value;

describe('RideScene', () => {
  let emitAppState: (state: string) => void;

  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseVideo.mockReturnValue({currentFrame: {value: null}});
    mockedReducedMotion.mockReturnValue(false);
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      emitAppState = handler as (state: string) => void;
      return {remove: jest.fn()};
    });
  });

  it('plays the clip over its poster', () => {
    render(<RideScene />);
    expect(screen.getByTestId('ride-scene-poster', HIDDEN)).toBeTruthy();
    expect(screen.getByTestId('ride-scene-clip', HIDDEN)).toBeTruthy();
    expect(isHeld()).toBe(false);
  });

  it('shows only the poster with Reduce Motion on', () => {
    mockedReducedMotion.mockReturnValue(true);
    render(<RideScene />);
    expect(screen.getByTestId('ride-scene-poster', HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId('ride-scene-clip', HIDDEN)).toBeNull();
    expect(mockedUseVideo).not.toHaveBeenCalled();
  });

  it('holds the clip while covered, and while the app is away', () => {
    const {rerender} = render(<RideScene />);
    act(() => emitAppState('background'));
    expect(isHeld()).toBe(true);
    act(() => emitAppState('active'));
    expect(isHeld()).toBe(false);

    rerender(<RideScene paused />);
    expect(isHeld()).toBe(true);
    act(() => emitAppState('active'));
    expect(isHeld()).toBe(true);
  });
});
