import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { useFyllPrintQueueCount } from '@/lib/useFyllPrintQueueCount';
import { POLL_MS } from '@/lib/polling';
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, Platform } from 'react-native';
import { useGlobalSearchParams, usePathname, useRouter, useSegments } from 'expo-router';
import { CalendarDays, NotebookPen, LayoutDashboard, Package, ShoppingCart, MoreHorizontal, BarChart3, Users, LogOut, FileText, Briefcase, MessageSquare, ChevronsLeft, ChevronsRight, TrendingUp, TrendingDown, ChevronDown, ChevronUp, Receipt, Truck, Calculator, Settings, ListTodo, User, Banknote, Boxes, Megaphone, Printer, RotateCcw, Wallet, Link2, ClipboardCheck, ClipboardList, Building2, AlertTriangle, Repeat, QrCode, CalendarClock } from 'lucide-react-native';
import { useThemeColors } from '@/lib/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import useAuthStore, { ROLE_PERMISSIONS } from '@/lib/state/auth-store';
import useFyllStore from '@/lib/state/fyll-store';
import * as Haptics from 'expo-haptics';
import { useQuery } from '@tanstack/react-query';
import { collaborationData } from '@/lib/supabase/collaboration';
import { isTeamThreadEntityId } from '@/lib/team-threads';
import {
  canShowFinanceNavigation,
  getAllowedFinanceSections,
  getDefaultFinanceSectionForRole,
  type FinanceSection,
} from '@/lib/finance-access';
import { isBusinessFeatureEnabled, type BusinessFeatureKey } from '@/lib/feature-access';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { useServicesSetup } from '@/lib/services-setup';
import { useIsServices } from '@/lib/services-api';

import { FyllProductLockup } from '@/components/FyllLogo';
import { BusinessSwitcherMenu } from '@/components/BusinessSwitcherMenu';

type PermissionKey = keyof typeof ROLE_PERMISSIONS['admin'];

interface NavItem {
  name: string;
  href: string;
  icon: typeof LayoutDashboard;
  requiresPermission?: PermissionKey;
}

type FinanceSubKey = FinanceSection | 'calculator' | 'procurement-orders' | 'procurement-receive-goods' | 'procurement-cost-breakdown' | 'procurement-margin-tracker';

type FinanceSubItem = {
  key: FinanceSubKey;
  label: string;
  icon: typeof LayoutDashboard;
  enabled: boolean;
};

type InventorySubItem = {
  key: 'inventory-home' | 'warehouse' | 'linking' | 'audit' | 'requests';
  label: string;
  href: '/inventory' | '/inventory/warehouse' | '/inventory/linking' | '/inventory-audit' | '/restock-requests';
  icon: typeof LayoutDashboard;
  requiresWooCommerce?: boolean;
};

type AnnouncementSubItem = {
  key: 'compose' | 'setup';
  label: string;
  href: '/announcements' | '/announcements/setup';
  icon: typeof LayoutDashboard;
};

type PartnerSubItem = {
  key: 'jobs' | 'all' | 'bills' | 'issues';
  label: string;
  href: '/partners' | '/partners/all' | '/partners/bills' | '/partners/issues';
  icon: typeof LayoutDashboard;
};

const NAV_FEATURES: Partial<Record<string, BusinessFeatureKey>> = {
  '/deliveries': 'delivery',
  '/fyll-print': 'fyllPrint',
  '/returns': 'returns',
  '/announcements': 'announcements',
  '/threads': 'threads',
  '/tasks': 'tasks',
  '/cases': 'cases',
  '/insights': 'insights',
  '/finance': 'finance',
};

// Fyll Lite: the same four places as the phone app.
const liteNavItems: NavItem[] = [
  { name: 'Bills', href: '/', icon: Receipt },
  { name: 'Orders', href: '/orders', icon: ShoppingCart },
  { name: 'Credit', href: '/credit', icon: NotebookPen },
  { name: 'Customers', href: '/customers', icon: Users },
  { name: 'More', href: '/settings', icon: MoreHorizontal },
];

// Fyll Services with bookings: everything without bookings, plus the calendar and services.
const servicesNavItems: NavItem[] = [
  { name: 'Home', href: '/', icon: LayoutDashboard },
  { name: 'Calendar', href: '/bookings', icon: CalendarDays },
  { name: 'Invoices', href: '/invoices', icon: FileText },
  { name: 'Services', href: '/services', icon: Briefcase },
  { name: 'Customers', href: '/customers', icon: Users },
  { name: 'More', href: '/settings', icon: MoreHorizontal },
];

// Fyll Services without bookings: invoices and customers only.
const servicesInvoiceNavItems: NavItem[] = [
  { name: 'Home', href: '/', icon: LayoutDashboard },
  { name: 'Invoices', href: '/invoices', icon: FileText },
  { name: 'Customers', href: '/customers', icon: Users },
  { name: 'More', href: '/settings', icon: MoreHorizontal },
];

const navItems: NavItem[] = [
  { name: 'Home', href: '/', icon: LayoutDashboard },
  { name: 'Inventory', href: '/inventory', icon: Package },
  { name: 'Services', href: '/services', icon: Briefcase },
  { name: 'Orders', href: '/orders', icon: ShoppingCart },
  { name: 'Payments', href: '/payments', icon: Wallet },
  { name: 'Cases', href: '/cases', icon: FileText },
  { name: 'Returns', href: '/returns', icon: RotateCcw },
  { name: 'Threads', href: '/threads', icon: MessageSquare },
  { name: 'Delivery', href: '/deliveries', icon: Truck },
  { name: 'Partners', href: '/partners', icon: Building2 },
  { name: 'Fyll Print', href: '/fyll-print', icon: Printer },
  { name: 'Announcements', href: '/announcements', icon: Megaphone },
  { name: 'Tasks', href: '/tasks', icon: ListTodo },
  { name: 'Customers', href: '/customers', icon: Users },
  { name: 'Insights', href: '/insights', icon: BarChart3, requiresPermission: 'canViewInsights' },
  { name: 'Finance', href: '/finance', icon: TrendingUp, requiresPermission: 'canViewRevenue' },
  { name: 'More', href: '/settings', icon: MoreHorizontal },
];

const financeSubItems: FinanceSubItem[] = [
  { key: 'overview', label: 'Overview', icon: TrendingUp, enabled: true },
  { key: 'revenue', label: 'Revenue', icon: Banknote, enabled: true },
  { key: 'other-income', label: 'Other Income', icon: Banknote, enabled: true },
  { key: 'expenses', label: 'Expenses', icon: Receipt, enabled: true },
  { key: 'refunds', label: 'Refunds', icon: TrendingDown, enabled: true },
  { key: 'procurement', label: 'Procurement', icon: Truck, enabled: true },
  { key: 'procurement-orders', label: 'Orders', icon: ShoppingCart, enabled: true },
  { key: 'procurement-receive-goods', label: 'Goods Received', icon: Boxes, enabled: true },
  { key: 'procurement-cost-breakdown', label: 'Cost Breakdown', icon: BarChart3, enabled: true },
  { key: 'procurement-margin-tracker', label: 'Margin Tracker', icon: TrendingUp, enabled: true },
  { key: 'salary', label: 'Salary', icon: User, enabled: true },
  { key: 'calculator', label: 'Calculator', icon: Calculator, enabled: true },
  { key: 'settings', label: 'Settings', icon: Settings, enabled: true },
];

const inventorySubItems: InventorySubItem[] = [
  { key: 'inventory-home', label: 'Products', href: '/inventory', icon: Package },
  { key: 'linking', label: 'Linking', href: '/inventory/linking', icon: Link2, requiresWooCommerce: true },
  { key: 'warehouse', label: 'Warehouse', href: '/inventory/warehouse', icon: Boxes },
  { key: 'audit', label: 'Audit', href: '/inventory-audit', icon: ClipboardCheck },
  { key: 'requests', label: 'Requests', href: '/restock-requests', icon: ClipboardList },
];

const caseSubItems: { key: 'cases' | 'returns' | 'replacements' | 'refunds'; label: string; href: '/cases' | '/returns' | '/replacements' | '/case-refunds'; icon: typeof LayoutDashboard }[] = [
  { key: 'cases', label: 'All cases', href: '/cases', icon: FileText },
  { key: 'returns', label: 'Returns', href: '/returns', icon: RotateCcw },
  { key: 'replacements', label: 'Replacements', href: '/replacements', icon: Repeat },
  { key: 'refunds', label: 'Refunds', href: '/case-refunds', icon: Banknote },
];

const orderSubItems: { key: 'all' | 'preorders'; label: string; href: '/orders' | '/preorders'; icon: typeof LayoutDashboard }[] = [
  { key: 'all', label: 'All orders', href: '/orders', icon: ShoppingCart },
  { key: 'preorders', label: 'Pre-orders', href: '/preorders', icon: CalendarClock },
];

const paymentSubItems: { key: 'all' | 'qr'; label: string; href: '/payments' | '/fyll-pay-qr'; icon: typeof LayoutDashboard }[] = [
  { key: 'all', label: 'All payments', href: '/payments', icon: Wallet },
  { key: 'qr', label: 'Payment QR', href: '/fyll-pay-qr', icon: QrCode },
];

const announcementSubItems: AnnouncementSubItem[] = [
  { key: 'compose', label: 'Compose', href: '/announcements', icon: Megaphone },
  { key: 'setup', label: 'Setup', href: '/announcements/setup', icon: Settings },
];

const partnerSubItems: PartnerSubItem[] = [
  { key: 'jobs', label: 'Jobs', href: '/partners', icon: FileText },
  { key: 'bills', label: 'Bills', href: '/partners/bills', icon: Banknote },
  { key: 'issues', label: 'Issues', href: '/partners/issues', icon: AlertTriangle },
  { key: 'all', label: 'All partners', href: '/partners/all', icon: Users },
];
import { SettingsSidebar } from '@/components/SettingsSidebar';
import useSettingsNavStore from '@/lib/state/settings-nav-store';

export function DesktopSidebar() {
  const colors = useThemeColors();
  const navPalette = usePaymentsPalette();
  const router = useRouter();
  const pathname = usePathname();
  const segments = useSegments();
  const isInsideTabs = segments[0] === '(tabs)';
  const { section, procurementPage, announcementSection, partnerSection } = useGlobalSearchParams<{
    section?: string | string[];
    procurementPage?: string | string[];
    announcementSection?: string | string[];
    partnerSection?: string | string[];
  }>();
  const insets = useSafeAreaInsets();
  const isDark = colors.bg.primary === '#111111';

  const currentUser = useAuthStore((s) => s.currentUser);
  const { businessName, featureAccess, hasWooCommerceConnection, isLite } = useBusinessSettings();
  const isServices = useIsServices();
  const { setup: servicesSetup } = useServicesSetup();
  const expenseRequests = useFyllStore((s) => s.expenseRequests);
  const partnerJobIssues = useFyllStore((s) => s.partnerJobIssues);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const setSettingsLastPath = useSettingsNavStore((state) => state.setLastPath);
  const isSettingsRoute = pathname === '/settings' || pathname.startsWith('/settings/');
  useEffect(() => {
    if (!isSettingsRoute) setSettingsLastPath(pathname);
  }, [isSettingsRoute, pathname, setSettingsLastPath]);
  const [isFinanceMenuOpen, setIsFinanceMenuOpen] = useState(false);
  const [isInventoryMenuOpen, setIsInventoryMenuOpen] = useState(false);
  const [isAnnouncementMenuOpen, setIsAnnouncementMenuOpen] = useState(false);
  const [isPartnerMenuOpen, setIsPartnerMenuOpen] = useState(false);
  const [isCaseMenuOpen, setIsCaseMenuOpen] = useState(false);
  const [isPaymentsMenuOpen, setIsPaymentsMenuOpen] = useState(false);
  const [isOrdersMenuOpen, setIsOrdersMenuOpen] = useState(false);
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const fyllPrintQueueCount = useFyllPrintQueueCount();
  const isOfflineMode = useAuthStore((s) => s.isOfflineMode);
  const logout = useAuthStore((s) => s.logout);
  const userRole = currentUser?.role ?? 'staff';
  const canAccessFinanceNav = canShowFinanceNavigation(userRole) && isBusinessFeatureEnabled(featureAccess, 'finance');
  const allowedFinanceSections = useMemo(
    () => new Set(getAllowedFinanceSections(userRole)),
    [userRole]
  );
  const visibleFinanceSubItems = useMemo(() => {
    return financeSubItems.filter((item) => {
      if (item.key === 'calculator') return canAccessFinanceNav;
      if (item.key === 'procurement') return userRole === 'admin' && allowedFinanceSections.has('procurement');
      if (item.key === 'procurement-receive-goods') return allowedFinanceSections.has('procurement');
      if (item.key === 'procurement-orders' || item.key === 'procurement-cost-breakdown' || item.key === 'procurement-margin-tracker') return userRole === 'admin' && allowedFinanceSections.has('procurement');
      return allowedFinanceSections.has(item.key);
    });
  }, [allowedFinanceSections, canAccessFinanceNav, userRole]);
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
  const totalUnreadThreads = useMemo(() => {
    const orderCounts = threadCountsQuery.data ?? {};
    const teamCaseCounts = teamThreadCountsQuery.data ?? {};
    const orderTotal = Object.values(orderCounts).reduce((sum, count) => sum + count, 0);
    const teamTotal = Object.entries(teamCaseCounts).reduce((sum, [entityId, count]) => {
      return isTeamThreadEntityId(entityId) ? sum + count : sum;
    }, 0);
    return orderTotal + teamTotal;
  }, [teamThreadCountsQuery.data, threadCountsQuery.data]);
  const totalUnreadTasks = useMemo(() => {
    const taskCounts = taskThreadCountsQuery.data ?? {};
    return Object.values(taskCounts).reduce((sum, count) => sum + count, 0);
  }, [taskThreadCountsQuery.data]);
  const pendingExpenseRequestCount = useMemo(() => {
    if (userRole !== 'admin') return 0;
    return expenseRequests.filter((request) => request.status === 'submitted').length;
  }, [expenseRequests, userRole]);
  const openPartnerIssueCount = useMemo(() => {
    return partnerJobIssues.filter((issue) => issue.status === 'open').length;
  }, [partnerJobIssues]);

  useEffect(() => {
    if (pathname.includes('finance')) {
      setIsFinanceMenuOpen(true);
    }
    if (pathname.includes('inventory')) {
      setIsInventoryMenuOpen(true);
    }
    if (pathname.includes('announcements')) {
      setIsAnnouncementMenuOpen(true);
    }
    if (/\/(cases?|returns?|replacements|case-refunds)(\/|$)/.test(pathname.replace('/(tabs)', ''))) {
      setIsCaseMenuOpen(true);
    }
    if (/\/(orders|preorders)(\/|$)/.test(pathname.replace('/(tabs)', ''))) {
      setIsOrdersMenuOpen(true);
    }
    if (/\/(payments|fyll-pay-qr)(\/|$)/.test(pathname.replace('/(tabs)', ''))) {
      setIsPaymentsMenuOpen(true);
    }
    if (pathname.includes('partners') || pathname.includes('partner-bills')) {
      setIsPartnerMenuOpen(true);
    }
  }, [pathname]);

  const activeFinanceSection: FinanceSection = (() => {
    const currentSection = Array.isArray(section) ? section[0] : section;
    if (currentSection === 'revenue') return 'revenue';
    if (currentSection === 'other-income') return 'other-income';
    if (currentSection === 'expenses') return 'expenses';
    if (currentSection === 'refunds') return 'refunds';
    if (currentSection === 'procurement') return 'procurement';
    if (currentSection === 'costing') return 'costing';
    if (currentSection === 'salary') return 'salary';
    if (currentSection === 'settings') return 'settings';
    if (currentSection === 'overview') return 'overview';
    return getDefaultFinanceSectionForRole(userRole);
  })();
  const activeProcurementPage = Array.isArray(procurementPage) ? procurementPage[0] : procurementPage;

  const triggerTapHaptic = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const navigateToRoute = (targetRoute: string) => {
    const targetIsTab = targetRoute.startsWith('/(tabs)');

    if (targetIsTab) {
      if (isInsideTabs) {
        router.navigate(targetRoute as any);
      } else {
        // Restore the existing tab navigator rather than mounting a new copy.
        router.dismissTo(targetRoute as any);
      }
      return;
    }

    if (isInsideTabs) {
      router.push(targetRoute as any);
    } else {
      // Sidebar destinations are peers, so don't keep stacking copies of them.
      router.replace(targetRoute as any);
    }
  };

  const navigateToFinanceSection = (targetSection: FinanceSection) => {
    triggerTapHaptic();
    navigateToRoute(`/(tabs)/finance?section=${targetSection}`);
  };

  const navigateToFinanceSubItem = (targetItem: FinanceSubKey) => {
    if (targetItem === 'calculator') {
      triggerTapHaptic();
      navigateToRoute('/calculator');
      return;
    }
    if (targetItem === 'procurement' && userRole !== 'admin') {
      triggerTapHaptic();
      navigateToRoute('/(tabs)/finance?section=procurement&procurementPage=receive-goods');
      return;
    }
    if (targetItem === 'procurement-orders') {
      triggerTapHaptic();
      navigateToRoute('/(tabs)/finance?section=procurement&procurementPage=orders');
      return;
    }
    if (targetItem === 'procurement-receive-goods') {
      triggerTapHaptic();
      navigateToRoute('/(tabs)/finance?section=procurement&procurementPage=receive-goods');
      return;
    }
    if (targetItem === 'procurement-cost-breakdown') {
      triggerTapHaptic();
      navigateToRoute('/(tabs)/finance?section=procurement&procurementPage=cost-breakdown');
      return;
    }
    if (targetItem === 'procurement-margin-tracker') {
      triggerTapHaptic();
      navigateToRoute('/(tabs)/finance?section=procurement&procurementPage=margin-tracker');
      return;
    }
    navigateToFinanceSection(targetItem);
  };

  const inventoryPathname = pathname.replace('/(tabs)', '');
  const activeInventorySubKey: InventorySubItem['key'] = inventoryPathname.includes('/inventory-audit')
    ? 'audit'
    : inventoryPathname.includes('/restock-requests')
    ? 'requests'
    : inventoryPathname.includes('/inventory/warehouse')
    ? 'warehouse'
    : inventoryPathname.includes('/inventory/linking')
      ? 'linking'
    : 'inventory-home';
  const rawAnnouncementSection = Array.isArray(announcementSection) ? announcementSection[0] : announcementSection;
  const activeAnnouncementSubKey: AnnouncementSubItem['key'] = rawAnnouncementSection === 'setup' ? 'setup' : 'compose';
  const rawPartnerSection = Array.isArray(partnerSection) ? partnerSection[0] : partnerSection;
  const isPartnerRoute = pathname.includes('partners') || pathname.includes('partner-bills');
  const activePartnerSubKey: PartnerSubItem['key'] = pathname.includes('partner-bills')
    ? 'bills'
    : rawPartnerSection === 'all'
      ? 'all'
      : rawPartnerSection === 'bills'
        ? 'bills'
        : rawPartnerSection === 'issues'
          ? 'issues'
          : 'jobs';

  const handleNavigation = (href: string) => {
    triggerTapHaptic();
    const defaultFinanceSection = getDefaultFinanceSectionForRole(userRole);

    // Map routes to tab routes
    const routeMap: Record<string, string> = {
      '/': '/(tabs)',
      '/inventory': '/(tabs)/inventory',
      '/inventory/warehouse': '/(tabs)/inventory/warehouse',
      '/inventory/linking': '/(tabs)/inventory/linking',
      '/inventory-audit': '/(tabs)/inventory-audit',
      '/restock-requests': '/(tabs)/restock-requests',
      '/services': '/(tabs)/services',
      '/orders': '/(tabs)/orders',
      '/payments': '/(tabs)/payments',
      '/deliveries': '/(tabs)/deliveries',
      '/fyll-print': '/fyll-print',
      '/partners': '/partners?partnerSection=jobs',
      '/partners/all': '/partners?partnerSection=all',
      '/partners/bills': '/partners?partnerSection=bills',
      '/partners/issues': '/partners?partnerSection=issues',
      '/announcements': '/(tabs)/announcements',
      '/announcements/setup': '/(tabs)/announcements?announcementSection=setup',
      '/threads': '/(tabs)/threads',
      '/tasks': '/(tabs)/tasks',
      '/customers': '/(tabs)/customers',
      '/insights': '/(tabs)/insights',
      '/finance': `/(tabs)/finance?section=${defaultFinanceSection}`,
      '/settings': '/(tabs)/settings',
      '/cases': '/(tabs)/cases',
      '/(tabs)/cases': '/(tabs)/cases',
    };

    const targetRoute = routeMap[href] || href;
    navigateToRoute(targetRoute);
  };

  const handleLogout = async () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    await logout();
    router.replace('/login');
  };

  const sidebarWidth = isCollapsed ? 88 : 260;

  const isActive = (href: string) => {
    if (href === '/') {
      return pathname === '/' || pathname === '/(tabs)' || pathname === '/(tabs)/index';
    }
    // One invoice (/invoice/INV-1001) belongs to Invoices too.
    if (href === '/invoices') return pathname.includes('invoice');
    // Check if current path starts with the nav item href
    return pathname.includes(href.replace('/', ''));
  };

  // Settings takes over the sidebar instead of sitting beside it.
  if (isSettingsRoute && isInsideTabs && !isServices && !isLite) return <SettingsSidebar />;

  return (
    <View
      style={{
        width: sidebarWidth,
        backgroundColor: colors.bg.primary,
        borderRightWidth: 1,
        borderRightColor: colors.border.light,
        paddingTop: insets.top || 20,
        paddingBottom: insets.bottom || 20,
      }}
    >
      {/* Logo/Brand */}
      <View
        style={{
          paddingHorizontal: isCollapsed ? 12 : 18,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: colors.border.light,
          marginBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: isCollapsed ? 'center' : 'space-between',
        }}
      >
        {!isCollapsed ? (
          <FyllProductLockup label={isServices ? 'Services' : isLite ? 'Lite' : 'Ops'} dark={isDark} />
        ) : (
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: colors.bg.secondary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: colors.text.primary, fontSize: 15, fontWeight: '800' }}>
              F
            </Text>
          </View>
        )}
        <Pressable
          onPress={() => setIsCollapsed((value) => !value)}
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: colors.bg.secondary,
            borderWidth: 1,
            borderColor: colors.border.light,
            alignItems: 'center',
            justifyContent: 'center',
            marginLeft: isCollapsed ? 0 : 8,
            position: isCollapsed ? 'absolute' : 'relative',
            right: isCollapsed ? -6 : undefined,
            top: isCollapsed ? 6 : undefined,
          }}
        >
          {isCollapsed ? (
            <ChevronsRight size={15} color={colors.text.muted} strokeWidth={2.4} />
          ) : (
            <ChevronsLeft size={15} color={colors.text.muted} strokeWidth={2.4} />
          )}
        </Pressable>
      </View>

      <BusinessSwitcherMenu
        businessName={businessName?.trim() || 'Current business'}
        modeName={isServices ? 'Fyll Services' : isLite ? 'Fyll Lite' : 'Fyll Ops'}
        isCollapsed={isCollapsed}
        onLogout={() => { void handleLogout(); }}
      />

      {/* Navigation Items */}
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingVertical: 8 }}
      >
        {(isServices ? (servicesSetup.bookings ? servicesNavItems : servicesInvoiceNavItems) : isLite ? liteNavItems : navItems).map((item) => {
          const feature = NAV_FEATURES[item.href];
          if (feature && !isBusinessFeatureEnabled(featureAccess, feature)) return null;
          // Check permission if required
          if (item.href === '/finance' && !canAccessFinanceNav) return null;
          if (item.href !== '/finance' && item.requiresPermission) {
            const permissions = ROLE_PERMISSIONS[userRole];
            const hasPermission = permissions ? permissions[item.requiresPermission] : false;
            if (!hasPermission) return null;
          }

          const casesOn = isBusinessFeatureEnabled(featureAccess, 'cases');
          const returnsOn = isBusinessFeatureEnabled(featureAccess, 'returns');
          // Returns lives under Cases in the open sidebar (it stays its own icon when collapsed or if Cases is off).
          if (item.href === '/returns' && casesOn && !isCollapsed) return null;
          const active = isActive(item.href)
            || (item.href === '/finance' && pathname.includes('calculator'))
            || (item.href === '/payments' && pathname.startsWith('/fyll-pay-qr'))
            || (item.href === '/orders' && pathname.startsWith('/preorders'));
          const Icon = item.icon;
          const activeBg = navPalette.nudgeBg;
          const activeFg = navPalette.limeOnSurface;
          const navBadgeCount = item.href === '/threads'
            ? totalUnreadThreads
            : item.href === '/tasks'
              ? totalUnreadTasks
              : item.href === '/fyll-print'
                ? fyllPrintQueueCount
                : 0;

          if (item.href === '/inventory' && !isCollapsed) {
            return (
              <View key={item.href} style={{ marginHorizontal: 12, marginVertical: 2 }}>
                <Pressable
                  onPress={() => {
                    if (active) {
                      if (activeInventorySubKey !== 'inventory-home') {
                        setIsInventoryMenuOpen(true);
                        handleNavigation('/inventory');
                        return;
                      }
                      setIsInventoryMenuOpen((previous) => !previous);
                      return;
                    }
                    setIsInventoryMenuOpen(true);
                    handleNavigation('/inventory');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: active ? navPalette.nudgeBg : 'transparent',
                  }}
                >
                  <View
                    style={{
                      width: 22,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 12,
                    }}
                  >
                    <Icon
                      size={17}
                      color={active ? navPalette.limeOnSurface : colors.text.tertiary}
                      strokeWidth={active ? 2.2 : 1.9}
                    />
                  </View>
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: active ? '600' : '500',
                      color: active ? navPalette.limeOnSurface : colors.text.secondary,
                    }}
                  >
                    {item.name}
                  </Text>
                  {isInventoryMenuOpen ? (
                    <ChevronUp size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  ) : (
                    <ChevronDown size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  )}
                </Pressable>

                {isInventoryMenuOpen ? (
                  <View
                    style={{
                      marginTop: 8,
                      marginLeft: 18,
                      paddingLeft: 12,
                      borderLeftWidth: 1,
                      borderLeftColor: colors.border.light,
                    }}
                  >
                    {inventorySubItems.filter((subItem) => !subItem.requiresWooCommerce || hasWooCommerceConnection).map((subItem) => {
                      const SubIcon = subItem.icon;
                      const isSubActive = active && subItem.key === activeInventorySubKey;

                      return (
                        <Pressable
                          key={subItem.key}
                          onPress={() => handleNavigation(subItem.href)}
                          style={{
                            position: 'relative',
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            marginBottom: 2,
                            borderRadius: 10,
                            backgroundColor: isSubActive ? colors.bg.secondary : 'transparent',
                          }}
                        >
                          <SubIcon
                            size={16}
                            color={isSubActive ? navPalette.limeOnSurface : colors.text.tertiary}
                            strokeWidth={isSubActive ? 2.4 : 2}
                          />
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: isSubActive ? '700' : '500',
                              color: isSubActive ? navPalette.limeOnSurface : colors.text.secondary,
                              marginLeft: 10,
                            }}
                          >
                            {subItem.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          }

          if (item.href === '/announcements' && !isCollapsed) {
            return (
              <View key={item.href} style={{ marginHorizontal: 12, marginVertical: 2 }}>
                <Pressable
                  onPress={() => {
                    if (active) {
                      if (activeAnnouncementSubKey !== 'compose') {
                        setIsAnnouncementMenuOpen(true);
                        handleNavigation('/announcements');
                        return;
                      }
                      setIsAnnouncementMenuOpen((previous) => !previous);
                      return;
                    }
                    setIsAnnouncementMenuOpen(true);
                    handleNavigation('/announcements');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: active ? navPalette.nudgeBg : 'transparent',
                  }}
                >
                  <View
                    style={{
                      width: 22,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 12,
                    }}
                  >
                    <Icon
                      size={17}
                      color={active ? navPalette.limeOnSurface : colors.text.tertiary}
                      strokeWidth={active ? 2.2 : 1.9}
                    />
                  </View>
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: active ? '600' : '500',
                      color: active ? navPalette.limeOnSurface : colors.text.secondary,
                    }}
                  >
                    {item.name}
                  </Text>
                  {isAnnouncementMenuOpen ? (
                    <ChevronUp size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  ) : (
                    <ChevronDown size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  )}
                </Pressable>

                {isAnnouncementMenuOpen ? (
                  <View
                    style={{
                      marginTop: 8,
                      marginLeft: 18,
                      paddingLeft: 12,
                      borderLeftWidth: 1,
                      borderLeftColor: colors.border.light,
                    }}
                  >
                    {announcementSubItems.map((subItem) => {
                      const SubIcon = subItem.icon;
                      const isSubActive = active && subItem.key === activeAnnouncementSubKey;

                      return (
                        <Pressable
                          key={subItem.key}
                          onPress={() => handleNavigation(subItem.href)}
                          style={{
                            position: 'relative',
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            marginBottom: 2,
                            borderRadius: 10,
                            backgroundColor: isSubActive ? colors.bg.secondary : 'transparent',
                          }}
                        >
                          <SubIcon
                            size={16}
                            color={isSubActive ? navPalette.limeOnSurface : colors.text.tertiary}
                            strokeWidth={isSubActive ? 2.4 : 2}
                          />
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: isSubActive ? '700' : '500',
                              color: isSubActive ? navPalette.limeOnSurface : colors.text.secondary,
                              marginLeft: 10,
                            }}
                          >
                            {subItem.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          }

          if (item.href === '/orders' && !isCollapsed) {
            const onPreorders = pathname.replace('/(tabs)', '').startsWith('/preorders');
            const ordersActive = active || onPreorders;
            const activeOrderSubKey = onPreorders ? 'preorders' : 'all';
            return (
              <View key={item.href} style={{ marginHorizontal: 12, marginVertical: 2 }}>
                <Pressable
                  onPress={() => {
                    if (ordersActive) {
                      if (activeOrderSubKey !== 'all') {
                        setIsOrdersMenuOpen(true);
                        handleNavigation('/orders');
                        return;
                      }
                      setIsOrdersMenuOpen((previous) => !previous);
                      return;
                    }
                    setIsOrdersMenuOpen(true);
                    handleNavigation('/orders');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: ordersActive ? navPalette.nudgeBg : 'transparent',
                  }}
                >
                  <View style={{ width: 22, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                    <Icon size={17} color={ordersActive ? navPalette.limeOnSurface : colors.text.tertiary} strokeWidth={ordersActive ? 2.2 : 1.9} />
                  </View>
                  <Text style={{ fontSize: 14, fontWeight: ordersActive ? '600' : '500', color: ordersActive ? navPalette.limeOnSurface : colors.text.secondary }}>
                    {item.name}
                  </Text>
                  {navBadgeCount > 0 ? (
                    <View style={{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, marginLeft: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DC2626' }}>
                      <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700' }}>{navBadgeCount > 99 ? '99+' : navBadgeCount}</Text>
                    </View>
                  ) : null}
                  {isOrdersMenuOpen ? (
                    <ChevronUp size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  ) : (
                    <ChevronDown size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  )}
                </Pressable>

                {isOrdersMenuOpen ? (
                  <View style={{ marginTop: 8, marginLeft: 18, paddingLeft: 12, borderLeftWidth: 1, borderLeftColor: colors.border.light }}>
                    {orderSubItems.map((subItem) => {
                      const SubIcon = subItem.icon;
                      const isSubActive = ordersActive && subItem.key === activeOrderSubKey;
                      return (
                        <Pressable
                          key={subItem.key}
                          onPress={() => handleNavigation(subItem.href)}
                          style={{
                            position: 'relative',
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            marginBottom: 2,
                            borderRadius: 10,
                            backgroundColor: isSubActive ? colors.bg.secondary : 'transparent',
                          }}
                        >
                          <SubIcon size={16} color={isSubActive ? navPalette.limeOnSurface : colors.text.tertiary} strokeWidth={isSubActive ? 2.4 : 2} />
                          <Text style={{ fontSize: 13, fontWeight: isSubActive ? '700' : '500', color: isSubActive ? navPalette.limeOnSurface : colors.text.secondary, marginLeft: 10 }}>
                            {subItem.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          }

          if (item.href === '/payments' && !isCollapsed) {
            const onQr = pathname.replace('/(tabs)', '').startsWith('/fyll-pay-qr');
            const paymentsActive = active || onQr;
            const activePaymentSubKey = onQr ? 'qr' : 'all';
            return (
              <View key={item.href} style={{ marginHorizontal: 12, marginVertical: 2 }}>
                <Pressable
                  onPress={() => {
                    if (paymentsActive) {
                      if (activePaymentSubKey !== 'all') {
                        setIsPaymentsMenuOpen(true);
                        handleNavigation('/payments');
                        return;
                      }
                      setIsPaymentsMenuOpen((previous) => !previous);
                      return;
                    }
                    setIsPaymentsMenuOpen(true);
                    handleNavigation('/payments');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: paymentsActive ? navPalette.nudgeBg : 'transparent',
                  }}
                >
                  <View style={{ width: 22, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                    <Icon size={17} color={paymentsActive ? navPalette.limeOnSurface : colors.text.tertiary} strokeWidth={paymentsActive ? 2.2 : 1.9} />
                  </View>
                  <Text style={{ fontSize: 14, fontWeight: paymentsActive ? '600' : '500', color: paymentsActive ? navPalette.limeOnSurface : colors.text.secondary }}>
                    {item.name}
                  </Text>
                  {isPaymentsMenuOpen ? (
                    <ChevronUp size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  ) : (
                    <ChevronDown size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  )}
                </Pressable>

                {isPaymentsMenuOpen ? (
                  <View style={{ marginTop: 8, marginLeft: 18, paddingLeft: 12, borderLeftWidth: 1, borderLeftColor: colors.border.light }}>
                    {paymentSubItems.map((subItem) => {
                      const SubIcon = subItem.icon;
                      const isSubActive = paymentsActive && subItem.key === activePaymentSubKey;
                      return (
                        <Pressable
                          key={subItem.key}
                          onPress={() => handleNavigation(subItem.href)}
                          style={{
                            position: 'relative',
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            marginBottom: 2,
                            borderRadius: 10,
                            backgroundColor: isSubActive ? colors.bg.secondary : 'transparent',
                          }}
                        >
                          <SubIcon size={16} color={isSubActive ? navPalette.limeOnSurface : colors.text.tertiary} strokeWidth={isSubActive ? 2.4 : 2} />
                          <Text style={{ fontSize: 13, fontWeight: isSubActive ? '700' : '500', color: isSubActive ? navPalette.limeOnSurface : colors.text.secondary, marginLeft: 10 }}>
                            {subItem.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          }

          if (item.href === '/cases' && !isCollapsed) {
            const casePath = pathname.replace('/(tabs)', '');
            const onReturns = /\/returns?(\/|$)/.test(casePath);
            const onReplacements = casePath.startsWith('/replacements');
            const onRefunds = casePath.startsWith('/case-refunds');
            const caseActive = (active && !onRefunds) || onReturns || onReplacements || onRefunds;
            const activeCaseSubKey = onReturns ? 'returns' : onReplacements ? 'replacements' : onRefunds ? 'refunds' : 'cases';
            return (
              <View key={item.href} style={{ marginHorizontal: 12, marginVertical: 2 }}>
                <Pressable
                  onPress={() => {
                    if (caseActive) {
                      if (activeCaseSubKey !== 'cases') {
                        setIsCaseMenuOpen(true);
                        handleNavigation('/cases');
                        return;
                      }
                      setIsCaseMenuOpen((previous) => !previous);
                      return;
                    }
                    setIsCaseMenuOpen(true);
                    handleNavigation('/cases');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: caseActive ? navPalette.nudgeBg : 'transparent',
                  }}
                >
                  <View
                    style={{
                      width: 22,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 12,
                    }}
                  >
                    <Icon
                      size={17}
                      color={caseActive ? navPalette.limeOnSurface : colors.text.tertiary}
                      strokeWidth={caseActive ? 2.2 : 1.9}
                    />
                  </View>
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: caseActive ? '600' : '500',
                      color: caseActive ? navPalette.limeOnSurface : colors.text.secondary,
                    }}
                  >
                    {item.name}
                  </Text>
                  {isCaseMenuOpen ? (
                    <ChevronUp size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  ) : (
                    <ChevronDown size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  )}
                </Pressable>

                {isCaseMenuOpen ? (
                  <View
                    style={{
                      marginTop: 8,
                      marginLeft: 18,
                      paddingLeft: 12,
                      borderLeftWidth: 1,
                      borderLeftColor: colors.border.light,
                    }}
                  >
                    {caseSubItems.filter((subItem) => subItem.key !== 'returns' || returnsOn).map((subItem) => {
                      const SubIcon = subItem.icon;
                      const isSubActive = caseActive && subItem.key === activeCaseSubKey;

                      return (
                        <Pressable
                          key={subItem.key}
                          onPress={() => handleNavigation(subItem.href)}
                          style={{
                            position: 'relative',
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            marginBottom: 2,
                            borderRadius: 10,
                            backgroundColor: isSubActive ? colors.bg.secondary : 'transparent',
                          }}
                        >
                          <SubIcon
                            size={16}
                            color={isSubActive ? navPalette.limeOnSurface : colors.text.tertiary}
                            strokeWidth={isSubActive ? 2.4 : 2}
                          />
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: isSubActive ? '700' : '500',
                              color: isSubActive ? navPalette.limeOnSurface : colors.text.secondary,
                              marginLeft: 10,
                            }}
                          >
                            {subItem.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          }

          if (item.href === '/partners' && !isCollapsed) {
            const partnerActive = isPartnerRoute;
            return (
              <View key={item.href} style={{ marginHorizontal: 12, marginVertical: 2 }}>
                <Pressable
                  onPress={() => {
                    if (partnerActive) {
                      if (activePartnerSubKey !== 'jobs') {
                        setIsPartnerMenuOpen(true);
                        handleNavigation('/partners');
                        return;
                      }
                      setIsPartnerMenuOpen((previous) => !previous);
                      return;
                    }
                    setIsPartnerMenuOpen(true);
                    handleNavigation('/partners');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: partnerActive ? navPalette.nudgeBg : 'transparent',
                  }}
                >
                  <View
                    style={{
                      width: 22,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 12,
                    }}
                  >
                    <Icon
                      size={17}
                      color={partnerActive ? navPalette.limeOnSurface : colors.text.tertiary}
                      strokeWidth={partnerActive ? 2.2 : 1.9}
                    />
                  </View>
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: partnerActive ? '600' : '500',
                      color: partnerActive ? navPalette.limeOnSurface : colors.text.secondary,
                    }}
                  >
                    {item.name}
                  </Text>
                  {isPartnerMenuOpen ? (
                    <ChevronUp size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  ) : (
                    <ChevronDown size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  )}
                </Pressable>

                {isPartnerMenuOpen ? (
                  <View
                    style={{
                      marginTop: 8,
                      marginLeft: 18,
                      paddingLeft: 12,
                      borderLeftWidth: 1,
                      borderLeftColor: colors.border.light,
                    }}
                  >
                    {partnerSubItems.filter((subItem) => subItem.key !== 'bills' || userRole !== 'staff').map((subItem) => {
                      const SubIcon = subItem.icon;
                      const isSubActive = partnerActive && subItem.key === activePartnerSubKey;
                      const subBadgeCount = subItem.key === 'issues' ? openPartnerIssueCount : 0;

                      return (
                        <Pressable
                          key={subItem.key}
                          onPress={() => handleNavigation(subItem.href)}
                          style={{
                            position: 'relative',
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            marginBottom: 2,
                            borderRadius: 10,
                            backgroundColor: isSubActive ? colors.bg.secondary : 'transparent',
                          }}
                        >
                          <SubIcon
                            size={16}
                            color={isSubActive ? navPalette.limeOnSurface : colors.text.tertiary}
                            strokeWidth={isSubActive ? 2.4 : 2}
                          />
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: isSubActive ? '700' : '500',
                              color: isSubActive ? navPalette.limeOnSurface : colors.text.secondary,
                              marginLeft: 10,
                            }}
                          >
                            {subItem.label}
                          </Text>
                          {subBadgeCount > 0 ? (
                            <View
                              style={{
                                marginLeft: 'auto',
                                minWidth: 20,
                                height: 20,
                                borderRadius: 10,
                                backgroundColor: '#EF4444',
                                alignItems: 'center',
                                justifyContent: 'center',
                                paddingHorizontal: 6,
                              }}
                            >
                              <Text
                                style={{
                                  color: '#FFFFFF',
                                  fontSize: 11,
                                  fontWeight: '700',
                                }}
                              >
                                {subBadgeCount > 99 ? '99+' : subBadgeCount}
                              </Text>
                            </View>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          }

          if (item.href === '/finance' && !isCollapsed) {
            return (
              <View key={item.href} style={{ marginHorizontal: 12, marginVertical: 2 }}>
                <Pressable
                  onPress={() => {
                    if (active) {
                      setIsFinanceMenuOpen((previous) => !previous);
                      return;
                    }
                    setIsFinanceMenuOpen(true);
                    navigateToFinanceSection(getDefaultFinanceSectionForRole(userRole));
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: active ? navPalette.nudgeBg : 'transparent',
                  }}
                >
                  <View
                    style={{
                      width: 22,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 12,
                    }}
                  >
                    <Icon
                      size={17}
                      color={active ? navPalette.limeOnSurface : colors.text.tertiary}
                      strokeWidth={active ? 2.2 : 1.9}
                    />
                  </View>
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: active ? '600' : '500',
                      color: active ? navPalette.limeOnSurface : colors.text.secondary,
                    }}
                  >
                    {item.name}
                  </Text>
                  {isFinanceMenuOpen ? (
                    <ChevronUp size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  ) : (
                    <ChevronDown size={18} color={colors.text.tertiary} strokeWidth={2.4} style={{ marginLeft: 'auto' }} />
                  )}
                </Pressable>

                {isFinanceMenuOpen ? (
                  <View
                    style={{
                      marginTop: 8,
                      marginLeft: 18,
                      paddingLeft: 12,
                      borderLeftWidth: 1,
                      borderLeftColor: colors.border.light,
                    }}
                  >
                    {visibleFinanceSubItems.map((subItem) => {
                      const SubIcon = subItem.icon;
                      const isNestedProcurementItem = subItem.key === 'procurement-orders' || subItem.key === 'procurement-receive-goods' || subItem.key === 'procurement-cost-breakdown' || subItem.key === 'procurement-margin-tracker';
                      const isSubActive = active && (
                        subItem.key === 'procurement-orders'
                          ? activeFinanceSection === 'procurement' && activeProcurementPage === 'orders'
                          : subItem.key === 'procurement-receive-goods'
                            ? activeFinanceSection === 'procurement' && activeProcurementPage === 'receive-goods'
                          : subItem.key === 'procurement-cost-breakdown'
                            ? activeFinanceSection === 'procurement' && activeProcurementPage === 'cost-breakdown'
                          : subItem.key === 'procurement-margin-tracker'
                            ? activeFinanceSection === 'procurement' && activeProcurementPage === 'margin-tracker'
                          : subItem.key === 'calculator'
                            ? pathname.includes('calculator')
                          : subItem.key === activeFinanceSection && !(subItem.key === 'procurement' && (activeProcurementPage === 'orders' || activeProcurementPage === 'receive-goods' || activeProcurementPage === 'cost-breakdown' || activeProcurementPage === 'margin-tracker'))
                      );
                      const isCalculatorItem = subItem.key === 'calculator';
                      const subBadgeCount = subItem.key === 'expenses' ? pendingExpenseRequestCount : 0;

                      return (
                        <Pressable
                          key={subItem.key}
                          onPress={() => {
                            if (!subItem.enabled) return;
                            navigateToFinanceSubItem(subItem.key);
                          }}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 12,
                            paddingVertical: isNestedProcurementItem ? 10 : 12,
                            marginLeft: isNestedProcurementItem ? 24 : 0,
                            marginBottom: 2,
                            borderRadius: isNestedProcurementItem ? 12 : 16,
                            backgroundColor: isSubActive ? colors.bg.secondary : 'transparent',
                            opacity: subItem.enabled ? 1 : 0.45,
                          }}
                        >
                          {isNestedProcurementItem ? (
                            <View
                              pointerEvents="none"
                              style={{
                                position: 'absolute',
                                left: 5,
                                top: -8,
                                bottom: -8,
                                width: 1,
                                backgroundColor: colors.border.light,
                              }}
                            />
                          ) : null}
                          <SubIcon
                            size={isNestedProcurementItem ? 15 : 18}
                            color={isSubActive || isCalculatorItem ? colors.text.primary : colors.text.tertiary}
                            strokeWidth={isSubActive ? 2.4 : 2}
                          />
                          <Text
                            style={{
                              fontSize: isNestedProcurementItem ? 12 : 13,
                              fontWeight: isSubActive || isCalculatorItem ? '700' : '500',
                              color: isSubActive || isCalculatorItem ? colors.text.primary : colors.text.secondary,
                              marginLeft: 10,
                            }}
                          >
                            {subItem.label}
                          </Text>
                          {subBadgeCount > 0 ? (
                            <View
                              style={{
                                marginLeft: 'auto',
                                minWidth: 20,
                                height: 20,
                                borderRadius: 10,
                                backgroundColor: '#EF4444',
                                alignItems: 'center',
                                justifyContent: 'center',
                                paddingHorizontal: 6,
                              }}
                            >
                              <Text
                                style={{
                                  color: '#FFFFFF',
                                  fontSize: 11,
                                  fontWeight: '700',
                                }}
                              >
                                {subBadgeCount > 99 ? '99+' : subBadgeCount}
                              </Text>
                            </View>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          }

          return (
            <Pressable
              key={item.href}
              onPress={() => handleNavigation(item.href)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginHorizontal: 12,
                marginVertical: 2,
                paddingHorizontal: isCollapsed ? 0 : 12,
                paddingVertical: 10,
                borderRadius: 12,
                backgroundColor: active ? activeBg : 'transparent',
                justifyContent: isCollapsed ? 'center' : 'flex-start',
                position: 'relative',
              }}
            >
              <View
                style={{
                  width: 22,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: isCollapsed ? 0 : 12,
                }}
              >
                <Icon
                  size={17}
                  color={active ? activeFg : colors.text.tertiary}
                  strokeWidth={active ? 2.2 : 1.9}
                />
              </View>
              {!isCollapsed ? (
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: active ? '600' : '500',
                    color: active ? activeFg : colors.text.secondary,
                  }}
                >
                  {item.name}
                </Text>
              ) : null}
              {navBadgeCount > 0 && (
                <View
                  style={{
                    marginLeft: isCollapsed ? 0 : 'auto',
                    minWidth: 20,
                    height: 20,
                    borderRadius: 10,
                    backgroundColor: '#EF4444',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: 6,
                    position: isCollapsed ? 'absolute' : 'relative',
                    right: isCollapsed ? 6 : undefined,
                    top: isCollapsed ? 4 : undefined,
                  }}
                >
                  <Text
                    style={{
                      color: '#FFFFFF',
                      fontSize: 11,
                      fontWeight: '700',
                    }}
                  >
                    {navBadgeCount > 99 ? '99+' : navBadgeCount}
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      {/* User Section */}
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: colors.border.light,
          paddingTop: 12,
          paddingHorizontal: 12,
        }}
      >
        {currentUser && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: isCollapsed ? 'center' : 'flex-start',
              paddingHorizontal: isCollapsed ? 0 : 16,
              paddingVertical: 10,
              marginBottom: 8,
            }}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: colors.bg.tertiary,
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: isCollapsed ? 0 : 12,
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: '700',
                  color: colors.text.primary,
                }}
              >
                {currentUser.name.charAt(0).toUpperCase()}
              </Text>
            </View>
            {!isCollapsed ? (
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: '600',
                    color: colors.text.primary,
                  }}
                  numberOfLines={1}
                >
                  {currentUser.name}
                </Text>
                <Text
                  style={{
                    fontSize: 12,
                    color: colors.text.muted,
                    textTransform: 'capitalize',
                  }}
                >
                  {currentUser.role}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        <Pressable
          onPress={handleLogout}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: isCollapsed ? 'center' : 'flex-start',
            paddingHorizontal: isCollapsed ? 0 : 16,
            paddingVertical: 12,
            borderRadius: isCollapsed ? 999 : 12,
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
          }}
        >
          <LogOut size={18} color="#EF4444" strokeWidth={2} />
          {!isCollapsed ? (
            <Text
              style={{
                fontSize: 14,
                fontWeight: '600',
                color: '#EF4444',
                marginLeft: 12,
              }}
            >
              Sign Out
            </Text>
          ) : null}
        </Pressable>
      </View>
    </View>
  );
}
