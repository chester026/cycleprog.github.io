import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import {PlanLimitCard, PlanMeterLine, coachMessagesUsedUp} from './PlanBar';
import {freePlan, proPlan} from '../Pro/planFixtures';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${Object.values(opts).join(',')}` : key),
    i18n: {language: 'en'},
  }),
}));

describe('the plan at the bottom of a coach chat', () => {
  it('shows the messages left on Free and leads to Pro', () => {
    const onPress = jest.fn();
    render(<PlanMeterLine plan={freePlan({messages: 3})} onPress={onPress} />);
    expect(screen.getByText('coach.planMessagesLeft:17,20')).toBeTruthy();
    fireEvent.press(screen.getByTestId('coach-plan-meter'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows no line on Pro, before the plan has loaded, or once nothing is left', () => {
    const {rerender} = render(<PlanMeterLine plan={proPlan()} onPress={jest.fn()} />);
    expect(screen.queryByTestId('coach-plan-meter')).toBeNull();
    rerender(<PlanMeterLine plan={undefined} onPress={jest.fn()} />);
    expect(screen.queryByTestId('coach-plan-meter')).toBeNull();
    rerender(<PlanMeterLine plan={freePlan({messages: 20})} onPress={jest.fn()} />);
    expect(screen.queryByTestId('coach-plan-meter')).toBeNull();
  });

  it('knows when the month is used up', () => {
    expect(coachMessagesUsedUp(freePlan({messages: 19}))).toBe(false);
    expect(coachMessagesUsedUp(freePlan({messages: 20}))).toBe(true);
    expect(coachMessagesUsedUp(proPlan())).toBe(false);
    expect(coachMessagesUsedUp(undefined)).toBe(false);
  });

  it('the limit card says how many a month and when they come back, and leads to Pro', () => {
    const onPress = jest.fn();
    render(<PlanLimitCard plan={freePlan({messages: 20})} onPress={onPress} />);
    expect(screen.getByText('coach.planLimitTitle')).toBeTruthy();
    expect(screen.getByText(/^coach\.planLimitBody:20,.*January/)).toBeTruthy();
    fireEvent.press(screen.getByTestId('coach-plan-limit-cta'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
