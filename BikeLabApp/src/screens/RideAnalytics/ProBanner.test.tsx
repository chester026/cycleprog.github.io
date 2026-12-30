import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import {freePlan, proPlan} from '../Pro/planFixtures';
import {ProBanner} from './ProBanner';

jest.mock('react-i18next', () => ({useTranslation: () => ({t: (key: string) => key})}));

describe('ProBanner', () => {
  it('offers Pro on Free and opens on press', () => {
    const onPress = jest.fn();
    render(<ProBanner plan={freePlan()} onPress={onPress} />);
    expect(screen.getByText('rideAnalytics.proBannerTitle')).toBeTruthy();
    fireEvent.press(screen.getByTestId('ride-pro-banner'));
    expect(onPress).toHaveBeenCalled();
  });

  it('says so when the month’s messages are used up', () => {
    render(<ProBanner plan={freePlan({messages: 20})} onPress={jest.fn()} />);
    expect(screen.getByText('rideAnalytics.coachMessagesUsedUp')).toBeTruthy();
  });

  it('is absent on Pro and while the plan loads', () => {
    const {rerender} = render(<ProBanner plan={proPlan()} onPress={jest.fn()} />);
    expect(screen.queryByTestId('ride-pro-banner')).toBeNull();
    rerender(<ProBanner plan={undefined} onPress={jest.fn()} />);
    expect(screen.queryByTestId('ride-pro-banner')).toBeNull();
  });
});
