import React from 'react';
import {render, screen} from '@testing-library/react-native';
import {ScreenHeadline} from './ScreenHeadline';

const copy = {before: 'How your', highlight: 'form', after: 'changes', subtitle: 'From your rides'};

describe('ScreenHeadline', () => {
  it('reads as one sentence over its subtitle', () => {
    render(<ScreenHeadline {...copy} />);
    expect(screen.getByText('How your form changes')).toBeTruthy();
    expect(screen.getByText('From your rides')).toBeTruthy();
  });
});
