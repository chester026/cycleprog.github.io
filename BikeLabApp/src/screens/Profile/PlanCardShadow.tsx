// The plan card's shadow: the orb's blue running into its violet, blurred.
// Drawn, because a native shadow has one colour. A still picture — no clock.
import React from 'react';
import {Canvas, BlurMask, LinearGradient, RoundedRect, vec} from '@shopify/react-native-skia';
import {makeStyles, useTheme, withOpacity} from '../../theme';

const BLUR = 14;
const DROP = 10;
// The shadow is narrower than the card, so it shows below it and not as a halo.
const INSET = 12;
// Room around the card for the blur to fade out in.
const BLEED = 44;

export const PlanCardShadow: React.FC<{width: number; height: number}> = ({width, height}) => {
  const theme = useTheme();
  const {orb} = theme.colors.coach;
  const left = BLEED + INSET;
  const shadowWidth = width - INSET * 2;
  return (
    <Canvas
      style={[styles.canvas, {width: width + BLEED * 2, height: height + BLEED * 2}]}
      pointerEvents="none">
      <RoundedRect x={left} y={BLEED + DROP} width={shadowWidth} height={height} r={theme.radii.lg}>
        <LinearGradient
          start={vec(left, 0)}
          end={vec(left + shadowWidth, 0)}
          colors={[withOpacity(theme.colors.shadow, 0.25), withOpacity(orb.blue, 0.5), withOpacity(orb.violet, 0.55)]}
          positions={[0, 0.65, 1]}
        />
        <BlurMask blur={BLUR} style="normal" />
      </RoundedRect>
    </Canvas>
  );
};

const styles = makeStyles(() => ({
  canvas: {position: 'absolute', left: -BLEED, top: -BLEED},
}));
