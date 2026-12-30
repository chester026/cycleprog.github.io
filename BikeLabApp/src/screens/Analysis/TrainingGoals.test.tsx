import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import {addDays, fmtDate} from '../Calendar/lib';
import {TrainingGoals} from './TrainingGoals';

const mockNavigate = jest.fn();
const mockUseCalendar = jest.fn();
let mockGoals: unknown[] = [];

jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: (key: string, o?: object) => (o ? `${key} ${JSON.stringify(o)}` : key)}),
}));
jest.mock('../../navigation/hooks', () => ({useAppNavigation: () => ({navigate: mockNavigate})}));
jest.mock('../../data/hooks/useMetaGoals', () => ({useMetaGoals: () => ({data: mockGoals})}));
jest.mock('../../data/hooks/useCalendar', () => ({useCalendar: (range: unknown) => mockUseCalendar(range)}));

const today = fmtDate(new Date());
const session = (id: number, date: string) => ({id, type: 'planned_ride', title: 'Ride', start_date: date, goal_id: 7});

describe('TrainingGoals', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockGoals = [
      {id: 7, title: 'Gran Fondo', status: 'active', target_date: null},
      {id: 10, title: 'Old', status: 'completed'},
    ];
  });

  it('shows the goal with the week of its whole plan and opens it', () => {
    mockUseCalendar.mockImplementation(range =>
      range.goalId ? {data: [session(1, fmtDate(addDays(new Date(), -14))), session(2, today)]} : {data: [session(2, today)]},
    );
    render(<TrainingGoals />);
    expect(screen.getByText('Gran Fondo')).toBeTruthy();
    expect(screen.getByText('goalDetails.planWeekOf {"week":3,"total":3}')).toBeTruthy();
    expect(screen.queryByTestId('analysis-all-goals')).toBeNull();
    fireEvent.press(screen.getByTestId('analysis-training-goal'));
    expect(mockNavigate).toHaveBeenCalledWith('GoalsTab', {
      screen: 'GoalDetails',
      params: {goalId: 7},
      initial: false,
    });
  });

  it('leads to the list of goals when there are more', () => {
    mockGoals.push({id: 8, title: 'Sprint', status: 'active'});
    mockUseCalendar.mockReturnValue({data: [session(2, today)]});
    render(<TrainingGoals />);
    expect(screen.getByText('analysis.seeAll')).toBeTruthy();
    fireEvent.press(screen.getByTestId('analysis-all-goals'));
    expect(mockNavigate).toHaveBeenCalledWith('GoalsTab', {
      screen: 'CoachChat',
      params: {showGoals: true, requestId: expect.any(Number)},
      pop: true,
    });
  });

  it('has a row for every goal with a plan', () => {
    mockGoals.push({id: 8, title: 'Sprint', status: 'active'}, {id: 9, title: 'No plan', status: 'active'});
    mockUseCalendar.mockReturnValue({data: [session(2, today), {...session(3, today), goal_id: 8}]});
    render(<TrainingGoals />);
    expect(screen.queryByText('No plan')).toBeNull();
    const rows = screen.getAllByTestId('analysis-training-goal');
    expect(rows).toHaveLength(2);
    fireEvent.press(rows[1]);
    expect(mockNavigate).toHaveBeenCalledWith('GoalsTab', expect.objectContaining({params: {goalId: 8}}));
  });

  it('draws nothing without a session ahead', () => {
    mockUseCalendar.mockReturnValue({data: []});
    render(<TrainingGoals />);
    expect(screen.queryByTestId('analysis-training-goal')).toBeNull();
  });
});
