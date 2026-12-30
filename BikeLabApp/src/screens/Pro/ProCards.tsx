// The Pro screen's cards: each shows its feature in miniature instead of
// naming it (owner, 28.12.2026: the screen should impress and make one want
// to read into it). The pictures are illustrations with fixed shapes
// (./showcase.ts), not the rider's own plan, route or workout.
//
// Each card moves its parts by the `progress` (0 → 1) of the section it is
// in (Reveal.tsx), played once when it scrolls into view: the weeks of the
// season rise one after another, Free's number is struck and ∞ comes in, the
// race profile is uncovered from the start to the finish, the session's
// blocks rise on the Edge. Opacity and transforms only — the native driver.
import React from 'react';
import { Animated, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { makeStyles, useTheme, withOpacity } from '../../theme';
import { Card, during, inTurn, type Progress } from './Card';
import {
  EDGE_BLOCKS,
  PROFILE_HEIGHT,
  PROFILE_WIDTH,
  SEASON_PHASES,
  SEASON_WEEKS,
  raceProfile,
} from './showcase';

const SEASON_HEIGHT_PX = 98;
const EDGE_BLOCKS_HEIGHT_PX = 58;
const CLIMB_DOT_RADIUS = 8;
// Further than any card is wide: the cover that uncovers the race profile
// slides this far to the right.
const PROFILE_COVER_TRAVEL_PX = 480;

/** The season by week. On Free the first week is ringed and labelled: that is how far Free plans. */
export const SeasonCard: React.FC<{
  highlighted: boolean;
  free: { plans: number; days: number } | null;
  progress: Progress;
}> = ({ highlighted, free, progress }) => {
  const { t } = useTranslation();
  const zones = useTheme().colors.workoutZones;
  let week = 0;
  return (
    <Card
      testID="pro-row-training_plans"
      eyebrow={t('pro.seasonEyebrow')}
      title={t('pro.seasonTitle')}
      detail={t('pro.seasonDetail')}
      highlighted={highlighted}
    >
      {free ? (
        <Animated.View
          style={[styles.freeMark, { opacity: during(progress, 0.7, 1) }]}
        >
          <Text style={styles.freeMarkText}>
            {t('pro.seasonFreeMark', { days: free.days })}
          </Text>
        </Animated.View>
      ) : null}
      <View style={[styles.season, !free && styles.seasonAlone]}>
        {SEASON_PHASES.flatMap(phase =>
          phase.weeks.map(share => {
            const height = Math.round(share * SEASON_HEIGHT_PX);
            const index = week;
            week += 1;
            return (
              <View key={week} style={styles.seasonWeek}>
                {index === 0 && free ? (
                  <Animated.View
                    style={[
                      styles.seasonRing,
                      { height: height + 6, opacity: during(progress, 0.7, 1) },
                    ]}
                  />
                ) : null}
                <Animated.View
                  style={[
                    styles.seasonBar,
                    {
                      height,
                      backgroundColor: zones[phase.zone],
                      transform: [
                        { scaleY: inTurn(progress, index, SEASON_WEEKS) },
                      ],
                    },
                  ]}
                />
              </View>
            );
          }),
        )}
      </View>
      <View style={styles.phases}>
        {SEASON_PHASES.map(phase => (
          <Text
            key={phase.labelKey}
            style={[styles.phase, { flex: phase.weeks.length }]}
            numberOfLines={1}
          >
            {t(phase.labelKey)}
          </Text>
        ))}
      </View>
      {free ? (
        <Text style={styles.onFree}>
          {t('pro.onFree')}
          <Text style={styles.onFreeValue}>
            {t('pro.freePlans', { count: free.plans, days: free.days })}
          </Text>
        </Text>
      ) : null}
    </Card>
  );
};

/** A limit Pro lifts, as its number struck through beside ∞. On Pro only the ∞. */
export const UnlimitedCard: React.FC<{
  testID: string;
  eyebrow: string;
  detail: string;
  freeMax: number | null;
  highlighted: boolean;
  progress: Progress;
}> = ({ testID, eyebrow, detail, freeMax, highlighted, progress }) => (
  <Card
    testID={testID}
    eyebrow={eyebrow}
    detail={detail}
    highlighted={highlighted}
    half
  >
    <View style={styles.unlimited}>
      {freeMax != null ? (
        <View>
          <Text style={styles.unlimitedWas}>{freeMax}</Text>
          {/* The strike is a line of its own, so it can be drawn across. */}
          <Animated.View
            style={[
              styles.unlimitedStrike,
              { transform: [{ scaleX: during(progress, 0.25, 0.55) }] },
            ]}
          />
        </View>
      ) : null}
      <Animated.Text
        style={[
          styles.unlimitedNow,
          {
            opacity: during(progress, 0.5, 0.8),
            transform: [
              {
                scale: progress.interpolate({
                  inputRange: [0.5, 1],
                  outputRange: [0.6, 1],
                  extrapolate: 'clamp',
                }),
              },
            ],
          },
        ]}
      >
        {'∞'}
      </Animated.Text>
    </View>
  </Card>
);

export const RaceCard: React.FC<{
  highlighted: boolean;
  proOnly: boolean;
  progress: Progress;
}> = ({ highlighted, proOnly, progress }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const profile = React.useMemo(raceProfile, []);
  const line = theme.colors.goalHeaderRingEnd;
  return (
    <Card
      testID="pro-row-race_plan"
      eyebrow={t('pro.raceEyebrow')}
      title={t('pro.raceTitle')}
      detail={t('pro.raceDetail')}
      proOnly={proOnly}
      highlighted={highlighted}
    >
      <View style={styles.profile}>
        <Svg
          width="100%"
          height={PROFILE_HEIGHT}
          viewBox={`0 0 ${PROFILE_WIDTH} ${PROFILE_HEIGHT}`}
        >
          <Defs>
            <LinearGradient id="proRaceFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={line} stopOpacity={0.55} />
              <Stop offset="1" stopColor={line} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={profile.area} fill="url(#proRaceFill)" />
          <Path
            d={profile.line}
            fill="none"
            stroke={theme.colors.workoutZones[1]}
            strokeWidth={2}
          />
          {profile.feeds.map(x => (
            <Circle
              key={x}
              cx={x}
              cy={PROFILE_HEIGHT - 3}
              r={2.2}
              fill={theme.colors.warning}
            />
          ))}
          {profile.climbs.map(climb => (
            <React.Fragment key={climb.n}>
              <Circle
                cx={climb.x}
                cy={climb.y}
                r={CLIMB_DOT_RADIUS}
                fill={theme.colors.text.inverse}
              />
              <SvgText
                x={climb.x}
                y={climb.y + 3.5}
                fontSize={9.5}
                fontWeight="700"
                textAnchor="middle"
                fill={theme.colors.rideAnalyticsBg}
              >
                {climb.n}
              </SvgText>
            </React.Fragment>
          ))}
        </Svg>
        {/* Slides off to the right: the course appears from start to finish. */}
        <Animated.View
          style={[
            styles.profileCover,
            {
              transform: [
                {
                  translateX: progress.interpolate({
                    inputRange: [0.1, 0.9],
                    outputRange: [0, PROFILE_COVER_TRAVEL_PX],
                    extrapolate: 'clamp',
                  }),
                },
              ],
            },
          ]}
        />
      </View>
      <Animated.View
        style={[styles.chips, { opacity: during(progress, 0.7, 1) }]}
      >
        {(['pro.raceChip1', 'pro.raceChip2', 'pro.raceChip3'] as const).map(
          (key, index) => (
            <View key={key} style={styles.chip}>
              <Text style={styles.chipText}>
                <Text style={styles.chipNumber}>{index + 1}</Text>
                {t(key)}
              </Text>
            </View>
          ),
        )}
        <View style={styles.chip}>
          <View style={styles.feedDot} />
          <Text style={styles.chipText}>{t('pro.raceChipFeed')}</Text>
        </View>
      </Animated.View>
    </Card>
  );
};

export const EdgeCard: React.FC<{
  highlighted: boolean;
  proOnly: boolean;
  progress: Progress;
}> = ({ highlighted, proOnly, progress }) => {
  const { t } = useTranslation();
  const zones = useTheme().colors.workoutZones;
  return (
    <Card
      testID="pro-row-garmin_workouts"
      eyebrow={t('pro.edgeEyebrow')}
      title={t('pro.edgeTitle')}
      proOnly={proOnly}
      highlighted={highlighted}
    >
      <View style={styles.edge}>
        <View style={styles.device}>
          <Text style={styles.deviceLabel}>{t('pro.edgeToday')}</Text>
          <Text style={styles.deviceTitle}>{t('pro.edgeSession')}</Text>
          <View style={styles.deviceBlocks}>
            {EDGE_BLOCKS.map((block, index) => (
              <Animated.View
                // The blocks never reorder, and several are the same block.
                key={index}
                style={[
                  styles.deviceBlock,
                  {
                    flex: block.flex,
                    height: Math.round(block.level * EDGE_BLOCKS_HEIGHT_PX),
                    backgroundColor: zones[block.zone],
                    transform: [
                      {
                        scaleY: inTurn(
                          progress,
                          index,
                          EDGE_BLOCKS.length,
                          0.4,
                        ),
                      },
                    ],
                  },
                ]}
              />
            ))}
          </View>
          <Animated.View
            style={[styles.deviceGo, { opacity: during(progress, 0.8, 1) }]}
          >
            <Text style={styles.deviceGoText}>{t('pro.edgeGo')}</Text>
          </Animated.View>
        </View>
        <View style={styles.steps}>
          {(['pro.edgeStep1', 'pro.edgeStep2', 'pro.edgeStep3'] as const).map(
            (key, index) => (
              <View key={key} style={styles.step}>
                <View style={styles.stepNumber}>
                  <Text style={styles.stepNumberText}>{index + 1}</Text>
                </View>
                <Text style={styles.stepText}>{t(key)}</Text>
              </View>
            ),
          )}
        </View>
      </View>
    </Card>
  );
};

const styles = makeStyles(theme => {
  const ink = theme.colors.text.inverse;
  return {
    freeMark: {
      alignSelf: 'flex-start',
      borderRadius: theme.radii.pill,
      backgroundColor: ink,
      paddingHorizontal: 7,
      paddingVertical: 3,
      marginTop: theme.spacing[14],
    },
    freeMarkText: {
      fontSize: theme.typography.fontSize.xs,
      fontWeight: '700',
      color: theme.colors.rideAnalyticsBg,
    },
    season: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 4,
      height: SEASON_HEIGHT_PX,
      marginTop: theme.spacing[8],
    },
    seasonAlone: { marginTop: theme.spacing[16] },
    seasonWeek: { flex: 1, justifyContent: 'flex-end' },
    seasonBar: { borderRadius: 4, transformOrigin: 'bottom' },
    seasonRing: {
      position: 'absolute',
      left: -3,
      right: -3,
      bottom: -3,
      borderRadius: 7,
      borderWidth: 2,
      borderColor: ink,
    },
    phases: { flexDirection: 'row', gap: 4, marginTop: theme.spacing[8] },
    phase: { fontSize: 10.5, color: withOpacity(ink, 0.5) },
    onFree: {
      fontSize: theme.typography.fontSize.md,
      color: withOpacity(ink, 0.42),
      marginTop: theme.spacing[12],
    },
    onFreeValue: { fontWeight: '600', color: withOpacity(ink, 0.75) },

    unlimited: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: theme.spacing[8],
      marginTop: theme.spacing[8],
    },
    unlimitedWas: {
      fontSize: 20,
      fontWeight: '700',
      color: withOpacity(ink, 0.35),
      fontVariant: ['tabular-nums'],
    },
    unlimitedStrike: {
      position: 'absolute',
      left: -2,
      right: -2,
      top: '52%',
      height: 2,
      borderRadius: 1,
      backgroundColor: withOpacity(ink, 0.55),
      transformOrigin: 'left',
    },
    unlimitedNow: {
      fontSize: 44,
      lineHeight: 48,
      fontWeight: '800',
      color: ink,
    },

    profile: { marginTop: theme.spacing[16], overflow: 'hidden' },
    profileCover: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: theme.colors.surface,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing[6],
      marginTop: theme.spacing[12],
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing[6],
      borderRadius: theme.radii.pill,
      backgroundColor: withOpacity(ink, 0.08),
      paddingHorizontal: 9,
      paddingVertical: 5,
    },
    chipText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: withOpacity(ink, 0.85),
    },
    chipNumber: { fontWeight: '800', color: ink },
    feedDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.colors.warning,
    },

    edge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing[16],
      marginTop: theme.spacing[14],
    },
    device: {
      width: 112,
      borderRadius: 18,
      backgroundColor: theme.colors.black,
      borderWidth: 2,
      borderColor: theme.colors.borderDark,
      paddingHorizontal: 9,
      paddingVertical: theme.spacing[10],
    },
    deviceLabel: { fontSize: 7.5, color: withOpacity(ink, 0.5) },
    deviceTitle: {
      fontSize: 10.5,
      lineHeight: 12,
      fontWeight: '700',
      color: ink,
      marginTop: 1,
    },
    deviceBlocks: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 1.5,
      height: EDGE_BLOCKS_HEIGHT_PX,
      marginTop: theme.spacing[8],
    },
    deviceBlock: { borderRadius: 1.5, transformOrigin: 'bottom' },
    deviceGo: {
      alignItems: 'center',
      borderRadius: theme.radii.pill,
      backgroundColor: ink,
      paddingVertical: 4,
      marginTop: 9,
    },
    deviceGoText: { fontSize: 9, fontWeight: '800', color: theme.colors.black },
    steps: { flex: 1, gap: 7 },
    step: { flexDirection: 'row', gap: theme.spacing[8] },
    stepNumber: {
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withOpacity(ink, 0.12),
    },
    stepNumberText: {
      fontSize: theme.typography.fontSize.xs,
      fontWeight: '700',
      color: ink,
    },
    stepText: {
      flex: 1,
      fontSize: 12.5,
      lineHeight: 18,
      color: withOpacity(ink, 0.7),
    },
  };
});
