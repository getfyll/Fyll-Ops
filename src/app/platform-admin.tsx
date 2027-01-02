import { isReservedHandle } from '@/lib/reserved-handles';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { FYLL_PARTNER_PORTAL_ORIGIN } from '@/lib/partner-host';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import {
  ArrowUpRight,
  Building2,
  Calendar,
  ChevronLeft,
  Clock3,
  Copy,
  Crown,
  ExternalLink,
  LayoutGrid,
  Globe,
  Link2,
  LogOut,
  Mail,
  MoreHorizontal,
  MoreVertical,
  Pencil,
  RefreshCcw,
  Search,
  Send,
  Sparkles,
  Shield,
  Slash,
  Ticket,
  Users,
  X,
  BarChart3,
  Flag,
} from 'lucide-react-native';
import { ShoppersPanel } from '@/components/platform-admin/ShoppersPanel';
import { OnboardingPanel } from '@/components/platform-admin/OnboardingPanel';
import { WebsitePanel } from '@/components/platform-admin/WebsitePanel';
import { CommercePanel } from '@/components/platform-admin/CommercePanel';
import type { ConsoleTheme } from '@/components/platform-admin/console-kit';

import useAuthStore from '@/lib/state/auth-store';
import { supabase } from '@/lib/supabase';
import { useResolvedThemeMode, useThemeColors } from '@/lib/theme';
import { useSettingsBack } from '@/lib/useSettingsBack';
import { buildFounderAccessLink } from '@/lib/fyll-app-url';
import {
  FYLL_DELIVERY_CONFIRMATION_ORIGIN,
  FYLL_PAY_ORIGIN,
  FYLL_PAYMENT_ORIGIN,
  FYLL_RETURNS_ORIGIN,
  FYLL_TRACKING_ORIGIN,
} from '@/lib/tracking-host';
import { STOREFRONT_PRIMARY_DOMAIN } from '@/lib/storefront-url';
import { SearchClearButton } from '@/components/SearchClearButton';
import {
  SWITCHABLE_BUSINESS_FEATURES,
  normalizeBusinessFeatureAccess,
  type BusinessFeatureAccess,
  type BusinessFeatureKey,
} from '@/lib/feature-access';

type PlatformAdminStatus = {
  email: string;
  is_admin: boolean;
};

type PlatformBusiness = {
  business_id: string;
  company_name: string;
  business_name: string;
  business_slug: string;
  business_logo: string | null;
  business_phone: string | null;
  business_website: string | null;
  owner_id: string | null;
  owner_email: string | null;
  created_at: string;
  onboarding_step: number | null;
  onboarding_completed_at: string | null;
  invite_limit_total: number | null;
  invite_used_count: number | null;
  pending_invite_count: number | null;
  joined_invite_count: number | null;
  feature_access: Partial<Record<BusinessFeatureKey, boolean>> | null;
};

type PlatformInvite = {
  id: string;
  business_id: string | null;
  recipient_email: string;
  access_code: string;
  inviter_name: string;
  status: string;
  created_at: string;
  expires_at: string;
  cancelled_at: string | null;
  joined_at: string | null;
  joined_business_id: string | null;
  joined_user_id: string | null;
  email_sent_at: string | null;
};

type AdminTab = 'overview' | 'commerce' | 'shoppers' | 'website' | 'businesses' | 'onboarding' | 'invites' | 'requests';

type ChangeRequest = {
  id: string;
  business_id: string;
  business_name: string;
  kind: 'business_name' | 'storefront_handle';
  current_value: string | null;
  requested_value: string;
  note: string | null;
  requester_name: string | null;
  requester_email: string | null;
  status: 'pending' | 'approved' | 'declined';
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
  created_at: string;
};
// A submission from the public "Request an invitation" form.
type InvitationRequest = {
  id: string;
  full_name: string;
  email: string;
  business_name: string;
  message: string;
  refund_policy: boolean;
  return_policy: boolean;
  delivery_policy: boolean;
  instagram_handle: string | null;
  tiktok_handle: string | null;
  already_selling: boolean | null;
  policy_evidence: Partial<Record<'refund' | 'return' | 'delivery', PolicyEvidence>> | null;
  status: 'pending' | 'invited' | 'declined';
  resolved_at: string | null;
  resolved_by: string | null;
  ai_assessment: InvitationAssessment | null;
  decline_subject: string | null;
  decline_message: string | null;
  has_account: boolean;
  invite_email_sent_at: string | null;
  created_at: string;
};
// A policy shared on the form: a link, pasted text, a file in the private invitation-request-files
// bucket, or (for returns) "it's in my refund policy".
type PolicyEvidence = { kind: 'link' | 'text' | 'file' | 'same_as_refund'; value: string; name?: string };
// Handles were saved with a leading @; links and labels add their own, so strip it first.
const bareHandle = (handle: string) => handle.trim().replace(/^@+/, '');
// What the AI said about a request (saved on the request by invitation-request-review).
type InvitationAssessment = {
  verdict: 'invite' | 'decline' | 'needs_review';
  reasons: string[];
  missing: string[];
  email_subject: string;
  email_body: string;
  assessed_at: string;
};
// The email being written on a request card: a decline, or an invite (kind 'invite').
type DeclineDraft = { requestId: string; subject: string; body: string; kind?: 'invite' };
type BusinessFilter = 'all' | 'active' | 'inactive' | 'disabled';
type BusinessState = 'active' | 'inactive' | 'disabled';

type BusinessViewModel = PlatformBusiness & {
  state: BusinessState;
  plan: 'Stealth' | 'Starter' | 'Pro';
  lastActiveAt: string;
  joinedAgoLabel: string;
};

type ActivityItem = {
  id: string;
  label: string;
  meta: string;
  createdAt: string;
};

const formatDate = (value?: string | null) => {
  if (!value) return 'N/A';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'N/A';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const formatCurrency = (value: number) => (
  new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(value)
);

const daysBetween = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const diffMs = Date.now() - date.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
};

const formatRelativeDays = (value?: string | null) => {
  const days = daysBetween(value);
  if (days === null) return 'N/A';
  if (days === 0) return 'Today';
  if (days < 30) return `${days}d ago`;
  const months = Math.max(1, Math.floor(days / 30));
  return `${months}mo ago`;
};

const getJoinLink = (inviteCode: string) => {
  return buildFounderAccessLink(inviteCode);
};

const DEFAULT_INVITE_EXPIRY_DAYS = '14';
const SUPPORT_REPLY_EMAIL = 'support@fyll.app';

const normalizeStatusLabel = (status: string) => {
  const normalized = status.trim().toLowerCase();
  if (normalized === 'joined') return 'Joined';
  if (normalized === 'cancelled') return 'Cancelled';
  if (normalized === 'expired') return 'Expired';
  return 'Pending';
};

const statusPillStyle = (status: string) => {
  const normalized = status.trim().toLowerCase();
  if (normalized === 'joined') {
    return { borderColor: 'rgba(34,197,94,0.28)', textColor: '#22C55E', bgColor: 'rgba(34,197,94,0.08)' };
  }
  if (normalized === 'cancelled') {
    return { borderColor: 'rgba(239,68,68,0.28)', textColor: '#F87171', bgColor: 'rgba(239,68,68,0.08)' };
  }
  if (normalized === 'expired') {
    return { borderColor: 'rgba(148,163,184,0.24)', textColor: '#94A3B8', bgColor: 'rgba(148,163,184,0.08)' };
  }
  return { borderColor: 'rgba(245,158,11,0.24)', textColor: '#F59E0B', bgColor: 'rgba(245,158,11,0.08)' };
};

const statusCardStyle = (state: BusinessState) => {
  if (state === 'disabled') {
    return { borderColor: 'rgba(239,68,68,0.28)', textColor: '#EF4444', bgColor: 'rgba(239,68,68,0.08)', label: 'DISABLED' };
  }
  if (state === 'active') {
    return { borderColor: 'rgba(34,197,94,0.18)', textColor: '#22C55E', bgColor: 'rgba(34,197,94,0.08)', label: 'ACTIVE' };
  }
  return { borderColor: 'rgba(148,163,184,0.24)', textColor: '#94A3B8', bgColor: 'rgba(148,163,184,0.08)', label: 'INACTIVE' };
};

const weekBucketsFromBusinesses = (items: BusinessViewModel[]) => {
  const today = new Date();
  const buckets: Array<{ label: string; count: number }> = [];
  for (let offset = 11; offset >= 0; offset -= 1) {
    const end = new Date(today);
    end.setDate(today.getDate() - offset * 7);
    const start = new Date(end);
    start.setDate(end.getDate() - 6);
    const count = items.filter((business) => {
      const created = new Date(business.created_at);
      return created >= start && created <= end;
    }).length;
    buckets.push({
      label: start.toLocaleDateString('en-US', { day: 'numeric', month: 'short' }),
      count,
    });
  }
  return buckets;
};

export default function PlatformAdminScreen() {
  const { from } = useLocalSearchParams<{ from?: string | string[] }>();
  const isEmbeddedInSettings = (Array.isArray(from) ? from[0] : from) === 'settings';
  const goBack = useSettingsBack();
  const logout = useAuthStore((s) => s.logout);
  const colors = useThemeColors();
  const resolvedTheme = useResolvedThemeMode();
  const isDark = resolvedTheme === 'dark';

  const screenBg = isDark ? '#0B0B0C' : colors.bg.primary;
  const headerBg = isDark ? '#09090A' : colors.bg.card;
  const cardBg = isDark ? '#171717' : colors.bg.card;
  const elevatedCardBg = isDark ? '#1D1D1F' : colors.bg.secondary;
  const panelBg = isDark ? '#131314' : colors.bg.card;
  const menuBg = isDark ? '#18181B' : '#FFFFFF';
  const controlBg = isDark ? '#1E1E21' : colors.bg.secondary;
  const borderColor = isDark ? 'rgba(255,255,255,0.09)' : '#E5E7EB';
  const softBorderColor = isDark ? 'rgba(255,255,255,0.06)' : '#ECECEC';
  const textPrimary = isDark ? '#FAFAFA' : colors.text.primary;
  const textSecondary = isDark ? '#D4D4D8' : colors.text.secondary;
  const textMuted = isDark ? '#A1A1AA' : colors.text.tertiary;
  const textFaint = isDark ? '#71717A' : '#6B7280';
  const iconMuted = isDark ? '#A1A1AA' : '#6B7280';
  const primaryButtonBg = isDark ? '#FAFAFA' : '#111111';
  const primaryButtonText = isDark ? '#111111' : '#FFFFFF';
  const activeTabBg = isDark ? '#FAFAFA' : '#111111';
  const activeTabFg = isDark ? '#111111' : '#FFFFFF';
  const inactiveTabFg = textMuted;
  const wordmarkTint = isDark ? '#FAFAFA' : '#111111';
  const shellMaxWidth = 1440;
  const { width: screenWidth } = useWindowDimensions();
  // Wide screens get a left-hand menu with room for more sections; phones and narrow windows keep the
  // top bar with a scrolling row of tabs.
  const sidebarNav = screenWidth >= 900;
  const compactHeader = true;

  const [tab, setTab] = useState<AdminTab>('overview');
  const [changeRequests, setChangeRequests] = useState<ChangeRequest[]>([]);
  const [isLoadingRequests, setIsLoadingRequests] = useState(false);
  const [requestsError, setRequestsError] = useState('');
  const [resolvingRequestId, setResolvingRequestId] = useState<string | null>(null);
  const [invitationRequests, setInvitationRequests] = useState<InvitationRequest[]>([]);
  const [handlingInvitationId, setHandlingInvitationId] = useState<string | null>(null);
  const [assessingInvitationId, setAssessingInvitationId] = useState<string | null>(null);
  const [declineDraft, setDeclineDraft] = useState<DeclineDraft | null>(null);
  const [expandedPolicyIds, setExpandedPolicyIds] = useState<string[]>([]);
  const [platformAdmin, setPlatformAdmin] = useState<PlatformAdminStatus | null>(null);
  const [businesses, setBusinesses] = useState<PlatformBusiness[]>([]);
  const [invites, setInvites] = useState<PlatformInvite[]>([]);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null);
  const [businessSearch, setBusinessSearch] = useState('');
  const [businessFilter, setBusinessFilter] = useState<BusinessFilter>('all');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteExpiryDays, setInviteExpiryDays] = useState(DEFAULT_INVITE_EXPIRY_DAYS);
  const [inviteLimitDraft, setInviteLimitDraft] = useState('5');
  const [featureAccessDraft, setFeatureAccessDraft] = useState<BusinessFeatureAccess>(() => normalizeBusinessFeatureAccess(null));
  const [isLoadingAccess, setIsLoadingAccess] = useState(true);
  const [isLoadingBusinesses, setIsLoadingBusinesses] = useState(false);
  const [isLoadingInvites, setIsLoadingInvites] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCreatingInvite, setIsCreatingInvite] = useState(false);
  const [isSavingLimit, setIsSavingLimit] = useState(false);
  const [isSavingFeatures, setIsSavingFeatures] = useState(false);
  const [isEditingBusinessName, setIsEditingBusinessName] = useState(false);
  const [businessNameDraft, setBusinessNameDraft] = useState('');
  const [companyNameDraft, setCompanyNameDraft] = useState('');
  const [businessNameError, setBusinessNameError] = useState('');
  const [isSavingBusinessName, setIsSavingBusinessName] = useState(false);
  const [storefrontHandle, setStorefrontHandle] = useState<string | null>(null);
  const [disabledBusinesses, setDisabledBusinesses] = useState<Record<string, { reason: string; at: string }>>({});
  const [isConfirmingDisable, setIsConfirmingDisable] = useState(false);
  const [disableReasonDraft, setDisableReasonDraft] = useState('');
  const [isSavingDisabled, setIsSavingDisabled] = useState(false);
  const [disableError, setDisableError] = useState('');
  const [partnerOf, setPartnerOf] = useState<{ business_id: string; business_name: string } | null>(null);
  const [handleDraft, setHandleDraft] = useState('');
  const [openInviteMenuId, setOpenInviteMenuId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const businessRows = useMemo<BusinessViewModel[]>(() => {
    const rowsByBusinessId = new Map<string, PlatformBusiness>();
    businesses.forEach((business) => {
      if (business.business_id) rowsByBusinessId.set(business.business_id, business);
    });

    invites.forEach((invite) => {
      if (invite.status !== 'joined') return;
      const businessId = (invite.joined_business_id ?? invite.business_id ?? '').trim();
      if (!businessId || rowsByBusinessId.has(businessId)) return;
      const emailName = invite.recipient_email.split('@')[0] || 'Joined business';
      rowsByBusinessId.set(businessId, {
        business_id: businessId,
        company_name: emailName,
        business_name: emailName,
        business_slug: emailName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''),
        business_logo: null,
        business_phone: null,
        business_website: null,
        owner_id: invite.joined_user_id,
        owner_email: invite.recipient_email,
        created_at: invite.joined_at ?? invite.created_at,
        onboarding_step: 0,
        onboarding_completed_at: invite.joined_at,
        invite_limit_total: 5,
        invite_used_count: 1,
        pending_invite_count: 0,
        joined_invite_count: 1,
        feature_access: null,
      });
    });

    return Array.from(rowsByBusinessId.values()).map((business) => {
      const lastActiveAt = business.onboarding_completed_at ?? business.created_at;
      const activeAgeDays = daysBetween(lastActiveAt);
      const state: BusinessState = disabledBusinesses[business.business_id]
        ? 'disabled'
        : activeAgeDays !== null && activeAgeDays <= 365 ? 'active' : 'inactive';
      const joinedCount = business.joined_invite_count ?? 0;
      const plan: BusinessViewModel['plan'] = joinedCount >= 2 ? 'Pro' : 'Starter';
      return {
        ...business,
        state,
        plan,
        lastActiveAt,
        joinedAgoLabel: formatRelativeDays(business.created_at),
      };
    });
  }, [businesses, invites, disabledBusinesses]);

  const selectedBusiness = useMemo(
    () => businessRows.find((business) => business.business_id === selectedBusinessId) ?? null,
    [businessRows, selectedBusinessId]
  );

  const filteredBusinesses = useMemo(() => {
    const query = businessSearch.trim().toLowerCase();
    return businessRows.filter((business) => {
      const matchesFilter = businessFilter === 'all' ? true : business.state === businessFilter;
      const matchesQuery = query === ''
        ? true
        : [
            business.business_name,
            business.company_name,
            business.business_slug,
            business.business_phone,
            business.business_website,
            business.business_id,
            business.owner_id,
            business.owner_email,
          ]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(query));
      return matchesFilter && matchesQuery;
    });
  }, [businessFilter, businessRows, businessSearch]);

  const businessMetrics = useMemo(() => {
    return businessRows.reduce(
      (acc, business) => {
        acc.total += 1;
        acc.pendingInvites += business.pending_invite_count ?? 0;
        acc.joinedInvites += business.joined_invite_count ?? 0;
        if (business.state === 'active') acc.active += 1;
        if (business.state === 'inactive') acc.inactive += 1;
        if (business.state === 'disabled') acc.disabled += 1;
        return acc;
      },
      { total: 0, active: 0, inactive: 0, disabled: 0, pendingInvites: 0, joinedInvites: 0 }
    );
  }, [businessRows]);

  const newThisMonth = useMemo(() => {
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - 30);
    return businessRows.filter((business) => new Date(business.created_at) >= threshold).length;
  }, [businessRows]);

  const signupsSeries = useMemo(() => weekBucketsFromBusinesses(businessRows), [businessRows]);

  const activityFeed = useMemo<ActivityItem[]>(() => {
    const businessEvents = businessRows.map((business) => ({
      id: `business-${business.business_id}`,
      label: `${business.business_name || business.company_name} onboarded`,
      meta: `${business.plan} plan`,
      createdAt: business.created_at,
    }));
    const inviteEvents = invites.map((invite) => ({
      id: `invite-${invite.id}`,
      label: `${normalizeStatusLabel(invite.status)} invite for ${invite.recipient_email}`,
      meta: `Code ${invite.access_code}`,
      createdAt: invite.joined_at ?? invite.cancelled_at ?? invite.created_at,
    }));
    return [...businessEvents, ...inviteEvents]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6);
  }, [businessRows, invites]);

  const loadPlatformAdmin = useCallback(async () => {
    setIsLoadingAccess(true);
    setLoadError('');
    try {
      const { data, error } = await supabase.rpc('platform_admin_me');
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      setPlatformAdmin({
        email: String(row?.email ?? ''),
        is_admin: Boolean(row?.is_admin),
      });
    } catch (error) {
      console.error('Failed to load platform admin access:', error);
      setLoadError('Platform admin console is not ready yet. Run the platform_admin_console SQL migration first.');
      setPlatformAdmin({ email: '', is_admin: false });
    } finally {
      setIsLoadingAccess(false);
    }
  }, []);

  const loadBusinesses = useCallback(async (mode: 'load' | 'refresh' = 'load') => {
    if (!platformAdmin?.is_admin) return;
    if (mode === 'refresh') setIsRefreshing(true);
    else setIsLoadingBusinesses(true);
    setLoadError('');
    try {
      const { data, error } = await supabase.rpc('platform_admin_list_businesses', {
        search_input: null,
      });
      if (error) throw error;
      const rows = (Array.isArray(data) ? data : []) as PlatformBusiness[];
      setBusinesses(rows);
      const { data: disabledData } = await supabase.rpc('platform_admin_list_disabled_businesses');
      const disabledMap: Record<string, { reason: string; at: string }> = {};
      (Array.isArray(disabledData) ? disabledData : []).forEach((row: { business_id: string; disabled_reason?: string; disabled_at?: string }) => {
        disabledMap[row.business_id] = { reason: row.disabled_reason ?? '', at: row.disabled_at ?? '' };
      });
      setDisabledBusinesses(disabledMap);
      setSelectedBusinessId((current) => {
        if (current && rows.some((row) => row.business_id === current)) return current;
        return null;
      });
    } catch (error) {
      console.error('Failed to load businesses:', error);
      setLoadError('Could not load businesses for the platform console.');
    } finally {
      setIsLoadingBusinesses(false);
      setIsRefreshing(false);
    }
  }, [platformAdmin?.is_admin]);

  const loadInvites = useCallback(async (businessId?: string | null) => {
    if (!platformAdmin?.is_admin) return;
    setIsLoadingInvites(true);
    setActionError('');
    try {
      const { data, error } = await supabase.rpc('platform_admin_list_business_invites', {
        business_id_input: businessId ?? null,
      });
      if (error) throw error;
      setInvites((Array.isArray(data) ? data : []) as PlatformInvite[]);
    } catch (error) {
      console.error('Failed to load platform invites:', error);
      setActionError('Could not load founder invite history.');
      setInvites([]);
    } finally {
      setIsLoadingInvites(false);
    }
  }, [platformAdmin?.is_admin]);

  useEffect(() => {
    void loadPlatformAdmin();
  }, [loadPlatformAdmin]);

  useEffect(() => {
    if (!platformAdmin?.is_admin) return;
    void loadBusinesses();
    void loadInvites();
  }, [loadBusinesses, loadInvites, platformAdmin?.is_admin]);

  // Close the identity editor whenever a different business is opened, and load its public username.
  useEffect(() => {
    setIsEditingBusinessName(false);
    setBusinessNameError('');
    setIsConfirmingDisable(false);
    setDisableReasonDraft('');
    setDisableError('');
    setStorefrontHandle(null);
    setPartnerOf(null);
    if (!selectedBusinessId) return;
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.rpc('platform_admin_get_business_handles', { business_id_input: selectedBusinessId });
      if (cancelled || error) return;
      const handles = (data ?? {}) as { storefront_slug?: string; partner_of?: { business_id: string; business_name: string } | null };
      setStorefrontHandle(handles.storefront_slug ?? '');
      setPartnerOf(handles.partner_of ?? null);
    })();
    return () => { cancelled = true; };
  }, [selectedBusinessId]);

  useEffect(() => {
    if (!selectedBusiness) return;
    setInviteLimitDraft(String(selectedBusiness.invite_limit_total ?? 5));
    setFeatureAccessDraft(normalizeBusinessFeatureAccess(selectedBusiness.feature_access));
  }, [selectedBusiness]);

  const loadChangeRequests = useCallback(async () => {
    if (!platformAdmin?.is_admin) return;
    setIsLoadingRequests(true);
    setRequestsError('');
    try {
      const [changes, joins] = await Promise.all([
        supabase.rpc('platform_admin_list_change_requests', { status_input: 'all' }),
        supabase.rpc('platform_admin_list_invitation_requests'),
      ]);
      if (changes.error) throw changes.error;
      if (joins.error) throw joins.error;
      setChangeRequests((Array.isArray(changes.data) ? changes.data : []) as ChangeRequest[]);
      setInvitationRequests((Array.isArray(joins.data) ? joins.data : []) as InvitationRequest[]);
    } catch (error) {
      setRequestsError(error instanceof Error ? error.message : 'Could not load requests.');
    } finally {
      setIsLoadingRequests(false);
    }
  }, [platformAdmin?.is_admin]);

  useEffect(() => {
    void loadChangeRequests();
  }, [loadChangeRequests]);

  const resolveChangeRequest = async (request: ChangeRequest, approve: boolean) => {
    if (resolvingRequestId) return;
    setResolvingRequestId(request.id);
    setActionError('');
    setSuccessMessage('');
    try {
      const { error } = await supabase.rpc('platform_admin_resolve_change_request', {
        request_id_input: request.id,
        approve_input: approve,
        note_input: null,
      });
      if (error) throw error;
      setSuccessMessage(approve
        ? `Approved. ${request.business_name} now uses "${request.requested_value}".`
        : `Declined the request from ${request.business_name}.`);
      await loadChangeRequests();
      if (approve) await loadBusinesses('refresh');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update that request.');
    } finally {
      setResolvingRequestId(null);
    }
  };

  // Create invite: makes a founder code for the person's email, copies the join link, opens an email
  // to them with the link in it, and marks the request invited. Decline just marks it declined.
  const setInvitationStatus = async (request: InvitationRequest, status: InvitationRequest['status']) => {
    const { error } = await supabase.rpc('platform_admin_set_invitation_request_status', {
      request_id_input: request.id,
      status_input: status,
    });
    if (error) throw error;
  };

  // Create invite opens the invite email to read and edit. Send invite (handleSendInvite) makes or reuses
  // their founder code, fills in [invite link] and [access code], sends it from Fyll, and marks them invited.
  const handleOpenInvite = (request: InvitationRequest) => {
    const firstName = request.full_name.trim().split(/\s+/)[0] || 'there';
    setActionError('');
    setDeclineDraft({
      requestId: request.id,
      kind: 'invite',
      subject: `Your Fyll invite for ${request.business_name}`,
      body: [
        `Hi ${firstName},`,
        `Thank you for asking to join Fyll. We had a look at ${request.business_name}, and we'd love to have you on Fyll Ops.`,
        'Here is your invite. Open this link to create your account:\n[invite link]',
        'Your access code is [access code]. It works until [expiry date].',
        'Setting up takes about 15 minutes: add your products, take your first order, and invite your team. If you get stuck or have a question, just reply to this email.',
        'Welcome to Fyll,\nThe Fyll team',
      ].join('\n\n'),
    });
  };

  const handleSendInvite = async (request: InvitationRequest) => {
    if (!declineDraft || handlingInvitationId) return;
    setHandlingInvitationId(request.id);
    setActionError('');
    setSuccessMessage('');
    try {
      const result = await callInvitationReview({ action: 'invite', requestId: request.id, subject: declineDraft.subject, emailBody: declineDraft.body }) as { accessCode?: string };
      setDeclineDraft(null);
      setSuccessMessage(`Invite sent to ${request.email}${result.accessCode ? ` with code ${result.accessCode}` : ''}.`);
      await Promise.all([loadChangeRequests(), loadInvites(), loadBusinesses('refresh')]);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not send that invite.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setHandlingInvitationId(null);
    }
  };

  const callInvitationReview = async (payload: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('invitation-request-review', { body: payload });
    if (error) {
      // The function answers errors as JSON; show its message instead of the generic one.
      const context = (error as { context?: Response }).context;
      const detail = context ? await context.json().catch(() => null) : null;
      throw new Error((detail as { error?: string } | null)?.error ?? error.message);
    }
    if (!(data as { success?: boolean } | null)?.success) throw new Error((data as { error?: string } | null)?.error ?? 'Something went wrong.');
    return data as { success: true; assessment?: InvitationAssessment };
  };

  const handleAssessInvitationRequest = async (request: InvitationRequest) => {
    if (assessingInvitationId) return;
    setAssessingInvitationId(request.id);
    setActionError('');
    setSuccessMessage('');
    try {
      const result = await callInvitationReview({ action: 'assess', requestId: request.id });
      const assessment = result.assessment ?? null;
      setInvitationRequests((current) => current.map((item) => (item.id === request.id ? { ...item, ai_assessment: assessment } : item)));
      if (assessment?.verdict === 'decline' && assessment.email_body) {
        setDeclineDraft({ requestId: request.id, subject: assessment.email_subject, body: assessment.email_body });
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not check that request.');
    } finally {
      setAssessingInvitationId(null);
    }
  };

  // Without an AI draft, start from a plain template built from their answers.
  const buildDeclineTemplate = (request: InvitationRequest): DeclineDraft => {
    const firstName = request.full_name.trim().split(/\s+/)[0] || 'there';
    const missing: string[] = [];
    if (!request.refund_policy || !request.return_policy) missing.push('- A refund and returns policy. You can make one for free here: https://fyll.app/tools/refund-policy-generator');
    if (!request.delivery_policy) missing.push('- A delivery policy. You can make one for free here: https://fyll.app/tools/delivery-policy-generator');
    if (!request.instagram_handle && !request.tiktok_handle) missing.push('- An Instagram or TikTok page where you show your products.');
    const body = [
      `Hi ${firstName},`,
      `Thank you for asking to join Fyll. We can't invite ${request.business_name} to the full Fyll Ops just yet, because Fyll is for businesses that already have these in place:`,
      missing.length ? missing.join('\n') : '- (say what is missing)',
      request.has_account
        ? 'In the meantime, you can keep using the free Fyll Lite account you already have with this email. Fyll Lite lets you send your customers bills, payment links and receipts, collect payments by bank transfer, and give your business a more professional look. Sign in here: https://lite.fyll.app/login'
        : 'In the meantime, you can start with Fyll Lite today. It is free. Fyll Lite lets you send your customers bills, payment links and receipts, collect payments by bank transfer, and give your business a more professional look. Sign up here in about two minutes: https://lite.fyll.app',
      'Once you have them in place, you are welcome to apply again for the full Fyll Ops at https://dashboard.fyll.app/request-invite. If you have any questions, just reply to this email.',
      'The Fyll team',
    ].join('\n\n');
    return { requestId: request.id, subject: `Your Fyll request for ${request.business_name}`, body };
  };

  const handleOpenDecline = (request: InvitationRequest) => {
    const ai = request.ai_assessment;
    setActionError('');
    setDeclineDraft(ai?.email_body
      ? { requestId: request.id, subject: ai.email_subject, body: ai.email_body }
      : buildDeclineTemplate(request));
  };

  const handleSendDecline = async (request: InvitationRequest) => {
    if (!declineDraft || handlingInvitationId) return;
    setHandlingInvitationId(request.id);
    setActionError('');
    setSuccessMessage('');
    try {
      await callInvitationReview({ action: 'decline', requestId: request.id, subject: declineDraft.subject, emailBody: declineDraft.body });
      setDeclineDraft(null);
      setSuccessMessage(`Declined ${request.business_name}. The email went to ${request.email}.`);
      await loadChangeRequests();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not send that email.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setHandlingInvitationId(null);
    }
  };

  const handleDeclineWithoutEmail = async (request: InvitationRequest) => {
    if (handlingInvitationId) return;
    setHandlingInvitationId(request.id);
    setActionError('');
    setSuccessMessage('');
    try {
      await setInvitationStatus(request, 'declined');
      setDeclineDraft(null);
      setSuccessMessage(`Declined the request from ${request.business_name}. No email was sent.`);
      await loadChangeRequests();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update that request.');
    } finally {
      setHandlingInvitationId(null);
    }
  };

  const handleRefresh = async () => {
    await loadBusinesses('refresh');
    await loadInvites(selectedBusinessId ?? null);
  };

  const handleCreateInvite = async () => {
    const normalizedEmail = inviteEmail.trim().toLowerCase();
    const parsedExpiryDays = Number.parseInt(inviteExpiryDays.trim(), 10);
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setActionError('Enter a valid founder email.');
      return;
    }
    if (!Number.isFinite(parsedExpiryDays) || parsedExpiryDays < 1) {
      setActionError('Enter expiry as number of days.');
      return;
    }
    setIsCreatingInvite(true);
    setActionError('');
    setSuccessMessage('');
    try {
      const { data, error } = await supabase.rpc('platform_admin_create_founder_invite', {
        business_id_input: null,
        recipient_email_input: normalizedEmail,
        expiry_days_input: parsedExpiryDays,
      });
      if (error) throw error;
      const createdInvite = (Array.isArray(data) ? data[0] : data) as PlatformInvite | null;
      if (!createdInvite?.id) throw new Error('Invite was not created.');
      setInviteEmail('');
      setInviteExpiryDays(DEFAULT_INVITE_EXPIRY_DAYS);
      setSuccessMessage(`Invite ready for ${createdInvite.recipient_email}.`);
      await loadBusinesses('refresh');
      await loadInvites();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      console.error('Failed to create founder invite:', error);
      setActionError(error instanceof Error ? error.message : 'Could not create founder invite.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleStartEditBusinessName = () => {
    if (!selectedBusiness) return;
    setBusinessNameDraft(selectedBusiness.business_name || selectedBusiness.company_name);
    setCompanyNameDraft(selectedBusiness.company_name || selectedBusiness.business_name);
    setHandleDraft(storefrontHandle ?? selectedBusiness.business_slug ?? '');
    setBusinessNameError('');
    setIsEditingBusinessName(true);
  };

  const handleSaveBusinessName = async () => {
    if (!selectedBusiness || isSavingBusinessName) return;
    const nextBusinessName = businessNameDraft.trim().replace(/\s+/g, ' ');
    const nextCompanyName = companyNameDraft.trim().replace(/\s+/g, ' ');
    const nextHandle = handleDraft.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const currentBusinessName = selectedBusiness.business_name || selectedBusiness.company_name;
    const currentCompanyName = selectedBusiness.company_name || selectedBusiness.business_name;
    if (!nextBusinessName || !nextCompanyName || !nextHandle) {
      setBusinessNameError('Business name, company name, and public username are required.');
      return;
    }
    // A business that already has one (Glow by Amaka has "admin") keeps it.
    const currentHandle = (storefrontHandle ?? selectedBusiness.business_slug ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (isReservedHandle(nextHandle) && nextHandle !== currentHandle) {
      setBusinessNameError(`"${nextHandle}" is used by Fyll's own pages. Pick another public username.`);
      return;
    }
    if (nextBusinessName.length > 80 || nextCompanyName.length > 120) {
      setBusinessNameError('Business name must be 80 characters or fewer, company name 120.');
      return;
    }
    if (nextBusinessName === currentBusinessName && nextCompanyName === currentCompanyName && nextHandle === storefrontHandle) {
      setIsEditingBusinessName(false);
      return;
    }
    setIsSavingBusinessName(true);
    setBusinessNameError('');
    setActionError('');
    setSuccessMessage('');
    try {
      const { data, error } = await supabase.rpc('platform_admin_update_business_identity', {
        business_id_input: selectedBusiness.business_id,
        business_name_input: nextBusinessName,
        company_name_input: nextCompanyName,
        public_username_input: nextHandle,
      });
      if (error) throw error;
      const saved = (data ?? {}) as { business_slug?: string; storefront_slug?: string; addresses_changed?: boolean };
      const savedUsername = saved.storefront_slug ?? saved.business_slug ?? nextHandle;
      setStorefrontHandle(savedUsername);
      setBusinesses((current) => current.map((business) => (
        business.business_id === selectedBusiness.business_id
          ? {
              ...business,
              business_name: nextBusinessName,
              company_name: nextCompanyName,
              business_slug: saved.business_slug ?? savedUsername,
            }
          : business
      )));
      setIsEditingBusinessName(false);
      setSuccessMessage(saved.addresses_changed
        ? `Business identity updated. Every customer link now uses "${savedUsername}".`
        : 'Business identity updated.');
      await loadBusinesses('refresh');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      console.error('Failed to update business identity:', error);
      setBusinessNameError(error instanceof Error ? error.message : 'Could not update the business identity.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSavingBusinessName(false);
    }
  };

  const handleSetBusinessDisabled = async (disabled: boolean) => {
    if (!selectedBusiness || isSavingDisabled) return;
    setIsSavingDisabled(true);
    setDisableError('');
    setSuccessMessage('');
    try {
      const { error } = await supabase.rpc('platform_admin_set_business_disabled', {
        business_id_input: selectedBusiness.business_id,
        disabled_input: disabled,
        reason_input: disabled ? disableReasonDraft.trim() : null,
      });
      if (error) throw error;
      setDisabledBusinesses((current) => {
        const next = { ...current };
        if (disabled) next[selectedBusiness.business_id] = { reason: disableReasonDraft.trim(), at: new Date().toISOString() };
        else delete next[selectedBusiness.business_id];
        return next;
      });
      setIsConfirmingDisable(false);
      setDisableReasonDraft('');
      setSuccessMessage(disabled ? 'Business disabled. Its team will see an "account disabled" screen.' : 'Business enabled again.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      console.error('Failed to change business access:', error);
      setDisableError(error instanceof Error ? error.message : 'Could not change this business.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSavingDisabled(false);
    }
  };

  const handleSaveInviteLimit = async () => {
    if (!selectedBusiness) return;
    const parsedLimit = Number.parseInt(inviteLimitDraft.trim(), 10);
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
      setActionError('Invite limit must be at least 1.');
      return;
    }
    setIsSavingLimit(true);
    setActionError('');
    setSuccessMessage('');
    try {
      const { data, error } = await supabase.rpc('platform_admin_update_business_invite_limit', {
        business_id_input: selectedBusiness.business_id,
        invite_limit_total_input: parsedLimit,
      });
      if (error) throw error;
      setInviteLimitDraft(String(Number(data ?? parsedLimit)));
      setSuccessMessage(`Invite limit updated to ${parsedLimit}.`);
      await loadBusinesses('refresh');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      console.error('Failed to update invite limit:', error);
      setActionError(error instanceof Error ? error.message : 'Could not update invite limit.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSavingLimit(false);
    }
  };

  const saveFeatureAccess = async (nextFeatureAccess: BusinessFeatureAccess) => {
    if (!selectedBusiness || isSavingFeatures) return;
    setIsSavingFeatures(true);
    setActionError('');
    setSuccessMessage('');
    try {
      const { data, error } = await supabase.rpc('platform_admin_update_business_feature_access', {
        business_id_input: selectedBusiness.business_id,
        feature_access_input: nextFeatureAccess,
      });
      if (error) throw error;
      const normalizedFeatureAccess = normalizeBusinessFeatureAccess(data);
      setFeatureAccessDraft(normalizedFeatureAccess);
      setBusinesses((current) => current.map((business) => (
        business.business_id === selectedBusiness.business_id
          ? { ...business, feature_access: normalizedFeatureAccess }
          : business
      )));
      setSuccessMessage('Feature access updated.');
      await loadBusinesses('refresh');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      console.error('Failed to update feature access:', error);
      setActionError(error instanceof Error ? error.message : 'Could not update feature access.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSavingFeatures(false);
    }
  };

  const handleToggleFeature = (feature: BusinessFeatureKey) => {
    if (isSavingFeatures) return;
    const nextFeatureAccess = normalizeBusinessFeatureAccess({
      ...featureAccessDraft,
      [feature]: !featureAccessDraft[feature],
    });
    setFeatureAccessDraft(nextFeatureAccess);
    void saveFeatureAccess(nextFeatureAccess);
  };

  const handleSaveFeatureAccess = async () => {
    await saveFeatureAccess(featureAccessDraft);
  };

  const handleCopyCode = async (invite: PlatformInvite) => {
    await Clipboard.setStringAsync(invite.access_code);
    setSuccessMessage(`Copied ${invite.access_code}.`);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleCopyLink = async (invite: PlatformInvite) => {
    await Clipboard.setStringAsync(getJoinLink(invite.access_code));
    setSuccessMessage(`Invite link copied for ${invite.recipient_email}.`);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleShareInvite = async (invite: PlatformInvite) => {
    try {
      await Share.share({
        message: `Create your FYLL workspace with this founder link: ${getJoinLink(invite.access_code)}\n\nAccess code: ${invite.access_code}`,
      });
    } catch {}
  };

  const handleCancelInvite = async (invite: PlatformInvite) => {
    if (invite.status !== 'pending') return;
    const executeCancel = async () => {
      try {
        const { data, error } = await supabase.rpc('platform_admin_cancel_founder_invite', {
          referral_invite_id_input: invite.id,
        });
        if (error || !data) throw error ?? new Error('Invite could not be cancelled.');
        setSuccessMessage(`Cancelled ${invite.recipient_email}.`);
        await loadBusinesses('refresh');
        await loadInvites(selectedBusinessId ?? null);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        console.error('Failed to cancel platform invite:', error);
        setActionError(error instanceof Error ? error.message : 'Could not cancel invite.');
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
    };
    if (Platform.OS === 'web') {
      await executeCancel();
      return;
    }
    Alert.alert('Cancel Invite', `Cancel founder invite for ${invite.recipient_email}?`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Cancel Invite', style: 'destructive', onPress: () => { void executeCancel(); } },
    ]);
  };

  const pendingRequestCount = changeRequests.filter((request) => request.status === 'pending').length
    + invitationRequests.filter((request) => request.status === 'pending').length;

  const tabs: Array<{ key: AdminTab; label: string; icon: React.ReactNode }> = [
    { key: 'overview', label: 'Overview', icon: <LayoutGrid size={16} color={tab === 'overview' ? activeTabFg : inactiveTabFg} strokeWidth={2} /> },
    { key: 'commerce', label: 'Commerce', icon: <BarChart3 size={16} color={tab === 'commerce' ? activeTabFg : inactiveTabFg} strokeWidth={2} /> },
    { key: 'website', label: 'Website', icon: <Globe size={16} color={tab === 'website' ? activeTabFg : inactiveTabFg} strokeWidth={2} /> },
    { key: 'shoppers', label: 'Shoppers', icon: <Users size={16} color={tab === 'shoppers' ? activeTabFg : inactiveTabFg} strokeWidth={2} /> },
    { key: 'businesses', label: 'Businesses', icon: <Building2 size={16} color={tab === 'businesses' ? activeTabFg : inactiveTabFg} strokeWidth={2} /> },
    { key: 'onboarding', label: 'Onboarding', icon: <Flag size={16} color={tab === 'onboarding' ? activeTabFg : inactiveTabFg} strokeWidth={2} /> },
    { key: 'invites', label: 'Invites', icon: <Ticket size={16} color={tab === 'invites' ? activeTabFg : inactiveTabFg} strokeWidth={2} /> },
    { key: 'requests', label: pendingRequestCount > 0 ? `Requests (${pendingRequestCount})` : 'Requests', icon: <Pencil size={16} color={tab === 'requests' ? activeTabFg : inactiveTabFg} strokeWidth={2} /> },
  ];

  const consoleTheme: ConsoleTheme = {
    isDark,
    cardBg,
    elevatedCardBg,
    controlBg,
    borderColor,
    softBorderColor,
    textPrimary,
    textSecondary,
    textMuted,
    textFaint,
    iconMuted,
    activeTabBg,
    activeTabFg,
  };

  const renderTopMetric = (title: string, value: string | number, subtitle: string, icon: React.ReactNode) => (
    <View
      key={title}
      style={{
        flex: 1,
        minWidth: 240,
        borderRadius: 24,
        borderWidth: 1,
        borderColor,
        backgroundColor: cardBg,
        paddingHorizontal: 24,
        paddingVertical: 22,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View>
          <Text style={{ color: textFaint, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' }}>{title}</Text>
          <Text style={{ color: textPrimary, fontSize: 24, fontWeight: '600', marginTop: 16 }}>{value}</Text>
          <Text style={{ color: textMuted, fontSize: 13, marginTop: 10 }}>{subtitle}</Text>
        </View>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: elevatedCardBg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {icon}
        </View>
      </View>
    </View>
  );

  const renderOverview = () => {
    const maxSignups = Math.max(1, ...signupsSeries.map((entry) => entry.count));
    return (
      <View style={{ gap: 28 }}>
        <View>
          <Text style={{ color: textPrimary, fontSize: 28, fontWeight: '600' }}>Overview</Text>
          <Text style={{ color: textMuted, fontSize: 15, marginTop: 8 }}>A quieter look across every business on Fyll.</Text>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
          {renderTopMetric('Active', businessMetrics.active, `${businessMetrics.inactive} inactive`, <Building2 size={18} color={iconMuted} strokeWidth={2} />)}
          {renderTopMetric('Total Businesses', businessMetrics.total, `${businessMetrics.active} active accounts`, <Crown size={18} color={iconMuted} strokeWidth={2} />)}
          {renderTopMetric('New (30d)', newThisMonth, `${businessMetrics.joinedInvites} founder joins`, <ArrowUpRight size={18} color={iconMuted} strokeWidth={2} />)}
          {renderTopMetric('Pending Invites', businessMetrics.pendingInvites, 'Awaiting redemption', <Ticket size={18} color={iconMuted} strokeWidth={2} />)}
        </View>

        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderColor,
            backgroundColor: cardBg,
            padding: 24,
            gap: 18,
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View>
              <Text style={{ color: textPrimary, fontSize: 20, fontWeight: '600' }}>Signups · last 12 weeks</Text>
              <Text style={{ color: textMuted, fontSize: 14, marginTop: 6 }}>Weekly business onboarding volume.</Text>
            </View>
            <Text style={{ color: textFaint, fontSize: 14 }}>Total {businessRows.length}</Text>
          </View>

          <View style={{ height: 170, justifyContent: 'flex-end' }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, height: 118 }}>
              {signupsSeries.map((entry) => {
                const height = Math.max(10, Math.round((entry.count / maxSignups) * 98));
                return (
                  <View key={entry.label} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
                    <View style={{ width: '100%', maxWidth: 72, alignItems: 'center' }}>
                      <View
                        style={{
                          width: 8,
                          height,
                          borderRadius: 999,
                          backgroundColor: textPrimary,
                          opacity: entry.count === 0 ? 0.15 : 1,
                        }}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginTop: 14 }}>
              {signupsSeries.map((entry) => (
                <Text key={`${entry.label}-label`} style={{ flex: 1, color: textFaint, fontSize: 11, textAlign: 'center' }}>
                  {entry.label}
                </Text>
              ))}
            </View>
          </View>
        </View>

        <View style={{ flexDirection: Platform.OS === 'web' ? 'row' : 'column', gap: 18 }}>
          <View
            style={{
              flex: 1,
              borderRadius: 24,
              borderWidth: 1,
              borderColor,
              backgroundColor: cardBg,
              overflow: 'hidden',
            }}
          >
            <View style={{ paddingHorizontal: 24, paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: borderColor, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: textPrimary, fontSize: 16, fontWeight: '600' }}>Recently joined</Text>
              <Text style={{ color: textFaint, fontSize: 13 }}>{Math.min(5, businessRows.length)} of {businessRows.length}</Text>
            </View>
            {businessRows.slice(0, 5).map((business, index) => {
              const statusStyle = statusCardStyle(business.state);
              return (
                <View
                  key={business.business_id}
                  style={{
                    paddingHorizontal: 24,
                    paddingVertical: 18,
                    borderBottomWidth: index === Math.min(5, businessRows.length) - 1 ? 0 : 1,
                    borderBottomColor: softBorderColor,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 16,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: textPrimary, fontSize: 16, fontWeight: '600' }}>{business.business_name || business.company_name}</Text>
                    <Text style={{ color: textMuted, fontSize: 13, marginTop: 6 }}>
                      {business.business_website || business.business_phone || `/${business.business_slug}`}
                    </Text>
                    <Text style={{ color: textFaint, fontSize: 11, marginTop: 4 }} numberOfLines={1}>
                      {business.owner_email || business.business_id}
                    </Text>
                  </View>
                  <Text style={{ color: textFaint, fontSize: 14 }}>{business.joinedAgoLabel}</Text>
                  <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: statusStyle.borderColor, backgroundColor: statusStyle.bgColor }}>
                    <Text style={{ color: statusStyle.textColor, fontSize: 11, letterSpacing: 1 }}>{statusStyle.label}</Text>
                  </View>
                </View>
              );
            })}
          </View>

          <View
            style={{
              flex: 1,
              borderRadius: 24,
              borderWidth: 1,
              borderColor,
              backgroundColor: cardBg,
              overflow: 'hidden',
            }}
          >
            <View style={{ paddingHorizontal: 24, paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: borderColor, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: textPrimary, fontSize: 16, fontWeight: '600' }}>Activity</Text>
              <Text style={{ color: textFaint, fontSize: 13 }}>Last {activityFeed.length}</Text>
            </View>
            {activityFeed.map((item, index) => (
              <View
                key={item.id}
                style={{
                  paddingHorizontal: 24,
                  paddingVertical: 18,
                  borderBottomWidth: index === activityFeed.length - 1 ? 0 : 1,
                  borderBottomColor: softBorderColor,
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  gap: 14,
                }}
              >
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: elevatedCardBg, alignItems: 'center', justifyContent: 'center' }}>
                  <Clock3 size={16} color={iconMuted} strokeWidth={2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: textPrimary, fontSize: 15, fontWeight: '500' }}>{item.label}</Text>
                  <Text style={{ color: textMuted, fontSize: 13, marginTop: 4 }}>{item.meta}</Text>
                </View>
                <Text style={{ color: textFaint, fontSize: 12 }}>{formatRelativeDays(item.createdAt)}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    );
  };

  const renderBusinessFilterPill = (key: BusinessFilter, label: string, count: number) => {
    const selected = businessFilter === key;
    return (
      <Pressable
        key={key}
        onPress={() => setBusinessFilter(key)}
        style={{
          height: 34,
          paddingHorizontal: 14,
          borderRadius: 999,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: selected ? activeTabBg : controlBg,
          borderWidth: selected ? 0 : 1,
          borderColor: selected ? 'transparent' : borderColor,
        }}
      >
        <Text style={{ color: selected ? activeTabFg : textMuted, fontSize: 12, fontWeight: selected ? '600' : '500' }}>
          {label} {count > 0 ? `· ${count}` : ''}
        </Text>
      </Pressable>
    );
  };

  const renderSelectedBusinessPanel = () => {
    if (!selectedBusiness) return null;

    const displayName = selectedBusiness.business_name || selectedBusiness.company_name;
    // Partner logins show up as businesses too (named "Partner · …"); they only need a login link.
    const isPartnerAccount = Boolean(partnerOf) || displayName.startsWith('Partner · ');
    const partnerLoginUrl = `${FYLL_PARTNER_PORTAL_ORIGIN}/partner-login`;
    const publicUsername = storefrontHandle || selectedBusiness.business_slug;
    const publicLinks = publicUsername
      ? [
          { label: 'Storefront', url: `https://${publicUsername}.${STOREFRONT_PRIMARY_DOMAIN}`, canOpen: true, templateFor: null },
          { label: 'Bill link', url: `${FYLL_PAY_ORIGIN}/${publicUsername}/BILL-CODE`, canOpen: false, templateFor: 'bill' },
          { label: 'Returns', url: `${FYLL_RETURNS_ORIGIN}/${publicUsername}`, canOpen: true, templateFor: null },
          { label: 'Delivery confirmation', url: `${FYLL_DELIVERY_CONFIRMATION_ORIGIN}/${publicUsername}/ORDER-CODE`, canOpen: false, templateFor: 'order' },
          { label: 'Order tracking', url: `${FYLL_TRACKING_ORIGIN}/${publicUsername}/TRACKING-CODE`, canOpen: false, templateFor: 'order' },
          { label: 'Quote link', url: `${FYLL_PAYMENT_ORIGIN}/${publicUsername}/quote/QUOTE-NUMBER`, canOpen: false, templateFor: 'quote' },
        ]
      : [];
    return (
      <>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor }}>
              <Text style={{ color: textSecondary, fontSize: 11, fontWeight: '500' }}>{statusCardStyle(selectedBusiness.state).label}</Text>
            </View>
            <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor }}>
              <Text style={{ color: textSecondary, fontSize: 11, fontWeight: '500' }}>{selectedBusiness.plan}</Text>
            </View>
          </View>
          <Pressable onPress={() => setSelectedBusinessId(null)}>
            <X size={24} color={textMuted} strokeWidth={2} />
          </Pressable>
        </View>

        <Text style={{ color: textPrimary, fontSize: 20, fontWeight: '600', marginTop: 24 }}>
          {displayName}
        </Text>

        {partnerOf ? (
          <View style={{ marginTop: 18, borderRadius: 16, borderWidth: 1, borderColor, backgroundColor: headerBg, padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase' }}>Partner account</Text>
              <Text style={{ color: textPrimary, fontSize: 14, fontWeight: '600', marginTop: 6 }} numberOfLines={1}>Works with {partnerOf.business_name}</Text>
            </View>
            <Pressable
              onPress={() => setSelectedBusinessId(partnerOf.business_id)}
              style={{ height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ color: textSecondary, fontSize: 12.5, fontWeight: '600' }}>Open business</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={{ gap: 14, marginTop: 22 }}>
          {[
            { icon: <Mail size={18} color={iconMuted} strokeWidth={2} />, value: selectedBusiness.owner_email || 'No owner email' },
            { icon: <Calendar size={18} color={iconMuted} strokeWidth={2} />, value: `Joined ${selectedBusiness.joinedAgoLabel}` },
            { icon: <Clock3 size={18} color={iconMuted} strokeWidth={2} />, value: `Last active ${formatRelativeDays(selectedBusiness.lastActiveAt)}` },
          ].map((item, index) => (
            <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              {item.icon}
              <Text style={{ color: textSecondary, fontSize: 14, fontWeight: '400' }}>{item.value}</Text>
            </View>
          ))}
        </View>

        {isPartnerAccount ? null : (
        <View style={{ flexDirection: 'row', gap: 14, marginTop: 24 }}>
          <View style={{ flex: 1, borderRadius: 18, borderWidth: 1, borderColor, backgroundColor: headerBg, padding: 18 }}>
            <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase' }}>Pending invites</Text>
            <Text style={{ color: textPrimary, fontSize: 20, fontWeight: '600', marginTop: 16 }}>{selectedBusiness.pending_invite_count ?? 0}</Text>
          </View>
          <View style={{ flex: 1, borderRadius: 18, borderWidth: 1, borderColor, backgroundColor: headerBg, padding: 18 }}>
            <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase' }}>Joined founders</Text>
            <Text style={{ color: textPrimary, fontSize: 20, fontWeight: '600', marginTop: 16 }}>{selectedBusiness.joined_invite_count ?? 0}</Text>
          </View>
        </View>
        )}

        {isPartnerAccount ? (
          <View style={{ marginTop: 24 }}>
            <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 12 }}>Partner login</Text>
            <View style={{ borderRadius: 18, borderWidth: 1, borderColor, backgroundColor: headerBg, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: textMuted, fontSize: 12, fontWeight: '400' }}>Partner login link</Text>
                <Text style={{ color: textPrimary, fontSize: 13, fontWeight: '500', marginTop: 8 }} numberOfLines={1}>{partnerLoginUrl.replace(/^https?:\/\//, '')}</Text>
              </View>
              <Pressable
                onPress={async () => {
                  await Clipboard.setStringAsync(partnerLoginUrl);
                  setSuccessMessage('Partner login link copied.');
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }}
                accessibilityLabel="Copy partner login link"
                style={{ height: 38, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor, flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <Copy size={14} color={textMuted} strokeWidth={2} />
                <Text style={{ color: textSecondary, fontSize: 12.5, fontWeight: '600' }}>Copy</Text>
              </Pressable>
            </View>
          </View>
        ) : (
        <View style={{ marginTop: 24 }}>
          <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 12 }}>Business settings</Text>
          <View style={{ gap: 12 }}>
            <View style={{ borderRadius: 18, borderWidth: 1, borderColor, backgroundColor: headerBg, padding: 16 }}>
              {isEditingBusinessName ? (
                (() => {
                  const draftSlug = handleDraft.toLowerCase().replace(/[^a-z0-9]+/g, '');
                  const addressesWillChange = draftSlug.length > 0 && draftSlug !== storefrontHandle;
                  const inputStyle = {
                    height: 46,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor,
                    backgroundColor: isDark ? '#111111' : '#FFFFFF',
                    color: textPrimary,
                    paddingHorizontal: 14,
                    fontSize: 15,
                    fontWeight: '500' as const,
                  };
                  return (
                    <View style={{ gap: 12 }}>
                      <Text style={{ color: textPrimary, fontSize: 14, fontWeight: '600' }}>Business identity</Text>
                      <View style={{ gap: 6 }}>
                        <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase' }}>Business name</Text>
                        <TextInput
                          value={businessNameDraft}
                          onChangeText={(value) => { setBusinessNameDraft(value); setBusinessNameError(''); }}
                          autoFocus
                          maxLength={80}
                          placeholder="Business name"
                          placeholderTextColor={textFaint}
                          style={inputStyle}
                          selectionColor={textPrimary}
                        />
                      </View>
                      <View style={{ gap: 6 }}>
                        <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase' }}>Company name</Text>
                        <TextInput
                          value={companyNameDraft}
                          onChangeText={(value) => { setCompanyNameDraft(value); setBusinessNameError(''); }}
                          maxLength={120}
                          placeholder="Company name"
                          placeholderTextColor={textFaint}
                          style={inputStyle}
                          selectionColor={textPrimary}
                        />
                      </View>
                      <View style={{ gap: 6 }}>
                        <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase' }}>Public username</Text>
                        <TextInput
                          value={handleDraft}
                          onChangeText={(value) => { setHandleDraft(value); setBusinessNameError(''); }}
                          autoCapitalize="none"
                          maxLength={60}
                          placeholder="e.g. minteyewear"
                          placeholderTextColor={textFaint}
                          onSubmitEditing={() => { void handleSaveBusinessName(); }}
                          style={inputStyle}
                          selectionColor={textPrimary}
                        />
                        <Text style={{ color: textMuted, fontSize: 12, lineHeight: 17 }}>
                          Letters and numbers only. Used across every Fyll customer link and the storefront address.
                        </Text>
                      </View>
                      {addressesWillChange ? (
                        <View style={{ borderRadius: 14, borderWidth: 1, borderColor: 'rgba(245,158,11,0.35)', backgroundColor: 'rgba(245,158,11,0.08)', padding: 12, gap: 4 }}>
                          <Text style={{ color: textPrimary, fontSize: 12.5, fontWeight: '600' }}>This also changes their addresses</Text>
                          <Text style={{ color: textSecondary, fontSize: 12.5 }}>Tracking, returns, delivery, quote and bill links will use: {draftSlug}</Text>
                          <Text style={{ color: textSecondary, fontSize: 12.5 }}>Storefront: {draftSlug}.fyll.store</Text>
                          <Text style={{ color: textMuted, fontSize: 12, lineHeight: 17, marginTop: 2 }}>Links already shared under the old username will stop working.</Text>
                        </View>
                      ) : (
                        <Text style={{ color: textMuted, fontSize: 12, lineHeight: 17 }}>
                          Business and company names control what staff see. Only the public username controls customer-facing links.
                        </Text>
                      )}
                      {businessNameError ? <Text style={{ color: '#F87171', fontSize: 12.5 }}>{businessNameError}</Text> : null}
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <Pressable
                          onPress={() => { void handleSaveBusinessName(); }}
                          disabled={isSavingBusinessName}
                          style={{ height: 38, paddingHorizontal: 18, borderRadius: 999, backgroundColor: textPrimary, alignItems: 'center', justifyContent: 'center', opacity: isSavingBusinessName ? 0.6 : 1 }}
                        >
                          <Text style={{ color: isDark ? '#111111' : '#FFFFFF', fontSize: 13, fontWeight: '600' }}>{isSavingBusinessName ? 'Saving…' : 'Save identity'}</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => { setIsEditingBusinessName(false); setBusinessNameError(''); }}
                          style={{ height: 38, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center' }}
                        >
                          <Text style={{ color: textSecondary, fontSize: 13, fontWeight: '600' }}>Cancel</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })()
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
                    <Text style={{ color: textPrimary, fontSize: 14, fontWeight: '600' }}>Business identity</Text>
                    {[
                      { label: 'Business name', value: displayName },
                      { label: 'Company name', value: selectedBusiness.company_name || displayName },
                      { label: 'Public username', value: storefrontHandle === null ? 'Loading…' : storefrontHandle || 'Not assigned' },
                    ].map((item) => (
                      <View key={item.label} style={{ gap: 4 }}>
                        <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 0.7, textTransform: 'uppercase' }}>{item.label}</Text>
                        <Text style={{ color: textPrimary, fontSize: 13.5, fontWeight: '500' }}>{item.value}</Text>
                      </View>
                    ))}
                  </View>
                  <Pressable
                    onPress={handleStartEditBusinessName}
                    accessibilityLabel="Edit business identity"
                    hitSlop={8}
                    style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Pencil size={14} color={textMuted} strokeWidth={2.2} />
                  </Pressable>
                </View>
              )}
            </View>
            <View style={{ borderRadius: 18, borderWidth: 1, borderColor, backgroundColor: headerBg, padding: 16 }}>
              <Text style={{ color: textMuted, fontSize: 12, fontWeight: '400' }}>Invite limit</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
                <TextInput
                  value={inviteLimitDraft}
                  onChangeText={setInviteLimitDraft}
                  keyboardType="number-pad"
                  style={{
                    width: 90,
                    height: 40,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor,
                    backgroundColor: isDark ? '#111111' : '#FFFFFF',
                    color: textPrimary,
                    textAlign: 'center',
                    fontSize: 13,
                    fontWeight: '500',
                  }}
                  selectionColor={textPrimary}
                />
                <Pressable
                  onPress={() => { void handleSaveInviteLimit(); }}
                  style={{
                    height: 40,
                    paddingHorizontal: 16,
                    borderRadius: 999,
                    backgroundColor: primaryButtonBg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: isSavingLimit ? 0.75 : 1,
                  }}
                >
                  {isSavingLimit ? (
                    <ActivityIndicator size="small" color={primaryButtonText} />
                  ) : (
                    <Text style={{ color: primaryButtonText, fontSize: 12, fontWeight: '600' }}>Save limit</Text>
                  )}
                </Pressable>
              </View>
            </View>
            <View style={{ borderRadius: 18, borderWidth: 1, borderColor, backgroundColor: headerBg, padding: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: textMuted, fontSize: 12, fontWeight: '400' }}>Feature access</Text>
                  <Text style={{ color: textFaint, fontSize: 12, lineHeight: 18, marginTop: 6 }}>
                    Disable features for this business without affecting other onboarded businesses.
                  </Text>
                </View>
                <Pressable
                  onPress={() => { void handleSaveFeatureAccess(); }}
                  disabled={isSavingFeatures}
                  style={{
                    height: 36,
                    paddingHorizontal: 14,
                    borderRadius: 999,
                    backgroundColor: primaryButtonBg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: isSavingFeatures ? 0.75 : 1,
                  }}
                >
                  {isSavingFeatures ? (
                    <ActivityIndicator size="small" color={primaryButtonText} />
                  ) : (
                    <Text style={{ color: primaryButtonText, fontSize: 12, fontWeight: '600' }}>Save</Text>
                  )}
                </Pressable>
              </View>

              <View style={{ gap: 10, marginTop: 14 }}>
                {SWITCHABLE_BUSINESS_FEATURES.map((feature) => {
                  const enabled = featureAccessDraft[feature.key];
                  return (
                    <Pressable
                      key={feature.key}
                      onPress={() => handleToggleFeature(feature.key)}
                      disabled={isSavingFeatures}
                      style={{
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: enabled ? 'rgba(34,197,94,0.26)' : 'rgba(239,68,68,0.26)',
                        backgroundColor: enabled ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.08)',
                        padding: 12,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 12,
                        opacity: isSavingFeatures ? 0.72 : 1,
                      }}
                    >
                      <View
                        style={{
                          width: 42,
                          height: 24,
                          borderRadius: 999,
                          padding: 3,
                          backgroundColor: enabled ? '#22C55E' : '#71717A',
                          alignItems: enabled ? 'flex-end' : 'flex-start',
                          justifyContent: 'center',
                        }}
                      >
                        <View style={{ width: 18, height: 18, borderRadius: 999, backgroundColor: '#FFFFFF' }} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ color: textPrimary, fontSize: 13, fontWeight: '600' }}>{feature.label}</Text>
                        <Text style={{ color: textMuted, fontSize: 12, lineHeight: 17, marginTop: 4 }}>{feature.description}</Text>
                      </View>
                      <Text style={{ color: enabled ? '#22C55E' : '#F87171', fontSize: 11, fontWeight: '700' }}>
                        {enabled ? 'ON' : 'OFF'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', marginTop: 26, marginBottom: 12 }}>External links</Text>
          <View style={{ borderRadius: 18, borderWidth: 1, borderColor, backgroundColor: headerBg, overflow: 'hidden' }}>
            <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 13, borderBottomWidth: 1, borderBottomColor: softBorderColor }}>
              <Text style={{ color: textPrimary, fontSize: 14, fontWeight: '600' }}>Company links</Text>
              <Text style={{ color: textMuted, fontSize: 12, lineHeight: 17, marginTop: 5 }}>
                Every customer-facing Fyll address assigned to this business.
              </Text>
            </View>
            {publicLinks.length > 0 ? publicLinks.map((link, index) => (
              <View
                key={link.label}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 13,
                  borderBottomWidth: index === publicLinks.length - 1 ? 0 : 1,
                  borderBottomColor: softBorderColor,
                  gap: 9,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: textMuted, fontSize: 11.5, fontWeight: '500' }}>{link.label}</Text>
                    <Text selectable style={{ color: textPrimary, fontSize: 12.5, fontWeight: '500', marginTop: 5 }} numberOfLines={2}>
                      {link.url}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                    <Pressable
                      onPress={async () => {
                        await Clipboard.setStringAsync(link.url);
                        setSuccessMessage(`${link.label} copied.`);
                        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      }}
                      accessibilityLabel={`Copy ${link.label}`}
                      style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Copy size={13} color={textMuted} strokeWidth={2} />
                    </Pressable>
                    {link.canOpen ? (
                      <Pressable
                        onPress={() => { void Linking.openURL(link.url); }}
                        accessibilityLabel={`Open ${link.label}`}
                        style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center' }}
                      >
                        <ExternalLink size={13} color={textMuted} strokeWidth={2} />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
                {link.templateFor ? (
                  <Text style={{ color: textFaint, fontSize: 11, lineHeight: 15 }}>
                    Template — the final link replaces the code when a {link.templateFor} is created.
                  </Text>
                ) : null}
              </View>
            )) : (
              <Text style={{ color: textMuted, fontSize: 13, padding: 16 }}>No public username has been assigned yet.</Text>
            )}
          </View>
        </View>
        )}

        {isPartnerAccount ? null : (
          <View style={{ marginTop: 24 }}>
            <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 12 }}>Account access</Text>
            <View style={{ borderRadius: 18, borderWidth: 1, borderColor: selectedBusiness.state === 'disabled' ? 'rgba(239,68,68,0.28)' : borderColor, backgroundColor: headerBg, padding: 16, gap: 12 }}>
              {selectedBusiness.state === 'disabled' ? (
                <>
                  <Text style={{ color: textPrimary, fontSize: 14, fontWeight: '600' }}>This business is disabled</Text>
                  <Text style={{ color: textMuted, fontSize: 12.5, lineHeight: 18 }}>
                    Everyone signed in to it sees an "account disabled" screen. Nothing has been deleted.
                    {disabledBusinesses[selectedBusiness.business_id]?.reason ? `\nNote: ${disabledBusinesses[selectedBusiness.business_id]?.reason}` : ''}
                  </Text>
                  {disableError ? <Text style={{ color: '#F87171', fontSize: 12.5 }}>{disableError}</Text> : null}
                  <Pressable
                    onPress={() => { void handleSetBusinessDisabled(false); }}
                    disabled={isSavingDisabled}
                    style={{ height: 42, borderRadius: 999, backgroundColor: textPrimary, alignItems: 'center', justifyContent: 'center', opacity: isSavingDisabled ? 0.6 : 1 }}
                  >
                    <Text style={{ color: isDark ? '#111111' : '#FFFFFF', fontSize: 13, fontWeight: '600' }}>{isSavingDisabled ? 'Saving…' : 'Enable business'}</Text>
                  </Pressable>
                </>
              ) : isConfirmingDisable ? (
                <>
                  <Text style={{ color: textPrimary, fontSize: 14, fontWeight: '600' }}>Disable {displayName}?</Text>
                  <Text style={{ color: textMuted, fontSize: 12.5, lineHeight: 18 }}>
                    Everyone in this business is stopped on an "account disabled" screen within about a minute. Nothing is deleted, and you can enable it again any time.
                  </Text>
                  <TextInput
                    value={disableReasonDraft}
                    onChangeText={setDisableReasonDraft}
                    placeholder="Note shown to them (optional)"
                    placeholderTextColor={textFaint}
                    maxLength={300}
                    style={{ height: 44, borderRadius: 14, borderWidth: 1, borderColor, backgroundColor: isDark ? '#111111' : '#FFFFFF', color: textPrimary, paddingHorizontal: 14, fontSize: 14 }}
                    selectionColor={textPrimary}
                  />
                  {disableError ? <Text style={{ color: '#F87171', fontSize: 12.5 }}>{disableError}</Text> : null}
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <Pressable
                      onPress={() => { void handleSetBusinessDisabled(true); }}
                      disabled={isSavingDisabled}
                      style={{ height: 40, paddingHorizontal: 18, borderRadius: 999, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center', opacity: isSavingDisabled ? 0.6 : 1 }}
                    >
                      <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600' }}>{isSavingDisabled ? 'Disabling…' : 'Disable business'}</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => { setIsConfirmingDisable(false); setDisableError(''); }}
                      style={{ height: 40, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text style={{ color: textSecondary, fontSize: 13, fontWeight: '600' }}>Cancel</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <Text style={{ color: textMuted, fontSize: 12.5, lineHeight: 18 }}>
                    Disabling pauses this business's access to Fyll without deleting anything.
                  </Text>
                  <Pressable
                    onPress={() => { setDisableError(''); setIsConfirmingDisable(true); }}
                    style={{ height: 42, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(239,68,68,0.4)', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: '#EF4444', fontSize: 13, fontWeight: '600' }}>Disable business</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        )}
      </>
    );
  };

  const renderBusinesses = () => (
    <View style={{ gap: 22 }}>
      <View style={{ flexDirection: Platform.OS === 'web' ? 'row' : 'column', justifyContent: 'space-between', gap: 18, alignItems: Platform.OS === 'web' ? 'flex-end' : 'stretch' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: textPrimary, fontSize: 28, fontWeight: '600' }}>Businesses</Text>
          <Text style={{ color: textMuted, fontSize: 15, marginTop: 8 }}>All accounts using Fyll.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
            {renderBusinessFilterPill('all', 'All', businessRows.length)}
            {renderBusinessFilterPill('active', 'Active', businessMetrics.active)}
            {renderBusinessFilterPill('inactive', 'Inactive', businessMetrics.inactive)}
            {renderBusinessFilterPill('disabled', 'Disabled', businessMetrics.disabled)}
          </View>
        </View>

        <View
          style={{
            width: Platform.OS === 'web' ? 340 : '100%',
            height: 46,
            borderRadius: 999,
            borderWidth: 1,
            borderColor,
            backgroundColor: controlBg,
            paddingHorizontal: 14,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Search size={17} color={textMuted} strokeWidth={2} />
          <TextInput
            value={businessSearch}
            onChangeText={setBusinessSearch}
            placeholder="Search businesses..."
            placeholderTextColor={textMuted}
            style={{ flex: 1, marginLeft: 10, color: textPrimary, fontSize: 14 }}
            selectionColor={textPrimary}
          />
          <SearchClearButton visible={Boolean(businessSearch.trim())} onPress={() => setBusinessSearch('')} />
        </View>
      </View>

      <View
        style={{
          width: '100%',
          borderRadius: 24,
          borderWidth: 1,
          borderColor,
          backgroundColor: panelBg,
          overflow: 'hidden',
        }}
      >
          <View style={{ paddingHorizontal: 26, paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: borderColor, flexDirection: 'row' }}>
            {['Business', 'Plan', 'Last active', 'Used invites', 'Pending', 'Status'].map((label, index) => (
              <Text
                key={label}
                style={{
                  width: index === 0 ? '28%' : index === 1 ? '12%' : index === 2 ? '18%' : index === 3 ? '12%' : index === 4 ? '13%' : '12%',
                  color: textFaint,
                  fontSize: 12,
                  textTransform: 'uppercase',
                  letterSpacing: 1,
                }}
              >
                {label}
              </Text>
            ))}
          </View>

          {isLoadingBusinesses ? (
            <View style={{ padding: 36, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={textPrimary} />
            </View>
          ) : filteredBusinesses.length === 0 ? (
            <View style={{ padding: 36, alignItems: 'center' }}>
              <Slash size={18} color={textMuted} strokeWidth={2} />
              <Text style={{ color: textFaint, marginTop: 12 }}>No businesses match this filter.</Text>
            </View>
          ) : (
            filteredBusinesses.map((business, index) => {
              const selected = business.business_id === selectedBusinessId;
              const statusStyle = statusCardStyle(business.state);
              return (
                <Pressable
                  key={business.business_id}
                  onPress={() => setSelectedBusinessId(business.business_id)}
                  style={{
                    paddingHorizontal: 26,
                    paddingVertical: 18,
                    borderBottomWidth: index === filteredBusinesses.length - 1 ? 0 : 1,
                    borderBottomColor: softBorderColor,
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: selected ? elevatedCardBg : panelBg,
                  }}
                >
                  <View style={{ width: '28%', paddingRight: 18 }}>
                    <Text style={{ color: textPrimary, fontSize: 14, fontWeight: selected ? '600' : '500' }}>
                      {business.business_name || business.company_name}
                    </Text>
                    <Text style={{ color: textMuted, fontSize: 13, marginTop: 6 }}>
                      {business.business_website || business.business_phone || `/${business.business_slug}`}
                    </Text>
                  </View>
                  <Text style={{ width: '12%', color: textSecondary, fontSize: 13, fontWeight: '400' }}>{business.plan}</Text>
                  <Text style={{ width: '18%', color: textSecondary, fontSize: 13, fontWeight: '400' }}>{formatRelativeDays(business.lastActiveAt)}</Text>
                  <Text style={{ width: '12%', color: textSecondary, fontSize: 13, fontWeight: '400' }}>{business.invite_used_count ?? 0}</Text>
                  <Text style={{ width: '13%', color: textSecondary, fontSize: 13, fontWeight: '400' }}>{business.pending_invite_count ?? 0}</Text>
                  <View style={{ width: '12%' }}>
                    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: statusStyle.borderColor, backgroundColor: statusStyle.bgColor }}>
                      <Text style={{ color: statusStyle.textColor, fontSize: 10, fontWeight: '500', letterSpacing: 0.8 }}>{statusStyle.label}</Text>
                    </View>
                  </View>
                  <View style={{ width: '5%', alignItems: 'flex-end' }}>
                    <MoreHorizontal size={16} color={textFaint} strokeWidth={2} />
                  </View>
                </Pressable>
              );
            })
          )}
      </View>
    </View>
  );

  const renderRequests = () => {
    const pending = changeRequests.filter((request) => request.status === 'pending');
    const history = changeRequests.filter((request) => request.status !== 'pending');
    const kindLabel = (kind: ChangeRequest['kind']) => (kind === 'storefront_handle' ? 'Public username' : 'Business name');
    const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

    const renderCard = (request: ChangeRequest) => {
      const isPending = request.status === 'pending';
      const busy = resolvingRequestId === request.id;
      return (
        <View key={request.id} style={{ borderRadius: 24, borderWidth: 1, borderColor, backgroundColor: cardBg, padding: 22, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: textPrimary, fontSize: 17, fontWeight: '600' }} numberOfLines={1}>{request.business_name}</Text>
              <Text style={{ color: textMuted, fontSize: 13, marginTop: 3 }}>
                {kindLabel(request.kind)} change · {when(request.created_at)}
              </Text>
            </View>
            <View style={{ paddingHorizontal: 12, height: 26, borderRadius: 999, justifyContent: 'center', backgroundColor: isPending ? 'rgba(245,176,65,0.16)' : request.status === 'approved' ? 'rgba(34,197,94,0.14)' : 'rgba(161,161,170,0.16)' }}>
              <Text style={{ color: isPending ? '#F5B041' : request.status === 'approved' ? '#22C55E' : textMuted, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' }}>{request.status}</Text>
            </View>
          </View>

          <View style={{ flexDirection: Platform.OS === 'web' ? 'row' : 'column', gap: 12 }}>
            <View style={{ flex: 1, borderRadius: 16, borderWidth: 1, borderColor, backgroundColor: controlBg, padding: 14 }}>
              <Text style={{ color: textFaint, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>Current</Text>
              <Text style={{ color: textSecondary, fontSize: 15, fontWeight: '500', marginTop: 6 }}>{request.current_value || '—'}</Text>
            </View>
            <View style={{ flex: 1, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(213,224,87,0.35)', backgroundColor: 'rgba(213,224,87,0.08)', padding: 14 }}>
              <Text style={{ color: textFaint, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>Requested</Text>
              <Text style={{ color: textPrimary, fontSize: 15, fontWeight: '600', marginTop: 6 }}>{request.requested_value}</Text>
            </View>
          </View>

          <Text style={{ color: textMuted, fontSize: 13 }}>
            Asked by {request.requester_name || 'a team member'}{request.requester_email ? ` · ${request.requester_email}` : ''}
          </Text>
          {request.note ? <Text style={{ color: textSecondary, fontSize: 14, lineHeight: 20 }}>“{request.note}”</Text> : null}

          {isPending ? (
            <>
              <Text style={{ color: textMuted, fontSize: 12.5, lineHeight: 18 }}>
                {request.kind === 'storefront_handle'
                  ? 'Approving updates the username across storefront, tracking, returns, delivery, quote and payment links. Old links will stop working.'
                  : 'Approving renames the business and updates all of its Fyll public links. Old links will stop working.'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  onPress={() => { void resolveChangeRequest(request, true); }}
                  disabled={Boolean(resolvingRequestId)}
                  style={{ height: 42, paddingHorizontal: 22, borderRadius: 999, backgroundColor: '#D5E057', alignItems: 'center', justifyContent: 'center', opacity: resolvingRequestId ? 0.6 : 1, flexDirection: 'row', gap: 8 }}
                >
                  {busy ? <ActivityIndicator size="small" color="#1E1E1E" /> : null}
                  <Text style={{ color: '#1E1E1E', fontSize: 14, fontWeight: '700' }}>Approve</Text>
                </Pressable>
                <Pressable
                  onPress={() => { void resolveChangeRequest(request, false); }}
                  disabled={Boolean(resolvingRequestId)}
                  style={{ height: 42, paddingHorizontal: 20, borderRadius: 999, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center', opacity: resolvingRequestId ? 0.6 : 1 }}
                >
                  <Text style={{ color: textSecondary, fontSize: 14, fontWeight: '600' }}>Decline</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Text style={{ color: textFaint, fontSize: 12.5 }}>
              {request.status === 'approved' ? 'Approved' : 'Declined'} by {request.resolved_by || 'an admin'}{request.resolved_at ? ` · ${when(request.resolved_at)}` : ''}
            </Text>
          )}
        </View>
      );
    };

    const joinPending = invitationRequests.filter((request) => request.status === 'pending');
    const joinDone = invitationRequests.filter((request) => request.status !== 'pending');
    const yesNo = (value: boolean) => (value ? 'Yes' : 'No');

    const verdictStyle: Record<InvitationAssessment['verdict'], { label: string; fg: string; bg: string }> = {
      invite: { label: 'AI says: invite', fg: '#22C55E', bg: 'rgba(34,197,94,0.14)' },
      decline: { label: 'AI says: not yet', fg: '#F87171', bg: 'rgba(239,68,68,0.12)' },
      needs_review: { label: 'AI says: have a look', fg: '#F5B041', bg: 'rgba(245,176,65,0.16)' },
    };

    const renderAssessment = (request: InvitationRequest) => {
      const ai = request.ai_assessment;
      if (!ai) return null;
      const style = verdictStyle[ai.verdict] ?? verdictStyle.needs_review;
      return (
        <View style={{ borderRadius: 16, borderWidth: 1, borderColor, backgroundColor: controlBg, padding: 14, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ paddingHorizontal: 10, height: 24, borderRadius: 999, justifyContent: 'center', backgroundColor: style.bg }}>
              <Text style={{ color: style.fg, fontSize: 12, fontWeight: '700' }}>{style.label}</Text>
            </View>
            <Text style={{ color: textFaint, fontSize: 12 }}>{when(ai.assessed_at)}</Text>
          </View>
          {ai.reasons.map((reason, index) => (
            <Text key={index} style={{ color: textSecondary, fontSize: 13.5, lineHeight: 19 }}>• {reason}</Text>
          ))}
        </View>
      );
    };

    const renderDeclineEditor = (request: InvitationRequest) => {
      if (!declineDraft) return null;
      const isInvite = declineDraft.kind === 'invite';
      const sending = handlingInvitationId === request.id;
      const inputStyle = { borderRadius: 14, borderWidth: 1, borderColor, backgroundColor: controlBg, paddingHorizontal: 14, paddingVertical: 12, color: textPrimary, fontSize: 14 } as const;
      return (
        <View style={{ gap: 10 }}>
          <Text style={{ color: textFaint, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>{isInvite ? 'Invite email' : 'Decline email'} to {request.email}</Text>
          <TextInput
            value={declineDraft.subject}
            onChangeText={(subject) => setDeclineDraft((draft) => (draft ? { ...draft, subject } : draft))}
            placeholder="Subject"
            placeholderTextColor={textMuted}
            selectionColor={textPrimary}
            style={inputStyle}
          />
          <TextInput
            value={declineDraft.body}
            onChangeText={(body) => setDeclineDraft((draft) => (draft ? { ...draft, body } : draft))}
            placeholder="Your message"
            placeholderTextColor={textMuted}
            selectionColor={textPrimary}
            multiline
            textAlignVertical="top"
            style={[inputStyle, { minHeight: 260, lineHeight: 21 }]}
          />
          <Text style={{ color: textMuted, fontSize: 12.5, lineHeight: 18 }}>
            {isInvite
              ? `Change anything you like, but keep [invite link]: when you press Send invite, Fyll makes their code (or uses the one they already have) and puts the real link, code and expiry date where it says [invite link], [access code] and [expiry date]. It sends from Fyll, and replies come to ${SUPPORT_REPLY_EMAIL}.`
              : `Read it and change anything you like. It sends from Fyll, and replies come to ${SUPPORT_REPLY_EMAIL}.`}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <Pressable
              onPress={() => { void (isInvite ? handleSendInvite(request) : handleSendDecline(request)); }}
              disabled={Boolean(handlingInvitationId) || !declineDraft.subject.trim() || !declineDraft.body.trim()}
              style={{ height: 42, paddingHorizontal: 22, borderRadius: 999, backgroundColor: primaryButtonBg, alignItems: 'center', justifyContent: 'center', opacity: handlingInvitationId ? 0.6 : 1, flexDirection: 'row', gap: 8 }}
            >
              {sending ? <ActivityIndicator size="small" color={primaryButtonText} /> : <Send size={15} color={primaryButtonText} strokeWidth={2} />}
              <Text style={{ color: primaryButtonText, fontSize: 14, fontWeight: '700' }}>{isInvite ? 'Send invite' : 'Send and decline'}</Text>
            </Pressable>
            <Pressable
              onPress={() => setDeclineDraft(null)}
              disabled={Boolean(handlingInvitationId)}
              style={{ height: 42, paddingHorizontal: 20, borderRadius: 999, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ color: textSecondary, fontSize: 14, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
            {isInvite ? null : (
            <Pressable onPress={() => { void handleDeclineWithoutEmail(request); }} disabled={Boolean(handlingInvitationId)} style={{ paddingHorizontal: 6, height: 42, justifyContent: 'center' }}>
              <Text style={{ color: textMuted, fontSize: 13, fontWeight: '500', textDecorationLine: 'underline' }}>Decline without emailing</Text>
            </Pressable>
            )}
          </View>
        </View>
      );
    };

    const openPolicyFile = async (path: string) => {
      const { data, error } = await supabase.storage.from('invitation-request-files').createSignedUrl(path, 60 * 10);
      if (error || !data?.signedUrl) {
        setActionError('Could not open that file.');
        return;
      }
      void Linking.openURL(data.signedUrl);
    };

    // The policies they shared on the form, so you can read them before inviting.
    const renderPolicyEvidence = (request: InvitationRequest) => {
      const evidence = request.policy_evidence;
      if (!evidence) return null;
      const rows = ([['refund', 'Refund policy'], ['return', 'Return policy'], ['delivery', 'Delivery policy']] as const)
        .map(([key, name]) => ({ key, name, item: evidence[key] }))
        .filter((row): row is { key: 'refund' | 'return' | 'delivery'; name: 'Refund policy' | 'Return policy' | 'Delivery policy'; item: PolicyEvidence } => Boolean(row.item));
      if (rows.length === 0) return null;
      return (
        <View style={{ borderRadius: 16, borderWidth: 1, borderColor, backgroundColor: controlBg, padding: 14, gap: 12 }}>
          <Text style={{ color: textFaint, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>Policies they shared</Text>
          {rows.map(({ key, name, item }) => (
            <View key={key} style={{ gap: 4 }}>
              <Text style={{ color: textPrimary, fontSize: 13.5, fontWeight: '600' }}>{name}</Text>
              {item.kind === 'same_as_refund' ? (
                <Text style={{ color: textMuted, fontSize: 13 }}>In their refund policy</Text>
              ) : item.kind === 'link' ? (
                <Pressable onPress={() => { void Linking.openURL(item.value); }}>
                  <Text style={{ color: textSecondary, fontSize: 13, textDecorationLine: 'underline' }} numberOfLines={1}>{item.value}</Text>
                </Pressable>
              ) : item.kind === 'file' ? (
                <Pressable onPress={() => { void openPolicyFile(item.value); }}>
                  <Text style={{ color: textSecondary, fontSize: 13, textDecorationLine: 'underline' }} numberOfLines={1}>Open file{item.name ? `: ${item.name}` : ''}</Text>
                </Pressable>
              ) : (
                <Text selectable style={{ color: textSecondary, fontSize: 13, lineHeight: 19 }} numberOfLines={expandedPolicyIds.includes(`${request.id}:${key}`) ? undefined : 4}
                  onPress={() => setExpandedPolicyIds((current) => current.includes(`${request.id}:${key}`) ? current.filter((id) => id !== `${request.id}:${key}`) : [...current, `${request.id}:${key}`])}
                >{item.value}</Text>
              )}
            </View>
          ))}
        </View>
      );
    };

    const renderJoinCard = (request: InvitationRequest) => {
      const isPending = request.status === 'pending';
      const busy = handlingInvitationId === request.id;
      const assessing = assessingInvitationId === request.id;
      const socials = [
        request.instagram_handle ? { label: `Instagram @${bareHandle(request.instagram_handle)}`, url: `https://instagram.com/${bareHandle(request.instagram_handle)}` } : null,
        request.tiktok_handle ? { label: `TikTok @${bareHandle(request.tiktok_handle)}`, url: `https://www.tiktok.com/@${bareHandle(request.tiktok_handle)}` } : null,
      ].filter((item): item is { label: string; url: string } => Boolean(item));
      return (
        <View key={request.id} style={{ borderRadius: 24, borderWidth: 1, borderColor, backgroundColor: cardBg, padding: 22, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: textPrimary, fontSize: 17, fontWeight: '600' }} numberOfLines={1}>{request.business_name}</Text>
              <Text selectable style={{ color: textMuted, fontSize: 13, marginTop: 3 }}>
                {request.full_name} · {request.email} · {when(request.created_at)}
              </Text>
            </View>
            <View style={{ paddingHorizontal: 12, height: 26, borderRadius: 999, justifyContent: 'center', backgroundColor: isPending ? 'rgba(245,176,65,0.16)' : request.status === 'invited' ? 'rgba(34,197,94,0.14)' : 'rgba(161,161,170,0.16)' }}>
              <Text style={{ color: isPending ? '#F5B041' : request.status === 'invited' ? '#22C55E' : textMuted, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' }}>{request.status}</Text>
            </View>
          </View>

          {isPending ? (
            <>
              <Text selectable style={{ color: textSecondary, fontSize: 14, lineHeight: 20 }}>“{request.message}”</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {[
                  `Refund policy: ${yesNo(request.refund_policy)}`,
                  `Return policy: ${yesNo(request.return_policy)}`,
                  `Delivery policy: ${yesNo(request.delivery_policy)}`,
                ].map((label) => (
                  <View key={label} style={{ paddingHorizontal: 12, height: 28, borderRadius: 999, borderWidth: 1, borderColor, backgroundColor: controlBg, justifyContent: 'center' }}>
                    <Text style={{ color: textSecondary, fontSize: 12.5, fontWeight: '500' }}>{label}</Text>
                  </View>
                ))}
                {socials.map((social) => (
                  <Pressable key={social.url} onPress={() => { void Linking.openURL(social.url); }} style={{ paddingHorizontal: 12, height: 28, borderRadius: 999, borderWidth: 1, borderColor, backgroundColor: controlBg, justifyContent: 'center' }}>
                    <Text style={{ color: textPrimary, fontSize: 12.5, fontWeight: '600' }}>{social.label}</Text>
                  </Pressable>
                ))}
              </View>
              {renderPolicyEvidence(request)}
              {renderAssessment(request)}
              {declineDraft?.requestId === request.id ? renderDeclineEditor(request) : (
              <>
              <Text style={{ color: textMuted, fontSize: 12.5, lineHeight: 18 }}>
                Create invite opens an invite email to {request.email} for you to read first. Nothing is sent until you press Send invite.
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <Pressable
                  onPress={() => { void handleAssessInvitationRequest(request); }}
                  disabled={Boolean(assessingInvitationId)}
                  style={{ height: 42, paddingHorizontal: 20, borderRadius: 999, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center', opacity: assessingInvitationId && !assessing ? 0.6 : 1, flexDirection: 'row', gap: 8 }}
                >
                  {assessing ? <ActivityIndicator size="small" color={iconMuted} /> : <Sparkles size={15} color={textSecondary} strokeWidth={2} />}
                  <Text style={{ color: textSecondary, fontSize: 14, fontWeight: '600' }}>{assessing ? 'Checking…' : request.ai_assessment ? 'Check again' : 'Check with AI'}</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleOpenInvite(request)}
                  disabled={Boolean(handlingInvitationId)}
                  style={{ height: 42, paddingHorizontal: 22, borderRadius: 999, backgroundColor: '#D5E057', alignItems: 'center', justifyContent: 'center', opacity: handlingInvitationId ? 0.6 : 1, flexDirection: 'row', gap: 8 }}
                >
                  {busy ? <ActivityIndicator size="small" color="#1E1E1E" /> : null}
                  <Text style={{ color: '#1E1E1E', fontSize: 14, fontWeight: '700' }}>Create invite</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleOpenDecline(request)}
                  disabled={Boolean(handlingInvitationId)}
                  style={{ height: 42, paddingHorizontal: 20, borderRadius: 999, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center', opacity: handlingInvitationId ? 0.6 : 1 }}
                >
                  <Text style={{ color: textSecondary, fontSize: 14, fontWeight: '600' }}>Decline</Text>
                </Pressable>
              </View>
              </>
              )}
            </>
          ) : (
            <View style={{ gap: 10 }}>
              <Text style={{ color: textFaint, fontSize: 12.5 }}>
                {request.status === 'invited' ? (request.invite_email_sent_at ? 'Invited, email sent' : 'Invited, but the email was never sent') : request.decline_message ? 'Declined, email sent' : 'Declined'}{request.resolved_by ? ` by ${request.resolved_by}` : ''}{request.resolved_at ? ` · ${when(request.resolved_at)}` : ''}
              </Text>
              {request.status === 'invited' && !request.invite_email_sent_at ? (
                declineDraft?.requestId === request.id ? renderDeclineEditor(request) : (
                  <Pressable onPress={() => handleOpenInvite(request)} style={{ alignSelf: 'flex-start', height: 40, paddingHorizontal: 18, borderRadius: 999, backgroundColor: '#D5E057', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#1E1E1E', fontSize: 14, fontWeight: '700' }}>Send invite email</Text>
                  </Pressable>
                )
              ) : null}
            </View>
          )}
        </View>
      );
    };

    return (
      <View style={{ gap: 22 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: textPrimary, fontSize: 28, fontWeight: '600' }}>Requests</Text>
            <Text style={{ color: textMuted, fontSize: 15, marginTop: 8 }}>Businesses asking to join Fyll, and name and storefront handle changes that businesses have asked for.</Text>
          </View>
          <Pressable onPress={() => { void loadChangeRequests(); }} accessibilityLabel="Refresh requests" style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 1, borderColor, alignItems: 'center', justifyContent: 'center' }}>
            {isLoadingRequests ? <ActivityIndicator size="small" color={iconMuted} /> : <RefreshCcw size={16} color={iconMuted} strokeWidth={2} />}
          </Pressable>
        </View>

        {requestsError ? (
          <View style={{ borderRadius: 14, borderWidth: 1, borderColor: 'rgba(239,68,68,0.18)', backgroundColor: 'rgba(239,68,68,0.08)', paddingHorizontal: 14, paddingVertical: 12 }}>
            <Text style={{ color: '#F87171', fontSize: 13 }}>{requestsError}</Text>
          </View>
        ) : null}

        <View style={{ gap: 14 }}>
          <Text style={{ color: textFaint, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>Invite requests · {joinPending.length}</Text>
          {joinPending.length === 0 ? (
            <View style={{ borderRadius: 24, borderWidth: 1, borderStyle: 'dashed', borderColor, padding: 28, alignItems: 'center' }}>
              <Text style={{ color: textSecondary, fontSize: 15, fontWeight: '600' }}>No one waiting for an invite</Text>
              <Text style={{ color: textMuted, fontSize: 13, marginTop: 6, textAlign: 'center' }}>When a business fills in the Request an invitation form, it shows up here.</Text>
            </View>
          ) : joinPending.map(renderJoinCard)}
        </View>

        <View style={{ gap: 14 }}>
          <Text style={{ color: textFaint, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>Name and handle changes · {pending.length}</Text>
          {pending.length === 0 ? (
            <View style={{ borderRadius: 24, borderWidth: 1, borderStyle: 'dashed', borderColor, padding: 28, alignItems: 'center' }}>
              <Text style={{ color: textSecondary, fontSize: 15, fontWeight: '600' }}>No pending requests</Text>
              <Text style={{ color: textMuted, fontSize: 13, marginTop: 6, textAlign: 'center' }}>New name and handle requests will show up here as soon as a business sends one.</Text>
            </View>
          ) : pending.map(renderCard)}
        </View>

        {history.length > 0 || joinDone.length > 0 ? (
          <View style={{ gap: 14 }}>
            <Text style={{ color: textFaint, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>History</Text>
            {joinDone.map(renderJoinCard)}
            {history.map(renderCard)}
          </View>
        ) : null}
      </View>
    );
  };

  const renderInvites = () => (
    <View style={{ gap: 22 }}>
      <View>
        <Text style={{ color: textPrimary, fontSize: 28, fontWeight: '600' }}>Invites</Text>
        <Text style={{ color: textMuted, fontSize: 15, marginTop: 8 }}>Invite fresh founders onto the platform and manage every founder invite in one place.</Text>
      </View>

      <View
        style={{
          borderRadius: 18,
          borderWidth: 1,
          borderColor,
          backgroundColor: controlBg,
          paddingHorizontal: 14,
          height: 48,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <Building2 size={16} color={iconMuted} strokeWidth={2} />
        <Text style={{ color: textMuted, fontSize: 14, marginLeft: 10 }}>
          Founder invites here are platform-wide. Businesses are created after the founder redeems the invite.
        </Text>
      </View>

      <View style={{ flexDirection: Platform.OS === 'web' ? 'row' : 'column', gap: 18 }}>
        <View
          style={{
            flex: Platform.OS === 'web' ? 0.8 : 1,
            borderRadius: 24,
            borderWidth: 1,
            borderColor,
            backgroundColor: cardBg,
            padding: 24,
          }}
        >
          <Text style={{ color: textPrimary, fontSize: 20, fontWeight: '600' }}>New invite</Text>
          <Text style={{ color: textMuted, fontSize: 14, marginTop: 8 }}>Generate a founder code for a new business owner.</Text>

          <Text style={{ color: textFaint, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, marginTop: 24 }}>Founder email</Text>
          <View
            style={{
              marginTop: 10,
              height: 46,
              borderRadius: 16,
              borderWidth: 1,
              borderColor,
              backgroundColor: controlBg,
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Mail size={16} color={textMuted} strokeWidth={2} />
            <TextInput
              value={inviteEmail}
              onChangeText={setInviteEmail}
              placeholder="founder@business.com"
              placeholderTextColor={textMuted}
              style={{ flex: 1, marginLeft: 10, color: textPrimary, fontSize: 14 }}
              selectionColor={textPrimary}
              autoCapitalize="none"
            />
          </View>

          <Text style={{ color: textFaint, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, marginTop: 18 }}>Expires in days</Text>
          <View
            style={{
              marginTop: 10,
              height: 46,
              borderRadius: 16,
              borderWidth: 1,
              borderColor,
              backgroundColor: controlBg,
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Calendar size={16} color={textMuted} strokeWidth={2} />
            <TextInput
              value={inviteExpiryDays}
              onChangeText={setInviteExpiryDays}
              placeholder="14"
              placeholderTextColor={textMuted}
              style={{ flex: 1, marginLeft: 10, color: textPrimary, fontSize: 14 }}
              selectionColor={textPrimary}
              keyboardType="number-pad"
            />
          </View>

          <Pressable
            onPress={() => { void handleCreateInvite(); }}
            disabled={isCreatingInvite}
            style={{
              height: 46,
              borderRadius: 999,
              backgroundColor: primaryButtonBg,
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: 22,
              opacity: isCreatingInvite ? 0.55 : 1,
            }}
          >
            {isCreatingInvite ? (
              <ActivityIndicator size="small" color={primaryButtonText} />
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Send size={15} color={primaryButtonText} strokeWidth={2} />
                <Text style={{ color: primaryButtonText, fontSize: 14, fontWeight: '600', marginLeft: 8 }}>Create invite</Text>
              </View>
            )}
          </Pressable>
        </View>

        <View
          style={{
            flex: Platform.OS === 'web' ? 1.5 : 1,
            maxHeight: Platform.OS === 'web' ? 400 : 400,
            borderRadius: 24,
            borderWidth: 1,
            borderColor,
            backgroundColor: panelBg,
            overflow: 'visible',
          }}
        >
          <View style={{ paddingHorizontal: 24, paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: borderColor, flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: textPrimary, fontSize: 20, fontWeight: '600' }}>All invites</Text>
            <Text style={{ color: textFaint, fontSize: 13 }}>{invites.length}</Text>
          </View>

          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ flexGrow: invites.length === 0 ? 1 : 0 }}
            showsVerticalScrollIndicator
            nestedScrollEnabled
          >
            {isLoadingInvites ? (
              <View style={{ padding: 36, alignItems: 'center' }}>
                <ActivityIndicator size="small" color={textPrimary} />
              </View>
            ) : invites.length === 0 ? (
              <View style={{ padding: 36, alignItems: 'center' }}>
                <Text style={{ color: textFaint }}>No founder invites yet.</Text>
              </View>
            ) : (
              invites.map((invite, index) => {
                const pill = statusPillStyle(invite.status);
                const isMenuOpen = openInviteMenuId === invite.id;
                return (
                  <View
                    key={invite.id}
                    style={{
                      paddingHorizontal: 24,
                      paddingVertical: 18,
                      borderBottomWidth: index === invites.length - 1 ? 0 : 1,
                      borderBottomColor: softBorderColor,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      zIndex: isMenuOpen ? 50 : 1,
                      elevation: isMenuOpen ? 20 : 0,
                      overflow: 'visible',
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={{ color: textPrimary, fontSize: 14, fontWeight: '600' }}>{invite.access_code}</Text>
                        <Pressable onPress={() => { void handleCopyCode(invite); }} style={{ marginLeft: 8 }}>
                          <Copy size={14} color={textMuted} strokeWidth={2} />
                        </Pressable>
                      </View>
                      <Text style={{ color: textMuted, fontSize: 13, marginTop: 6 }}>
                        {invite.recipient_email} · expires {formatDate(invite.expires_at)}
                      </Text>
                    </View>

                    <View style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: pill.borderColor, backgroundColor: pill.bgColor }}>
                      <Text style={{ color: pill.textColor, fontSize: 11, letterSpacing: 1 }}>{normalizeStatusLabel(invite.status).toUpperCase()}</Text>
                    </View>

                    <View style={{ position: 'relative' }}>
                      <Pressable
                        onPress={() => setOpenInviteMenuId((current) => (current === invite.id ? null : invite.id))}
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 999,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <MoreVertical size={16} color={textMuted} strokeWidth={2} />
                      </Pressable>

                      {isMenuOpen ? (
                        <View
                          style={{
                            position: 'absolute',
                            top: 32,
                            right: 0,
                            minWidth: 150,
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor,
                            backgroundColor: '#FFFFFF',
                            overflow: 'hidden',
                            zIndex: 200,
                            elevation: 12,
                            shadowColor: '#000000',
                            shadowOpacity: 0.08,
                            shadowRadius: 12,
                            shadowOffset: { width: 0, height: 8 },
                          }}
                        >
                          <Pressable
                            onPress={() => {
                              setOpenInviteMenuId(null);
                              void handleCopyLink(invite);
                            }}
                            style={{
                              paddingHorizontal: 14,
                              paddingVertical: 12,
                              borderBottomWidth: 1,
                              borderBottomColor: softBorderColor,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 10,
                            }}
                          >
                            <Link2 size={14} color={textMuted} strokeWidth={2} />
                            <Text style={{ color: textSecondary, fontSize: 13, fontWeight: '500' }}>Copy link</Text>
                          </Pressable>

                          <Pressable
                            onPress={() => {
                              setOpenInviteMenuId(null);
                              void handleShareInvite(invite);
                            }}
                            style={{
                              paddingHorizontal: 14,
                              paddingVertical: 12,
                              borderBottomWidth: invite.status === 'pending' ? 1 : 0,
                              borderBottomColor: softBorderColor,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 10,
                            }}
                          >
                            <Send size={14} color={textMuted} strokeWidth={2} />
                            <Text style={{ color: textSecondary, fontSize: 13, fontWeight: '500' }}>Share invite</Text>
                          </Pressable>

                          {invite.status === 'pending' ? (
                            <Pressable
                              onPress={() => {
                                setOpenInviteMenuId(null);
                                void handleCancelInvite(invite);
                              }}
                              style={{
                                paddingHorizontal: 14,
                                paddingVertical: 12,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 10,
                              }}
                            >
                              <X size={14} color="#F87171" strokeWidth={2} />
                              <Text style={{ color: '#F87171', fontSize: 13, fontWeight: '500' }}>Delete invite</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </View>
  );

  if (isLoadingAccess) {
    return (
      <View style={{ flex: 1, backgroundColor: screenBg }}>
        <SafeAreaView className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={textPrimary} />
        </SafeAreaView>
      </View>
    );
  }

  const NAV_GROUPS: Array<{ title: string; keys: AdminTab[] }> = [
    { title: 'Insights', keys: ['overview', 'commerce', 'shoppers', 'website'] },
    { title: 'Businesses', keys: ['businesses', 'onboarding'] },
    { title: 'Access', keys: ['invites', 'requests'] },
  ];

  const renderSidebar = () => (
    <View style={{ width: 236, borderRightWidth: 1, borderRightColor: borderColor, backgroundColor: headerBg, paddingTop: 22, paddingBottom: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 }}>
        {isEmbeddedInSettings ? (
          <Pressable onPress={goBack} style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: controlBg, alignItems: 'center', justifyContent: 'center' }}>
            <ChevronLeft size={16} color={textSecondary} strokeWidth={2} />
          </Pressable>
        ) : null}
        <Image source={require('../../assets/fyllfyll wordmark.png')} style={{ width: 60, height: 25, tintColor: wordmarkTint }} resizeMode="contain" />
        <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor }}>
          <Text style={{ color: textMuted, fontSize: 10, letterSpacing: 1 }}>ADMIN</Text>
        </View>
      </View>

      <ScrollView style={{ flex: 1, marginTop: 22 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 18, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        {NAV_GROUPS.map((group) => (
          <View key={group.title} style={{ gap: 2 }}>
            <Text style={{ color: textFaint, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', paddingHorizontal: 10, paddingBottom: 6 }}>{group.title}</Text>
            {group.keys.map((key) => {
              const item = tabs.find((x) => x.key === key);
              if (!item) return null;
              const selected = tab === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setTab(key)}
                  style={(state) => ({
                    height: 40,
                    paddingHorizontal: 10,
                    borderRadius: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: selected ? activeTabBg : (state as { hovered?: boolean }).hovered ? controlBg : 'transparent',
                  })}
                >
                  {item.icon}
                  <Text style={{ color: selected ? activeTabFg : textSecondary, fontSize: 14, fontWeight: selected ? '600' : '500', marginLeft: 10 }} numberOfLines={1}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      <View style={{ borderTopWidth: 1, borderTopColor: borderColor, paddingTop: 14, paddingHorizontal: 20, gap: 12 }}>
        <Text style={{ color: textMuted, fontSize: 12.5 }} numberOfLines={1}>{platformAdmin?.email || ''}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          <Pressable onPress={() => { void handleRefresh(); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }} accessibilityLabel="Refresh">
            <RefreshCcw size={15} color={iconMuted} strokeWidth={2} />
            <Text style={{ color: textSecondary, fontSize: 13 }}>Refresh</Text>
          </Pressable>
          <Pressable onPress={() => { void logout(); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <LogOut size={15} color={textSecondary} strokeWidth={2} />
            <Text style={{ color: textSecondary, fontSize: 13 }}>Sign out</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: screenBg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView className="flex-1" edges={['top']}>
        <View style={{ flex: 1, flexDirection: sidebarNav ? 'row' : 'column' }}>
        {sidebarNav ? renderSidebar() : (
        <View style={{ borderBottomWidth: 1, borderBottomColor: borderColor, backgroundColor: headerBg }}>
          <View
            style={{
              width: '100%',
              paddingHorizontal: 24,
              paddingVertical: 14,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
              {isEmbeddedInSettings ? (
                <Pressable
                  onPress={goBack}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    backgroundColor: controlBg,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ChevronLeft size={18} color={textSecondary} strokeWidth={2} />
                </Pressable>
              ) : null}

              <Image
                source={require('../../assets/fyllfyll wordmark.png')}
                style={{ width: 68, height: 28, tintColor: wordmarkTint }}
                resizeMode="contain"
              />
              <View style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor }}>
                <Text style={{ color: textMuted, fontSize: 11, letterSpacing: 1 }}>ADMIN</Text>
              </View>

              {compactHeader ? null : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {tabs.map((item) => {
                  const selected = tab === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setTab(item.key)}
                      style={{
                        height: 40,
                        paddingHorizontal: 16,
                        borderRadius: 999,
                        flexDirection: 'row',
                        alignItems: 'center',
                        backgroundColor: selected ? activeTabBg : 'transparent',
                        borderWidth: selected ? 0 : 1,
                        borderColor: selected ? 'transparent' : borderColor,
                      }}
                    >
                      {item.icon}
                      <Text style={{ color: selected ? activeTabFg : inactiveTabFg, fontSize: 13, fontWeight: selected ? '600' : '500', marginLeft: 8 }}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              )}
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
              {compactHeader ? null : <Text style={{ color: textMuted, fontSize: 14 }}>{platformAdmin?.email || ''}</Text>}
              <Pressable onPress={() => { void handleRefresh(); }}>
                <RefreshCcw size={16} color={iconMuted} strokeWidth={2} />
              </Pressable>
              <Pressable onPress={() => { void logout(); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <LogOut size={16} color={textSecondary} strokeWidth={2} />
                <Text style={{ color: textSecondary, fontSize: 14 }}>Sign out</Text>
              </Pressable>
            </View>
          </View>
          {compactHeader ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 12, gap: 8 }}>
              {tabs.map((item) => {
                const selected = tab === item.key;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => setTab(item.key)}
                    style={{
                      height: 36,
                      paddingHorizontal: 14,
                      borderRadius: 999,
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: selected ? activeTabBg : 'transparent',
                      borderWidth: selected ? 0 : 1,
                      borderColor: selected ? 'transparent' : borderColor,
                    }}
                  >
                    {item.icon}
                    <Text style={{ color: selected ? activeTabFg : inactiveTabFg, fontSize: 13, fontWeight: selected ? '600' : '500', marginLeft: 8 }}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
        </View>
        )}

        <View style={{ flex: 1 }}>
        {!platformAdmin?.is_admin ? (
          <View className="flex-1 items-center justify-center px-6">
            <View style={{ width: 72, height: 72, borderRadius: 22, backgroundColor: cardBg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor }}>
              <Shield size={32} color={iconMuted} strokeWidth={1.8} />
            </View>
            <Text style={{ color: textPrimary, fontSize: 20, fontWeight: '600', marginTop: 18 }}>Access locked</Text>
            <Text style={{ color: textMuted, fontSize: 14, lineHeight: 21, textAlign: 'center', maxWidth: 460, marginTop: 10 }}>
              Add your email to `platform_admins`, then reload this console. Standard business admins should not have cross-business visibility.
            </Text>
            {loadError ? (
              <Text style={{ color: '#FCA5A5', fontSize: 13, marginTop: 18, textAlign: 'center' }}>{loadError}</Text>
            ) : null}
          </View>
        ) : (
          <View style={{ flex: 1, position: 'relative' }}>
            <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
              <View
                style={{
                  width: '100%',
                  maxWidth: shellMaxWidth,
                  alignSelf: 'center',
                  paddingHorizontal: 24,
                  paddingTop: 34,
                  paddingBottom: 42,
                }}
              >
                {successMessage ? (
                  <View style={{ marginBottom: 18, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(34,197,94,0.18)', backgroundColor: 'rgba(34,197,94,0.08)', paddingHorizontal: 14, paddingVertical: 12 }}>
                    <Text style={{ color: '#22C55E', fontSize: 13 }}>{successMessage}</Text>
                  </View>
                ) : null}
                {actionError ? (
                  <View style={{ marginBottom: 18, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(239,68,68,0.18)', backgroundColor: 'rgba(239,68,68,0.08)', paddingHorizontal: 14, paddingVertical: 12 }}>
                    <Text style={{ color: '#F87171', fontSize: 13 }}>{actionError}</Text>
                  </View>
                ) : null}

                {tab === 'overview' ? renderOverview() : null}
                {tab === 'commerce' ? <CommercePanel t={consoleTheme} /> : null}
                {tab === 'shoppers' ? <ShoppersPanel t={consoleTheme} /> : null}
                {tab === 'website' ? <WebsitePanel t={consoleTheme} /> : null}
                {tab === 'onboarding' ? <OnboardingPanel t={consoleTheme} /> : null}
                {tab === 'businesses' ? renderBusinesses() : null}
                {tab === 'invites' ? renderInvites() : null}
                {tab === 'requests' ? renderRequests() : null}
              </View>
            </ScrollView>

            {tab === 'businesses' && selectedBusiness ? (
              <View
                pointerEvents="box-none"
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  justifyContent: 'flex-start',
                  alignItems: Platform.OS === 'web' ? 'flex-end' : 'stretch',
                }}
              >
                <Pressable
                  onPress={() => setSelectedBusinessId(null)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    right: 0,
                    bottom: 0,
                    left: 0,
                    backgroundColor: isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(15, 23, 42, 0.14)',
                  }}
                />
                <View
                  style={{
                    width: Platform.OS === 'web' ? 500 : '100%',
                    maxWidth: '100%',
                    height: '100%',
                    borderRadius: Platform.OS === 'web' ? 0 : 28,
                    borderTopLeftRadius: Platform.OS === 'web' ? 0 : 28,
                    borderTopRightRadius: Platform.OS === 'web' ? 0 : 28,
                    borderBottomLeftRadius: Platform.OS === 'web' ? 0 : 0,
                    borderBottomRightRadius: Platform.OS === 'web' ? 0 : 0,
                    borderWidth: 1,
                    borderColor,
                    backgroundColor: cardBg,
                    paddingHorizontal: 24,
                    paddingTop: 24,
                    paddingBottom: Platform.OS === 'web' ? 24 : 0,
                  }}
                >
                  <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={{ paddingBottom: 32 }}
                  >
                    {renderSelectedBusinessPanel()}
                  </ScrollView>
                </View>
              </View>
            ) : null}
          </View>
        )}
        </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
