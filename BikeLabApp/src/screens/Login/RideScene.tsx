// The moving scene behind LoginScreen: three riders on an endless cypress road
// at dusk. A looping clip rendered in Blender (BikeLabApp/tools/login-scene),
// drawn by Skia so the app needs no video library. The poster is the clip's
// first frame: it is on screen until the clip starts, and stays there with
// Reduce Motion on.
import React, {useEffect} from 'react';
import {AppState, Image, StyleSheet, View, useWindowDimensions} from 'react-native';
import {Canvas, Image as SkiaImage, useVideo} from '@shopify/react-native-skia';
import Animated, {FadeIn, useReducedMotion, useSharedValue} from 'react-native-reanimated';
import LinearGradient from 'react-native-linear-gradient';
import {makeStyles, useTheme} from '../../theme';
import {sceneFrame} from './sceneFrame';

const POSTER = require('../../assets/img/login/ride-scene.webp');
const CLIP_URI = Image.resolveAssetSource(require('../../assets/img/login/ride-scene.mp4')).uri;
const FADE_IN_MS = 900;

export interface RideSceneProps {
  /** Holds the clip while something covers the screen. */
  paused?: boolean;
}

interface RideClipProps {
  paused: boolean;
  width: number;
  height: number;
}

const RideClip: React.FC<RideClipProps> = ({paused, width, height}) => {
  const held = useSharedValue(paused);
  const {currentFrame} = useVideo(CLIP_URI, {paused: held, looping: true, volume: 0});

  // iOS stops the player when the app leaves the screen and does not start it
  // again by itself, so the app state drives the same switch as `paused`.
  useEffect(() => {
    held.value = paused;
    const subscription = AppState.addEventListener('change', state => {
      held.value = paused || state !== 'active';
    });
    return () => subscription.remove();
  }, [held, paused]);

  return (
    <Canvas testID="ride-scene-clip" style={StyleSheet.absoluteFill}>
      <SkiaImage image={currentFrame} x={0} y={0} width={width} height={height} fit="cover" />
    </Canvas>
  );
};

export const RideScene: React.FC<RideSceneProps> = ({paused = false}) => {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const {width, height} = useWindowDimensions();
  const frame = sceneFrame(width, height);

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Animated.View entering={FadeIn.duration(FADE_IN_MS)} style={[styles.scene, frame]}>
        <Image testID="ride-scene-poster" source={POSTER} style={styles.poster} />
        {reducedMotion ? null : <RideClip paused={paused} width={width} height={frame.height} />}
      </Animated.View>
      <LinearGradient colors={[...theme.colors.rideScene.skyFade]} style={styles.skyFade} />
      <LinearGradient colors={[...theme.colors.rideScene.roadFade]} style={styles.roadFade} />
    </View>
  );
};

const styles = makeStyles(() => ({
  scene: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  poster: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  skyFade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '46%',
  },
  roadFade: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '48%',
  },
}));
