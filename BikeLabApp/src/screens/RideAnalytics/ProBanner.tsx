// The way to Pro from a ride (docs/plans/pro-accounts.md): a card under the
// charts, on Free only — nothing on Pro and until the plan has loaded. It
// says what Pro adds, not how many messages are left: that count belongs to
// the coach chat. Only when none are left does the title say so, because
// "Discuss with Coach" below then leads to the Pro screen.
import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {useTranslation} from 'react-i18next';
import type {AccountPlan} from '@bikelab/shared/types';
import {makeStyles, useTheme, withOpacity} from '../../theme';
import {coachMessagesLeft} from '../Pro/lib';

const GRADIENT_START = {x: 0, y: 0};
const GRADIENT_END = {x: 1, y: 1};

export const ProBanner: React.FC<{plan: AccountPlan | undefined; onPress: () => void}> = ({plan, onPress}) => {
  const {t} = useTranslation();
  const {orb} = useTheme().colors.coach;
  if (plan?.tier !== 'free') return null;
  const usedUp = coachMessagesLeft(plan) === 0;
  return (
    <TouchableOpacity
      style={styles.banner}
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="button"
      testID="ride-pro-banner">
      {/* A backdrop, not the container: with padding of its own the native
          gradient view paints only the area inside it. */}
      <LinearGradient
        colors={[withOpacity(orb.blue, 0.16), withOpacity(orb.blue, 0.42), withOpacity(orb.violet, 0.5)]}
        start={GRADIENT_START}
        end={GRADIENT_END}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.row}>
        <View style={styles.texts}>
          <Text style={styles.title}>
            {t(usedUp ? 'rideAnalytics.coachMessagesUsedUp' : 'rideAnalytics.proBannerTitle')}
          </Text>
          <Text style={styles.body}>{t('rideAnalytics.proBannerBody')}</Text>
        </View>
        {/* Not a button of its own: the whole banner opens the Pro screen. */}
        <View style={styles.pill}>
          <Text style={styles.pillText}>{t('profile.planGoPro')}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = makeStyles(theme => ({
  banner: {
    marginHorizontal: theme.spacing[16],
    marginTop: theme.spacing[8],
    marginBottom: theme.spacing[24],
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: withOpacity(theme.colors.text.inverse, 0.1),
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[14],
    padding: theme.spacing[16],
  },
  texts: {flex: 1, gap: theme.spacing[4]},
  title: {
    fontSize: theme.typography.fontSize.xl,
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.inverse,
  },
  body: {
    fontSize: theme.typography.fontSize.base,
    lineHeight: 18,
    color: withOpacity(theme.colors.text.inverse, 0.72),
  },
  pill: {
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.text.inverse,
    paddingHorizontal: theme.spacing[14],
    paddingVertical: theme.spacing[8],
  },
  pillText: {
    fontSize: theme.typography.fontSize.base,
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.background,
  },
}));
