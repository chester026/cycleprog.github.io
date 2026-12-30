// The account's plan at the top of the Profile (docs/plans/pro-accounts.md):
// the coach's orb glowing in the right half of a card that is dark on Pro and
// light grey, with a blue "Go Pro", on Free (owner, 28.12.2026 — the dark look
// is Pro's own). Opens the Pro screen. The badge names the plan the rider HAS.
import React, {useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';
import {BlurView} from '@react-native-community/blur';
import LinearGradient from 'react-native-linear-gradient';
import type {AccountPlan} from '@bikelab/shared/types';
import BlobOrb from '../../components/BlobOrb';
import {makeStyles, useTheme, withOpacity} from '../../theme';
import {coachMessagesLeft} from '../Pro/lib';
import {PlanCardShadow} from './PlanCardShadow';

const ORB_SIZE = 150;

export interface PlanCardProps {
  /** Undefined while it loads. */
  plan: AccountPlan | undefined;
  onPress: () => void;
}

export const PlanCard: React.FC<PlanCardProps> = ({plan, onPress}) => {
  const {t} = useTranslation();
  const theme = useTheme();
  const {orb} = theme.colors.coach;
  // The tab stays mounted behind the others, and the orb is a canvas on a
  // running clock: it is drawn only while the Profile is on screen.
  const focused = useIsFocused();
  const [size, setSize] = useState<{width: number; height: number} | null>(null);
  const isPro = plan?.tier === 'pro';
  const messagesLeft = coachMessagesLeft(plan);
  const isFree = plan != null && !isPro;

  let subtitle = ' ';
  if (isPro) subtitle = t('profile.planPro');
  else if (messagesLeft != null) subtitle = t('profile.planFreeMessages', {count: messagesLeft});
  else if (isFree) subtitle = t('profile.planFree');

  const badge = isPro ? t('profile.planBadge') : t('profile.planBadgeFree');

  return (
    <TouchableOpacity
      testID="profile-plan-card"
      accessibilityRole="button"
      accessibilityLabel={`${t('profile.planBrand')} ${plan ? badge : ''}. ${subtitle}`}
      activeOpacity={0.85}
      style={styles.wrap}
      onLayout={e => setSize({width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height})}
      onPress={onPress}>
      {isPro && size ? <PlanCardShadow width={size.width} height={size.height} /> : null}
      <View style={[styles.card, isPro && styles.cardPro]}>
        <View style={styles.orb} pointerEvents="none">
          {focused ? <BlobOrb size={ORB_SIZE} /> : null}
        </View>
        {/* Melts the orb into the card: a glow, not a ball with an edge. */}
        <BlurView
          blurType={isPro ? 'dark' : 'light'}
          blurAmount={20}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          reducedTransparencyFallbackColor={isPro ? theme.colors.background : theme.colors.border}
        />
        {/* The dark blur greys the orb's colours; this gives them back. */}
        {isPro ? (
          <LinearGradient
            colors={[withOpacity(orb.blue, 0), withOpacity(orb.blue, 0.38), withOpacity(orb.violet, 0.42)]}
            locations={[0.42, 0.74, 1]}
            start={{x: 0, y: 0.3}}
            end={{x: 1, y: 0.7}}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        ) : null}
        <View style={styles.texts}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, isPro && styles.titlePro]}>{t('profile.planBrand')}</Text>
            {plan ? (
              <View style={[styles.badge, isPro && styles.badgePro]}>
                <Text style={[styles.badgeText, isPro && styles.badgeTextPro]}>{badge}</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.subtitle, isPro && styles.subtitlePro]}>{subtitle}</Text>
        </View>
        {/* Not a button of its own: the whole card opens the Pro screen. */}
        {isFree ? (
          <View style={styles.offer} pointerEvents="none">
            <View style={styles.offerPill}>
              <Text style={styles.offerText}>{t('profile.planGoPro')}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};

const styles = makeStyles(theme => ({
  wrap: {
    marginHorizontal: theme.spacing[16],
    marginTop: theme.spacing[12],
    marginBottom: theme.spacing[20],
  },
  // Clips the orb; the shadow lies outside it, in `wrap`.
  card: {
    minHeight: 92,
    paddingLeft: theme.spacing[18],
    paddingVertical: theme.spacing[18],
    borderRadius: theme.radii.lg,
    backgroundColor: withOpacity(theme.colors.black, 0.06),
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cardPro: {
    backgroundColor: theme.colors.background,
  },
  orb: {
    position: 'absolute',
    right: 2,
    top: -29,
  },
  // Clear of the orb: the Free line is long enough to run into it.
  texts: {
    marginRight: 132,
    gap: theme.spacing[4],
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[8],
  },
  title: {
    fontSize: theme.typography.fontSize.xxl,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: theme.colors.text.primary,
  },
  titlePro: {
    color: theme.colors.text.inverse,
  },
  badge: {
    borderRadius: theme.radii.pill,
    backgroundColor: withOpacity(theme.colors.black, 0.08),
    paddingHorizontal: theme.spacing[8],
    paddingVertical: 3,
  },
  badgePro: {
    backgroundColor: theme.colors.text.inverse,
  },
  offer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: theme.spacing[18],
    justifyContent: 'center',
  },
  offerPill: {
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: theme.spacing[14],
    paddingVertical: theme.spacing[8],
  },
  offerText: {
    fontSize: theme.typography.fontSize.base,
    fontWeight: '700',
    color: theme.colors.text.inverse,
  },
  badgeText: {
    fontSize: theme.typography.fontSize.sm,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: theme.colors.text.secondary,
  },
  badgeTextPro: {
    color: theme.colors.background,
  },
  subtitle: {
    fontSize: theme.typography.fontSize.lg,
    fontWeight: '500',
    color: theme.colors.text.secondary,
  },
  subtitlePro: {
    color: withOpacity(theme.colors.text.inverse, 0.66),
  },
}));
