// The app's launch moment (iPhone, iPad, Android). It starts as an exact copy of the native launch
// screen (charcoal, small fyll wordmark), then a lime "live" dot pops in after the "ll" with one ping,
// and the whole screen fades into the app. Under a second, cold starts only. On the web the page's splash
// has no logo, so the wordmark fades in first.
import React, { useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';

const GROUND = '#141414';
const LIME = '#D5E057';
// Same size as the native launch screen (expo-splash-screen imageWidth in app.config.js).
const WORDMARK_WIDTH = 96;
const WORDMARK_HEIGHT = WORDMARK_WIDTH * (493 / 900);
const DOT = 8;

// Plays once per app launch; later remounts (e.g. sign out and back in) skip it.
let hasPlayed = false;

// Web: the page's own splash (#fyll-splash, from +html.tsx) decides whether this page gets one.
const webSplashElement = () => (typeof document !== 'undefined' ? document.getElementById('fyll-splash') : null);

export function LaunchSplash({ ready }: { ready: boolean }) {
  // Web starts hidden (it is rendered at build time) and switches on after mounting if the page splash is there.
  const [done, setDone] = useState<boolean>(Platform.OS === 'web' || hasPlayed);
  useEffect(() => {
    if (Platform.OS === 'web' && !hasPlayed && webSplashElement()) setDone(false);
  }, []);
  // Native picks up from the launch screen, where the wordmark is already showing. On the web the page's
  // splash is plain charcoal, so the wordmark fades in as the first beat of the animation.
  const wordmarkFadesIn = Platform.OS === 'web';
  const lead = wordmarkFadesIn ? 320 : 0;
  const mark = useSharedValue(wordmarkFadesIn ? 0 : 1);
  const dot = useSharedValue(0);
  const ring = useSharedValue(0);
  const screen = useSharedValue(1);

  useEffect(() => {
    if (!ready || done) return;
    hasPlayed = true;
    if (Platform.OS === 'web') {
      // This overlay now draws the same charcoal ground, so the page's splash can go.
      webSplashElement()?.remove();
      try { window.sessionStorage?.setItem('fyll-splash-played', '1'); } catch { /* private mode */ }
    }
    if (wordmarkFadesIn) mark.value = withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) });
    dot.value = withDelay(lead + 120, withSpring(1, { damping: 11, stiffness: 260, mass: 0.6 }));
    ring.value = withDelay(lead + 160, withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }));
    screen.value = withDelay(lead + 620, withTiming(0, { duration: 260, easing: Easing.out(Easing.quad) }, (finished) => {
      if (finished) runOnJS(setDone)(true);
    }));
  }, [ready, done, wordmarkFadesIn, lead, mark, dot, ring, screen]);

  const markStyle = useAnimatedStyle(() => ({ opacity: mark.value, transform: [{ scale: 0.94 + mark.value * 0.06 }] }));
  const screenStyle = useAnimatedStyle(() => ({ opacity: screen.value }));
  const dotStyle = useAnimatedStyle(() => ({ transform: [{ scale: dot.value }] }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value === 0 ? 0 : 0.7 * (1 - ring.value),
    transform: [{ scale: 1 + ring.value * 3.5 }],
  }));

  if (done) return null;

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, Platform.OS === 'web' ? WEB_FIXED : null, styles.screen, screenStyle]}>
      <Animated.View style={[styles.mark, markStyle]}>
        <Image source={require('../../assets/splash-wordmark.png')} style={styles.wordmark} resizeMode="contain" accessibilityLabel="fyll" />
        <View style={styles.dotSpot}>
          <Animated.View style={[styles.ring, ringStyle]} />
          <Animated.View style={[styles.dot, dotStyle]} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

// On the web, pin to the browser window (the app's root can be wider than the screen).
const WEB_FIXED = { position: 'fixed' } as unknown as object;

const styles = StyleSheet.create({
  screen: { backgroundColor: GROUND, alignItems: 'center', justifyContent: 'center', zIndex: 9999, elevation: 9999 },
  mark: { width: WORDMARK_WIDTH, height: WORDMARK_HEIGHT },
  wordmark: { width: WORDMARK_WIDTH, height: WORDMARK_HEIGHT },
  // Sits just after the "ll", resting on the baseline like a full stop.
  dotSpot: { position: 'absolute', left: WORDMARK_WIDTH + 3, bottom: 0, width: DOT, height: DOT },
  dot: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: LIME, shadowColor: LIME, shadowOpacity: 0.6, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  ring: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1.5, borderColor: LIME },
});
