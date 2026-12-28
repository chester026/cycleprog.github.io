// The blob behind the head of the Analysis tab: the backdrop of the Coach
// home and the rides list (same orb, same offset, same light blur).
import React from 'react';
import {StyleSheet, View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {BlurView} from '@react-native-community/blur';
import BlobOrb from '../../components/BlobOrb';
import {makeStyles, useTheme} from '../../theme';

export const HeaderBackdrop: React.FC = () => {
  const theme = useTheme();
  // The tab stays mounted behind the others; its orb must not keep drawing.
  const focused = useIsFocused();

  return (
    <View style={styles.backdrop} pointerEvents="none">
      <View style={styles.orb}>{focused ? <BlobOrb size={450} /> : null}</View>
      <BlurView
        blurType="light"
        blurAmount={25}
        style={StyleSheet.absoluteFill}
        reducedTransparencyFallbackColor={theme.colors.activities.screenBg}
      />
    </View>
  );
};

const styles = makeStyles(() => ({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    height: 320,
    overflow: 'hidden',
  },
  orb: {
    position: 'absolute',
    top: -250,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.8,
  },
}));
