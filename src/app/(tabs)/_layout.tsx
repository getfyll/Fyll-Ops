
import { getNavGlass } from '@/lib/nav-glass';
import { FYLL_LIME, FYLL_LIME_INK } from '@/components/payments/payments-ui';
import React, { useEffect, useMemo, useState } from 'react';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { View, Text, Platform, StyleSheet } from 'react-native';
import { PlatformPressable } from '@react-navigation/elements';
import { BlurView } from 'expo-blur';
import { FocusBottomNav } from '@/components/FocusBottomNav';
import { useBusinessNavItems } from '@/lib/useBusinessNavItems';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LayoutDashboard, Package, ShoppingCart, MoreHorizontal, BarChart3, CalendarDays, FileText, Plus, Receipt, Users, Briefcase, NotebookPen, MessageSquare, TrendingUp, ListTodo, Wallet } from 'lucide-react-native';
import { useThemeColors } from '@/lib/theme';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { DesktopSidebar } from '@/components/DesktopSidebar';
import useAuthStore, { ROLE_PERMISSIONS } from '@/lib/state/auth-store';
import { useQuery } from '@tanstack/react-query';
import { collaborationData } from '@/lib/supabase/collaboration';
import { isTeamThreadEntityId } from '@/lib/team-threads';
import useFyllStore from '@/lib/state/fyll-store';
import { storage } from '@/lib/storage';
import { canShowFinanceNavigation } from '@/lib/finance-access';
import { isBusinessFeatureEnabled } from '@/lib/feature-access';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { useIsServices } from '@/lib/services-api';
import { useServicesSetup } from '@/lib/services-setup';
import { getTabBarStyle, shouldHideMobileTabBar, useMobileNavMetrics } from '@/lib/tab-bar-style';
import { supabaseData } from '@/lib/supabase/data';
import { POLL_MS } from '@/lib/polling';
import { PrintQueuePill } from '@/components/labels/PrintQueuePill';
// The same copy expo-router's Tabs uses (bun.lock keeps it under expo-router), so its props and contexts match.
import { BottomTabBar } from 'expo-router/node_modules/@react-navigation/bottom-tabs';
import { PlusToClose, ServicesNewMenu } from '@/components/services/ServicesNewMenu';

const ORDERS_TAB_BADGE_SEEN_KEY_PREFIX = 'orders-tab-badge-seen';
const getOrdersTabBadgeSeenKey = (businessId: string) =>
  `${ORDERS_TAB_BADGE_SEEN_KEY_PREFIX}:${businessId}`;

function TabBarIcon({
  Icon,
  color,
  focused,
  label,
  isMobile,
  offsetY = 0,
}: {
  Icon: React.ComponentType<{ size: number; color: string; strokeWidth: number }>;
  color: string;
  focused: boolean;
  label: string;
  isMobile: boolean;
  offsetY?: number;
}) {
  const nav = useMobileNavMetrics();
  if (isMobile) {
    // Active tab: Fyll lime pill with a dark icon and name. The name sits under the icon and may run a little
    // wider than the icon's box (and shrinks to fit on phones), so long names like "Customers" aren't cut off.
    const tint = focused ? FYLL_LIME_INK : color;
    const boxWidth = nav.isLarge ? 66 : 50;
    const labelWidth = boxWidth + 14;
    return (
      <View style={{ width: boxWidth, height: nav.isLarge ? 64 : 50, alignItems: 'center', justifyContent: 'center' }}>
        {focused ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: -3,
              right: -12,
              bottom: -3,
              left: -12,
              borderRadius: 999,
              backgroundColor: FYLL_LIME,
            }}
          />
        ) : null}
        <View style={{ alignItems: 'center', gap: 3, transform: [{ translateY: offsetY }] }}>
          <Icon size={nav.iconSize - 1} color={tint} strokeWidth={focused ? 2.5 : 2} />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            allowFontScaling={false}
            style={{
              width: labelWidth,
              marginHorizontal: -(labelWidth - boxWidth) / 2,
              textAlign: 'center',
              color: tint,
              fontSize: nav.labelSize,
              lineHeight: nav.labelLineHeight,
              fontWeight: focused ? '600' : '500',
              letterSpacing: -0.1,
            }}
          >
            {label}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      className="items-center justify-center"
      style={{
        width: 50,
        height: 32,
        marginTop: 1,
      }}
    >
      <View style={{ transform: [{ translateY: offsetY }] }}>
        <Icon size={23} color={color} strokeWidth={focused ? 2.5 : 2} />
      </View>
    </View>
  );
}

function FloatingTabBarBackground({ isDark }: { isDark: boolean }) {
  // Same glass as the Fyll Print nav (src/lib/nav-glass.ts): outline, see-through fill, blur and a lit rim.
  const glass = getNavGlass(!isDark);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, glass.surface]}>
      <BlurView intensity={glass.blurIntensity} tint={glass.tint} style={{ flex: 1 }} />
      <View style={glass.rim} />
    </View>
  );
}

export default function TabLayout() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { isDesktop, isMobile, isTablet } = useBreakpoint();
  const currentUser = useAuthStore((s) => s.currentUser);
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const isOfflineMode = useAuthStore((s) => s.isOfflineMode);
  const [ordersTabSeenAt, setOrdersTabSeenAt] = useState(0);
  const userRole = currentUser?.role ?? 'staff';
  const { featureAccess, isLite: isLiteMode } = useBusinessSettings();
  // Fyll Services (bookings) and Fyll Lite each show four places; Services wins if both are on.
  const isServices = useIsServices();
  // Invoices are always there; turning bookings on adds Bookings, and the + then asks booking or invoice.
  const { setup: servicesSetup } = useServicesSetup();
  const servicesBookings = isServices && servicesSetup.bookings;
  const servicesInvoices = isServices && !servicesSetup.bookings;
  const isLite = isLiteMode && !isServices;
  const isSimple = isLite || isServices;
  const canViewInsights = (ROLE_PERMISSIONS[userRole]?.canViewInsights ?? false) && isBusinessFeatureEnabled(featureAccess, 'insights');
  const canViewFinance = canShowFinanceNavigation(userRole) && isBusinessFeatureEnabled(featureAccess, 'finance');
  // Payments is a core page: it stays available even when Social Checkout is switched off.
  const canViewPayments = true;
  const canViewThreads = isBusinessFeatureEnabled(featureAccess, 'threads');
  const canViewTasks = isBusinessFeatureEnabled(featureAccess, 'tasks');
  const threadCountsQuery = useQuery({
    queryKey: ['collaboration-thread-counts', businessId, 'order'],
    enabled: Boolean(businessId) && !isOfflineMode,
    queryFn: () => collaborationData.getUnreadNotificationCountsByEntity(businessId!, 'order'),
    refetchInterval: POLL_MS.badges,
  });
  const teamThreadCountsQuery = useQuery({
    queryKey: ['collaboration-thread-counts', businessId, 'case'],
    enabled: Boolean(businessId) && !isOfflineMode,
    queryFn: () => collaborationData.getUnreadNotificationCountsByEntity(businessId!, 'case'),
    refetchInterval: POLL_MS.badges,
  });
  const taskThreadCountsQuery = useQuery({
    queryKey: ['collaboration-thread-counts', businessId, 'task'],
    enabled: Boolean(businessId) && !isOfflineMode,
    queryFn: () => collaborationData.getUnreadNotificationCountsByEntity(businessId!, 'task'),
    refetchInterval: POLL_MS.badges,
  });
  useQuery({
    queryKey: ['collaboration-order-threads', businessId],
    enabled: Boolean(businessId) && canViewThreads && !isOfflineMode,
    queryFn: () => collaborationData.listThreadsByEntityType(businessId!, 'order'),
    staleTime: 30_000,
    refetchInterval: POLL_MS.badges,
    refetchOnWindowFocus: false,
  });
  useQuery({
    queryKey: ['collaboration-team-threads', businessId],
    enabled: Boolean(businessId) && canViewThreads && !isOfflineMode,
    queryFn: () => collaborationData.listThreadsByEntityType(businessId!, 'case'),
    staleTime: 30_000,
    refetchInterval: POLL_MS.badges,
    refetchOnWindowFocus: false,
  });
  useQuery({
    queryKey: ['shared-payments', businessId],
    enabled: Boolean(businessId) && canViewPayments && !isOfflineMode,
    queryFn: async () => {
      const rows = await supabaseData.fetchCollection<{ source?: string }>('payments', businessId!);
      return rows
        .map((row) => row.data)
        .filter((payment) => ['storefront', 'fyll_checkout'].includes(payment.source?.trim().toLowerCase() ?? ''));
    },
    staleTime: 30_000,
    refetchInterval: POLL_MS.payments,
    refetchOnWindowFocus: false,
  });
  const totalUnreadThreads = useMemo(() => {
    const orderCounts = threadCountsQuery.data ?? {};
    const teamCaseCounts = teamThreadCountsQuery.data ?? {};
    const orderTotal = Object.values(orderCounts).reduce((sum, count) => sum + count, 0);
    const teamTotal = Object.entries(teamCaseCounts).reduce((sum, [entityId, count]) => {
      return isTeamThreadEntityId(entityId) ? sum + count : sum;
    }, 0);
    return orderTotal + teamTotal;
  }, [teamThreadCountsQuery.data, threadCountsQuery.data]);
  const totalUnreadTaskThreads = useMemo(() => {
    const taskCounts = taskThreadCountsQuery.data ?? {};
    return Object.values(taskCounts).reduce((sum, count) => sum + count, 0);
  }, [taskThreadCountsQuery.data]);

  const orders = useFyllStore((s) => s.orders);

  useEffect(() => {
    let isCancelled = false;

    if (!businessId) {
      setOrdersTabSeenAt(0);
      return;
    }

    void storage.getItem(getOrdersTabBadgeSeenKey(businessId)).then((value) => {
      if (isCancelled) return;
      const parsed = Number(value ?? '0');
      setOrdersTabSeenAt(Number.isFinite(parsed) ? parsed : 0);
    }).catch(() => {
      if (isCancelled) return;
      setOrdersTabSeenAt(0);
    });

    return () => {
      isCancelled = true;
    };
  }, [businessId]);

  useEffect(() => {
    if (!businessId) return;
    if (!/^\/orders(?:\/|$)/.test(pathname)) return;

    const seenAt = Date.now();
    setOrdersTabSeenAt((previous) => Math.max(previous, seenAt));
    void storage.setItem(getOrdersTabBadgeSeenKey(businessId), String(seenAt));
  }, [businessId, pathname]);

  const newOrdersCount = useMemo(() => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return orders.filter((o) => {
      const createdAtMs = new Date(o.createdAt).getTime();
      if (!Number.isFinite(createdAtMs)) return false;
      return createdAtMs > cutoff && createdAtMs > ordersTabSeenAt;
    }).length;
  }, [orders, ordersTabSeenAt]);

  const isWeb = Platform.OS === 'web';
  const noWebFocusStyle = isWeb ? ({ outlineStyle: 'none', outlineWidth: 0, outlineColor: 'transparent' } as any) : null;

  // On desktop, show sidebar instead of bottom tabs
  // Fyll Lite has four places: Bills, Orders, Customers and More. Customers is a main tab there, so the bar stays.
  const isSimpleCustomers = isSimple && /^\/customers\/?$/.test(pathname);
  const hideMobileTabBar = isMobile && !isSimpleCustomers && shouldHideMobileTabBar(pathname);
  const tabBarStyle = hideMobileTabBar
    ? { display: 'none' as const }
    : getTabBarStyle(colors, isDesktop, isMobile, insets.bottom);
  const isDark = colors.text.primary === '#FFFFFF';
  const navMetrics = useMobileNavMetrics();
  // Fyll Services with bookings: the + opens a small New booking / New invoice menu above the bar.
  const [newOpen, setNewOpen] = useState<boolean>(false);
  useEffect(() => { setNewOpen(false); }, [pathname]);
  const newMenuBottom = 28 + Math.max(14, insets.bottom + 6) + navMetrics.barHeight + 12;

  // Finance, Insights and Customers share one small nav: a round Home button and a pill with the three of them.
  const businessPath = pathname.split('?')[0]?.replace(/\/+$/, '') ?? '';
  const showBusinessNav = isMobile && !isSimple && (businessPath === '/finance' || businessPath === '/insights' || businessPath.startsWith('/insights/') || businessPath === '/customers');
  const businessNavKey = businessPath === '/finance' ? 'finance' : (businessPath === '/insights' || businessPath.startsWith('/insights/')) ? 'insights' : businessPath === '/customers' ? 'customers' : null;
  const businessNavItems = useBusinessNavItems(businessNavKey);

  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      {/* Desktop Sidebar */}
      {isDesktop && <DesktopSidebar />}

      {/* Main Content with Tabs */}
      <View style={{ flex: 1 }}>
        <Tabs
          // The menu is drawn here, under the bar and over the page, so the bar (and its ×) stays on top.
          tabBar={(props) => (
            <>
              {servicesBookings && isMobile ? (
                <ServicesNewMenu
                  open={newOpen}
                  onClose={() => setNewOpen(false)}
                  onPick={(path) => { setNewOpen(false); router.push(path as never); }}
                  bottom={newMenuBottom}
                  side={navMetrics.sideInset}
                />
              ) : null}
              <BottomTabBar {...props} />
            </>
          )}
          screenOptions={{
            sceneStyle: { backgroundColor: colors.bg.primary },
            tabBarActiveTintColor: colors.tabBar.active,
            tabBarInactiveTintColor: colors.tabBar.inactive,
            tabBarActiveBackgroundColor: 'transparent',
            tabBarInactiveBackgroundColor: 'transparent',
            tabBarShowLabel: !isMobile,
            tabBarStyle,
            tabBarBackground: () => (
              isMobile && !hideMobileTabBar ? (
                <FloatingTabBarBackground isDark={isDark} />
              ) : null
            ),
            tabBarLabelStyle: {
              fontSize: isMobile ? 10 : isWeb ? 10 : 11,
              fontWeight: '600',
              marginTop: isMobile ? -1 : isWeb ? 2 : 2,
              lineHeight: isMobile ? 14 : isWeb ? 12 : 13,
              paddingBottom: isWeb ? 0 : 0,
              height: isMobile ? undefined : isWeb ? 12 : undefined,
            },
            tabBarItemStyle: {
              paddingVertical: isWeb ? 0 : 0,
              paddingTop: isWeb ? 0 : 0,
              paddingBottom: isWeb ? 0 : 0,
              height: isMobile ? (navMetrics.isLarge ? 76 : 60) : isWeb ? 55 : undefined,
              maxHeight: isMobile ? (navMetrics.isLarge ? 76 : 60) : isWeb ? 55 : undefined,
              marginHorizontal: isMobile ? 2 : 0,
              borderRadius: isMobile ? 999 : 0,
              justifyContent: 'center',
              alignItems: 'center',
              ...(noWebFocusStyle ?? {}),
            },
            // Must be PlatformPressable (not a plain Pressable) — on web these
            // buttons render as real <a href> tags, and PlatformPressable is
            // what calls e.preventDefault() on click so React Navigation's
            // client-side routing handles it instead of the browser doing a
            // full page navigation/reload to that href.
            tabBarButton: (props: any) => (
              <PlatformPressable
                {...props}
                style={[props.style, noWebFocusStyle]}
              />
            ),
            tabBarIconStyle: {
              marginTop: 0,
              marginBottom: 0,
              height: isMobile ? (navMetrics.isLarge ? 64 : 50) : isWeb ? 32 : undefined,
            },
            headerStyle: {
              backgroundColor: colors.bg.primary,
            },
            headerTitleStyle: {
              color: colors.text.primary,
              fontSize: 18,
              fontWeight: '700',
            },
            headerShadowVisible: false,
          }}
        >
      <Tabs.Screen
        name="index"
        options={{
          title: isLite ? 'Bills' : 'Home',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={isLite ? Receipt : LayoutDashboard} color={color} focused={focused} label={isLite ? 'Bills' : 'Home'} isMobile={isMobile} />,
          headerShown: false,
        }}
      />
      {/* Fyll Services: Bookings, then a round + for a new booking. Hidden for everyone else. */}
      <Tabs.Screen
        name="bookings"
        options={{
          title: 'Bookings',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={CalendarDays} color={color} focused={focused} label="Bookings" isMobile={isMobile} />,
          headerShown: false,
          href: servicesBookings ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="new-booking"
        listeners={{ tabPress: (event) => { event.preventDefault(); setNewOpen((current) => !current); } }}
        options={{
          title: 'New',
          tabBarAccessibilityLabel: newOpen ? 'Close' : 'New booking or invoice',
          tabBarIcon: () => <PlusToClose open={newOpen} />,
          headerShown: false,
          href: servicesBookings && !isDesktop ? undefined : null,
        }}
      />
      {/* Fyll Services: Invoices always; without bookings the round + is a new invoice. */}
      <Tabs.Screen
        name="invoices"
        options={{
          title: 'Invoices',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={FileText} color={color} focused={focused} label="Invoices" isMobile={isMobile} />,
          headerShown: false,
          href: isServices ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="new-invoice"
        listeners={{ tabPress: (event) => { event.preventDefault(); router.push('/invoice/new' as never); } }}
        options={{
          title: 'New invoice',
          tabBarAccessibilityLabel: 'New invoice',
          tabBarIcon: () => (
            <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: FYLL_LIME }}>
              <Plus size={24} color={FYLL_LIME_INK} strokeWidth={2.6} />
            </View>
          ),
          headerShown: false,
          href: servicesInvoices && !isDesktop ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Orders',
          href: isServices ? null : undefined,
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={ShoppingCart} color={color} focused={focused} label="Orders" isMobile={isMobile} />,
          tabBarBadge: newOrdersCount > 0 ? (newOrdersCount > 99 ? '99+' : newOrdersCount) : undefined,
          tabBarBadgeStyle: {
            // Fyll lime with dark text: new orders are good news, so they are not drawn in alert red or blue.
            backgroundColor: '#D5E057',
            color: '#1E1E1E',
            fontSize: 10,
            fontWeight: '700',
          },
          headerShown: false,
        }}
      />
      {/* Fyll Lite on phones: a round + between Orders and Customers for a new bill. */}
      <Tabs.Screen
        name="new-bill"
        listeners={{ tabPress: (event) => { event.preventDefault(); router.push('/social-checkout/new' as never); } }}
        options={{
          title: 'New bill',
          tabBarAccessibilityLabel: 'New bill',
          tabBarIcon: () => (
            <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: FYLL_LIME }}>
              <Plus size={24} color={FYLL_LIME_INK} strokeWidth={2.6} />
            </View>
          ),
          headerShown: false,
          href: isLite && !isDesktop ? undefined : null,
        }}
      />
      {/* Fyll Lite: the credit book (people who take now and pay later). On phones it takes Customers' place in the bar. */}
      <Tabs.Screen
        name="credit"
        options={{
          title: 'Credit',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={NotebookPen} color={color} focused={focused} label="Credit" isMobile={isMobile} />,
          headerShown: false,
          href: isLite ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="inventory"
        options={{
          title: 'Inventory',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={Package} color={color} focused={focused} label="Inventory" isMobile={isMobile} />,
          headerShown: false,
          href: isSimple ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="services"
        options={{
          title: 'Services',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={Briefcase} color={color} focused={focused} label="Services" isMobile={isMobile} />,
          headerShown: false,
          // Keep Services out of bottom nav on phone + tablet; desktop uses sidebar.
          href: isMobile || isTablet || isLite ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="payments"
        options={{
          title: 'Payments',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={Wallet} color={color} focused={focused} label="Payments" isMobile={isMobile} />,
          headerShown: false,
          href: canViewPayments && !isMobile && !isTablet && !isSimple ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="deliveries"
        options={{
          title: 'Delivery',
          headerShown: false,
          href: null,
        }}
      />
      <Tabs.Screen
        name="announcements"
        options={{
          title: 'Announcements',
          headerShown: false,
          href: null,
        }}
      />
      <Tabs.Screen
        name="threads"
        options={{
          title: 'Threads',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={MessageSquare} color={color} focused={focused} label="Threads" isMobile={isMobile} />,
          href: isSimple ? null : undefined,
          tabBarBadge: totalUnreadThreads > 0 ? (totalUnreadThreads > 99 ? '99+' : totalUnreadThreads) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: '#EF4444',
            color: '#FFFFFF',
            fontSize: 10,
            fontWeight: '700',
          },
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="customers"
        options={{
          title: 'Customers',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={Users} color={color} focused={focused} label={isSimple ? 'Customers' : 'Partners'} isMobile={isMobile} />,
          headerShown: false,
          // Services with bookings on a phone: Customers lives in More, so More keeps its place in the bar.
          // Fyll Lite on a phone: Credit takes this place in the bar and Customers moves into More.
          href: (isMobile && !isSimple) || (servicesBookings && isMobile) || (isLite && isMobile) ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="insights"
        options={{
          title: 'Insights',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={BarChart3} color={color} focused={focused} label="Insights" isMobile={isMobile} />,
          headerShown: false,
          // Show on iPad/tablet and desktop, hide on phones.
          href: (isTablet || isDesktop) && canViewInsights && !isSimple ? '/insights' : null,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'More',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={MoreHorizontal} color={color} focused={focused} label="More" isMobile={isMobile} />,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="inventory-audit"
        options={{
          href: null,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="restock-requests"
        options={{
          href: null,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: 'Tasks',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={ListTodo} color={color} focused={focused} label="Tasks" isMobile={isMobile} />,
          tabBarBadge: totalUnreadTaskThreads > 0 ? (totalUnreadTaskThreads > 99 ? '99+' : totalUnreadTaskThreads) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: '#EF4444',
            color: '#FFFFFF',
            fontSize: 10,
            fontWeight: '700',
          },
          headerShown: false,
          href: canViewTasks && !isMobile && !isSimple ? '/tasks' : null,
        }}
      />
      <Tabs.Screen
        name="finance"
        options={{
          title: 'Finance',
          tabBarIcon: ({ color, focused }) => <TabBarIcon Icon={TrendingUp} color={color} focused={focused} label="Stats" isMobile={isMobile} />,
          headerShown: false,
          href: canViewFinance && !isMobile && !isTablet && !isSimple ? '/finance' : null,
        }}
      />
      <Tabs.Screen
        name="task"
        options={{
          href: null,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="two"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="fulfillment"
        options={{
          href: null,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="cases"
        options={{
          headerShown: false,
          href: null,
        }}
      />
      <Tabs.Screen
        name="settings-panel"
        options={{
          headerShown: false,
          href: null,
        }}
      />
        </Tabs>
        <PrintQueuePill />
        {showBusinessNav ? <FocusBottomNav items={businessNavItems} onHome={() => router.navigate('/(tabs)' as never)} /> : null}
      </View>
    </View>
  );
}
