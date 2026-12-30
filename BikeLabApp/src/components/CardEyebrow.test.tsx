import React from 'react';
import {render, screen} from '@testing-library/react-native';
import {CardEyebrow} from './CardEyebrow';

it('is announced as a header', () => {
  render(<CardEyebrow>This month</CardEyebrow>);
  expect(screen.getByRole('header', {name: 'This month'})).toBeTruthy();
});
