// What stands in for a chart the rider's plan does not include
// (`features.analysis_charts`, docs/plans/pro-accounts.md): its title, a fixed
// blurred drawing, and the way to Pro. The drawing is not the rider's data:
// a locked chart is neither computed nor mounted (owner, 28.12.2026).
import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import Svg, {Defs, FeGaussianBlur, Filter, G, LinearGradient, Path, Stop} from 'react-native-svg';
import {makeStyles, useTheme} from '../../theme';

const WIDTH = 320;
const HEIGHT = 190;
// Only the curves are blurred, by the SVG itself: a BlurView over the chart
// greys their colours and swallows the rules.
const BLUR = 2.5;

// Drawn the way the app's own charts look (TrendLineChart): a dozen or so
// points, wide bends of uneven height, dashed rules. Both lines climb from
// left to right and cross on either side of the button.
const LINE = smoothPath([128, 156, 88, 118, 122, 96, 66, 72, 94, 106, 84, 88, 62, 40, 68, 46, 34]);
const LINE_2 = smoothPath([92, 84, 104, 98, 110, 124, 112, 104, 78, 82, 96, 72, 76, 66, 44, 52, 22]);
const RULES = [0.12, 0.34, 0.56, 0.78].map(share => share * HEIGHT);

/** The same curve gifted-charts draws: each bend leans on the points either side of it. */
function smoothPath(ys: number[]): string {
  const step = WIDTH / (ys.length - 1);
  const at = (index: number) => ys[Math.min(Math.max(index, 0), ys.length - 1)];
  const lean = 0.2;
  return ys.reduce((path, y, index) => {
    if (index === 0) return `M0 ${y}`;
    const x = index * step;
    const y1 = at(index - 1) + (y - at(index - 2)) * lean;
    const y2 = y - (at(index + 1) - at(index - 1)) * lean;
    return `${path} C${x - step * 0.6} ${y1} ${x - step * 0.4} ${y2} ${x} ${y}`;
  }, '');
}

export interface LockedChartProps {
  title: string;
  color: string;
  /** The second line of a "metric vs speed" chart. */
  color2?: string;
  onPress: () => void;
  testID?: string;
}

export const LockedChart: React.FC<LockedChartProps> = ({title, color, color2, onPress, testID}) => {
  const {t} = useTranslation();
  const theme = useTheme();
  return (
    <TouchableOpacity
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${t('profile.planGoPro')}`}
      activeOpacity={0.85}
      style={styles.block}
      onPress={onPress}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.frame}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="lockedFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.35} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
            <Filter id="lockedBlur" x="-5%" y="-10%" width="110%" height="120%">
              <FeGaussianBlur stdDeviation={BLUR} />
            </Filter>
          </Defs>
          {RULES.map(y => (
            <Path key={y} d={`M0 ${y} H${WIDTH}`} stroke={theme.colors.chart.axisLine} strokeWidth={1} strokeDasharray="4 8" />
          ))}
          <G filter="url(#lockedBlur)">
            <Path d={`${LINE} V${HEIGHT} H0 Z`} fill="url(#lockedFill)" />
            <Path d={LINE} stroke={color} strokeWidth={3} fill="none" />
            {color2 ? <Path d={LINE_2} stroke={color2} strokeWidth={3} fill="none" /> : null}
          </G>
        </Svg>
        {/* Not a button of its own: the whole block opens the Pro screen. */}
        <View style={styles.offer} pointerEvents="none">
          <View style={styles.pill}>
            <Text style={styles.pillText}>{t('profile.planGoPro')}</Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = makeStyles(theme => ({
  block: {
    marginTop: theme.spacing[24],
    marginBottom: theme.spacing[24],
  },
  title: {
    fontSize: theme.typography.fontSize.lg,
    fontWeight: '800',
    textTransform: 'uppercase',
    color: theme.colors.text.inverse,
    marginBottom: theme.spacing[12],
  },
  frame: {
    height: 200,
    borderRadius: theme.radii.lg,
    overflow: 'hidden',
  },
  offer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: theme.spacing[20],
    paddingVertical: theme.spacing[12],
  },
  pillText: {
    fontSize: theme.typography.fontSize.lg,
    fontWeight: '700',
    color: theme.colors.text.inverse,
  },
}));
