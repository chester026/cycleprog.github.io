import React from 'react';
import {Alert} from 'react-native';
import {fireEvent, render, screen} from '@testing-library/react-native';
import {PlanPreviewSwitch} from './PlanPreviewSwitch';
import {usePreviewPlan} from '../../data/hooks/usePreviewPlan';
import {freePlan, proPlan} from '../Pro/planFixtures';

jest.mock('react-i18next', () => ({useTranslation: () => ({t: (key: string) => key})}));
jest.mock('../../data/hooks/usePreviewPlan', () => ({usePreviewPlan: jest.fn()}));

const mockedPreview = usePreviewPlan as jest.Mock;
const mutate = jest.fn();
const selected = (tier: string) => screen.getByTestId(`plan-preview-${tier}`).props.accessibilityState.selected;

describe('PlanPreviewSwitch', () => {
  beforeEach(() => {
    mutate.mockReset();
    mockedPreview.mockReturnValue({mutate, isPending: false});
  });

  it('draws nothing until the plan is known', () => {
    render(<PlanPreviewSwitch plan={undefined} />);
    expect(screen.queryByTestId('plan-preview-free')).toBeNull();
  });

  it('marks the current plan and asks for the other one', () => {
    render(<PlanPreviewSwitch plan={proPlan()} />);
    expect(selected('pro')).toBe(true);
    fireEvent.press(screen.getByTestId('plan-preview-pro'));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('plan-preview-free'));
    expect(mutate).toHaveBeenCalledWith('free', expect.anything());
  });

  it('shows the pressed side while the server answers', () => {
    mockedPreview.mockReturnValue({mutate, isPending: true, variables: 'pro'});
    render(<PlanPreviewSwitch plan={freePlan()} />);
    expect(selected('pro')).toBe(true);
    expect(selected('free')).toBe(false);
  });

  it('says when the switch failed', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mutate.mockImplementation((_tier, {onError}) => onError());
    render(<PlanPreviewSwitch plan={proPlan()} />);
    fireEvent.press(screen.getByTestId('plan-preview-free'));
    expect(alert).toHaveBeenCalledWith('common.error', 'profile.planPreviewFailed');
  });
});
