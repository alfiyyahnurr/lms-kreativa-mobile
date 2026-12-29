import React, { useEffect, useRef, useState } from 'react';
import { View, Image, StyleSheet, Animated, Easing } from 'react-native';
import { StatusBar } from 'expo-status-bar';

const LOGO_NEGATIF = require('../../../assets/LOGO_KREATIVA_NEGATIF.png');

interface AnimatedSplashProps {
  isReady: boolean;
  onFinish?: () => void;
}

export const AnimatedSplash: React.FC<AnimatedSplashProps> = ({ isReady, onFinish }) => {
  const [hidden, setHidden] = useState(false);
  const [minDelayDone, setMinDelayDone] = useState(false);

  const containerOpacity = useRef(new Animated.Value(1)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.86)).current;
  const dot1 = useRef(new Animated.Value(0.35)).current;
  const dot2 = useRef(new Animated.Value(0.35)).current;
  const dot3 = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    // 1. Entrance animation: smooth fade-in & scale-up
    Animated.parallel([
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 500,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(logoScale, {
        toValue: 1,
        duration: 550,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    // 2. Looping loading dots
    const dotLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(dot1, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.timing(dot1, { toValue: 0.35, duration: 220, useNativeDriver: true }),
        Animated.timing(dot2, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.timing(dot2, { toValue: 0.35, duration: 220, useNativeDriver: true }),
        Animated.timing(dot3, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.timing(dot3, { toValue: 0.35, duration: 220, useNativeDriver: true }),
      ])
    );
    dotLoop.start();

    const timer = setTimeout(() => setMinDelayDone(true), 850);
    return () => {
      clearTimeout(timer);
      dotLoop.stop();
    };
  }, [dot1, dot2, dot3, logoOpacity, logoScale]);

  useEffect(() => {
    if (isReady && minDelayDone && !hidden) {
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(() => {
        setHidden(true);
        onFinish?.();
      });
    }
  }, [isReady, minDelayDone, hidden, containerOpacity, onFinish]);

  if (hidden) return null;

  return (
    <Animated.View
      pointerEvents="auto"
      style={[styles.overlay, { opacity: containerOpacity }]}
    >
      <StatusBar style="light" />
      {/* Decorative translucent circles matching LoginScreen */}
      <View style={styles.circleTopLeft} />
      <View style={styles.circleTopRight} />
      <View style={styles.circleBottomRight} />

      <Animated.View
        style={[
          styles.logoWrap,
          {
            opacity: logoOpacity,
            transform: [{ scale: logoScale }],
          },
        ]}
      >
        <Image source={LOGO_NEGATIF} style={styles.logoImage} resizeMode="contain" />
      </Animated.View>

      <View style={styles.dotsRow}>
        <Animated.View style={[styles.dot, { opacity: dot1 }]} />
        <Animated.View style={[styles.dot, { opacity: dot2 }]} />
        <Animated.View style={[styles.dot, { opacity: dot3 }]} />
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#5001B2',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    elevation: 9999,
    overflow: 'hidden',
  },
  circleTopLeft: {
    position: 'absolute',
    top: 80,
    left: -30,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  circleTopRight: {
    position: 'absolute',
    top: 150,
    right: 36,
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  circleBottomRight: {
    position: 'absolute',
    bottom: 90,
    right: -36,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  logoWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImage: {
    width: 200,
    height: 200,
  },
  dotsRow: {
    position: 'absolute',
    bottom: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
});

export default AnimatedSplash;
