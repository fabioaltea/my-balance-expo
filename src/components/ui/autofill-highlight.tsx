import React, { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useThemeColor } from '@/src/hooks/use-theme-color';

interface AutofillHighlightProps {
  value?: string;
  children: React.ReactNode;
}

export default function AutofillHighlight({ value, children }: AutofillHighlightProps) {
  const [opacity] = useState(() => new Animated.Value(0));
  const reducedMotion = useReducedMotion();
  const color = useThemeColor({ light: '#CDE5D5', dark: '#42765A' }, 'cardBackground');

  useEffect(() => {
    opacity.setValue(value ? 0.65 : 0);
    if (!value) return;

    if (reducedMotion) {
      const timeout = setTimeout(() => opacity.setValue(0), 800);
      return () => clearTimeout(timeout);
    }

    const animation = Animated.timing(opacity, {
      toValue: 0,
      delay: 220,
      duration: 650,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [opacity, reducedMotion, value]);

  return (
    <View>
      <Animated.View
        pointerEvents="none"
        style={[styles.highlight, { backgroundColor: color, opacity }]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  highlight: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    // Use the form's side gutters to pad the highlight without shifting the field.
    left: -8,
    right: -8,
    borderRadius: 10,
  },
});
