// The first card of the "Bike garage" row on Free: the plan the rider has,
// what is left of it, and Go Pro — the Profile's plan card in the shape of the
// bike card beside it. A Pro rider has nothing to be offered, so no card
// (owner, 28.12.2026).
import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';
import {BlurView} from '@react-native-community/blur';
import LinearGradient from 'react-native-linear-gradient';
import BlobOrb from '../../components/BlobOrb';
import {useAccountPlan} from '../../data/hooks/useAccountPlan';
import {useAppNavigation} from '../../navigation/hooks';
import {makeStyles, useTheme, withOpacity} from '../../theme';
import {planAllowances} from '../Pro/lib';

const ALLOWANCE_KEYS = {
  coach_messages: 'garage.planMessagesLeft',
  active_goals: 'garage.planGoalsLeft',
  training_plans: 'garage.planPlansLeft',
} as const;

const CARD_WIDTH = 220;
const CARD_HEIGHT = 270;
// Wider than the card and centred on the button at its foot: the glow rises
// from under Go Pro and leaves the text above clear.
const ORB_SIZE = 280;
const ORB_CENTER_Y = 236;

export const GoProCard: React.FC = () => {
  const {t} = useTranslation();
  const theme = useTheme();
  const {cardBg} = theme.colors.speedWidget;
  const navigation = useAppNavigation();
  // The orb is a canvas on a running clock: not drawn behind another tab.
  const focused = useIsFocused();
  const {data: plan} = useAccountPlan();
  if (plan?.tier !== 'free') return null;

  const allowances = planAllowances(plan).map(({kind, left}) => t(ALLOWANCE_KEYS[kind], {count: left}));

  return (
    <TouchableOpacity
      testID="garage-go-pro"
      accessibilityRole="button"
      accessibilityLabel={`${t('profile.planBrand')} ${t('profile.planBadgeFree')}. ${t('garage.planLeft')} ${allowances.join(', ')}. ${t('profile.planGoPro')}`}
      activeOpacity={0.85}
      style={styles.card}
      onPress={() => navigation.navigate('Pro')}>
      <View style={styles.orb} pointerEvents="none">
        {focused ? <BlobOrb size={ORB_SIZE} /> : null}
      </View>
      {/* Melts the orb into the card: a glow, not a ball with an edge. */}
      <BlurView
        blurType="light"
        blurAmount={20}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        reducedTransparencyFallbackColor={theme.colors.border}
      />
      {/* The light blur whitens the whole card; above the glow this gives it
          back the grey of the cards beside it. */}
      <LinearGradient
        colors={[cardBg, cardBg, withOpacity(cardBg, 0)]}
        locations={[0, 0.42, 0.85]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{t('profile.planBrand')}</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{t('profile.planBadgeFree')}</Text>
          </View>
        </View>
        <Text style={styles.allowancesTitle}>{t('garage.planLeft')}</Text>
        {allowances.map(line => (
          <Text key={line} style={styles.allowance}>
            {line}
          </Text>
        ))}
      </View>
      {/* Not a button of its own: the whole card opens the Pro screen. */}
      <View style={styles.offer}>
        <Text style={styles.offerText}>{t('profile.planGoPro')}</Text>
      </View>
    </TouchableOpacity>
  );
};

const styles = makeStyles(theme => ({
  // The bike card's size and padding (BikesWidget): they stand side by side.
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    marginRight: theme.spacing[8],
    paddingHorizontal: theme.spacing[16],
    paddingVertical: theme.spacing[20],
    borderRadius: theme.radii.lg,
    backgroundColor: theme.colors.speedWidget.cardBg,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  orb: {
    position: 'absolute',
    left: (CARD_WIDTH - ORB_SIZE) / 2,
    top: ORB_CENTER_Y - ORB_SIZE / 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[8],
    marginBottom: theme.spacing[8],
  },
  badge: {
    paddingHorizontal: theme.spacing[8],
    paddingVertical: theme.spacing[4],
    borderRadius: theme.radii.pill,
    backgroundColor: withOpacity(theme.colors.black, 0.08),
  },
  badgeText: {
    fontSize: theme.typography.fontSize.sm,
    fontWeight: '700',
    color: theme.colors.text.secondary,
  },
  title: {
    fontSize: 25,
    lineHeight: 32,
    fontWeight: '700',
    color: theme.colors.text.primary,
  },
  allowancesTitle: {
    fontSize: theme.typography.fontSize.md,
    fontWeight: '700',
    color: theme.colors.text.primary,
    marginBottom: theme.spacing[4],
  },
  allowance: {
    fontSize: theme.typography.fontSize.base,
    lineHeight: 20,
    fontWeight: '500',
    color: theme.colors.text.secondary,
  },
  offer: {
    alignItems: 'center',
    paddingVertical: theme.spacing[12],
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.text.primary,
  },
  offerText: {
    fontSize: theme.typography.fontSize.lg,
    fontWeight: '700',
    color: theme.colors.text.inverse,
  },
}));
