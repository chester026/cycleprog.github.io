// BikeLab Pro (docs/plans/pro-accounts.md): what the rider's plan is, what
// this month has used of it, and what Pro is — shown, not listed. Opened as
// a modal from wherever a limit was met — `highlight` marks the card of the
// limit that brought the rider here — and from Profile.
//
// The owner's choice of 28.12.2026: the whole screen dark, the coach orb's
// colours behind the headline, and a card per feature with the feature in
// miniature on it (Pro/ProCards) — "it should impress and make one want to
// read into it". Each section plays once as it scrolls into view
// (Pro/Reveal), and the screen scrolls itself to the marked card.
//
// There is nothing to buy here yet: purchases come with the store
// integration (§7 of the plan), and until then Pro is given from the admin
// panel. The pinned button is where the purchase will go; today it is
// inactive and says so.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  ScrollView,
  StatusBar,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccountPlan } from '../data/hooks/useAccountPlan';
import { useAppNavigation, useAppRoute } from '../navigation/hooks';
import { makeStyles, useTheme, withOpacity } from '../theme';
import { ProGlow, ProHero } from './Pro/ProHero';
import { EdgeCard, RaceCard, SeasonCard, UnlimitedCard } from './Pro/ProCards';
import { AnalysisCard } from './Pro/AnalysisCard';
import { Reveal, useReduceMotion } from './Pro/Reveal';
import { scrollTargetFor } from './Pro/motion';
import {
  FREE_LIMITS,
  cardOfLimit,
  formatExpiryDate,
  formatResetDate,
  usageMeters,
  type ProCardKind,
} from './Pro/lib';

// The pinned button and its caption: what the cards must scroll clear of.
const BUY_BAR_HEIGHT_PX = 96;
// The rider sees where they are before the screen moves to their card.
const SCROLL_TO_CARD_DELAY_MS = 450;

export const ProScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useAppNavigation();
  const route = useAppRoute<'Pro'>();
  const planQuery = useAccountPlan();
  const plan = planQuery.data;
  const isPro = plan?.tier === 'pro';
  const highlighted = cardOfLimit(route.params?.highlight);
  const meters = usageMeters(plan);

  // How far down the content is on screen — what decides which sections
  // have come into view and may play.
  const { height: viewportHeight } = useWindowDimensions();
  const [scrollY, setScrollY] = useState(0);
  const visibleBottom = scrollY + viewportHeight;
  const reduceMotion = useReduceMotion();
  const reveal = { visibleBottom, reduceMotion };

  // The marked card is often below the first screen (coach, goals, race,
  // Edge): once it has been laid out, scroll to it — once.
  const scrollRef = useRef<ScrollView>(null);
  const scrolledToCard = useRef(false);
  const [cardTops, setCardTops] = useState<
    Partial<Record<ProCardKind, number>>
  >({});
  const measure = useCallback(
    (...kinds: ProCardKind[]) =>
      (y: number) =>
        setCardTops(tops =>
          kinds.every(kind => tops[kind] === y)
            ? tops
            : { ...tops, ...Object.fromEntries(kinds.map(kind => [kind, y])) },
        ),
    [],
  );
  const markedTop = highlighted ? cardTops[highlighted] : undefined;
  useEffect(() => {
    if (markedTop == null || scrolledToCard.current) return undefined;
    const timer = setTimeout(() => {
      scrolledToCard.current = true;
      scrollRef.current?.scrollTo({
        y: scrollTargetFor(markedTop),
        animated: !reduceMotion,
      });
    }, SCROLL_TO_CARD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [markedTop, reduceMotion]);

  const status = !plan
    ? null
    : !isPro
    ? t('pro.statusFree')
    : plan.source === 'staff'
    ? t('pro.statusStaff')
    : plan.expires_at
    ? t('pro.statusProUntil', {
        date: formatExpiryDate(plan.expires_at, i18n.language),
      })
    : t('pro.statusPro');

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        ref={scrollRef}
        onScroll={event => setScrollY(event.nativeEvent.contentOffset.y)}
        scrollEventThrottle={32}
        contentContainerStyle={[
          styles.content,
          {
            paddingBottom:
              insets.bottom +
              (isPro
                ? theme.spacing[32]
                : BUY_BAR_HEIGHT_PX + theme.spacing[16]),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Inside the scroll, so the glow leaves with the header. */}
        <ProGlow />
        <ProHero
          status={status}
          eyebrow={t('pro.title')}
          headline={t('pro.headline')}
          subtitle={t(isPro ? 'pro.subtitlePro' : 'pro.subtitle')}
          closeLabel={t('pro.close')}
          onClose={() => navigation.goBack()}
        />

        {planQuery.isLoading ? (
          <ActivityIndicator
            style={styles.loading}
            color={theme.colors.text.inverse}
          />
        ) : null}

        {meters.length > 0 && plan ? (
          <Reveal {...reveal}>
            {progress => (
              <>
                <View style={styles.stats} testID="pro-usage">
                  {meters.map((meter, index) => (
                    <View
                      key={meter.kind}
                      style={[styles.stat, index > 0 && styles.statDivided]}
                      testID={`pro-meter-${meter.kind}`}
                    >
                      <Text style={styles.statValue}>
                        {meter.used}
                        <Text style={styles.statMax}>
                          {t('pro.statOf', { max: meter.max })}
                        </Text>
                      </Text>
                      <Text style={styles.statLabel}>{t(meter.labelKey)}</Text>
                      <View style={styles.track}>
                        <Animated.View
                          style={[
                            styles.fill,
                            {
                              width: `${Math.round(meter.fraction * 100)}%`,
                              transform: [{ scaleX: progress }],
                            },
                            meter.fraction >= 1 && styles.fillFull,
                          ]}
                        />
                      </View>
                    </View>
                  ))}
                </View>
                <Text style={styles.statsNote}>
                  {t('pro.usageResets', {
                    date: formatResetDate(
                      plan.usage.coach_messages.reset_at,
                      i18n.language,
                    ),
                  })}
                </Text>
              </>
            )}
          </Reveal>
        ) : null}

        <Reveal {...reveal} onMeasure={measure('training_plans')}>
          {progress => (
            <SeasonCard
              highlighted={highlighted === 'training_plans'}
              free={
                isPro
                  ? null
                  : { plans: FREE_LIMITS.plans, days: FREE_LIMITS.horizonDays }
              }
              progress={progress}
            />
          )}
        </Reveal>
        <Reveal
          {...reveal}
          onMeasure={measure('coach_messages', 'active_goals')}
        >
          {progress => (
            <View style={styles.pair}>
              <UnlimitedCard
                testID="pro-row-coach_messages"
                eyebrow={t('pro.coachEyebrow')}
                detail={t('pro.coachDetail')}
                freeMax={isPro ? null : FREE_LIMITS.coachMessages}
                highlighted={highlighted === 'coach_messages'}
                progress={progress}
              />
              <UnlimitedCard
                testID="pro-row-active_goals"
                eyebrow={t('pro.goalsEyebrow')}
                detail={t('pro.goalsDetail')}
                freeMax={isPro ? null : FREE_LIMITS.activeGoals}
                highlighted={highlighted === 'active_goals'}
                progress={progress}
              />
            </View>
          )}
        </Reveal>
        <Reveal {...reveal} onMeasure={measure('race_plan')}>
          {progress => (
            <RaceCard
              highlighted={highlighted === 'race_plan'}
              proOnly={!isPro}
              progress={progress}
            />
          )}
        </Reveal>
        <Reveal {...reveal} onMeasure={measure('garmin_workouts')}>
          {progress => (
            <EdgeCard
              highlighted={highlighted === 'garmin_workouts'}
              proOnly={!isPro}
              progress={progress}
            />
          )}
        </Reveal>
        <Reveal {...reveal} onMeasure={measure('analysis_charts')}>
          {progress => (
            <AnalysisCard
              highlighted={highlighted === 'analysis_charts'}
              proOnly={!isPro}
              progress={progress}
            />
          )}
        </Reveal>
      </ScrollView>

      {isPro ? null : (
        <View
          style={[
            styles.buyBar,
            { paddingBottom: insets.bottom + theme.spacing[12] },
          ]}
          testID="pro-buy-bar"
        >
          <View
            style={styles.buyButton}
            accessibilityRole="button"
            accessibilityState={{ disabled: true }}
          >
            <Text style={styles.buyButtonText}>{t('pro.buySoon')}</Text>
          </View>
          <Text style={styles.buyNote}>{t('pro.buyNote')}</Text>
        </View>
      )}
    </View>
  );
};

const styles = makeStyles(theme => {
  const ink = theme.colors.text.inverse;
  return {
    root: { flex: 1, backgroundColor: theme.colors.background },
    content: {
      paddingHorizontal: theme.spacing[16],
      paddingTop: theme.spacing[20],
    },
    loading: { marginVertical: theme.spacing[16] },

    stats: {
      flexDirection: 'row',
      backgroundColor: withOpacity(ink, 0.07),
      borderWidth: 1,
      borderColor: withOpacity(ink, 0.08),
      borderRadius: 20,
      paddingVertical: theme.spacing[14],
      paddingHorizontal: theme.spacing[4],
      marginTop: 22,
    },
    stat: { flex: 1, paddingHorizontal: theme.spacing[12] },
    statDivided: {
      borderLeftWidth: 1,
      borderLeftColor: withOpacity(ink, 0.08),
    },
    statValue: {
      fontSize: 22,
      fontWeight: '800',
      color: ink,
      letterSpacing: -0.5,
      fontVariant: ['tabular-nums'],
    },
    statMax: {
      fontSize: theme.typography.fontSize.base,
      fontWeight: '600',
      color: withOpacity(ink, 0.5),
      letterSpacing: 0,
    },
    statLabel: {
      fontSize: theme.typography.fontSize.md,
      color: withOpacity(ink, 0.5),
      marginTop: 1,
      marginBottom: theme.spacing[8],
    },
    track: {
      height: 4,
      borderRadius: 2,
      backgroundColor: withOpacity(ink, 0.12),
      overflow: 'hidden',
    },
    fill: {
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.colors.goalHeaderRingEnd,
      transformOrigin: 'left',
    },
    fillFull: { backgroundColor: ink },
    statsNote: {
      fontSize: theme.typography.fontSize.sm,
      color: withOpacity(ink, 0.42),
      textAlign: 'center',
      marginTop: theme.spacing[8],
    },

    pair: {
      flexDirection: 'row',
      gap: theme.spacing[12],
      marginTop: theme.spacing[12],
    },

    buyBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: theme.spacing[20],
      paddingTop: theme.spacing[12],
      backgroundColor: theme.colors.background,
    },
    buyButton: {
      alignItems: 'center',
      borderRadius: 26,
      paddingVertical: theme.spacing[16],
      backgroundColor: withOpacity(ink, 0.12),
    },
    buyButtonText: {
      fontSize: 15,
      fontWeight: '700',
      color: withOpacity(ink, 0.6),
    },
    buyNote: {
      fontSize: theme.typography.fontSize.sm,
      color: withOpacity(ink, 0.42),
      textAlign: 'center',
      marginTop: theme.spacing[8],
    },
  };
});
