import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import {ProScreen} from '../ProScreen';
import {useAccountPlan} from '../../data/hooks/useAccountPlan';
import {freePlan, proPlan} from '../Pro/planFixtures';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${Object.values(opts).join(',')}` : key),
    i18n: {language: 'en'},
  }),
}));
jest.mock('../../data/hooks/useAccountPlan', () => ({useAccountPlan: jest.fn()}));
const mockGoBack = jest.fn();
let mockParams: {highlight?: string} | undefined;
jest.mock('../../navigation/hooks', () => ({
  useAppNavigation: () => ({goBack: mockGoBack}),
  useAppRoute: () => ({params: mockParams}),
}));

const mockedPlan = useAccountPlan as jest.Mock;
const selected = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.selected;
const textOf = (testID: string) => {
  const parts: string[] = [];
  const walk = (node: any) => {
    if (typeof node === 'string' || typeof node === 'number') parts.push(String(node));
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node?.children) walk(node.children);
  };
  walk(screen.getByTestId(testID).children);
  return parts.join('');
};

describe('ProScreen', () => {
  beforeEach(() => {
    mockGoBack.mockClear();
    mockParams = undefined;
  });

  it('on Free: the plan, the month as three numbers, and a card per feature with what Free has of it', () => {
    mockedPlan.mockReturnValue({data: freePlan({messages: 5, plans: 1, goals: 2}), isLoading: false});
    render(<ProScreen />);

    expect(screen.getByTestId('pro-status').props.children).toBe('pro.statusFree');
    expect(screen.getByText('pro.headline')).toBeTruthy();
    expect(textOf('pro-meter-coach_messages')).toBe('5pro.statOf:20pro.statMessages');
    expect(textOf('pro-meter-training_plans')).toBe('1pro.statOf:4pro.statPlans');
    expect(textOf('pro-meter-active_goals')).toBe('2pro.statOf:2pro.statGoals');
    expect(screen.getByText(/^pro\.usageResets:.*January/)).toBeTruthy();

    // The season: how far Free plans is marked on it, and said under it.
    expect(screen.getByText('pro.seasonFreeMark:7')).toBeTruthy();
    expect(textOf('pro-row-training_plans')).toContain('pro.onFreepro.freePlans:4,7');
    // What Pro lifts: Free's number struck through beside ∞.
    expect(textOf('pro-row-coach_messages')).toBe('pro.coachEyebrow20∞pro.coachDetail');
    expect(textOf('pro-row-active_goals')).toBe('pro.goalsEyebrow2∞pro.goalsDetail');
    // What Free lacks altogether carries the tag — those three cards only.
    expect(textOf('pro-row-race_plan')).toContain('pro.raceEyebrowpro.tagpro.raceTitle');
    expect(textOf('pro-row-garmin_workouts')).toContain('pro.edgeEyebrowpro.tagpro.edgeTitle');
    expect(textOf('pro-row-analysis_charts')).toContain('pro.analysisEyebrowpro.tagpro.analysisTitle');
    expect(screen.getAllByText('pro.tag')).toHaveLength(3);

    expect(screen.getByText('pro.buySoon')).toBeTruthy();
    expect(screen.getByText('pro.buyNote')).toBeTruthy();
  });

  it('marks the card of the limit that brought the rider here', () => {
    mockedPlan.mockReturnValue({data: freePlan(), isLoading: false});
    mockParams = {highlight: 'plan_horizon'};
    render(<ProScreen />);
    expect(selected('pro-row-training_plans')).toBe(true);
    expect(selected('pro-row-coach_messages')).toBe(false);
    expect(selected('pro-row-race_plan')).toBe(false);
  });

  it('marks the Analysis card for a rider who came from a locked chart', () => {
    mockedPlan.mockReturnValue({data: freePlan(), isLoading: false});
    mockParams = {highlight: 'analysis_charts'};
    render(<ProScreen />);
    expect(selected('pro-row-analysis_charts')).toBe(true);
    expect(selected('pro-row-garmin_workouts')).toBe(false);
  });

  it('on Pro: the same cards without counters, Free marks, tags or the button — and how long Pro runs', () => {
    mockedPlan.mockReturnValue({data: proPlan(), isLoading: false});
    const {rerender} = render(<ProScreen />);
    expect(screen.getByTestId('pro-status').props.children).toBe('pro.statusPro');
    expect(screen.queryByTestId('pro-usage')).toBeNull();
    expect(screen.queryByTestId('pro-buy-bar')).toBeNull();
    expect(screen.queryByText('pro.tag')).toBeNull();
    expect(screen.queryByText(/^pro\.seasonFreeMark/)).toBeNull();
    expect(screen.getByText('pro.subtitlePro')).toBeTruthy();
    expect(textOf('pro-row-coach_messages')).toBe('pro.coachEyebrow∞pro.coachDetail');
    expect(textOf('pro-row-training_plans')).not.toContain('pro.onFree');

    mockedPlan.mockReturnValue({data: proPlan({expires_at: '2027-06-14T12:00:00.000Z'}), isLoading: false});
    rerender(<ProScreen />);
    expect(screen.getByTestId('pro-status').props.children).toMatch(/^pro\.statusProUntil:.*2027/);

    mockedPlan.mockReturnValue({data: proPlan({source: 'staff'}), isLoading: false});
    rerender(<ProScreen />);
    expect(screen.getByTestId('pro-status').props.children).toBe('pro.statusStaff');
  });

  it('shows the cards while the plan loads, and closes', () => {
    mockedPlan.mockReturnValue({data: undefined, isLoading: true});
    render(<ProScreen />);
    expect(screen.getByTestId('pro-row-coach_messages')).toBeTruthy();
    expect(screen.queryByTestId('pro-usage')).toBeNull();
    fireEvent.press(screen.getByTestId('pro-close'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});
