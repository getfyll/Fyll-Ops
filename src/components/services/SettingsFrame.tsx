import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight } from 'lucide-react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { BackButton, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useSettingsHeadingStyle } from '@/lib/page-heading';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

// The plain Fyll Services settings page, as on Bank accounts and Your business: back button, big heading,
// a short line under it, 24 at the sides on phones, 760 wide and left-aligned on computers. Save sits in the page.
export function SettingsFrame({ title, sub, onBack, children }: { title: string; sub?: string; onBack: () => void; children: React.ReactNode }) {
  const palette = usePaymentsPalette();
  const { isDesktop, isMobile } = useBreakpoint();
  const heading = useSettingsHeadingStyle(isMobile);
  const tabBarHeight = useTabBarHeight();
  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={isDesktop ? [] : ['top']}>
        <KeyboardAwareScrollView
          enableOnAndroid
          keyboardShouldPersistTaps="handled"
          extraScrollHeight={110}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: isMobile ? 24 : 28, paddingTop: isMobile ? 14 : 36, paddingBottom: isDesktop ? 48 : tabBarHeight + 24, gap: 18, width: '100%', maxWidth: 760, alignSelf: isMobile && Platform.OS === 'web' ? 'center' : undefined }}
        >
          <View style={{ gap: 14 }}>
            <BackButton onPress={onBack} palette={palette} />
            <View style={{ gap: 4 }}>
              <Text accessibilityRole="header" style={{ color: palette.text, ...heading }} numberOfLines={1}>{title}</Text>
              {sub ? <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>{sub}</Text> : null}
            </View>
          </View>
          {children}
        </KeyboardAwareScrollView>
      </SafeAreaView>
    </View>
  );
}

/** The plain list card, as on Bank accounts and More. */
export function ListCard({ children }: { children: React.ReactNode }) {
  const palette = usePaymentsPalette();
  return <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>{children}</View>;
}

export function ListRow({ title, tag, sub, first, onPress }: { title: string; tag?: string; sub?: string; first: boolean; onPress?: () => void }) {
  const palette = usePaymentsPalette();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: palette.hairline, backgroundColor: onPress && (isHovered(state) || state.pressed) ? palette.cardHover : 'transparent' })}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '500' }} numberOfLines={1}>
          {title}{tag ? <Text style={{ color: palette.limeOnSurface, fontSize: 13, fontWeight: '600' }}>{`  · ${tag}`}</Text> : null}
        </Text>
        {sub ? <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {onPress ? <ChevronRight size={18} color={palette.faint} /> : null}
    </Pressable>
  );
}
