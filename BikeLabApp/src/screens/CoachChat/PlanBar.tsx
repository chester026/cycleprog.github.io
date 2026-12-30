// The account's plan at the bottom of a coach chat
// (docs/plans/pro-accounts.md). On Free: a quiet line above the input with
// the messages left this month, and — once they are used up — a card in the
// input's place that says when they come back and leads to Pro. On Pro, and
// until the plan has loaded, nothing.
import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {AccountPlan} from '@bikelab/shared/types';
import {makeStyles, withOpacity} from '../../theme';
import {coachMessagesLeft, formatResetDate} from '../Pro/lib';

const LINE_HIT_SLOP = {top: 8, bottom: 8, left: 12, right: 12};

/** True when the month's coach messages are used up — the input gives way to PlanLimitCard. */
export function coachMessagesUsedUp(plan: AccountPlan | undefined): boolean {
  return coachMessagesLeft(plan) === 0;
}

export const PlanMeterLine: React.FC<{plan: AccountPlan | undefined; onPress: () => void}> = ({plan, onPress}) => {
  const {t} = useTranslation();
  const left = coachMessagesLeft(plan);
  const max = plan?.usage.coach_messages.max;
  if (left == null || max == null || left === 0) return null;
  return (
    <TouchableOpacity
      style={styles.line}
      onPress={onPress}
      hitSlop={LINE_HIT_SLOP}
      accessibilityRole="button"
      testID="coach-plan-meter">
      <Text style={styles.lineText}>{t('coach.planMessagesLeft', {left, max})}</Text>
      <Text style={styles.lineLink}>{t('coach.planProLink')}</Text>
    </TouchableOpacity>
  );
};

export const PlanLimitCard: React.FC<{plan: AccountPlan; onPress: () => void}> = ({plan, onPress}) => {
  const {t, i18n} = useTranslation();
  const {max, reset_at: resetAt} = plan.usage.coach_messages;
  return (
    <View style={styles.card} testID="coach-plan-limit">
      <Text style={styles.cardTitle}>{t('coach.planLimitTitle')}</Text>
      <Text style={styles.cardBody}>
        {t('coach.planLimitBody', {max, date: formatResetDate(resetAt, i18n.language)})}
      </Text>
      <TouchableOpacity style={styles.cardButton} onPress={onPress} accessibilityRole="button" testID="coach-plan-limit-cta">
        <Text style={styles.cardButtonText}>{t('coach.planLimitCta')}</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = makeStyles(theme => ({
  line: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: theme.spacing[6],
    paddingBottom: theme.spacing[6],
  },
  lineText: {fontSize: theme.typography.fontSize.sm, color: theme.colors.text.iosMuted},
  lineLink: {fontSize: theme.typography.fontSize.sm, fontWeight: '700', color: theme.colors.accent},
  card: {
    marginHorizontal: theme.spacing[12],
    marginBottom: theme.spacing[8],
    padding: theme.spacing[16],
    borderRadius: 20,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardTitle: {fontSize: theme.typography.fontSize.xl, fontWeight: '700', color: theme.colors.text.primary},
  cardBody: {
    fontSize: theme.typography.fontSize.base,
    lineHeight: 18,
    color: withOpacity(theme.colors.black, 0.55),
    marginTop: theme.spacing[4],
    marginBottom: theme.spacing[14],
  },
  cardButton: {
    alignSelf: 'stretch',
    alignItems: 'center',
    backgroundColor: theme.colors.black,
    borderRadius: 24,
    paddingVertical: theme.spacing[14],
  },
  cardButtonText: {
    color: theme.colors.text.inverse,
    fontSize: theme.typography.fontSize.lg,
    fontWeight: theme.typography.fontWeight.bold,
  },
}));
