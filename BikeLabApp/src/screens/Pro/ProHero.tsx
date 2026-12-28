// The top of the Pro screen: the coach orb's colours glowing out of the
// dark behind the plan's badge, the headline and the close button. The glow
// is radial gradients in one SVG — BlobOrb's blue, violet and pink — fading
// into the screen's background at its lower edge; not the orb itself, which
// is a Skia canvas on a running clock.
import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import Svg, {Defs, LinearGradient, RadialGradient, Rect, Stop} from 'react-native-svg';
import {makeStyles, useTheme, withOpacity} from '../../theme';

const CLOSE_HIT_SLOP = {top: 12, bottom: 12, left: 12, right: 12};
const GLOW_HEIGHT_PX = 430;

/** The glow behind the header. Absolutely placed at the top of the screen, under the scrolling content. */
export const ProGlow: React.FC = () => {
  const theme = useTheme();
  const {orb} = theme.colors.coach;
  const background = theme.colors.background;
  return (
    // The box takes the full width from its edges: a "100%" on the Svg itself
    // is counted without the scroll content's side padding, and the glow then
    // ends in a hard line short of the screen's edge.
    <View style={styles.glow} pointerEvents="none">
      <Svg
        width="100%"
        height={GLOW_HEIGHT_PX}
        preserveAspectRatio="none"
        viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id="proGlowBlue" cx="70%" cy="34%" r="46%">
            <Stop offset="0" stopColor={orb.blue} stopOpacity={0.85} />
            <Stop offset="1" stopColor={orb.blue} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="proGlowViolet" cx="96%" cy="56%" r="40%">
            <Stop offset="0" stopColor={orb.violet} stopOpacity={0.75} />
            <Stop offset="1" stopColor={orb.violet} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="proGlowPink" cx="56%" cy="70%" r="26%">
            <Stop offset="0" stopColor={orb.pink} stopOpacity={0.45} />
            <Stop offset="1" stopColor={orb.pink} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id="proGlowFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.45" stopColor={background} stopOpacity={0} />
            <Stop offset="1" stopColor={background} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width={100} height={100} fill="url(#proGlowBlue)" />
        <Rect width={100} height={100} fill="url(#proGlowViolet)" />
        <Rect width={100} height={100} fill="url(#proGlowPink)" />
        <Rect width={100} height={100} fill="url(#proGlowFade)" />
      </Svg>
    </View>
  );
};

export const ProHero: React.FC<{
  /** The plan in a few words ("Free plan", "Pro · until 14 June 2027"); null while it loads. */
  status: string | null;
  eyebrow: string;
  headline: string;
  subtitle: string;
  closeLabel: string;
  onClose: () => void;
}> = ({status, eyebrow, headline, subtitle, closeLabel, onClose}) => (
  <View style={styles.hero}>
    <View style={styles.top}>
      <View style={styles.badge}>
        <Text style={styles.badgeText} testID="pro-status">
          {status ?? ' '}
        </Text>
      </View>
      <TouchableOpacity
        style={styles.close}
        onPress={onClose}
        hitSlop={CLOSE_HIT_SLOP}
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        testID="pro-close">
        <Text style={styles.closeText}>{'✕'}</Text>
      </TouchableOpacity>
    </View>
    <Text style={styles.eyebrow}>{eyebrow}</Text>
    <Text style={styles.headline}>{headline}</Text>
    <Text style={styles.subtitle}>{subtitle}</Text>
  </View>
);

const styles = makeStyles(theme => ({
  glow: {position: 'absolute', top: 0, left: 0, right: 0},
  hero: {paddingHorizontal: theme.spacing[4]},
  top: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 74},
  badge: {
    borderRadius: theme.radii.pill,
    backgroundColor: withOpacity(theme.colors.text.inverse, 0.16),
    paddingHorizontal: theme.spacing[10],
    paddingVertical: 5,
  },
  badgeText: {
    fontSize: theme.typography.fontSize.sm,
    fontWeight: '700',
    color: theme.colors.text.inverse,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  close: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withOpacity(theme.colors.text.inverse, 0.16),
  },
  closeText: {fontSize: 13, fontWeight: '600', color: theme.colors.text.inverse},
  eyebrow: {fontSize: 13, fontWeight: '700', color: withOpacity(theme.colors.text.inverse, 0.85), letterSpacing: 0.2},
  headline: {
    fontSize: 40,
    lineHeight: 43,
    fontWeight: '800',
    color: theme.colors.text.inverse,
    letterSpacing: -1.4,
    marginTop: theme.spacing[6],
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
    color: withOpacity(theme.colors.text.inverse, 0.66),
    marginTop: theme.spacing[10],
    maxWidth: 320,
  },
}));
