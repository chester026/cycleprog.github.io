import React from 'react';
import {Alert, Pressable, Text, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {AccountPlan} from '@bikelab/shared/types';
import {usePreviewPlan} from '../../data/hooks/usePreviewPlan';
import {makeStyles} from '../../theme';

const TIERS = ['free', 'pro'] as const;
const LABEL_KEYS = {free: 'profile.planPreviewFree', pro: 'profile.planPreviewPro'} as const;

/** Free / Pro switch on an admin's own profile, to see either plan on a release build. */
export const PlanPreviewSwitch: React.FC<{plan: AccountPlan | undefined}> = ({plan}) => {
  const {t} = useTranslation();
  const preview = usePreviewPlan();
  if (!plan) return null;
  // The pressed side lights up at once; a failure puts it back.
  const shown = preview.isPending ? preview.variables : plan.tier;

  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.title}>{t('profile.planPreview')}</Text>
        <Text style={styles.subtitle}>{t('profile.planPreviewSub')}</Text>
      </View>
      <View style={styles.track}>
        {TIERS.map(tier => (
          <Pressable
            key={tier}
            testID={`plan-preview-${tier}`}
            style={[styles.option, shown === tier && styles.optionOn]}
            accessibilityRole="button"
            accessibilityState={{selected: shown === tier}}
            disabled={preview.isPending || plan.tier === tier}
            onPress={() =>
              preview.mutate(tier, {
                onError: () => Alert.alert(t('common.error'), t('profile.planPreviewFailed')),
              })
            }>
            <Text style={[styles.optionText, shown === tier && styles.optionTextOn]}>{t(LABEL_KEYS[tier])}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
};

const styles = makeStyles(theme => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text.primary,
  },
  subtitle: {
    fontSize: 13,
    color: theme.colors.text.secondary,
  },
  track: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 100,
    backgroundColor: theme.colors.speedWidget.cardBg,
  },
  option: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 100,
  },
  optionOn: {
    backgroundColor: theme.colors.text.primary,
  },
  optionText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.text.secondary,
  },
  optionTextOn: {
    color: theme.colors.text.inverse,
  },
}));
