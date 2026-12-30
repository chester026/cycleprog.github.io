// The small grey label a card opens with, as "Training plan" on the goal
// screen: the card is named inside itself, not by a heading above it (owner,
// 28.12.2026).
import React from 'react';
import {Text} from 'react-native';
import {makeStyles} from '../theme';

export const CardEyebrow: React.FC<{children: string}> = ({children}) => (
  <Text accessibilityRole="header" style={styles.eyebrow}>
    {children}
  </Text>
);

const styles = makeStyles(theme => ({
  eyebrow: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: theme.colors.coach.eyebrowText,
  },
}));
