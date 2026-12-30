import React, { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Linking,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { api, coach } from '../data/api';
import { useAccountPlan } from '../data/hooks/useAccountPlan';
import { coachMessagesLeft } from './Pro/lib';
import { useProfile } from '../data/hooks/useProfile';
import { useActivityStreams } from '../data/hooks/useActivityStreams';
import { useActivityMetaGoalsProgress } from '../data/hooks/useActivityMetaGoalsProgress';
import { usePowerProfile } from '../data/hooks/usePowerProfile';
import { useRidePowerInsights } from '../data/hooks/useRidePowerInsights';
import { PowerInsights, PowerInsightsLoading } from './RideAnalytics/PowerInsights';
import { powerZoneDistribution } from '@bikelab/shared/calc';
import { SparkleIcon } from '../assets/img/icons/SparkleIcon';
import { logger } from '../lib/logger';
import { useAppNavigation, useAppRoute } from '../navigation/hooks';
import { makeStyles, useTheme } from '../theme';
import { ProBanner } from './RideAnalytics/ProBanner';
import { RideHeader } from './RideAnalytics/RideHeader';
import { RideStats } from './RideAnalytics/RideStats';
import { StreamsCharts } from './RideAnalytics/StreamsCharts';
import { PowerProfileBars } from './RideAnalytics/PowerProfileBars';
import { AiSummary } from './RideAnalytics/AiSummary';
import { formatRideDate, computeRideAnalysis, rideCoachPrompt } from '@bikelab/shared/calc';

// T-5.4 (screen decomposition): nav bar -> RideAnalytics/RideHeader.tsx,
// ride-quality/HR-zones/goals -> RideAnalytics/RideStats.tsx, mini charts
// -> RideAnalytics/StreamsCharts.tsx. Pure math (zones, Ride Quality, the
// coach prompt) is `@bikelab/shared/calc`'s rideAnalysis — the web's ride
// modal runs the same code.
// T-5.1 (data layer): streams/meta-goals-progress/profile now come from
// useActivityStreams()/useActivityMetaGoalsProgress()/useProfile() instead
// of useAppData() + utils/streamsCache.ts's getActivityStreams() called
// directly + utils/cache.ts's Cache.get/set (7-day client cache — now that
// query's `staleTime`, see useActivityMetaGoalsProgress.ts). No
// AsyncStorage involved either way (A-04) — this is a data-layer
// migration, not a caching-behaviour change.
export const RideAnalyticsScreen = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const navigation = useAppNavigation();
  const route = useAppRoute<'RideAnalytics'>();
  const { activity } = route.params;
  const insets = useSafeAreaInsets();

  const profileQuery = useProfile();
  // The account's plan (docs/plans/pro-accounts.md): discussing a ride is a
  // message to the coach, and on Free those are counted. With none left
  // the button leads to the Pro screen instead of a chat that could not
  // answer.
  const { data: plan } = useAccountPlan();
  const messagesLeft = coachMessagesLeft(plan);
  const streamsQuery = useActivityStreams(activity.id);
  const metaGoalsQuery = useActivityMetaGoalsProgress(activity.id);
  // Power profile bars need the rider's FTP/zones; the query is cheap and
  // cached for an hour, and skipped entirely when the ride has no power.
  const hasPowerStream = !!streamsQuery.data?.watts?.data?.length;
  const powerProfileQuery = usePowerProfile();
  // The Power block (breakdown + 12-week ranks) — asked for only once the
  // streams have shown the ride has a watts stream; served from the server's
  // per-ride cache after the first open.
  const powerInsightsQuery = useRidePowerInsights(activity.id, hasPowerStream);
  const powerShares = useMemo(() => {
    const zones = powerProfileQuery.data?.zones;
    const watts = streamsQuery.data?.watts?.data;
    if (!hasPowerStream || !watts || !zones || zones.length === 0) return null;
    const shares = powerZoneDistribution(watts, zones);
    return shares.some(z => z.samples > 0) ? shares : null;
  }, [hasPowerStream, streamsQuery.data, powerProfileQuery.data]);

  const [refreshing, setRefreshing] = useState(false);
  const [checkingExistingChat, setCheckingExistingChat] = useState(false);

  const userProfile = profileQuery.data ?? null;
  const streams = streamsQuery.data ?? null;
  const metaGoals = metaGoalsQuery.data ?? [];

  const rideDate = useMemo(
    () => formatRideDate(activity.start_date),
    [activity.start_date],
  );

  const rideQualityCopy = useMemo(
    () => ({
      poor: {
        label: t('rideAnalytics.qualityPoor'),
        advice: t('rideAnalytics.qualityPoorAdvice'),
      },
      belowAvg: {
        label: t('rideAnalytics.qualityBelowAvg'),
        advice: t('rideAnalytics.qualityBelowAdvice'),
      },
      average: {
        label: t('rideAnalytics.qualityAverage'),
        advice: t('rideAnalytics.qualityAvgAdvice'),
      },
      good: {
        label: t('rideAnalytics.qualityGood'),
        advice: t('rideAnalytics.qualityGoodAdvice'),
      },
      wellDone: {
        label: t('rideAnalytics.qualityWellDone'),
        advice: t('rideAnalytics.qualityWellAdvice'),
      },
      excellent: {
        label: t('rideAnalytics.qualityExcellent'),
        advice: t('rideAnalytics.qualityExcAdvice'),
      },
      awesome: {
        label: t('rideAnalytics.qualityAwesome'),
        advice: t('rideAnalytics.qualityAwesomeAdvice'),
      },
    }),
    [t],
  );

  const { hrZoneDistribution, rideQuality } = useMemo(
    () => computeRideAnalysis(streams, userProfile, activity, rideQualityCopy),
    [streams, userProfile, activity, rideQualityCopy],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([streamsQuery.refetch(), metaGoalsQuery.refetch()]);
    } catch (err) {
      logger.error('Error refreshing:', err);
    } finally {
      setRefreshing(false);
    }
  }, [streamsQuery, metaGoalsQuery]);

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={theme.colors.text.inverse}
            colors={[theme.colors.accent]}
          />
        }
      >
        {/* The nav bar scrolls away with the content — no fixed layer. */}
        <RideHeader
          onBack={() => navigation.goBack()}
          onRefresh={handleRefresh}
          refreshing={refreshing}
          onOpenStrava={() => Linking.openURL(`https://www.strava.com/activities/${activity.id}`)}
        />
        <RideStats
          activity={activity}
          rideDate={rideDate}
          rideQuality={rideQuality}
          hrZoneDistribution={hrZoneDistribution}
          metaGoals={metaGoals}
          onOpenGoal={goalId =>
            navigation.navigate('Main', {
              screen: 'GoalsTab',
              // `initial: false` pushes GoalDetails ON TOP of the tab's
              // CoachChat instead of becoming the tab's only screen —
              // without it "Back to Goals" pops the whole tab and lands on
              // the garage.
              params: {screen: 'GoalDetails', params: {goalId}, initial: false},
            })
          }
          chartsSlot={
            <>
              <StreamsCharts
                streams={streams}
                loading={streamsQuery.isLoading}
                activity={activity}
              />
              <ProBanner plan={plan} onPress={() => navigation.navigate('Pro')} />
            </>
          }
          powerSlot={
            <>
              {powerInsightsQuery.data ? (
                <PowerInsights data={powerInsightsQuery.data} />
              ) : (hasPowerStream && (powerInsightsQuery.isPending || powerInsightsQuery.isError)) ||
                // A power-meter ride whose streams are still on their way:
                // the section is coming, so hold its place from the start.
                (!!activity.device_watts && streamsQuery.isLoading) ? (
                <PowerInsightsLoading failed={hasPowerStream ? powerInsightsQuery.isError : false} />
              ) : null}
              {powerShares && powerProfileQuery.data?.ftp ? (
                <PowerProfileBars shares={powerShares} ftpWatts={powerProfileQuery.data.ftp.watts} />
              ) : null}
            </>
          }
          summarySlot={<AiSummary activityId={activity.id} activityName={activity.name} />}
        />
      </ScrollView>

      {/* Discuss with Coach — floats over the scrolled content instead of
          sitting in its own opaque bar, but a top-transparent/bottom-dark
          gradient scrim behind it keeps whatever's scrolled underneath
          legible instead of the button looking like it's just stuck on top
          of random content. `pointerEvents="none"` so the scrim itself never
          intercepts touches meant for the content — only the button (a
          separate view on top of it) is actually tappable. Style/shadow on
          the button matches Garage's "Analyze ride" button exactly (see
          analyzeButton in GarageScreen.tsx) for consistency. Strava activity
          id goes as a separate `activityId` param, not baked into the
          visible prompt text — CoachChatScreen threads it through as hidden
          model context so it never shows up as a leaked-looking id in the
          chat bubble the user sees. */}
      <LinearGradient
        colors={['rgba(17, 18, 22, 0)', 'rgba(17, 18, 22, 0.9)', theme.colors.rideAnalyticsBg]}
        locations={[0, 0.55, 1]}
        style={styles.discussGradient}
        pointerEvents="none"
      />
      <View style={[styles.discussButtonWrap, { bottom: insets.bottom + 16 }]}>
        <TouchableOpacity
          style={styles.discussButton}
          disabled={checkingExistingChat}
          onPress={async () => {
            // Tapping this repeatedly for the SAME ride used to spawn a
            // fresh "Analyse my ride ..." conversation every single time,
            // burying the coach's conversation list in duplicates. Check
            // first whether this activity was already tagged onto an
            // existing conversation (server sets that the first time
            // get_activity_analysis resolves it — see /api/coach/chat) and
            // reopen that thread instead of starting a new one.
            setCheckingExistingChat(true);
            try {
              const existing = await api.call(coach.conversationByActivity, {
                params: {activityId: Number(activity.id)},
              });
              if (existing?.id) {
                navigation.navigate('Main', {
                  screen: 'GoalsTab',
                  params: {
                    screen: 'CoachChat',
                    // requestId (A-22) — see CoachChatScreen; a fresh id per
                    // tap so it re-opens the conversation even if CoachChat
                    // is already the mounted screen.
                    params: {
                      openConversationId: existing.id,
                      requestId: Date.now(),
                    },
                  },
                });
                return;
              }
            } catch {
              // Fall through to starting a fresh analysis conversation —
              // worst case is a duplicate thread, not a broken button.
            } finally {
              setCheckingExistingChat(false);
            }
            // A chat already held about this ride was reopened above — that
            // costs nothing. A new one is a message.
            if (messagesLeft === 0) {
              navigation.navigate('Pro', { highlight: 'coach_messages' });
              return;
            }
            navigation.navigate('Main', {
              screen: 'GoalsTab',
              params: {
                screen: 'CoachChat',
                params: {
                  initialPrompt: rideCoachPrompt(activity, rideDate),
                  activityId: activity.id,
                  requestId: Date.now(),
                },
              },
            });
          }}
        >
          <View style={styles.sparkleIconContainer}>
            <SparkleIcon size={26} color={theme.colors.text.inverse} />
          </View>
          <Text style={styles.discussButtonText}>
            {t('rideAnalytics.discussWithCoach')}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = makeStyles(theme => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.rideAnalyticsBg,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 0,
    // Clears the floating "Discuss with Coach" button (~90px incl. its
    // shadow + safe-area offset) so the last section never sits behind it.
    paddingBottom: 110,
  },
  discussGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 150,
  },
  discussButtonWrap: {
    position: 'absolute',
    left: theme.spacing[16],
    right: theme.spacing[16],
  },
  // Matches GarageScreen's analyzeButton exactly (same button, conceptually,
  // just relocated) — flat corners, brand-blue fill, blue-tinted shadow.
  discussButton: {
    flexDirection: 'row',
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing[8],
    padding: theme.spacing[20],
    borderRadius: theme.radii.pill,
    shadowColor: theme.colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 6,
  },
  sparkleIconContainer: {
    marginTop: -4,
  },
  discussButtonText: {
    color: theme.colors.text.inverse,
    fontSize: theme.typography.fontSize.lg,
    fontWeight: theme.typography.fontWeight.medium,
    letterSpacing: 0.5,
  },
}));
