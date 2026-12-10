import { Dimensions, Platform, useWindowDimensions, type ViewStyle } from 'react-native';
import type { ThemeColors } from '@/lib/theme';

// iPad held upright uses the phone layout, but its bottom nav should not stretch edge to edge:
// a centred, taller bar with bigger icons that is easy to hit while holding a scanner.
const LARGE_NAV_MAX_WIDTH = 620;
export const getMobileNavMetrics = (screenWidth: number) => {
  const isLarge = Platform.OS !== 'web' && screenWidth >= 700;
  return {
    isLarge,
    maxWidth: isLarge ? LARGE_NAV_MAX_WIDTH : undefined,
    sideInset: isLarge ? Math.max(14, (screenWidth - LARGE_NAV_MAX_WIDTH) / 2) : 14,
    barHeight: isLarge ? 96 : Platform.OS === 'ios' ? 82 : 76,
    itemHeight: isLarge ? 78 : 62,
    iconSize: isLarge ? 27 : 23,
    labelSize: isLarge ? 12.5 : 10,
    labelLineHeight: isLarge ? 16 : 12,
    pillWidth: isLarge ? 66 : 54,
    pillHeight: isLarge ? 48 : 40,
  };
};
export const useMobileNavMetrics = () => getMobileNavMetrics(useWindowDimensions().width);

const MOBILE_TAB_BAR_HIDDEN_ROUTES = new Set([
  '/inventory-audit',
  '/restock-requests',
  '/settings-panel',
  '/fulfillment',
  '/cases',
  '/finance',
  '/insights',
  '/customers',
]);

// These nested routes are primary workspaces, not drill-down detail screens.
const MOBILE_TAB_BAR_VISIBLE_ROUTES = new Set([
  '/inventory/warehouse',
]);

// Primary destinations remain one tap away. Once a user drills into content,
// the page's back button owns navigation and the floating bar should recede.
export const shouldHideMobileTabBar = (pathname: string): boolean => {
  const normalizedPath = `/${pathname.split('?')[0]?.split('#')[0]?.split('/').filter(Boolean).join('/') ?? ''}`;
  if (MOBILE_TAB_BAR_VISIBLE_ROUTES.has(normalizedPath)) return false;
  if (MOBILE_TAB_BAR_HIDDEN_ROUTES.has(normalizedPath)) return true;
  return normalizedPath.split('/').filter(Boolean).length > 1;
};

// Single source of truth for the bottom tab bar's style, so screens that
// temporarily hide it (e.g. an open thread's chat view) can restore the
// exact same style instead of clearing it to `undefined` — which falls back
// to React Navigation's plain default bar, not this app's floating pill.
export const getTabBarStyle = (
  colors: ThemeColors,
  isDesktop: boolean,
  isMobile: boolean,
  bottomInset = 0
): ViewStyle => {
  const isWeb = Platform.OS === 'web';
  const navMetrics = getMobileNavMetrics(Dimensions.get('window').width);
  const tabBarHeight = isMobile ? navMetrics.barHeight : isWeb ? 80 : (Platform.OS === 'ios' ? 88 : 70);

  if (isDesktop) {
    return { display: 'none' };
  }

  if (isMobile) {
    const isDark = colors.text.primary === '#FFFFFF';
    return {
      position: 'absolute',
      // Same spot as the Fyll Print nav (see RootMobileBottomNav in src/app/_layout.tsx), so switching between them does not jump.
      left: navMetrics.sideInset,
      right: navMetrics.sideInset,
      // React Navigation stretches the bar to full width on iPad; pin it explicitly.
      ...(navMetrics.isLarge ? { width: Dimensions.get('window').width - navMetrics.sideInset * 2, left: 0, right: undefined, marginLeft: navMetrics.sideInset } : {}),
      bottom: 28 + Math.max(14, bottomInset + 6),
      height: tabBarHeight,
      borderRadius: 999,
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.72)',
      overflow: 'hidden',
      paddingTop: 7,
      paddingBottom: Platform.OS === 'ios' ? 12 : 8,
      paddingHorizontal: 6,
      shadowColor: '#000000',
      shadowOpacity: isDark ? 0.24 : 0.12,
      shadowRadius: 26,
      shadowOffset: { width: 0, height: 12 },
      elevation: 18,
    };
  }

  return {
    backgroundColor: colors.tabBar.bg,
    borderTopWidth: 1,
    borderTopColor: colors.tabBar.border,
    height: tabBarHeight,
    paddingTop: isWeb ? 6 : 8,
    paddingBottom: isWeb ? 10 : (Platform.OS === 'ios' ? 28 : 12),
  };
};
