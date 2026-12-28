import React, { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, RefreshCw, type LucideIcon } from 'lucide-react-native';
import { LegalFooter } from '@/components/LegalFooter';
import { useWebPushNotifications } from '@/hooks/useWebPushNotifications';
import { FYLL_LIME, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { usePageHeadingStyle } from '@/lib/page-heading';
import useFyllStore, { type ThemeMode } from '@/lib/state/fyll-store';
import { useResolvedThemeMode } from '@/lib/theme';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

const THEMES: { mode: ThemeMode; label: string }[] = [
  { mode: 'system', label: 'System' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

type MoreRow = { key: string; title: string; detail: string; Icon: LucideIcon; onPress: () => void };

// Which heading each row sits under on More. A row not listed goes under Business.
const ROW_GROUP: Record<string, string> = {
  customers: 'Customers and services',
  services: 'Customers and services',
  setup: 'Business',
  business: 'Business',
  bank: 'Business',
  team: 'Business',
  'business-console': 'Business',
  account: 'Account',
  switch: 'Account',
  'log-out': 'Account',
};
const GROUP_ORDER = ['Customers and services', 'Business', 'Account'];

const groupRows = (rows: MoreRow[]) => GROUP_ORDER
  .map((title) => ({ title, rows: rows.filter((row) => (ROW_GROUP[row.key] ?? 'Business') === title) }))
  .filter((group) => group.rows.length > 0);

function GroupTitle({ text }: { text: string }) {
  const palette = usePaymentsPalette();
  return <Text style={{ color: palette.faint, fontSize: 12, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase', paddingHorizontal: 4 }}>{text}</Text>;
}

// Fyll Services' More tab: only the settings a service business needs, the theme, and the legal footer.
export function ServicesMore({ rows }: { rows: MoreRow[] }) {
  const palette = usePaymentsPalette();
  const { isMobile } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  const heading = usePageHeadingStyle(isMobile);
  const themeMode = useFyllStore((s) => s.themeMode);
  const setThemeMode = useFyllStore((s) => s.setThemeMode);
  const resolved = useResolvedThemeMode();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState<boolean>(false);
  // A Home Screen app has no browser reload button: this loads the newest version and fresh figures.
  const refresh = () => {
    setRefreshing(true);
    if (Platform.OS === 'web' && typeof window !== 'undefined') { window.location.reload(); return; }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    void queryClient.invalidateQueries().finally(() => setRefreshing(false));
  };
  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: isMobile ? 24 : 28, paddingTop: isMobile ? 14 : 36, paddingBottom: tabBarHeight + 24, gap: 18, width: '100%', maxWidth: 760, alignSelf: isMobile && Platform.OS === 'web' ? 'center' : undefined }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Text accessibilityRole="header" style={{ color: palette.text, ...heading }}>More</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh"
              disabled={refreshing}
              onPress={refresh}
              hitSlop={6}
              style={(state) => ({ height: 40, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: isHovered(state) || state.pressed ? palette.outline : palette.softFill, opacity: refreshing ? 0.6 : 1 })}
            >
              <RefreshCw size={16} color={palette.text} strokeWidth={2.2} />
              <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
            </Pressable>
          </View>
          {groupRows(rows).map((group) => (
            <View key={group.title} style={{ gap: 8 }}>
              <GroupTitle text={group.title} />
              <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
                {group.rows.map((row, index) => (
                  <Pressable key={row.key} accessibilityRole="button" onPress={row.onPress} style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: index ? 1 : 0, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}>
                    <row.Icon size={19} color={palette.muted} strokeWidth={2} />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{row.title}</Text>
                      <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{row.detail}</Text>
                    </View>
                    <ChevronRight size={18} color={palette.faint} strokeWidth={2.2} />
                  </Pressable>
                ))}
              </View>
            </View>
          ))}

          <View style={{ gap: 8 }}>
            <GroupTitle text="App" />
            <View style={{ gap: 12 }}>
          <NotificationsCard />

          <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 16, gap: 14 }}>
            <View style={{ gap: 2 }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Appearance</Text>
              <Text style={{ color: palette.muted, fontSize: 13 }}>{themeMode === 'system' ? `Following your device, ${resolved === 'dark' ? 'dark' : 'light'} now` : `${themeMode === 'dark' ? 'Dark' : 'Light'} mode`}</Text>
            </View>
            <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 5, padding: 4, borderRadius: 999, backgroundColor: palette.softFill, borderWidth: 1, borderColor: palette.border }}>
              {THEMES.map((option) => {
                const selected = themeMode === option.mode;
                return (
                  <Pressable
                    key={option.mode}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => { if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setThemeMode(option.mode); }}
                    style={(state) => ({ flex: 1, height: 38, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? FYLL_LIME : isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
                  >
                    <Text style={{ color: selected ? FYLL_LIME_INK : palette.muted, fontSize: 13, fontWeight: '600' }}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

            </View>
          </View>

          <View style={{ paddingTop: 12, paddingBottom: 8 }}>
            <LegalFooter align="center" product="Services" dark={palette.isDark} color={palette.faint} hoverColor={palette.muted} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

type BrowserPermission = 'default' | 'granted' | 'denied' | 'unsupported';

const browserPermission = (): BrowserPermission => {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission as BrowserPermission;
};

// Payment alerts for this device. Anyone who tapped Not now on the ask can turn them on here, and off again.
function NotificationsCard() {
  const palette = usePaymentsPalette();
  const { isReady, getPushEnabled, setPushEnabled } = useWebPushNotifications();
  const queryClient = useQueryClient();
  const [permission, setPermission] = useState<BrowserPermission>(browserPermission);
  const status = useQuery({ queryKey: ['push-enabled', isReady], queryFn: getPushEnabled, enabled: Platform.OS === 'web' && isReady });
  const toggle = useMutation({
    mutationFn: setPushEnabled,
    onSuccess: (on) => {
      queryClient.setQueryData(['push-enabled', isReady], on);
      setPermission(browserPermission());
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try { window.localStorage.setItem('fyll-notification-prompt-dismissed', '1'); } catch { /* private mode */ }
      }
    },
  });

  const native = Platform.OS !== 'web';
  const on = Boolean(status.data) && permission === 'granted';
  const canSwitch = !native && isReady && permission !== 'denied' && permission !== 'unsupported';
  const detail = native
    ? 'Turn alerts on or off in your phone\'s Settings.'
    : permission === 'unsupported'
      ? 'On iPhone, add Fyll Services to your Home Screen first, then turn this on.'
      : !isReady
        ? 'Alerts are not ready on this device yet.'
        : permission === 'denied'
          ? 'Blocked by your browser. Allow notifications for this site in your browser settings.'
          : toggle.isPending
            ? (on ? 'Turning off…' : 'Turning on…')
            : on
              ? 'On. You hear the moment a customer pays.'
              : 'Get told the moment a customer pays.';

  return (
    <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Payment notifications</Text>
        <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 18 }}>{detail}</Text>
      </View>
      {native ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => { void Linking.openSettings(); }}
          style={(state) => ({ height: 36, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) || state.pressed ? palette.outline : palette.softFill })}
        >
          <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>Settings</Text>
        </Pressable>
      ) : (
        <Switch
          accessibilityLabel="Payment notifications"
          value={toggle.isPending ? !on : on}
          disabled={!canSwitch || toggle.isPending || status.isLoading}
          onValueChange={(next) => toggle.mutate(next)}
          trackColor={{ false: palette.outline, true: FYLL_LIME }}
          thumbColor="#FFFFFF"
        />
      )}
    </View>
  );
}
