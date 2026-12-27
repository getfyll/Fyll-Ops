import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { CalendarDays, ChevronRight, FileText, Plus, type LucideIcon } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_INK, isHovered } from '@/components/payments/payments-ui';
import { useSimpleColors } from '@/components/services/simple-ui';

// Fyll Services with bookings on: the round + in the tab bar opens this small menu (New booking, New invoice).
// It sits behind the tab bar and above the page: the page blurs, the menu rises just above the bar, and the +
// turns into an × that closes it.

/** The + in the tab bar, which turns a quarter round into an × while the menu is open. */
export function PlusToClose({ open }: { open: boolean }) {
  const turn = useSharedValue<number>(open ? 1 : 0);
  useEffect(() => { turn.value = withSpring(open ? 1 : 0, { damping: 16, stiffness: 220 }); }, [open, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${interpolate(turn.value, [0, 1], [0, 45])}deg` }] }));
  return (
    <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: FYLL_LIME }}>
      <Animated.View style={style}><Plus size={24} color={FYLL_LIME_INK} strokeWidth={2.6} /></Animated.View>
    </View>
  );
}

export function ServicesNewMenu({ open, onClose, onPick, bottom, side }: {
  open: boolean;
  onClose: () => void;
  onPick: (path: string) => void;
  /** Distance from the bottom of the screen to just above the tab bar. */
  bottom: number;
  side: number;
}) {
  const c = useSimpleColors();
  const shown = useSharedValue<number>(0);
  useEffect(() => {
    shown.value = open
      ? withSpring(1, { damping: 20, stiffness: 240, mass: 0.8 })
      : withTiming(0, { duration: 180, easing: Easing.out(Easing.quad) });
    if (open && Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [open, shown]);

  const backdrop = useAnimatedStyle(() => ({ opacity: Math.min(1, shown.value) }));
  const sheet = useAnimatedStyle(() => ({
    opacity: Math.min(1, shown.value * 1.4),
    transform: [{ translateY: interpolate(shown.value, [0, 1], [28, 0]) }, { scale: interpolate(shown.value, [0, 1], [0.96, 1]) }],
  }));

  const option = (title: string, sub: string, Icon: LucideIcon, path: string) => (
    <Pressable
      accessibilityRole="button"
      onPress={() => onPick(path)}
      style={(state) => ({ minHeight: 68, borderRadius: 20, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: state.pressed || isHovered(state) ? c.softPress : c.soft })}
    >
      <View style={{ width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.limeBox }}>
        <Icon size={20} color={c.lime} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>{sub}</Text>
      </View>
      <ChevronRight size={18} color={c.muted} strokeWidth={2} />
    </Pressable>
  );

  return (
    <View pointerEvents={open ? 'auto' : 'none'} style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, backdrop]}>
        <BlurView intensity={30} tint={c.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <Pressable accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: c.dark ? 'rgba(0,0,0,0.38)' : 'rgba(20,20,18,0.18)' }]} />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal={open}
        style={[{
          position: 'absolute', left: side, right: side, bottom,
          maxWidth: 520, alignSelf: 'center',
          borderRadius: 28, padding: 10, gap: 8,
          backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
          ...(Platform.OS === 'web' ? ({ boxShadow: '0 18px 50px rgba(0,0,0,0.28)' } as object) : { shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12 }),
        }, sheet]}
      >
        {option('New booking', 'Book someone in for a day and time', CalendarDays, '/(tabs)/bookings?new=1')}
        {option('New invoice', 'Bill a customer, with a deposit if you like', FileText, '/invoice/new')}
      </Animated.View>
    </View>
  );
}
