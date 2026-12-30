// One section of the Pro screen that plays once, when it scrolls into view:
// it fades and rises into place, and hands its `progress` (0 → 1) to what is
// inside, which moves its own parts by it (ProCards.tsx). Opacity and
// transforms only, so the whole play runs on the native driver.
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { isRevealed } from './motion';

const PLAY_MS = 1100;
const RISE_PX = 18;

/** The system's "Reduce Motion" setting: with it on, sections appear finished. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    Promise.resolve(AccessibilityInfo.isReduceMotionEnabled?.())
      .then(value => {
        if (alive) setReduce(value === true);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      setReduce,
    );
    return () => {
      alive = false;
      subscription?.remove?.();
    };
  }, []);
  return reduce;
}

export const Reveal: React.FC<{
  /** Scroll offset + viewport height: how far down the content is on screen. */
  visibleBottom: number;
  reduceMotion: boolean;
  /** The section's top within the scroll content, once laid out — for scrolling to it. */
  onMeasure?: (y: number) => void;
  children: (progress: Animated.Value) => React.ReactNode;
}> = ({ visibleBottom, reduceMotion, onMeasure, children }) => {
  const progress = useRef(new Animated.Value(0)).current;
  const played = useRef(false);
  const [top, setTop] = useState<number | null>(null);

  useEffect(() => {
    if (played.current || top == null || !isRevealed(top, visibleBottom))
      return;
    played.current = true;
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    Animated.timing(progress, {
      toValue: 1,
      duration: PLAY_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [top, visibleBottom, reduceMotion, progress]);

  return (
    <Animated.View
      onLayout={event => {
        const { y } = event.nativeEvent.layout;
        setTop(y);
        onMeasure?.(y);
      }}
      style={{
        opacity: progress.interpolate({
          inputRange: [0, 0.25],
          outputRange: [0, 1],
          extrapolate: 'clamp',
        }),
        transform: [
          {
            translateY: progress.interpolate({
              inputRange: [0, 0.4],
              outputRange: [RISE_PX, 0],
              extrapolate: 'clamp',
            }),
          },
        ],
      }}
    >
      {children(progress)}
    </Animated.View>
  );
};
