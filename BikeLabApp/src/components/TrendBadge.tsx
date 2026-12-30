import React from 'react';
import {Text} from 'react-native';
import {makeStyles} from '../theme';

interface TrendBadgeProps {
  value?: number | null;
  /** Printed right after the number, e.g. "%". */
  unit?: string;
}

// Diff vs the previous period — triangle + colored text, no background.
// Matches ProgressChart's scoreDelta convention (see scoreDelta /
// deltaPositive / deltaNegative in ProgressChart.tsx) rather than the old
// solid-background pill each of PowerAnalysis / HeartAnalysis /
// CadenceAnalysis / GarageScreen used to draw with its own copy-pasted
// TrendBadge. This is the one shared version all four now import.
export const TrendBadge: React.FC<TrendBadgeProps> = ({value, unit = ''}) => {
  if (value === undefined || value === null || value === 0) return null;
  const positive = value > 0;
  return (
    <Text style={[styles.trend, positive ? styles.trendPositive : styles.trendNegative]}>
      {positive ? '▲' : '▼'} {Math.abs(value)}{unit}
    </Text>
  );
};

const styles = makeStyles(theme => ({
  trend: {
    fontSize: theme.typography.fontSize.md,
    fontWeight: theme.typography.fontWeight.bold,
  },
  trendPositive: {
    color: theme.colors.successStrong,
  },
  trendNegative: {
    color: theme.colors.danger,
  },
}));
