import React from 'react';
import {render, screen} from '@testing-library/react-native';
import {HeaderBackdrop} from './HeaderBackdrop';

let mockFocused = true;
jest.mock('@react-navigation/native', () => ({useIsFocused: () => mockFocused}));
jest.mock('@react-native-community/blur', () => ({BlurView: () => null}));
jest.mock('../../components/BlobOrb', () => {
  const {Text} = require('react-native');
  return {__esModule: true, default: () => <Text>orb</Text>};
});

describe('HeaderBackdrop', () => {
  it('draws the orb only while the tab is in front', () => {
    mockFocused = true;
    const {rerender} = render(<HeaderBackdrop />);
    expect(screen.getByText('orb')).toBeTruthy();

    mockFocused = false;
    rerender(<HeaderBackdrop />);
    expect(screen.queryByText('orb')).toBeNull();
  });
});
