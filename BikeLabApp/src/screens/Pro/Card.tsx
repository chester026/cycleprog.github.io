// The shell every card of the Pro screen is built on, and how its parts are
// timed by the section's `progress` (see ProCards.tsx).
import React from 'react';
import { Text, View, type Animated } from 'react-native';
import { useTranslation } from 'react-i18next';
import { makeStyles, withOpacity } from '../../theme';
import { staggerWindow } from './motion';

export type Progress = Animated.Value;

/** 0 → 1 over a slice of the card's play. */
export const during = (progress: Progress, from: number, to: number) =>
  progress.interpolate({
    inputRange: [from, to],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
/** 0 → 1 for part `index` of `count`, one after another. */
export const inTurn = (
  progress: Progress,
  index: number,
  count: number,
  span?: number,
) => during(progress, ...staggerWindow(index, count, span));

interface CardProps {
  testID: string;
  eyebrow: string;
  /** Not on Free at all: the solid PRO tag beside the eyebrow. */
  proOnly?: boolean;
  /** The card of the limit that brought the rider to the screen. */
  highlighted?: boolean;
  title?: string;
  detail?: string;
  children?: React.ReactNode;
  half?: boolean;
}

export const Card: React.FC<CardProps> = ({
  testID,
  eyebrow,
  proOnly,
  highlighted,
  title,
  detail,
  children,
  half,
}) => {
  const { t } = useTranslation();
  return (
    <View
      style={[
        styles.card,
        half && styles.cardHalf,
        highlighted && styles.cardHighlighted,
      ]}
      testID={testID}
      accessibilityState={{ selected: !!highlighted }}
    >
      <View style={styles.eyebrowRow}>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        {proOnly ? (
          <View style={styles.tag}>
            <Text style={styles.tagText}>{t('pro.tag')}</Text>
          </View>
        ) : null}
      </View>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {half ? children : null}
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      {half ? null : children}
    </View>
  );
};

const styles = makeStyles(theme => {
  const ink = theme.colors.text.inverse;
  return {
    card: {
      borderRadius: 24,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: withOpacity(ink, 0.07),
      padding: theme.spacing[18],
      paddingBottom: theme.spacing[16],
      marginTop: theme.spacing[12],
    },
    cardHalf: { flex: 1, padding: theme.spacing[16], marginTop: 0 },
    cardHighlighted: {
      borderColor: theme.colors.goalHeaderRingEnd,
      borderWidth: 2,
    },
    eyebrowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing[8],
    },
    eyebrow: {
      fontSize: theme.typography.fontSize.sm,
      fontWeight: '700',
      color: withOpacity(ink, 0.45),
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    tag: {
      borderRadius: theme.radii.pill,
      backgroundColor: theme.colors.accent,
      paddingHorizontal: theme.spacing[8],
      paddingVertical: 3,
    },
    tagText: {
      fontSize: theme.typography.fontSize.xs,
      fontWeight: '700',
      color: ink,
      letterSpacing: 0.4,
    },
    title: {
      fontSize: 20,
      lineHeight: 24,
      fontWeight: '800',
      color: ink,
      letterSpacing: -0.5,
      marginTop: theme.spacing[6],
    },
    detail: {
      fontSize: 13,
      lineHeight: 18,
      color: withOpacity(ink, 0.58),
      marginTop: 5,
    },
  };
});
