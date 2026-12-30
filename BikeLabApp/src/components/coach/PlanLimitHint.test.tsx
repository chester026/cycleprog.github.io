import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import type {ToolCall} from '@bikelab/shared/types';
import {PlanLimitHint} from './PlanLimitHint';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: (key: string) => key}),
}));

const refused = (name: string, limit: string): ToolCall => ({
  name,
  args: {},
  status: 'done',
  result: {error: 'Not on the Free plan', code: 'PLAN_LIMIT', limit, tier: 'free'},
});

describe('PlanLimitHint', () => {
  it('shows nothing under an ordinary reply', () => {
    render(<PlanLimitHint toolCalls={[{name: 'get_calendar', args: {}, status: 'done', result: {events: []}}]} />);
    expect(screen.queryByText('coach.proHintCta')).toBeNull();
    render(<PlanLimitHint />);
    expect(screen.queryByText('coach.proHintCta')).toBeNull();
  });

  it('adds one row per limit the reply ran into, each opening Pro on its row', () => {
    const onPress = jest.fn();
    render(
      <PlanLimitHint
        onPress={onPress}
        toolCalls={[
          refused('create_calendar_event', 'plan_horizon'),
          refused('create_calendar_event', 'plan_horizon'),
          refused('plan_race', 'race_plan'),
        ]}
      />,
    );
    expect(screen.getByText('coach.proHintHorizon')).toBeTruthy();
    expect(screen.getByText('coach.proHintRace')).toBeTruthy();
    expect(screen.getAllByText('coach.proHintCta')).toHaveLength(2);

    fireEvent.press(screen.getByTestId('coach-pro-hint-race_plan'));
    expect(onPress).toHaveBeenCalledWith('race_plan');
  });

  it('waits for the reply to finish', () => {
    render(<PlanLimitHint streaming toolCalls={[refused('create_goal', 'active_goals')]} />);
    expect(screen.queryByTestId('coach-pro-hint-active_goals')).toBeNull();
  });
});
