// The Analysis charts Pro opens (`features.analysis_charts`) in miniature:
// one small chart each, drawn from left to right one after another.
import React from 'react';
import { Animated, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Path } from 'react-native-svg';
import { makeStyles, useTheme, withOpacity } from '../../theme';
import { Card, inTurn, type Progress } from './Card';
import { ANALYSIS_CHARTS, MINI_CHART_HEIGHT, MINI_CHART_WIDTH } from './showcase';

export const AnalysisCard: React.FC<{
  highlighted: boolean;
  proOnly: boolean;
  progress: Progress;
}> = ({ highlighted, proOnly, progress }) => {
  const { t } = useTranslation();
  const { chart } = useTheme().colors;
  return (
    <Card
      testID="pro-row-analysis_charts"
      eyebrow={t('pro.analysisEyebrow')}
      title={t('pro.analysisTitle')}
      detail={t('pro.analysisDetail')}
      proOnly={proOnly}
      highlighted={highlighted}
    >
      <View style={styles.charts}>
        {ANALYSIS_CHARTS.map((item, index) => (
          <View key={item.labelKey} style={styles.chart}>
            <View style={styles.plot}>
              <Svg
                width="100%"
                height={MINI_CHART_HEIGHT}
                viewBox={`0 0 ${MINI_CHART_WIDTH} ${MINI_CHART_HEIGHT}`}
                preserveAspectRatio="none"
              >
                <Path
                  d={`${item.line} V${MINI_CHART_HEIGHT} H0 Z`}
                  fill={withOpacity(chart[item.color], 0.2)}
                />
                <Path
                  d={item.line}
                  fill="none"
                  stroke={chart[item.color]}
                  strokeWidth={2}
                />
                {item.speed ? (
                  <Path
                    d={item.speed}
                    fill="none"
                    stroke={chart.series5}
                    strokeWidth={2}
                  />
                ) : null}
              </Svg>
              {/* Shrinks to the right edge: the lines appear from the left. */}
              <Animated.View
                style={[
                  styles.cover,
                  {
                    transform: [
                      {
                        scaleX: Animated.subtract(
                          1,
                          inTurn(progress, index, ANALYSIS_CHARTS.length, 0.5),
                        ),
                      },
                    ],
                  },
                ]}
              />
            </View>
            <Text style={styles.label}>{t(item.labelKey)}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
};

const styles = makeStyles(theme => {
  const ink = theme.colors.text.inverse;
  return {
    charts: {
      flexDirection: 'row',
      gap: theme.spacing[8],
      marginTop: theme.spacing[16],
    },
    chart: { flex: 1 },
    plot: {
      borderRadius: theme.radii.sm,
      backgroundColor: theme.colors.surfaceDark,
      overflow: 'hidden',
    },
    cover: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: theme.colors.surfaceDark,
      transformOrigin: 'right',
    },
    label: {
      fontSize: 11.5,
      lineHeight: 15,
      fontWeight: '600',
      color: withOpacity(ink, 0.7),
      marginTop: theme.spacing[6],
    },
  };
});
