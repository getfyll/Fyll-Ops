import '@/lib/worklets-runtime-kind'; // must stay first: see that file
import { FYLL_LIME, FYLL_LIME_INK } from '@/components/payments/payments-ui';
import '@/lib/native-pressable-fix';
import '@/lib/native-location-shim';
import { BUSINESS_SWITCH_EVENT, isAnotherTabSwitching } from '@/lib/business-switch-tabs';
import { beginWorkspaceTransition } from '@/lib/workspace-transition';
import { useBusinessSwitcherStore } from '@/lib/state/business-switcher-store';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, useGlobalSearchParams, usePathname, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts as useBricolageFonts, BricolageGrotesque_400Regular, BricolageGrotesque_500Medium, BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { useFonts as usePublicSansFonts, PublicSans_300Light, PublicSans_400Regular, PublicSans_500Medium, PublicSans_600SemiBold, PublicSans_700Bold, PublicSans_800ExtraBold } from '@expo-google-fonts/public-sans';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from '@/lib/useColorScheme';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore from '@/lib/state/fyll-store';
import { useEffect, useRef, useState } from 'react';
import { useSupabaseSync } from '@/hooks/useSupabaseSync';
import { AppState, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { getNavGlass } from '@/lib/nav-glass';
import { Bell, CalendarDays, FileText, LayoutDashboard, Package, ShoppingCart, MoreHorizontal, MessageSquare, NotebookPen, Receipt, Users, X } from 'lucide-react-native';
import { useWebPushNotifications } from '@/hooks/useWebPushNotifications';
import { useExpoPushRegistration } from '@/hooks/useExpoPushNotifications';
import { AppIconBadge } from '@/components/AppIconBadge';
import NetInfo from '@react-native-community/netinfo';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '@/lib/supabase';
import { isStorefrontHostname } from '@/lib/storefront-url';
import { isPlatformAdminHostname } from '@/lib/platform-admin-url';
import { isPartnerPortalHostname } from '@/lib/partner-host';
import { FYLL_DASHBOARD_APP_ORIGIN } from '@/lib/fyll-app-url';
import { captureFirstVisit } from '@/lib/signup-attribution';

// Remember where this visitor first came from, before any redirect changes the URL.
captureFirstVisit();
import {
  isCustomerPortalHostname,
  isCustomerPortalRoute,
  isDeliveryConfirmationHostname,
  isPaymentHostname,
  isReturnsHostname,
  PAYMENT_FALLBACK_REDIRECT,
} from '@/lib/tracking-host';
import { GlobalFloatingActions } from '@/components/GlobalFloatingActions';
import { WhatsNewModal } from '@/components/WhatsNewModal';
import { useWhatsNew } from '@/hooks/useWhatsNew';
import { RootErrorBoundary } from '@/components/RootErrorBoundary';
import { DirectPrintHost } from '@/components/printer/DirectPrintHost';
import { LaunchSplash } from '@/components/LaunchSplash';
import { PrinterSettingsSheet } from '@/components/printer/PrinterSettingsSheet';
import { SwitchBusinessModal } from '@/components/SwitchBusinessModal';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useThemeColors } from '@/lib/theme';
import { FocusBottomNav } from '@/components/FocusBottomNav';
import { DesktopSidebar } from '@/components/DesktopSidebar';
import { useBusinessNavItems } from '@/lib/useBusinessNavItems';
import { usePartnerNavItems, type PartnerNavKey } from '@/lib/usePartnerNavItems';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { useIsServices } from '@/lib/services-api';
import { NotificationAsk } from '@/components/services/NotificationAsk';
import { useServicesSetup } from '@/lib/services-setup';
import { isOnServicesHost } from '@/lib/services-host';
import { isOnLiteHost } from '@/lib/lite-host';
import { ServicesHostNotice } from '@/components/services/ServicesHostNotice';
import { isBusinessFeatureEnabled, type BusinessFeatureKey } from '@/lib/feature-access';
import { useBusinessDisabled } from '@/hooks/useBusinessDisabled';
import { useMobileNavMetrics } from '@/lib/tab-bar-style';

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  initialRouteName: '(tabs)',
};

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();
WebBrowser.maybeCompleteAuthSession();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});
const webInitialMetrics = {
  frame: { x: 0, y: 0, width: 0, height: 0 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const PUBLIC_ROUTE_SEGMENTS = new Set(['login', 'console-signin', 'get-started', 'reset-password', 'account-disabled', 'welcome', 'start', 'request-invite', 'track', 'order-tracking', 'confirm-delivery', 'start-return', 'checkout', 'platform-admin-login', 'partner', 'partner-login', 'partner-invite', 'q', 'quotes']);
const LEGACY_PUBLIC_ROUTE_SEGMENTS = new Set(['track', 'order-tracking', 'confirm-delivery', 'start-return', 'checkout', 'partner', 'partner-login', 'partner-invite', 'q', 'quotes']);
const WOO_CONNECT_SESSION_KEY = 'fyll_woocommerce_connect_params';
const ROUTE_FEATURES: Record<string, BusinessFeatureKey> = {
  'social-checkout': 'socialCheckout',
  quote: 'socialCheckout',
  invoice: 'bookings',
  'services-setup': 'bookings',
  'payment-accounts': 'socialCheckout',
  'fyll-pay-qr': 'socialCheckout',
  threads: 'threads',
  cases: 'cases',
  case: 'cases',
  team: 'teamMembers',
  invitations: 'teamMembers',
  tasks: 'tasks',
  task: 'tasks',
  finance: 'finance',
  calculator: 'finance',
  insights: 'insights',
  deliveries: 'delivery',
  returns: 'returns',
  announcements: 'announcements',
  'storefront-settings': 'storefront',
  'storefront-prototype': 'storefront',
  'storefront-product': 'storefront',
  'storefront-cart': 'storefront',
  'storefront-checkout': 'storefront',
  'storefront-thank-you': 'storefront',
  'woocommerce-settings': 'woocommerce',
  'order-automation': 'orderAutomation',
  'email-settings': 'orderAutomation',
  'fyll-print': 'fyllPrint',
  'label-print': 'fyllPrint',
  'order-label-preview': 'fyllPrint',
  'import-ai': 'aiImport',
};

// Pages that are a task of their own (Fyll Print) show a smaller nav: a round Home button, then the other main places.
const GLOBAL_SIDEBAR_ROUTES = new Set([
  'order/[id]',
  'product/[id]',
  'customer/[id]',
  'expense/[id]',
  'procurement/[id]',
  'task/[id]',
  'team',
  'restock',
  'fulfillment-pipeline',
  'preorders',
  'fyll-pay-qr',
]);

function RootMobileBottomNav({ visible, variant = 'full' }: { visible: boolean; variant?: 'full' | 'focus' | 'business' | 'partners' }) {
  const router = useRouter();
  const pathname = usePathname();
  const { partnerSection } = useGlobalSearchParams<{ partnerSection?: string | string[] }>();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const businessNavItems = useBusinessNavItems('insights');
  const { isLite } = useBusinessSettings();
  const isServices = useIsServices();
  const { setup: servicesSetup } = useServicesSetup();
  const rawPartnerSection = Array.isArray(partnerSection) ? partnerSection[0] : partnerSection;
  const partnerNavKey: PartnerNavKey | null = pathname.startsWith('/insights/partner') ? 'reports'
    : pathname.startsWith('/partner-bills') ? 'bills'
    : rawPartnerSection === 'bills' ? 'bills' : rawPartnerSection === 'issues' ? 'issues' : rawPartnerSection === 'all' ? 'all' : 'jobs';
  const partnerNavItems = usePartnerNavItems(partnerNavKey);
  const nav = useMobileNavMetrics();

  if (!visible) return null;

  const isLight = colors.text.primary !== '#FFFFFF';
  const navGlass = getNavGlass(isLight);
  const tabBarHeight = nav.barHeight;
  const fullItems = [
    {
      key: 'home',
      label: 'Home',
      route: '/(tabs)' as const,
      Icon: LayoutDashboard,
      active: pathname === '/' || pathname === '/(tabs)',
    },
    {
      key: 'orders',
      label: 'Orders',
      route: '/(tabs)/orders' as const,
      Icon: ShoppingCart,
      active: pathname.startsWith('/orders') || pathname.startsWith('/order/') || pathname.startsWith('/new-order'),
    },
    {
      key: 'inventory',
      label: 'Inventory',
      route: '/(tabs)/inventory' as const,
      Icon: Package,
      active: pathname.startsWith('/inventory') || pathname.startsWith('/product') || pathname.startsWith('/new-product'),
    },
    {
      key: 'threads',
      label: 'Threads',
      route: '/(tabs)/threads' as const,
      Icon: MessageSquare,
      active: pathname.startsWith('/threads'),
    },
    {
      key: 'more',
      label: 'More',
      route: '/(tabs)/settings' as const,
      Icon: MoreHorizontal,
      active: pathname.startsWith('/settings') || pathname.startsWith('/partners') || pathname.startsWith('/partner-bills') || pathname.startsWith('/finance') || pathname.startsWith('/case') || pathname.startsWith('/return') || pathname.startsWith('/team') || pathname.startsWith('/task'),
    },
  ];
  // Fyll Lite: Bills, Orders, Credit and More, the same as its tab bar (Customers is in More on phones).
  // Fyll Services, the same as its tab bar: Home, Invoices, Customers and More; bookings add Bookings and move Customers into More.
  const items = isServices ? [
    fullItems[0],
    ...(servicesSetup.bookings ? [{ key: 'bookings', label: 'Bookings', route: '/(tabs)/bookings' as const, Icon: CalendarDays, active: pathname.startsWith('/bookings') }] : []),
    { key: 'invoices', label: 'Invoices', route: '/(tabs)/invoices' as const, Icon: FileText, active: pathname.startsWith('/invoice') },
    ...(servicesSetup.bookings ? [] : [{ key: 'customers', label: 'Customers', route: '/(tabs)/customers' as const, Icon: Users, active: pathname.startsWith('/customer') }]),
    { ...fullItems[4], active: (servicesSetup.bookings || !pathname.startsWith('/customer')) && !pathname.startsWith('/bookings') && !pathname.startsWith('/invoice') && !fullItems[0].active },
  ] : isLite ? [
    { ...fullItems[0], label: 'Bills', Icon: Receipt },
    fullItems[1],
    { key: 'credit', label: 'Credit', route: '/(tabs)/credit' as const, Icon: NotebookPen, active: pathname.startsWith('/credit') },
    { ...fullItems[4], active: !pathname.startsWith('/credit') && !fullItems[0].active && !fullItems[1].active },
  ] : fullItems;

  const glassStyle = {
    overflow: 'hidden' as const,
    borderWidth: 1,
    borderColor: isLight ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.12)',
    // A bit more solid than the main nav, so what is behind it never washes out the icons.
    backgroundColor: isLight ? 'rgba(255, 255, 255, 0.9)' : 'rgba(24, 24, 24, 0.9)',
    shadowColor: '#000000',
    shadowOpacity: isLight ? 0.14 : 0.28,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  };
  const focusItems = items.filter((item) => item.key !== 'home');

  // Pages opened from Insights: the same small nav as Finance, Insights and Customers, with Insights highlighted.
  // Partners and the pages inside it: Jobs, Bills, Issues, Partners and Reports, with Home as its own round button.
  if (variant === 'partners') {
    return <FocusBottomNav items={partnerNavItems} onHome={() => router.dismissTo('/(tabs)' as never)} />;
  }

  if (variant === 'business') {
    return <FocusBottomNav items={businessNavItems} onHome={() => router.dismissTo('/(tabs)' as never)} />;
  }

  if (variant === 'focus') {
    return (
      <FocusBottomNav
        onHome={() => router.dismissTo('/(tabs)' as never)}
        items={focusItems.map((item) => ({
          key: item.key,
          label: item.label,
          Icon: item.Icon,
          onPress: () => router.dismissTo(item.route as never),
        }))}
      />
    );
  }

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 28,
        zIndex: 200,
        elevation: 200,
        alignItems: 'center',
        paddingHorizontal: 14,
        paddingBottom: Math.max(14, insets.bottom + 6),
      }}
    >
      <View style={{ width: '100%', maxWidth: nav.maxWidth, height: tabBarHeight, ...navGlass.shadow }}>
      <View style={navGlass.surface}>
        <BlurView
          intensity={navGlass.blurIntensity}
          tint={navGlass.tint}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            paddingTop: 7,
            paddingBottom: Platform.OS === 'ios' ? 12 : 8,
            paddingHorizontal: 6,
          }}
        >
          {items.map((item) => {
            const color = item.active ? colors.tabBar.active : colors.tabBar.inactive;
            return (
              <Pressable
                key={item.key}
                onPress={() => router.dismissTo(item.route as never)}
                style={{
                  flex: 1,
                  height: nav.itemHeight,
                  alignItems: 'center',
                  justifyContent: 'center',
                  ...(Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0, outlineColor: 'transparent' } as any) : {}),
                }}
              >
                <View
                  style={{
                    width: nav.pillWidth,
                    height: nav.pillHeight,
                    marginTop: 2,
                    borderRadius: 999,
                    backgroundColor: item.active ? FYLL_LIME : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <item.Icon size={nav.iconSize} color={item.active ? FYLL_LIME_INK : color} strokeWidth={item.active ? 2.5 : 2} />
                </View>
                <Text
                  style={{
                    color,
                    fontSize: nav.labelSize,
                    fontWeight: '600',
                    lineHeight: nav.labelLineHeight,
                    height: nav.labelLineHeight,
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </BlurView>
        <View pointerEvents="none" style={navGlass.rim} />
      </View>
      </View>
    </View>
  );
}

function RootLayoutNav({ colorScheme }: { colorScheme: 'light' | 'dark' | null | undefined }) {
  const router = useRouter();
  const pathname = usePathname();
  const segments = useSegments();
  const colors = useThemeColors();
  const { isDesktop, isMobile } = useBreakpoint();
  const routeSegments = segments as string[];
  const firstSegment = String(routeSegments[0] ?? '');
  const secondSegment = String(routeSegments[1] ?? '');
  const isStorefrontHost = Platform.OS === 'web' && typeof window !== 'undefined'
    ? isStorefrontHostname((window.location?.hostname ?? ''))
    : false;
  const isPlatformAdminHost = Platform.OS === 'web' && typeof window !== 'undefined'
    ? isPlatformAdminHostname((window.location?.hostname ?? ''))
    : false;
  const isCustomerPortalHost = Platform.OS === 'web' && typeof window !== 'undefined'
    ? isCustomerPortalHostname((window.location?.hostname ?? ''))
    : false;
  const isReturnsHost = Platform.OS === 'web' && typeof window !== 'undefined'
    ? isReturnsHostname((window.location?.hostname ?? ''))
    : false;
  const isDeliveryConfirmationHost = Platform.OS === 'web' && typeof window !== 'undefined'
    ? isDeliveryConfirmationHostname((window.location?.hostname ?? ''))
    : false;
  const isPaymentHost = Platform.OS === 'web' && typeof window !== 'undefined'
    ? isPaymentHostname((window.location?.hostname ?? ''))
    : false;
  const portalHostname = Platform.OS === 'web' && typeof window !== 'undefined' ? (window.location?.hostname ?? '') : null;
  const isPartnerPortalHost = Platform.OS === 'web' && typeof window !== 'undefined'
    ? isPartnerPortalHostname((window.location?.hostname ?? ''))
    : false;
  const isLegacyMainAppHost = Platform.OS === 'web' && typeof window !== 'undefined'
    ? ['fyll.app', 'www.fyll.app'].includes((window.location?.hostname ?? '').toLowerCase())
    : false;
  const isLegacyPublicRoute = LEGACY_PUBLIC_ROUTE_SEGMENTS.has(firstSegment)
    || secondSegment === 'confirm-delivery'
    || secondSegment === 'order-tracking'
    || secondSegment === 'start-return'
    || secondSegment === 'track'
    || secondSegment === 'checkout'
    || secondSegment === 'bill'
    || secondSegment === 'pay'
    || secondSegment === 'quote'
    || secondSegment === 'quotes';
  const inPublicRoute = PUBLIC_ROUTE_SEGMENTS.has(firstSegment)
    || secondSegment === 'confirm-delivery'
    || secondSegment === 'order-tracking'
    || secondSegment === 'start-return'
    || secondSegment === 'track'
    || secondSegment === 'checkout'
    || secondSegment === 'bill'
    || secondSegment === 'pay'
    || secondSegment === 'quote'
    || secondSegment === 'quotes'
    || isCustomerPortalHost
    || isStorefrontHost
    || isPlatformAdminHost
    || isPartnerPortalHost;
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { featureAccess, isLoading: isLoadingBusinessSettings } = useBusinessSettings();
  const isServices = useIsServices();
  const isOfflineMode = useAuthStore((s) => s.isOfflineMode);
  const setOfflineMode = useAuthStore((s) => s.setOfflineMode);
  const syncWithSupabaseSession = useAuthStore((s) => s.syncWithSupabaseSession);
  const refreshTeamData = useAuthStore((s) => s.refreshTeamData);
  const currentUserId = useAuthStore((s) => s.currentUser?.id ?? null);
  const { isDisabled: isBusinessDisabled } = useBusinessDisabled();
  const [isHydrated, setIsHydrated] = useState(false);
  const [hasHiddenNativeSplash, setHasHiddenNativeSplash] = useState(false);
  const [isBootstrappingApp, setIsBootstrappingApp] = useState(true);
  const bootstrapStartedRef = useRef(false);
  const isSwitchingBusiness = useBusinessSwitcherStore((s) => s.isSwitching);
  const isNavigationReady = isHydrated && !isBootstrappingApp && !isSwitchingBusiness;
  const showServicesHostNotice = isNavigationReady && isOnServicesHost() && isAuthenticated && !inPublicRoute && !isServices
    && !isLoadingBusinessSettings && !isOfflineMode && firstSegment !== 'switch-business';
  // The Fyll Console (console.fyll.app, /platform-admin) is for Fyll founders and developers: no business-app extras there.
  const isFyllConsole = isPlatformAdminHost || firstSegment === 'platform-admin' || firstSegment === 'platform-admin-login';
  const showGlobalFloatingActions = Platform.OS === 'web'
    && !isFyllConsole
    && isDesktop
    && isAuthenticated
    && !inPublicRoute
    && pathname !== '/'
    && pathname !== '/(tabs)'
    && !pathname.startsWith('/threads')
    && !pathname.startsWith('/(tabs)/threads')
    && !pathname.startsWith('/finance')
    && !pathname.startsWith('/(tabs)/finance');
  const whatsNew = useWhatsNew(isAuthenticated && !inPublicRoute && isNavigationReady && !isFyllConsole);
  const isBottomActionRoute = firstSegment === 'new-order'
    || firstSegment === 'credit' // the credit sale form and a customer's credit page: their own back button and actions
    || firstSegment === 'scan'
    || firstSegment === 'fulfillment-pipeline'
    || firstSegment === 'label-print'
    || firstSegment === 'order-label-preview'
    || firstSegment === 'order'
    || firstSegment === 'order-edit'
    || firstSegment === 'new-product'
    || firstSegment === 'new-service'
    || firstSegment === 'product'
    || firstSegment === 'procurement'
    || firstSegment === 'expense'
    || firstSegment === 'case'
    || firstSegment === 'customer'
    || firstSegment === 'task'
    || firstSegment === 'return'
    || firstSegment === 'social-checkout'
    || firstSegment === 'quote'
    || firstSegment === 'invoice'
    || firstSegment === 'services-setup'
    || firstSegment === 'storefront-payment'
    || firstSegment === 'payment-accounts'
    || firstSegment === 'fyll-pay-qr';
  const showRootMobileBottomNav = isMobile
    && isAuthenticated
    && !inPublicRoute
    && firstSegment !== '(tabs)'
    && !isBottomActionRoute
    // Returns draws its own Cases / Returns nav.
    && firstSegment !== 'returns'
    && firstSegment !== 'replacements'
    && firstSegment !== 'case-refunds';

  // A business disabled from the Fyll console: send everyone signed in to it to the disabled screen.
  useEffect(() => {
    if (!isAuthenticated || !isBusinessDisabled || firstSegment === 'account-disabled') return;
    router.replace('/account-disabled');
  }, [firstSegment, isAuthenticated, isBusinessDisabled, router]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || !isPartnerPortalHost) return;
    document.title = 'Fyll Partner';

    const setLinkHref = (selector: string, href: string) => {
      const link = document.querySelector<HTMLLinkElement>(selector);
      if (link) link.href = href;
    };
    setLinkHref('link[rel="icon"]', '/favicon-partner-32.png');
    setLinkHref('link[rel="shortcut icon"]', '/favicon-partner-32.png');
    setLinkHref('link[rel="apple-touch-icon"]', '/icons/apple-touch-icon-partner-180.png');
    setLinkHref('link[rel="manifest"]', '/manifest-partner.json');
  }, [isPartnerPortalHost]);

  useEffect(() => {
    const checkHydration = () => {
      const authHydrated = useAuthStore.persist.hasHydrated();
      const fyllHydrated = useFyllStore.persist.hasHydrated();
      if (authHydrated && fyllHydrated) {
        setIsHydrated(true);
        return true;
      }
      return false;
    };

    if (checkHydration()) {
      return;
    }

    const unsubAuth = useAuthStore.persist.onFinishHydration(() => {
      if (checkHydration()) {
        unsubAuth();
        unsubFyll();
      }
    });

    const unsubFyll = useFyllStore.persist.onFinishHydration(() => {
      if (checkHydration()) {
        unsubAuth();
        unsubFyll();
      }
    });

    return () => {
      unsubAuth();
      unsubFyll();
    };
  }, []);

  useEffect(() => {
    if (!isHydrated || hasHiddenNativeSplash) return;
    SplashScreen.hideAsync()
      .catch(() => undefined)
      .finally(() => {
        setHasHiddenNativeSplash(true);
      });
  }, [hasHiddenNativeSplash, isHydrated]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const offline = state.isConnected === false || state.isInternetReachable === false;
      setOfflineMode(offline);
    });
    return () => unsubscribe();
  }, [setOfflineMode]);

  useEffect(() => {
    if (!isHydrated || bootstrapStartedRef.current) return;
    if (isStorefrontHost) {
      bootstrapStartedRef.current = true;
      setIsBootstrappingApp(false);
      return;
    }

    if (isPartnerPortalHost) {
      bootstrapStartedRef.current = true;
      setIsBootstrappingApp(false);
      const partnerPortalRoutes = new Set(['login', 'partner', 'partner-login', 'partner-invite']);
      if (!partnerPortalRoutes.has(firstSegment)) {
        router.replace('/login');
      }
      return;
    }

    if (isCustomerPortalHost) {
      bootstrapStartedRef.current = true;
      setIsBootstrappingApp(false);
      return;
    }
    bootstrapStartedRef.current = true;

    let cancelled = false;
    const bootstrap = async () => {
      if (inPublicRoute) {
        if (!cancelled) {
          setIsBootstrappingApp(false);
        }
        return;
      }

      if (!isOfflineMode) {
        await syncWithSupabaseSession().catch((error) => {
          console.warn('Session restore failed:', error);
        });
      }

      if (!cancelled) {
        setIsBootstrappingApp(false);
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [firstSegment, inPublicRoute, isCustomerPortalHost, isDeliveryConfirmationHost, isHydrated, isOfflineMode, isPartnerPortalHost, isReturnsHost, isStorefrontHost, router, syncWithSupabaseSession]);

  useEffect(() => {
    if (!isHydrated || !isAuthenticated || !currentUserId || isSwitchingBusiness) return;

    const channel = supabase
      .channel(`auth-role-sync-${currentUserId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${currentUserId}` },
        () => {
          syncWithSupabaseSession().catch((error) => {
            console.warn('Profile role sync failed:', error);
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'team_members', filter: `user_id=eq.${currentUserId}` },
        () => {
          syncWithSupabaseSession().catch((error) => {
            console.warn('Team member role sync failed:', error);
          });
          refreshTeamData().catch((error) => {
            console.warn('Team refresh after role update failed:', error);
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [currentUserId, isAuthenticated, isHydrated, isSwitchingBusiness, refreshTeamData, syncWithSupabaseSession]);

  useEffect(() => {
    // Wait for the navigation to be ready before attempting navigation
    if (!isNavigationReady) return;

    // Keep customer-facing links on fyll.app, but move every dashboard/login
    // route to the dashboard subdomain while preserving its path and query.
    if (isLegacyMainAppHost && !isLegacyPublicRoute && Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.replace(
        `${FYLL_DASHBOARD_APP_ORIGIN}${window.location.pathname}${window.location.search}${window.location.hash}`
      );
      return;
    }

    if (isCustomerPortalHost) {
      const routeName = firstSegment === '[businessSlug]' && routeSegments.length === 1
        ? '[businessSlug]/index' : routeSegments.join('/');
      if (!isCustomerPortalRoute(routeName, portalHostname)) {
        router.replace(isPaymentHost ? PAYMENT_FALLBACK_REDIRECT
          : isReturnsHost ? '/start-return'
          : isDeliveryConfirmationHost ? '/confirm-delivery' : '/order-tracking');
      }
      return;
    }

    if (isStorefrontHost) {
      const storefrontRoutes = new Set([
        '',
        'storefront-prototype',
        'storefront-product',
        'storefront-cart',
        'storefront-checkout',
        'storefront-thank-you',
      ]);
      if (!storefrontRoutes.has(firstSegment)) {
        router.replace('/storefront-prototype');
      }
      return;
    }

    if (isPlatformAdminHost) {
      const platformAdminRoutes = new Set(['platform-admin', 'platform-admin-login']);
      if (!platformAdminRoutes.has(firstSegment)) {
        // "/" resolves to the (tabs) home route, so a bare console.fyll.app visit arrives as ['(tabs)'], not ''.
        const isBareVisit = firstSegment === '' || firstSegment === 'login'
          || (firstSegment === '(tabs)' && (secondSegment === '' || secondSegment === 'index'));
        if (isBareVisit) {
          // Bare console.fyll.app visit — send to the admin login/dashboard.
          router.replace(isAuthenticated ? '/platform-admin' : '/platform-admin-login');
        } else if (typeof window !== 'undefined') {
          // A regular business/staff route (e.g. a stale or misconfigured
          // /login?access=... invite link) landing on the console subdomain
          // must never be swallowed into the platform-admin login — bounce
          // it back to the real app domain with the full path/query intact,
          // rather than silently forcing the visitor into an admin-only screen.
          window.location.href = `${FYLL_DASHBOARD_APP_ORIGIN}${window.location.pathname}${window.location.search}`;
        }
      } else if (isAuthenticated && firstSegment === 'platform-admin-login') {
        router.replace('/platform-admin');
      } else if (!isAuthenticated && firstSegment === 'platform-admin') {
        router.replace('/platform-admin-login');
      }
      return;
    }

    if (isPartnerPortalHost) {
      const partnerPortalRoutes = new Set(['login', 'partner', 'partner-login', 'partner-invite']);
      if (!partnerPortalRoutes.has(firstSegment)) {
        router.replace('/login');
      }
      return;
    }

    if (!isAuthenticated && !inPublicRoute) {
      if (segments[0] === 'platform-admin') {
        router.replace('/platform-admin-login');
      } else if (firstSegment === '') {
        // Fyll Services goes straight to its login; lite.fyll.app to the free sign-up; the start page is about Fyll Ops.
        router.replace(isOnServicesHost() ? '/login' : isOnLiteHost() ? '/get-started' : '/start');
      } else {
        const isWooCommerceConnectRoute = firstSegment === 'woocommerce' && secondSegment === 'connect';
        // Pages that WhatsApp, push and email alerts link to: after signing in, open them instead of Home.
        const isAlertLinkRoute = ['storefront-payment', 'order', 'case', 'task', 'customer', 'social-checkout', 'quote', 'invoice', 'return', 'expense'].includes(firstSegment);
        const returnTo = (isWooCommerceConnectRoute || isAlertLinkRoute) && Platform.OS === 'web' && typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : '';
        if (isWooCommerceConnectRoute && Platform.OS === 'web' && typeof window !== 'undefined') {
          try {
            const searchParams = new URLSearchParams(window.location.search);
            const storeUrl = searchParams.get('store_url') || searchParams.get('storeUrl') || searchParams.get('site_url') || searchParams.get('siteUrl') || '';
            const returnUrl = searchParams.get('return_url') || searchParams.get('returnUrl') || '';
            if (storeUrl || returnUrl) {
              window.sessionStorage.setItem(WOO_CONNECT_SESSION_KEY, JSON.stringify({
                storeUrl,
                storeName: searchParams.get('store_name') || searchParams.get('storeName') || searchParams.get('site_name') || searchParams.get('siteName') || '',
                adminEmail: searchParams.get('admin_email') || searchParams.get('adminEmail') || '',
                merchantId: searchParams.get('merchant_id') || searchParams.get('merchantId') || '',
                returnUrl,
              }));
            }
          } catch {
            // Best-effort preservation for the WooCommerce connect handoff.
          }
        }
        router.replace(returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : '/login');
      }
    } else if (isAuthenticated && segments[0] === 'login') {
      const returnTo = Platform.OS === 'web' && typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('returnTo')
        : null;
      router.replace(returnTo?.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/(tabs)');
    } else if (isAuthenticated && segments[0] === 'platform-admin-login') {
      router.replace('/platform-admin');
    } else if (isAuthenticated && !isLoadingBusinessSettings && !inPublicRoute) {
      const protectedRoute = firstSegment === '(tabs)' ? secondSegment : firstSegment;
      const routeFeature = ROUTE_FEATURES[protectedRoute];
      if (routeFeature && !isBusinessFeatureEnabled(featureAccess, routeFeature)) {
        router.replace('/settings');
      } else if (protectedRoute === 'woocommerce-settings' && !isBusinessFeatureEnabled(featureAccess, 'additionalIntegrations')) {
        router.replace('/settings');
      }
    }
  }, [featureAccess, firstSegment, inPublicRoute, isAuthenticated, isCustomerPortalHost, isDeliveryConfirmationHost, isPaymentHost, portalHostname, isLegacyMainAppHost, isLegacyPublicRoute, isLoadingBusinessSettings, isNavigationReady, isPartnerPortalHost, isPlatformAdminHost, isReturnsHost, isStorefrontHost, router, secondSegment, segments]);

  if (!isHydrated || !hasHiddenNativeSplash) {
    // Same frame as the native launch screen, so hiding it never flashes a blank screen.
    return <LaunchSplash ready={false} />;
  }

  // Detail pages outside the tabs keep the web side menu, like every other page. Pages that draw their own
  // sidebar (Returns, Cases area lists, case/return detail, new order…) are not listed here.
  const withGlobalSidebar = (routeName: string) => (
    Platform.OS === 'web'
    && isDesktop
    && isAuthenticated
    && !inPublicRoute
    && (GLOBAL_SIDEBAR_ROUTES.has(routeName) || (routeName.startsWith('insights/') && routeName !== 'insights/partner-jobs'))
  );

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <RootErrorBoundary>
        <Stack
          screenLayout={({ route, children }) =>
            isSwitchingBusiness || (isCustomerPortalHost && !isCustomerPortalRoute(route.name, portalHostname))
              ? <View style={{ flex: 1, backgroundColor: colors.bg.primary, alignItems: 'center', justifyContent: 'center' }}>
                  {isSwitchingBusiness && <Text style={{ color: colors.text.primary }}>Switching business…</Text>}
                </View>
              : withGlobalSidebar(route.name)
                ? <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg.primary }}>
                    <DesktopSidebar />
                    <View style={{ flex: 1 }}>{children}</View>
                  </View>
                : children
          }
          screenOptions={{
            animation: 'none',
            contentStyle: { backgroundColor: colors.bg.primary },
          }}
        >
          <Stack.Screen name="dashboard" options={{ headerShown: false }} />
          <Stack.Screen name="start" options={{ headerShown: false }} />
          <Stack.Screen name="get-started" options={{ headerShown: false }} />
          <Stack.Screen name="lite-products" options={{ headerShown: false }} />
          <Stack.Screen name="request-invite" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="console-signin" options={{ headerShown: false }} />
          <Stack.Screen name="platform-admin-login" options={{ headerShown: false }} />
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
          <Stack.Screen name="track" options={{ headerShown: false }} />
          <Stack.Screen name="confirm-delivery" options={{ headerShown: false }} />
          <Stack.Screen name="order-tracking" options={{ headerShown: false }} />
          <Stack.Screen name="start-return" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/index" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/confirm-delivery" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/confirm-delivery/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/order-tracking" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/order-tracking/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/start-return" options={{ headerShown: false }} />
          <Stack.Screen name="checkout" options={{ headerShown: false }} />
          <Stack.Screen name="reset-password" options={{ headerShown: false }} />
          <Stack.Screen name="account-disabled" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/checkout/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/bill/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/pay" options={{ headerShown: false }} />
          <Stack.Screen name="social-checkout/new" options={{ headerShown: false, presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }} />
          <Stack.Screen name="social-checkout/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="quote/new" options={{ headerShown: false }} />
          <Stack.Screen name="quote/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="invoice/new" options={{ headerShown: false }} />
          <Stack.Screen name="invoice/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="invoice/send" options={{ headerShown: false }} />
          <Stack.Screen name="invoice/check" options={{ headerShown: false }} />
          <Stack.Screen name="invoice/paid" options={{ headerShown: false }} />
          <Stack.Screen name="invoice/money" options={{ headerShown: false }} />
          <Stack.Screen name="invoice/search" options={{ headerShown: false }} />
          <Stack.Screen name="invoice/pdf" options={{ headerShown: false }} />
          <Stack.Screen name="services-setup" options={{ headerShown: false }} />
          <Stack.Screen name="q/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="quotes/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/quotes/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="[businessSlug]/quote/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="storefront-payment/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="payment-accounts" options={{ headerShown: false }} />
          <Stack.Screen name="fyll-pay-qr" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
          <Stack.Screen name="new-order" options={{ headerShown: false }} />
          <Stack.Screen name="new-product" options={{ headerShown: false }} />
          <Stack.Screen name="new-service" options={{ headerShown: false }} />
          <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', headerShown: false }} />
          <Stack.Screen name="order/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="order-edit/[id]" options={{ presentation: 'modal', headerShown: false }} />
          <Stack.Screen name="case/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="cases" options={{ headerShown: false }} />
          <Stack.Screen name="product/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="customer/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="expense/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="procurement/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="product-variables" options={{ headerShown: false }} />
          <Stack.Screen name="product-options" options={{ headerShown: false }} />
          <Stack.Screen name="category-manager" options={{ headerShown: false }} />
          <Stack.Screen name="label-print" options={{ headerShown: false }} />
          <Stack.Screen name="fyll-print" options={{ headerShown: false }} />
          <Stack.Screen name="partners" options={{ headerShown: false }} />
          <Stack.Screen name="partner-bills/[billId]" options={{ headerShown: false }} />
          <Stack.Screen name="partner/[token]" options={{ headerShown: false }} />
          <Stack.Screen name="partner-login" options={{ headerShown: false }} />
          <Stack.Screen name="partner-invite/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="returns" options={{ headerShown: false }} />
          <Stack.Screen name="replacements" options={{ headerShown: false }} />
          <Stack.Screen name="case-refunds" options={{ headerShown: false }} />
          <Stack.Screen name="return/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="fulfillment-pipeline" options={{ headerShown: false }} />
          <Stack.Screen name="preorders" options={{ headerShown: false }} />
          <Stack.Screen name="order-label-preview" options={{ headerShown: false }} />
          <Stack.Screen name="ai-order" options={{ headerShown: false }} />
          <Stack.Screen name="ai-case" options={{ headerShown: false }} />
          <Stack.Screen name="team" options={{ headerShown: false }} />
          <Stack.Screen name="task/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="restock" options={{ headerShown: false }} />
          <Stack.Screen name="add-team-member" options={{ headerShown: false }} />
          <Stack.Screen name="import-products" options={{ headerShown: false }} />
          <Stack.Screen name="import-customers" options={{ headerShown: false }} />
          <Stack.Screen name="import-orders" options={{ headerShown: false }} />
          <Stack.Screen name="import-ai" options={{ headerShown: false }} />
          <Stack.Screen name="insights/today" options={{ headerShown: false }} />
          <Stack.Screen name="insights/sales" options={{ headerShown: false }} />
          <Stack.Screen name="insights/orders" options={{ headerShown: false }} />
          <Stack.Screen name="insights/customers" options={{ headerShown: false }} />
          <Stack.Screen name="insights/refunds" options={{ headerShown: false }} />
          <Stack.Screen name="insights/locations" options={{ headerShown: false }} />
          <Stack.Screen name="insights/platforms" options={{ headerShown: false }} />
          <Stack.Screen name="insights/logistics" options={{ headerShown: false }} />
          <Stack.Screen name="insights/addons" options={{ headerShown: false }} />
          <Stack.Screen name="insights/services" options={{ headerShown: false }} />
          <Stack.Screen name="insights/partner-jobs" options={{ headerShown: false }} />
          <Stack.Screen name="insights/partner-services" options={{ headerShown: false }} />
          <Stack.Screen name="insights/partner-bills" options={{ headerShown: false }} />
          <Stack.Screen name="switch-business" options={{ headerShown: false }} />
          <Stack.Screen name="credit/new" options={Platform.OS === 'web' ? { headerShown: false, presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } } : { headerShown: false }} />
          <Stack.Screen name="credit/[customerId]" options={{ headerShown: false }} />
          <Stack.Screen name="business-settings" options={{ headerShown: false }} />
          <Stack.Screen name="pickup-settings" options={{ headerShown: false }} />
          <Stack.Screen name="storefront-settings" options={{ headerShown: false }} />
          <Stack.Screen name="order-automation" options={{ headerShown: false }} />
          <Stack.Screen name="email-settings" options={{ headerShown: false }} />
          <Stack.Screen name="account-settings" options={{ headerShown: false }} />
          <Stack.Screen name="warehouse-settings" options={{ headerShown: false }} />
          <Stack.Screen name="woocommerce/connect" options={{ headerShown: false }} />
          <Stack.Screen name="platform-admin" options={{ headerShown: false }} />
          <Stack.Screen name="pdf-viewer" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
          <Stack.Screen name="debug-env" options={{ headerShown: false }} />
          <Stack.Screen name="debug-info" options={{ headerShown: false }} />
          <Stack.Screen name="debug-business" options={{ headerShown: false }} />
          <Stack.Screen name="debug-seed-fyll-checkout" options={{ headerShown: false }} />
          <Stack.Screen name="supabase-check" options={{ headerShown: false }} />
        </Stack>
        <RootMobileBottomNav visible={showRootMobileBottomNav} variant={firstSegment === 'fyll-print' ? 'focus' : (firstSegment === 'partners' || firstSegment === 'partner-bills' || (firstSegment === 'insights' && secondSegment?.startsWith('partner'))) ? 'partners' : firstSegment === 'insights' ? 'business' : 'full'} />
        {showServicesHostNotice ? <ServicesHostNotice /> : null}
        {showGlobalFloatingActions && !isServices ? <GlobalFloatingActions /> : null}
        <WhatsNewModal state={isFyllConsole || (isServices && whatsNew.state?.mode !== 'update') ? null : whatsNew.state} onDismiss={whatsNew.dismiss} onUpdate={whatsNew.applyUpdate} />
        <PrinterSettingsSheet />
        {isAuthenticated && !isFyllConsole ? <SwitchBusinessModal /> : null}
        <DirectPrintHost />
        <LaunchSplash ready />
      </RootErrorBoundary>
    </ThemeProvider>
  );
}



export default function RootLayout() {
  const colorScheme = useColorScheme();
  // Public Sans is the Fyll font for all text and headings (buttons use Bricolage SemiBold).
  usePublicSansFonts({ PublicSans_300Light, PublicSans_400Regular, PublicSans_500Medium, PublicSans_600SemiBold, PublicSans_700Bold, PublicSans_800ExtraBold });
  // Button labels and headings across Ops use Bricolage; the web loads it in +html, the apps need it here.
  useBricolageFonts({ BricolageGrotesque_400Regular, BricolageGrotesque_500Medium, BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold });

  // On phones, tell React Query when the app goes to the background so background polling pauses (the browser
  // does this for web tabs already).
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => subscription.remove();
  }, []);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | null>(null);
  const [notificationPromptDismissed, setNotificationPromptDismissed] = useState(false);
  const segments = useSegments();
  const inPublicRoute = PUBLIC_ROUTE_SEGMENTS.has(segments[0] ?? '');
  const isPartnerPortalNotificationContext = Platform.OS === 'web' && (
    (typeof window !== 'undefined' && isPartnerPortalHostname((window.location?.hostname ?? ''))) ||
    segments[0] === 'partner' ||
    segments[0] === 'partner-login' ||
    segments[0] === 'partner-invite'
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    let externalSwitch = false;
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
    const pause = () => {
      if (externalSwitch) return;
      externalSwitch = true;
      useBusinessSwitcherStore.setState({ isSwitching: true });
      void queryClient.cancelQueries();
      void beginWorkspaceTransition().catch(() => undefined);
      // If the switching tab closes unexpectedly, reload into normal session validation.
      recoveryTimer = setTimeout(() => window.location.replace('/'), 31000);
    };
    const listener = (event: StorageEvent) => {
      if (event.key !== BUSINESS_SWITCH_EVENT) return;
      if (isAnotherTabSwitching()) pause();
      else if (externalSwitch) window.location.replace('/');
    };
    window.addEventListener('storage', listener);
    if (isAnotherTabSwitching()) pause();
    return () => {
      window.removeEventListener('storage', listener);
      if (recoveryTimer) clearTimeout(recoveryTimer);
    };
  }, []);

  useSupabaseSync();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const businessId = useAuthStore((s) => s.businessId);
  const currentUserId = useAuthStore((s) => s.currentUser?.id ?? null);
  const { isReady, promptForPermission, setUserTag, tagWithBusinessId, loginUser, logoutUser } = useWebPushNotifications();
  useExpoPushRegistration(isAuthenticated ? currentUserId : null, isAuthenticated ? businessId : null);

  useEffect(() => {
    if (!isReady) return;

    if (isPartnerPortalNotificationContext) {
      return;
    }

    if (!isAuthenticated) {
      logoutUser();
      return;
    }
    // Link this device/browser to the Supabase user ID in OneSignal
    // so push notifications can be delivered to specific users
    if (currentUserId) {
      loginUser(currentUserId);
      setUserTag('user_id', currentUserId);
    }
    if (businessId) {
      tagWithBusinessId(businessId);
    }
  }, [isReady, isAuthenticated, businessId, currentUserId, isPartnerPortalNotificationContext, setUserTag, tagWithBusinessId, loginUser, logoutUser]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !('Notification' in window)) return;
    setNotificationPermission(window.Notification.permission);
    // Closing the prompt hides it for good on this browser (notifications are allowed per browser).
    let dismissedPrompt = false;
    try { dismissedPrompt = window.localStorage.getItem('fyll-notification-prompt-dismissed') === '1'; } catch { /* private mode */ }
    setNotificationPromptDismissed(dismissedPrompt);
  }, [isAuthenticated, isReady]);

  const showNotificationPrompt = Platform.OS === 'web'
    && isAuthenticated
    && isReady
    && !inPublicRoute
    && !isPartnerPortalNotificationContext
    && notificationPermission === 'default'
    && !notificationPromptDismissed;

  const handleEnableNotifications = async () => {
    const granted = await promptForPermission();
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotificationPermission(window.Notification.permission);
    } else if (granted) {
      setNotificationPermission('granted');
    }
  };

  const dismissNotificationPrompt = () => {
    setNotificationPromptDismissed(true);
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('fyll-notification-prompt-dismissed', '1'); } catch { /* private mode */ }
    }
  };

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider initialMetrics={Platform.OS === 'web' ? webInitialMetrics : initialWindowMetrics}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <KeyboardProvider>
            <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
            {isPartnerPortalNotificationContext ? null : <AppIconBadge />}
            <RootLayoutNav colorScheme={colorScheme} />
          </KeyboardProvider>
        </GestureHandlerRootView>
        {/* Fyll Services: a window asking to allow payment notifications. Fyll Ops: the corner card. */}
        <NotificationAsk
          show={showNotificationPrompt}
          onEnable={handleEnableNotifications}
          onDismiss={dismissNotificationPrompt}
          fallback={(
          <View
            style={{
              position: 'absolute',
              right: 20,
              bottom: 24,
              width: 360,
              maxWidth: '90%',
              padding: 16,
              borderRadius: 18,
              backgroundColor: colorScheme === 'dark' ? '#1C1C1C' : '#FFFFFF',
              borderWidth: 1,
              borderColor: colorScheme === 'dark' ? 'rgba(255,255,255,0.10)' : '#E7E7E2',
              shadowColor: '#000000',
              shadowOpacity: 0.18,
              shadowRadius: 28,
              shadowOffset: { width: 0, height: 12 },
              elevation: 20,
              zIndex: 1000,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DCEC3F' }}>
                <Bell size={19} color="#252900" strokeWidth={2.3} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: colorScheme === 'dark' ? '#F4F4EF' : '#171717', fontSize: 15, fontWeight: '700' }}>Never miss an update</Text>
                <Text style={{ color: colorScheme === 'dark' ? '#A9A9A2' : '#6F706A', fontSize: 13, lineHeight: 18, marginTop: 4 }}>Enable alerts for new orders, payments, tasks and team activity.</Text>
              </View>
              <Pressable accessibilityLabel="Dismiss notification prompt" onPress={dismissNotificationPrompt} hitSlop={8} style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} color={colorScheme === 'dark' ? '#A9A9A2' : '#6F706A'} strokeWidth={2.2} />
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <Pressable onPress={dismissNotificationPrompt} style={{ height: 38, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colorScheme === 'dark' ? '#C7C7C0' : '#555650', fontSize: 13, fontWeight: '600' }}>Not now</Text>
              </Pressable>
              <Pressable onPress={() => { void handleEnableNotifications(); }} style={{ height: 38, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DCEC3F' }}>
                <Text style={{ color: '#252900', fontSize: 13, fontWeight: '700' }}>Enable notifications</Text>
              </Pressable>
            </View>
          </View>
          )}
        />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
