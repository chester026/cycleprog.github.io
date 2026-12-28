import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import {useIsFocused} from '@react-navigation/native';
import {freePlan, proPlan} from '../Pro/planFixtures';
import {PlanCard} from './PlanCard';

jest.mock('react-i18next', () => ({useTranslation: () => ({t: (key: string) => key})}));
jest.mock('@react-navigation/native', () => ({useIsFocused: jest.fn()}));
jest.mock('./PlanCardShadow', () => ({PlanCardShadow: () => null}));
jest.mock('../../components/BlobOrb', () => {
  const {View} = require('react-native');
  return {__esModule: true, default: () => <View testID="orb" />};
});

const mockedFocused = useIsFocused as jest.Mock;

describe('PlanCard', () => {
  beforeEach(() => mockedFocused.mockReturnValue(true));

  it('wears the badge on Pro and opens on press', () => {
    const onPress = jest.fn();
    render(<PlanCard plan={proPlan()} onPress={onPress} />);
    expect(screen.getByText('profile.planBadge')).toBeTruthy();
    expect(screen.queryByText('profile.planGoPro')).toBeNull();
    expect(screen.getByText('profile.planPro')).toBeTruthy();
    fireEvent.press(screen.getByTestId('profile-plan-card'));
    expect(onPress).toHaveBeenCalled();
  });

  it('says Free on Free, what is left, and offers Pro apart from it', () => {
    render(<PlanCard plan={freePlan({messages: 3})} onPress={jest.fn()} />);
    expect(screen.getByText('profile.planBadgeFree')).toBeTruthy();
    expect(screen.queryByText('profile.planBadge')).toBeNull();
    expect(screen.getByText('profile.planGoPro')).toBeTruthy();
    expect(screen.getByText('profile.planFreeMessages')).toBeTruthy();
  });

  it('claims no plan while it loads', () => {
    render(<PlanCard plan={undefined} onPress={jest.fn()} />);
    expect(screen.queryByText('profile.planBadge')).toBeNull();
    expect(screen.queryByText('profile.planBadgeFree')).toBeNull();
    expect(screen.queryByText('profile.planGoPro')).toBeNull();
  });

  it('does not run the orb behind another tab', () => {
    mockedFocused.mockReturnValue(false);
    render(<PlanCard plan={proPlan()} onPress={jest.fn()} />);
    expect(screen.queryByTestId('orb')).toBeNull();
  });
});
