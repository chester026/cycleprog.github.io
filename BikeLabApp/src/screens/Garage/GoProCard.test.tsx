import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import {freePlan, proPlan} from '../Pro/planFixtures';
import {GoProCard} from './GoProCard';

const mockNavigate = jest.fn();
let mockPlan: unknown;
let mockFocused = true;

jest.mock('react-i18next', () => ({useTranslation: () => ({t: (key: string, o?: {count?: number}) => (o?.count === undefined ? key : `${o.count} ${key}`)})}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => mockFocused}));
jest.mock('../../navigation/hooks', () => ({useAppNavigation: () => ({navigate: mockNavigate})}));
jest.mock('../../data/hooks/useAccountPlan', () => ({useAccountPlan: () => ({data: mockPlan})}));
jest.mock('../../components/BlobOrb', () => {
  const {View} = require('react-native');
  return {__esModule: true, default: () => <View testID="orb" />};
});

describe('GoProCard', () => {
  beforeEach(() => {
    mockFocused = true;
    mockPlan = freePlan({messages: 20, plans: 1, goals: 3});
  });

  it('says what is left on Free and opens the Pro screen', () => {
    render(<GoProCard />);
    expect(screen.getByText('profile.planBadgeFree')).toBeTruthy();
    expect(screen.getByText('garage.planLeft')).toBeTruthy();
    expect(screen.getByText('0 garage.planMessagesLeft')).toBeTruthy();
    // Three goals from before the limit of two: none left, not minus one.
    expect(screen.getByText('0 garage.planGoalsLeft')).toBeTruthy();
    expect(screen.getByText('3 garage.planPlansLeft')).toBeTruthy();
    fireEvent.press(screen.getByTestId('garage-go-pro'));
    expect(mockNavigate).toHaveBeenCalledWith('Pro');
  });

  it('does not run the orb behind another tab', () => {
    mockFocused = false;
    render(<GoProCard />);
    expect(screen.queryByTestId('orb')).toBeNull();
  });

  it.each([['on Pro', proPlan()], ['before the plan has loaded', undefined]])('is not there %s', (_when, plan) => {
    mockPlan = plan;
    render(<GoProCard />);
    expect(screen.queryByTestId('garage-go-pro')).toBeNull();
  });
});
