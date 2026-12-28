// Under a coach reply during which the account's plan refused something
// (docs/plans/pro-accounts.md): the coach has said what it did instead, and
// this row is the way to Pro — one per limit the reply ran into. The tool
// results carry the limit (shared planLimitsOfReply), so the row is there
// again when the chat is reopened.
import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {planLimitsOfReply} from '@bikelab/shared/coach';
import type {PlanLimitKind} from '@bikelab/shared/constants';
import type {ToolCall} from '@bikelab/shared/types';
import {makeStyles} from '../../theme';

const HINT_KEYS: Record<PlanLimitKind, string> = {
  coach_messages: 'coach.proHintMessages',
  active_goals: 'coach.proHintGoals',
  training_plans: 'coach.proHintPlans',
  plan_horizon: 'coach.proHintHorizon',
  race_plan: 'coach.proHintRace',
  garmin_workouts: 'coach.proHintGarmin',
};

export const PlanLimitHint: React.FC<{
  toolCalls?: ToolCall[];
  streaming?: boolean;
  /** Opens the Pro screen on the limit's row. */
  onPress?: (limit: PlanLimitKind) => void;
}> = ({toolCalls, streaming, onPress}) => {
  const {t} = useTranslation();
  const limits = streaming ? [] : planLimitsOfReply(toolCalls);
  if (limits.length === 0) return null;
  return (
    <View style={styles.group}>
      {limits.map(limit => (
        <TouchableOpacity
          key={limit}
          style={styles.row}
          onPress={() => onPress?.(limit)}
          disabled={!onPress}
          accessibilityRole="button"
          testID={`coach-pro-hint-${limit}`}>
          <Text style={styles.text}>{t(HINT_KEYS[limit])}</Text>
          <Text style={styles.link}>{t('coach.proHintCta')}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = makeStyles(theme => ({
  group: {marginTop: theme.spacing[12], gap: theme.spacing[8]},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[12],
    backgroundColor: theme.colors.accentSurface,
    borderWidth: 1,
    borderColor: theme.colors.accentSurfaceBorder,
    borderRadius: 14,
    paddingHorizontal: theme.spacing[14],
    paddingVertical: theme.spacing[12],
  },
  text: {flex: 1, fontSize: theme.typography.fontSize.base, lineHeight: 18, color: theme.colors.text.primary},
  link: {fontSize: theme.typography.fontSize.base, fontWeight: '700', color: theme.colors.accent},
}));
