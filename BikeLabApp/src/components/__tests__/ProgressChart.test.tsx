import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import {ProgressChart} from '../ProgressChart';

jest.mock('react-i18next', () => ({useTranslation: () => ({t: (key: string) => key})}));
jest.mock('../../i18n/dateLocale', () => ({getDateLocaleShort: () => 'en-GB'}));
jest.mock('react-native-gifted-charts', () => ({LineChart: () => null}));
jest.mock('react-native-haptic-feedback', () => ({trigger: jest.fn()}));

const block = (avg: number) => ({avg, all: [avg], start: new Date(2026, 10, 30), end: new Date(2026, 11, 27)});

describe('ProgressChart', () => {
  it('is headed by the effort rate, its level and what it means', () => {
    const onHelpPress = jest.fn();
    render(<ProgressChart data={[block(71), block(67)]} onHelpPress={onHelpPress} />);

    expect(screen.getByText('progress.effortRate')).toBeTruthy();
    expect(screen.getByText('progress.good')).toBeTruthy();
    expect(screen.getByText('progress.effortRateHint')).toBeTruthy();
    expect(screen.getByText('67')).toBeTruthy();
    expect(screen.getByText('▼ 4%')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', {name: 'progress.effortRate'}));
    expect(onHelpPress).toHaveBeenCalledWith('effort_rate');
  });

  it('says so when there are no blocks yet', () => {
    render(<ProgressChart data={[]} />);
    expect(screen.getByText('progress.noData')).toBeTruthy();
  });
});
