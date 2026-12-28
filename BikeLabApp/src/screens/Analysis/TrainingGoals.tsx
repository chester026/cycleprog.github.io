// The goals the rider is training for, each with the week of its plan, under
// the numbers of the Analysis tab; a tap opens the goal. "See all" beside the
// heading leads to the list, where the goals without a plan are too. Nothing
// is drawn without an open goal that has a session ahead in the calendar.
import React, {useMemo} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {goalPlanTimeline} from '@bikelab/shared/calc';
import type {MetaGoal} from '@bikelab/shared/types';
import {CardEyebrow} from '../../components/CardEyebrow';
import {useCalendar} from '../../data/hooks/useCalendar';
import {useMetaGoals} from '../../data/hooks/useMetaGoals';
import {useAppNavigation} from '../../navigation/hooks';
import {makeStyles} from '../../theme';
import {fmtDate} from '../Calendar/lib';
import {trainingGoals} from './lib';

export const TrainingGoals: React.FC = () => {
  const {t} = useTranslation();
  const navigation = useAppNavigation();
  const {data: goals} = useMetaGoals();
  const {data: sessions} = useCalendar({type: 'planned_ride'});
  const training = useMemo(() => trainingGoals(goals ?? [], sessions ?? [], fmtDate(new Date())), [goals, sessions]);
  if (training.length === 0) return null;

  // Counted as the list shows them: every goal not completed.
  const hasMore = (goals ?? []).filter(other => other.status === 'active').length > 1;
  // `pop` closes a goal left open in the coach tab: the list is under it.
  const openGoals = () =>
    navigation.navigate('GoalsTab', {
      screen: 'CoachChat',
      params: {showGoals: true, requestId: Date.now()},
      pop: true,
    });

  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <CardEyebrow>{t('analysis.activeGoals')}</CardEyebrow>
        {hasMore ? (
          <TouchableOpacity
            style={styles.seeAll}
            activeOpacity={0.7}
            accessibilityRole="button"
            onPress={openGoals}
            testID="analysis-all-goals">
            <Text style={styles.link}>{t('analysis.seeAll')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {training.map((goal, index) => (
        <React.Fragment key={goal.id}>
          {index > 0 ? <View style={styles.divider} /> : null}
          <GoalRow goal={goal} />
        </React.Fragment>
      ))}
    </View>
  );
};

const GoalRow: React.FC<{goal: MetaGoal}> = ({goal}) => {
  const {t} = useTranslation();
  const navigation = useAppNavigation();
  // The list above holds only the sessions around today; the week number
  // needs the whole plan — the query the goal screen reads too.
  const {data: events} = useCalendar({goalId: goal.id});
  const plan = events ? goalPlanTimeline(events, {today: fmtDate(new Date()), targetDate: goal.target_date}) : null;
  const week = plan
    ? plan.currentWeek === null
      ? t('goalDetails.planAheadTitle', {total: plan.weeks.length})
      : t('goalDetails.planWeekOf', {week: plan.currentWeek + 1, total: plan.weeks.length})
    : null;

  // The goal lives in the coach tab's stack; `initial: false` keeps the chat
  // under it, so Back has somewhere to go.
  const openGoal = () =>
    navigation.navigate('GoalsTab', {screen: 'GoalDetails', params: {goalId: goal.id}, initial: false});

  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.7}
      accessibilityRole="button"
      onPress={openGoal}
      testID="analysis-training-goal">
      <Text style={styles.title} numberOfLines={1}>
        {goal.title}
      </Text>
      {week ? <Text style={styles.week}>{week}</Text> : null}
      <Text style={styles.week}>›</Text>
    </TouchableOpacity>
  );
};

const styles = makeStyles(theme => ({
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: theme.spacing[16],
    paddingHorizontal: theme.spacing[16],
  },
  // Padding makes the tap area; the margin gives it back to the layout.
  seeAll: {
    padding: theme.spacing[12],
    margin: -theme.spacing[12],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[8],
    paddingHorizontal: theme.spacing[16],
    paddingTop: theme.spacing[12],
    paddingBottom: theme.spacing[16],
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: theme.spacing[16],
    backgroundColor: theme.colors.separator,
  },
  card: {
    marginHorizontal: theme.spacing[16],
    marginBottom: theme.spacing[12],
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceElevated,
    ...theme.shadows.card,
  },
  title: {
    flex: 1,
    fontSize: theme.typography.fontSize.base,
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
  },
  link: {
    fontSize: theme.typography.fontSize.base,
    fontWeight: theme.typography.fontWeight.medium,
    color: theme.colors.accent,
  },
  week: {
    fontSize: theme.typography.fontSize.md,
    color: theme.colors.text.muted,
    fontWeight: '500',
  },
}));
