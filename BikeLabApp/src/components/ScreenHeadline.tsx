// The headline a tab opens with: one sentence with one word marked in the
// brand blue, and a quiet line under it. The Coach home, the rides list and
// the Analysis tab all open with it.
import React from 'react';
import {Text, View} from 'react-native';
import {makeStyles, withOpacity} from '../theme';

interface ScreenHeadlineProps {
  before: string;
  highlight: string;
  after: string;
  subtitle: string;
}

export const ScreenHeadline: React.FC<ScreenHeadlineProps> = ({before, highlight, after, subtitle}) => (
  <View>
    <Text style={styles.headline}>
      {before}
      <Text style={styles.highlight}> {highlight} </Text>
      {after}
    </Text>
    <Text style={styles.subtitle}>{subtitle}</Text>
  </View>
);

const styles = makeStyles(theme => ({
  headline: {
    fontSize: 30,
    fontWeight: '800',
    color: theme.colors.text.primary,
    lineHeight: 36,
    marginBottom: theme.spacing[10],
  },
  highlight: {
    backgroundColor: withOpacity(theme.colors.black, 0.04),
    color: theme.colors.accent,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 14,
    color: withOpacity(theme.colors.black, 0.5),
    lineHeight: 20,
    marginBottom: theme.spacing[8],
  },
}));
