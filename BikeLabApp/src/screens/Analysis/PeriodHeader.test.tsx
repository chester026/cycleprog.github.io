import React from 'react';
import {render, screen} from '@testing-library/react-native';
import {PeriodHeader} from './PeriodHeader';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: (key: string, o?: {month?: string}) => (o?.month ? `${key} ${o.month}` : key)}),
}));
// Skia and the native blur; the numbers over them are what is tested.
jest.mock('./HeaderBackdrop', () => ({HeaderBackdrop: () => null}));
jest.mock('../../i18n/dateLocale', () => ({getDateLocale: () => 'en-US'}));

const current = {seconds: 34200, meters: 204400, elevationM: 1840};

describe('PeriodHeader', () => {
  it('renders the empty state for a rider without rides', () => {
    render(<PeriodHeader volume={null} />);
    expect(screen.getByText('analysis.noData')).toBeTruthy();
  });

  it('renders the totals with their change against last month', () => {
    render(<PeriodHeader volume={{comparedTo: '2026-11-28', current, change: {seconds: 12, meters: -4, elevationM: 20}}} />);
    expect(screen.getByText('analysis.comparedTo November')).toBeTruthy();
    expect(screen.getByText('9.5')).toBeTruthy();
    expect(screen.getByText('204 common.km')).toBeTruthy();
    expect(screen.getByText('1,840 common.m')).toBeTruthy();
    expect(screen.getByText('▲ 12%')).toBeTruthy();
    expect(screen.getByText('▼ 4%')).toBeTruthy();
  });

  it('does not promise a comparison when there is none', () => {
    render(<PeriodHeader volume={{comparedTo: '2026-11-28', current, change: {seconds: null, meters: null, elevationM: null}}} />);
    expect(screen.getByText('analysis.thisMonth')).toBeTruthy();
    expect(screen.queryByText(/comparedTo|%/)).toBeNull();
  });
});
