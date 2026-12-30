import React from 'react';
import {Text, TouchableOpacity, View, ViewStyle} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {colors, makeStyles, withOpacity} from '../../theme';

// Shared visual language for every rich card the coach renders in chat —
// ported from the "Rich Chat Cards v2" style reference (uploaded design
// mockup): soft gradient surface, a tinted glow band fading from the top,
// a hairline border, a diffuse shadow, and a small set of reusable pieces
// (icon tile, eyebrow label, status pill, footer link, divider) so every
// card type — goal/calendar/score/chart/comparison/skills — reads as one
// family instead of each one inventing its own look.
//
// Shadow is applied on the OUTER wrapper (no overflow:hidden there) while
// the border/radius/gradient/glow-clip live on the INNER view — putting a
// shadow and `overflow:hidden` on the same view clips the shadow on iOS.

export const CARD_RADIUS = 16;

export interface AccentTheme {
  icon: string;
  tint: string;
  glow: string;
  border: string;
  gradTop: string;
}

export const ACCENT: Record<'blue' | 'green' | 'amber' | 'orange' | 'red' | 'purple' | 'gray', AccentTheme> =
  colors.coach.accents;

// A score card (recovery, effort) washes its top in the colour of the
// score's level — the ring's colour — instead of a fixed accent (owner,
// 19–20.11.2026). Strong enough to read as that colour, and tall enough to
// fade out under the ring, not across it.
const LEVEL_GLOW_ALPHA = 0.16;
export const LEVEL_GLOW_HEIGHT_PX = 96;

/** The card accent for a score level: neutral surface and border, the level's colour as the glow. */
export function levelGlowAccent(color: string): AccentTheme {
  return {...ACCENT.gray, glow: withOpacity(color, LEVEL_GLOW_ALPHA)};
}

export const CoachCard: React.FC<{
  accent?: AccentTheme;
  glow?: boolean;
  glowHeight?: number;
  onPress?: () => void;
  style?: ViewStyle;
  wrapperStyle?: ViewStyle;
  testID?: string;
  children: React.ReactNode;
}> = ({accent = ACCENT.gray, glow = true, glowHeight = 64, onPress, style, wrapperStyle, testID, children}) => {
  // Both gradients are layers BEHIND the content, never its container:
  // react-native-linear-gradient 2.x has no Fabric view of its own and runs
  // through the legacy interop layer, and a card's whole content mounted
  // inside an interop view is what the debug build stopped on when cards
  // were unmounted ("Attempt to recycle a mounted view", owner's phone,
  // 19.11.2026). A gradient without children has nothing to leave behind.
  const inner = (
    <View style={[styles.card, {borderColor: accent.border}, style]}>
      <LinearGradient colors={[accent.gradTop, colors.coach.cardGradientEnd]} style={styles.surface} pointerEvents="none" />
      {glow ? <LinearGradient
          colors={[accent.glow, 'rgba(255,255,255,0)']}
          style={[styles.glow, {height: glowHeight}]}
          pointerEvents="none"
        /> : null}
      <View style={styles.content}>{children}</View>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity style={[styles.outer, wrapperStyle]} onPress={onPress} activeOpacity={0.88} testID={testID}>
        {inner}
      </TouchableOpacity>
    );
  }
  return (
    <View style={[styles.outer, wrapperStyle]} testID={testID}>
      {inner}
    </View>
  );
};

export const IconTile: React.FC<{accent: AccentTheme; children: React.ReactNode}> = ({accent, children}) => (
  <View style={[styles.iconTile, {backgroundColor: accent.tint}]}>{children}</View>
);

export const Eyebrow: React.FC<{children: React.ReactNode}> = ({children}) => (
  <Text style={styles.eyebrow}>{children}</Text>
);

export const StatusPill: React.FC<{color: string; tint: string; label: string}> = ({color, tint, label}) => (
  <View style={[styles.pill, {backgroundColor: tint}]}>
    <View style={[styles.pillDot, {backgroundColor: color}]} />
    <Text style={[styles.pillText, {color}]}>{label}</Text>
  </View>
);

export const FooterLink: React.FC<{label: string; color?: string}> = ({label, color = ACCENT.blue.icon}) => (
  <View style={styles.footerRow}>
    <Text style={[styles.footerText, {color}]}>{label} →</Text>
  </View>
);

export const Divider: React.FC<{color?: string}> = ({color = colors.coach.divider}) => (
  <View style={[styles.divider, {backgroundColor: color}]} />
);

const styles = makeStyles(theme => ({
  outer: {
    marginTop: 8,
    marginBottom: 6,
    // The full width of the chat column (owner, 19.11.2026), whatever the
    // content — a card is a block of the reply, not a bubble in it.
    alignSelf: 'stretch',
    borderRadius: CARD_RADIUS,
    shadowColor: theme.colors.shadow,
    shadowOffset: {width: 0, height: 10},
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 3,
  },
  card: {
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    overflow: 'hidden',
  },
  surface: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  content: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  iconTile: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: theme.colors.coach.eyebrowText,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  pillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 14,
  },
  footerText: {
    fontSize: 13,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: 12,
  },
}));
