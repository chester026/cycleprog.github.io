import React from 'react';
import {render, screen} from '@testing-library/react-native';
import {RideScoreCard} from './RideScoreCard';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: (key: string) => key}),
}));

describe('RideScoreCard', () => {
  const LinearGradient = require('react-native-linear-gradient').default;
  const wash = () =>
    screen
      .UNSAFE_getAllByType(LinearGradient)
      .map(node => node.props.colors as string[])
      .find(([, to]) => to === 'rgba(255,255,255,0)');

  it('shows the score with its level, and washes the top of the card in the level\'s colour', () => {
    const {rerender} = render(<RideScoreCard score={31} />);
    expect(screen.getByText('31')).toBeTruthy();
    expect(screen.getByText('rideAnalytics.scoreEasy')).toBeTruthy();
    // "easy": the ring ends in #14A863.
    expect(wash()?.[0]).toBe('rgba(20, 168, 99, 0.16)');

    rerender(<RideScoreCard score={95} />);
    expect(screen.getByText('rideAnalytics.scoreExhausted')).toBeTruthy();
    // "exhausted": #D84343.
    expect(wash()?.[0]).toBe('rgba(216, 67, 67, 0.16)');
  });
});
