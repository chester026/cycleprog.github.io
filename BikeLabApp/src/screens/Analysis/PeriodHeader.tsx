// The head of the Analysis tab: the headline every tab opens with, then
// how much the rider rode this month against the same days of last month. It
// used to be three percentages of a fixed four-week target (owner,
// 28.12.2026: nobody had set that target, plans live in the goals now).
// `children` is the row under the numbers — the goal being trained for.
import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {MonthVolume} from '@bikelab/shared/calc';
import {CardEyebrow} from '../../components/CardEyebrow';
import {ScreenHeadline} from '../../components/ScreenHeadline';
import {TrendBadge} from '../../components/TrendBadge';
import {getDateLocale} from '../../i18n/dateLocale';
import {makeStyles} from '../../theme';
import {HeaderBackdrop} from './HeaderBackdrop';
import {monthName} from './lib';

const SECONDS_PER_HOUR = 3600;
const METERS_PER_KM = 1000;

interface PeriodHeaderProps {
  /** Null while the rider has no rides at all. */
  volume: MonthVolume | null;
  children?: React.ReactNode;
}

export const PeriodHeader: React.FC<PeriodHeaderProps> = ({volume, children}) => {
  const {t} = useTranslation();
  const format = (value: number, digits = 0) => value.toLocaleString(getDateLocale(), {maximumFractionDigits: digits});

  return (
    <View style={styles.analysisHeader}>
      <HeaderBackdrop />
      <View style={styles.headline}>
        <ScreenHeadline
          before={t('analysis.headlineBefore')}
          highlight={t('analysis.headlineHighlight')}
          after={t('analysis.headlineAfter')}
          subtitle={t('analysis.subtitle')}
        />
      </View>

      <View style={styles.headerContent}>
        {volume ? (
          <View style={styles.card}>
            <View style={styles.cardHeading}>
              <CardEyebrow>{t('analysis.thisMonth')}</CardEyebrow>
              {volume.change.seconds === null ? null : (
                <Text style={styles.compared}>
                  {t('analysis.comparedTo', {month: monthName(volume.comparedTo, getDateLocale())})}
                </Text>
              )}
            </View>
            <View style={styles.heroCards}>
              <Total
                label={t('analysis.hours')}
                value={format(volume.current.seconds / SECONDS_PER_HOUR, 1)}
                change={volume.change.seconds}
              />
              <View style={styles.heroDivider} />
              <Total
                label={t('analysis.distance')}
                value={format(volume.current.meters / METERS_PER_KM)}
                unit={t('common.km')}
                change={volume.change.meters}
              />
              <View style={styles.heroDivider} />
              <Total
                label={t('analysis.climbing')}
                value={format(volume.current.elevationM)}
                unit={t('common.m')}
                change={volume.change.elevationM}
              />
            </View>
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>{t('analysis.noData')}</Text>
            <Text style={styles.emptyMessage}>{t('analysis.startRiding')}</Text>
          </View>
        )}
      </View>

      {children}
    </View>
  );
};

interface TotalProps {
  label: string;
  value: string;
  unit?: string;
  change: number | null;
}

const Total: React.FC<TotalProps> = ({label, value, unit, change}) => (
  <View style={styles.heroCard}>
    <Text style={styles.cardValue} numberOfLines={1} adjustsFontSizeToFit>
      {value}
      {unit ? <Text style={styles.cardUnit}> {unit}</Text> : null}
    </Text>
    <View style={styles.cardFooter}>
      <Text style={styles.cardLabel}>{label}</Text>
      <TrendBadge value={change} unit="%" />
    </View>
  </View>
);

const styles = makeStyles(theme => ({
  analysisHeader: {
    paddingTop: 92,
  },
  headline: {
    paddingHorizontal: theme.spacing[16],
  },
  headerContent: {
    position: 'relative',
    zIndex: 1,
    paddingHorizontal: theme.spacing[16],
    paddingTop: 24,
    paddingBottom: theme.spacing[12],
  },
  compared: {
    fontSize: theme.typography.fontSize.sm,
    color: theme.colors.text.muted,
  },
  cardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing[8],
    marginBottom: theme.spacing[14],
  },
  card: {
    padding: theme.spacing[16],
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceElevated,
    ...theme.shadows.card,
  },
  heroCards: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  // As wide as its own label and trend need, the rest shared evenly: three
  // equal columns are too narrow for the longest label with its trend.
  heroCard: {
    flexGrow: 1,
    flexShrink: 1,
  },
  heroDivider: {
    width: StyleSheet.hairlineWidth,
    height: 40,
    backgroundColor: theme.colors.separator,
    marginTop: theme.spacing[6],
    marginHorizontal: theme.spacing[12],
  },
  cardValue: {
    fontSize: 28,
    fontWeight: '800',
    color: theme.colors.text.primary,
    marginBottom: theme.spacing[4],
  },
  cardLabel: {
    fontSize: theme.typography.fontSize.md,
    color: theme.colors.text.muted,
  },
  cardUnit: {
    fontSize: theme.typography.fontSize.base,
    fontWeight: '500',
    color: theme.colors.text.muted,
  },
  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: theme.spacing[4],
  },
  emptyState: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: theme.typography.fontSize.xxl,
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
    marginBottom: theme.spacing[8],
  },
  emptyMessage: {
    fontSize: theme.typography.fontSize.lg,
    color: theme.colors.text.muted,
  },
}));
