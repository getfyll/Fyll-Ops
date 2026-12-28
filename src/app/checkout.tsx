import React, { useEffect, useRef, useState } from 'react';
import { View, Modal, Pressable, TextInput, ActivityIndicator, Platform, ScrollView, Share, Linking, useWindowDimensions } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useMutation } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { useFonts, PublicSans_400Regular, PublicSans_500Medium, PublicSans_600SemiBold } from '@expo-google-fonts/public-sans';
import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque';
import { ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Clock, Landmark, Share2 } from 'lucide-react-native';
import { getSocialCheckoutPublic, saveSocialCheckoutDetails, submitSocialCheckoutPayment } from '@/lib/supabase/social-checkout-public';
import { queueSocialCheckoutEmail } from '@/lib/supabase/social-checkout-emails';
import { uploadSocialCheckoutProof } from '@/lib/storage-attachments';
import { formatCurrency } from '@/lib/state/fyll-store';
import { SearchClearButton } from '@/components/SearchClearButton';
import { CURRENCIES, getCountry } from '@/lib/locale';
import { splitBillNote } from '@/lib/social-checkout-bill';
import { getPickupStatesForCountry } from '@/lib/pickup-locations';
import {
  B, BankCard, BigAmount, BillCard, CircleButton, ConfirmStep, DARK, EMAIL_PATTERN, FOCUS_RING, FYLL_SIGN_UP_URL, FontsContext, H, LIGHT, LIME, LIME_HOVER, LimeButton, ON_LIME,
  PaletteContext, PayFrame, PayInput, PillButton, ReceiptRow, SingleSheet, SpinningRing, StepHeader, StoreBadge, StoreLine, T, TimerPill, TwoPaneSheet,
  WEB_NO_OUTLINE, WEB_SYSTEM_FONT, WEB_TRANSITION, WideContext, formatTimeLeft, isHovered, pressFeedback, useShopperTheme,
} from '@/components/fyll-pay/pay-kit';

// Public, unauthenticated bill page: a customer opens it from a link staff shared over
// WhatsApp/Instagram, no Fyll account involved. Reachable at /checkout?code=... or
// /${businessSlug}/bill/${code} (see [businessSlug]/bill/[code].tsx and tracking-url.ts's
// buildSocialCheckoutPath). Both are exempted from the auth redirect in src/app/_layout.tsx.
//
// Styled as Fyll Pay ("fyll | Pay"), the same window Fyll Store checkout uses:
// your details -> bank card + receipt -> "Confirming your payment".
// Phone: one centred column. Web: a compact two-pane dialog on a plain page (single column while confirming).
// The page is Fyll's, not the store's: it always uses Fyll lime, and follows the shopper's Fyll theme.



// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

type SubmittedSnapshot = { amountLabel: string; receiptName: string; atMs: number; proofUrl: string };

export default function PublicSocialCheckoutScreen() {
  const [fontsLoaded, fontError] = useFonts({
    PublicSans_400Regular,
    PublicSans_500Medium,
    PublicSans_600SemiBold,
    BricolageGrotesque_600SemiBold,
  });
  // Hold the loading state until the fonts are in, so the page never flashes the browser's
  // default serif. A font error just falls back to system type.
  const fontsSettled = fontsLoaded || fontError != null;
  const palette = useShopperTheme() === 'dark' ? DARK : LIGHT;
  const { width, height: windowHeight } = useWindowDimensions();
  const wide = width >= 768;

  const params = useLocalSearchParams<{ code?: string | string[] }>();
  const code = (typeof params.code === 'string' ? params.code : Array.isArray(params.code) ? params.code[0] : '') ?? '';

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerEmail, setCustomerEmail] = useState<string>('');
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [deliveryState, setDeliveryState] = useState<string>('');
  const [deliveryPostcode, setDeliveryPostcode] = useState<string>('');
  const [stateSearchQuery, setStateSearchQuery] = useState<string>('');
  const [showStatePicker, setShowStatePicker] = useState<boolean>(false);
  // The state list floats in its own layer so the dialog's edge can't cut it off.
  const stateRowRef = useRef<View>(null);
  const [stateAnchor, setStateAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const openStatePicker = () => {
    const node = stateRowRef.current;
    if (!node) { setShowStatePicker(true); return; }
    node.measureInWindow((x, y, w, h) => { setStateAnchor({ x, y, width: w, height: h }); setShowStatePicker(true); });
  };
  const closeStatePicker = () => { setShowStatePicker(false); setStateSearchQuery(''); };
  // Details already saved on this link (the customer came back): shown as a short summary until they change them.
  const [hasSavedDetails, setHasSavedDetails] = useState<boolean>(false);
  const [editingDetails, setEditingDetails] = useState<boolean>(false);
  const [proofUri, setProofUri] = useState<string | null>(null);
  const [proofName, setProofName] = useState<string>('');
  const [payError, setPayError] = useState<string | null>(null);
  // Frozen at submit time so the Confirming screen never re-derives what was paid.
  const [submitted, setSubmitted] = useState<SubmittedSnapshot | null>(null);
  const [proofShareCopied, setProofShareCopied] = useState<boolean>(false);
  // Phone: the bill, your details, then pay. Web shows the bill on the left all along, so it starts at details.
  const [step, setStep] = useState<'bill' | 'details' | 'pay'>('bill');
  const prefilledRef = useRef(false);
  const [nowMs, setNowMs] = useState<number>(Date.now());

  const draftQuery = useQuery({
    queryKey: ['social-checkout-public', code],
    queryFn: () => getSocialCheckoutPublic(code),
    enabled: code.trim().length > 0,
    // While the seller is checking the transfer, keep the Confirming screen live.
    refetchInterval: (query) => (query.state.data?.status === 'payment_submitted' ? 15000 : false),
  });
  const draftData = draftQuery.data;
  const refetchDraft = draftQuery.refetch;
  const deliveryCountry = getCountry(draftData?.country ?? 'NG');
  const deliveryStates = getPickupStatesForCountry(deliveryCountry.name);
  const filteredStates = deliveryStates.filter((state) => state.toLowerCase().includes(stateSearchQuery.trim().toLowerCase()));

  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  useEffect(() => {
    const expiresAtMs = draftData?.expiresAt ? Date.parse(draftData.expiresAt) : Number.NaN;
    if (draftData?.status === 'awaiting_payment' && Number.isFinite(expiresAtMs) && expiresAtMs <= nowMs) {
      refetchDraft();
    }
  }, [draftData?.expiresAt, draftData?.status, nowMs, refetchDraft]);

  // Someone who already gave their details (came back to the link) sees them as a summary instead of a blank form.
  useEffect(() => {
    if (prefilledRef.current || !draftData || draftData.status !== 'awaiting_payment') return;
    prefilledRef.current = true;
    const name = draftData.customerName?.trim() ?? '';
    const phone = draftData.customerPhone?.trim() ?? '';
    const email = draftData.customerEmail?.trim() ?? '';
    const address = draftData.deliveryAddress?.trim() ?? '';
    const stateValue = draftData.deliveryState?.trim() ?? '';
    const postcode = draftData.deliveryPostcode?.trim() ?? '';
    if (name) setCustomerName(name);
    if (phone) setCustomerPhone(phone);
    if (email) setCustomerEmail(email);
    if (address) setDeliveryAddress(address);
    if (stateValue) setDeliveryState(stateValue);
    if (postcode) setDeliveryPostcode(postcode);
    const emailFine = draftData.askEmail ? EMAIL_PATTERN.test(email) : !email || EMAIL_PATTERN.test(email);
    if (name.length > 1 && phone.length >= 7 && emailFine && address.length > 4 && stateValue) {
      setHasSavedDetails(true);
    }
  }, [draftData]);

  const saveDetailsMutation = useMutation({
    mutationFn: async () => {
      const result = await saveSocialCheckoutDetails({
        code,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        deliveryAddress: deliveryAddress.trim(),
        deliveryState,
        deliveryPostcode: deliveryPostcode.trim(),
      });
      if (!result.ok) throw new Error(result.error ?? 'save_failed');
    },
    onSuccess: () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setStep('pay');
    },
    onError: (error: Error) => {
      if (error.message === 'expired') {
        void refetchDraft();
        return;
      }
      // Saving ahead of payment is a bonus: never block the customer from paying because of it.
      // The full details are sent again with the receipt.
      setStep('pay');
    },
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!proofUri) throw new Error('missing_proof');
      const upload = await uploadSocialCheckoutProof({ code, uri: proofUri, fileName: 'proof.jpg' });
      const result = await submitSocialCheckoutPayment({
        code,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        deliveryAddress: deliveryAddress.trim(),
        deliveryState,
        deliveryPostcode: deliveryPostcode.trim(),
        proofImageUrl: upload.publicUrl,
      });
      if (!result.ok) throw new Error(result.error ?? 'submit_failed');
      queueSocialCheckoutEmail({
        type: 'payment_submitted',
        businessId: draftData?.businessId,
        checkoutCode: code,
      });
      return upload.publicUrl;
    },
    onSuccess: (publicUrl: string) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSubmitted({
        amountLabel: draftData ? formatCurrency(draftData.amount, draftData.currency) : '',
        receiptName: proofName || 'Receipt',
        atMs: Date.now(),
        proofUrl: publicUrl,
      });
      setPayError(null);
      void refetchDraft();
    },
    onError: (error: Error) => {
      if (error.message === 'expired') {
        void refetchDraft();
        return;
      }
      setPayError('We could not send your receipt. Check your connection and try again.');
    },
  });

  const handleCopy = async (key: string, value: string) => {
    await Clipboard.setStringAsync(value);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopiedKey(key);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopiedKey(null), 1500);
  };

  const handlePickProof = async () => {
    setPayError(null);
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        setPayError('Allow access to your photos to add your receipt.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!result.canceled && result.assets[0]) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setProofUri(result.assets[0].uri);
        setProofName(result.assets[0].fileName ?? 'Receipt photo');
      }
    } catch {
      setPayError('Could not open your photos. Please try again.');
    }
  };

  // A business can switch the email box off (Settings → Bank Accounts): many customers would rather get everything on WhatsApp.
  const asksEmail = draftData?.askEmail ?? true;
  const areDetailsValid =
    customerName.trim().length > 1 &&
    customerPhone.trim().length >= 7 &&
    (asksEmail ? EMAIL_PATTERN.test(customerEmail.trim()) : !customerEmail.trim() || EMAIL_PATTERN.test(customerEmail.trim())) &&
    deliveryAddress.trim().length > 4 &&
    deliveryState.trim().length > 0;

  const withTheme = (node: React.ReactNode) => (
    <PaletteContext.Provider value={palette}>
      <FontsContext.Provider value={fontsLoaded}>
        <WideContext.Provider value={wide}>{node}</WideContext.Provider>
      </FontsContext.Provider>
    </PaletteContext.Provider>
  );
  const C = palette;

  // A plain message in the Fyll Pay sheet: missing / not found / expired / cancelled / rejected.
  const renderMessage = ({ tone, icon: Icon, title, body, aside }: { tone: 'red' | 'amber'; icon: typeof Clock; title: string; body: string; aside?: string }) =>
    withTheme(
      <PayFrame wide={wide}>
        <SingleSheet wide={wide}>
          <View style={{ alignItems: 'center', gap: 12, paddingTop: wide ? 18 : 40, paddingHorizontal: 8 }}>
            <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: tone === 'red' ? '#FEE2E2' : '#FEF3C7', alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={34} color={tone === 'red' ? '#B91C1C' : '#B45309'} strokeWidth={2.2} />
            </View>
            <H accessibilityRole="header" style={{ color: C.ink, fontSize: 24, lineHeight: 29, letterSpacing: -0.5, marginTop: 6, textAlign: 'center' }}>{title}</H>
            <T style={{ color: C.body, fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 360 }}>{body}</T>
            {aside ? (
              <View style={{ padding: 14, borderRadius: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline, marginTop: 4, width: '100%' }}>
                <T style={{ color: C.body, fontSize: 13.5, lineHeight: 20, textAlign: 'center' }}>{aside}</T>
              </View>
            ) : null}
          </View>
        </SingleSheet>
      </PayFrame>,
    );

  if (!fontsSettled || draftQuery.isLoading) {
    return withTheme(
      <PayFrame wide={wide}>
        <SingleSheet wide={wide}>
          <View style={{ minHeight: wide ? 260 : 360, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={C.spin} />
          </View>
        </SingleSheet>
      </PayFrame>,
    );
  }

  if (!code.trim()) {
    return renderMessage({ tone: 'red', icon: CircleAlert, title: 'Missing payment link code', body: 'Open the full link the seller sent you, or ask them to send it again.' });
  }

  const draft = draftQuery.data;
  if (draftQuery.isError || !draft) {
    return renderMessage({ tone: 'red', icon: CircleAlert, title: "We couldn't find that payment link", body: 'Double check the link, or ask the seller to send a new one.' });
  }

  const storeName = draft.businessName;
  const formatMoney = (value: number) => formatCurrency(value, draft.currency);
  const amountLabel = formatMoney(draft.amount);
  const bill = splitBillNote(draft.billNote, CURRENCIES[draft.currency]?.symbol ?? '');
  const expiresAtMs = draft.expiresAt ? Date.parse(draft.expiresAt) : Number.NaN;
  const msLeft = Number.isFinite(expiresAtMs) ? Math.max(0, expiresAtMs - nowMs) : 24 * 60 * 60 * 1000;
  const isExpiredByTime = Number.isFinite(expiresAtMs) && msLeft <= 0;
  const timeLabel = formatTimeLeft(msLeft);
  const urgent = msLeft <= 120_000;

  const showConfirming = !!submitted || draft.status === 'payment_submitted' || draft.status === 'verified';

  if (!showConfirming) {
    if (draft.status === 'expired' || (draft.status === 'awaiting_payment' && isExpiredByTime)) {
      return renderMessage({
        tone: 'red',
        icon: Clock,
        title: 'This payment link has expired',
        body: 'For your security, links only stay active for 24 hours. Ask the seller to send you a new one, and please don’t send a transfer for this link.',
        aside: `Already paid? Message ${storeName} and share your receipt so they can match it to your order.`,
      });
    }
    if (draft.status === 'rejected') {
      return renderMessage({ tone: 'red', icon: CircleAlert, title: 'Payment proof was rejected', body: 'Please contact the seller so they can confirm the payment details or send you a new link.' });
    }
    if (draft.status === 'cancelled') {
      return renderMessage({ tone: 'amber', icon: CircleAlert, title: 'This payment link was cancelled', body: 'Ask the seller to send you a new payment link.' });
    }
  }

  // Web's left pane: who, how much, the bill. The same on every step.
  const webSide = (
    <>
      <View style={{ marginTop: 40, gap: 14, alignItems: 'flex-start' }}>
        <StoreLine name={storeName} logo={draft.businessLogo} />
        <BigAmount label={amountLabel} />
        {showConfirming ? null : <TimerPill label={timeLabel} urgent={urgent} />}
      </View>
      <View style={{ marginTop: 26 }}>
        <BillCard compact lines={bill.lines} note={bill.note} totalLabel={amountLabel} storeName={storeName} format={formatMoney} />
      </View>
    </>
  );
  const stepLabel = (text: string) => <T style={{ color: C.label, fontSize: 12.5 }}>{text}</T>;
  // Phones: the business's badge over the card's top edge, then its name and the order code at the top of the card.
  const badge = <StoreBadge name={storeName} logo={draft.businessLogo} />;
  const storeHead = (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <StoreLine name={storeName} logo={draft.businessLogo} stacked />
      <T style={{ color: C.label, fontSize: 12.5, lineHeight: 18, textAlign: 'center' }}>{`Order ${code}`}</T>
    </View>
  );

  // ---- After "I've sent it": confirming, then confirmed ----
  if (showConfirming) {
    const confirmed = draft.status === 'verified';
    const paidLabel = submitted?.amountLabel || amountLabel;
    const firstName = (customerName.trim() || draft.customerName?.trim() || '').split(/\s+/)[0] ?? '';
    const receiptDetail = submitted
      ? [submitted.receiptName, new Date(submitted.atMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ')
      : `Sent to ${storeName}`;

    // Orders come from WhatsApp/Instagram chats, so the most useful next step is sending the receipt back
    // into that chat. Web shares the photo itself when the browser allows it; otherwise the details are copied.
    const handleShareProof = async () => {
      const pageUrl = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : '';
      const message = [
        `Hi ${storeName}, I've paid for my order.`,
        `Amount: ${paidLabel}`,
        `Reference: ${code}`,
        submitted?.proofUrl ? `Receipt: ${submitted.proofUrl}` : pageUrl ? `Payment page: ${pageUrl}` : '',
      ].filter(Boolean).join('\n');

      if (Platform.OS !== 'web') {
        try {
          await Share.share({ message });
        } catch {
          // user cancelled — nothing to do
        }
        return;
      }

      const webNavigator = typeof navigator !== 'undefined' ? navigator : undefined;
      if (webNavigator?.share) {
        try {
          let files: File[] | undefined;
          if (proofUri) {
            const blob = await fetch(proofUri).then((response) => response.blob()).catch(() => null);
            const file = blob ? new File([blob], proofName || 'proof-of-payment.jpg', { type: blob.type || 'image/jpeg' }) : null;
            if (file && webNavigator.canShare?.({ files: [file] })) files = [file];
          }
          await webNavigator.share(files ? { text: message, files } : { text: message });
          return;
        } catch (error) {
          if ((error as Error)?.name === 'AbortError') return;
        }
      }

      await Clipboard.setStringAsync(message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setProofShareCopied(true);
      setTimeout(() => setProofShareCopied(false), 2400);
    };

    const ring = wide ? 88 : 120;
    const confirmBody = (
      <View style={{ alignItems: 'center', paddingTop: wide ? 4 : 30 }}>
        <View style={{ width: ring, height: ring, alignItems: 'center', justifyContent: 'center' }}>
          {confirmed ? (
            <View style={[{ width: ring - 12, height: ring - 12, borderRadius: (ring - 12) / 2, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center' }, Platform.OS === 'web' ? ({ boxShadow: '0 0 0 12px rgba(213,224,87,0.25)' } as object) : null]}>
              <Check size={wide ? 36 : 48} color={ON_LIME} strokeWidth={2.8} />
            </View>
          ) : (
            <>
              <View style={{ position: 'absolute', top: 0, left: 0 }}>
                <SpinningRing size={ring} thickness={wide ? 5 : 6} color={C.spin} track={C.ringTrack} />
              </View>
              <View style={{ width: ring - 24, height: ring - 24, borderRadius: (ring - 24) / 2, backgroundColor: C.iconDisc, alignItems: 'center', justifyContent: 'center' }}>
                <Landmark size={wide ? 30 : 40} color={C.ink} strokeWidth={1.8} />
              </View>
            </>
          )}
        </View>
        <H accessibilityRole="header" style={{ color: C.ink, fontSize: wide ? 22 : 28, lineHeight: wide ? 27 : 33, letterSpacing: -0.5, marginTop: wide ? 16 : 26, textAlign: 'center' }}>
          {confirmed ? 'Payment confirmed' : 'Confirming your payment'}
        </H>
        <T style={{ color: C.body, fontSize: wide ? 14 : 15, lineHeight: wide ? 20 : 22, marginTop: 6, textAlign: 'center', maxWidth: 340 }}>
          {confirmed
            ? `${storeName} has confirmed your ${paidLabel} and is preparing your order.${customerEmail.trim() ? " We've emailed you the details." : ''}`
            : `${storeName} is checking your ${paidLabel}. This usually takes a few minutes.`}
        </T>
        <View style={{ width: '100%', marginTop: wide ? 16 : 24, borderRadius: 22, backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline, paddingHorizontal: 18, paddingVertical: 2 }}>
          <ConfirmStep state="done" n={1} title="Receipt received" detail={receiptDetail} first />
          <ConfirmStep
            state={confirmed ? 'done' : 'working'}
            n={2}
            title={confirmed ? 'Payment checked' : 'Checking payment'}
            detail={`Matching ${paidLabel}${firstName ? ` from ${firstName}` : ''}`}
          />
          <ConfirmStep state={confirmed ? 'done' : 'waiting'} n={3} title="Order confirmed" detail={confirmed ? `Reference ${code}` : null} />
        </View>
      </View>
    );
    const confirmFooter = confirmed ? (
      <PillButton
        tone="solid"
        label="Sign up to Fyll"
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          void Linking.openURL(FYLL_SIGN_UP_URL);
        }}
      />
    ) : (
      <>
        <T style={{ color: C.body, fontSize: 13, lineHeight: 18, textAlign: 'center' }}>{customerEmail.trim() ? "You can close this. We'll email you once it's confirmed." : 'You can close this. Open this link again to see your receipt.'}</T>
        <PillButton
          tone="grey"
          label={proofShareCopied ? 'Copied, paste it in your chat' : 'Share proof of payment'}
          icon={proofShareCopied ? <Check size={16} color={C.ink} strokeWidth={2.6} /> : <Share2 size={16} color={C.ink} strokeWidth={2.2} />}
          onPress={handleShareProof}
        />
      </>
    );

    return withTheme(
      <PayFrame wide={wide}>
        {wide ? (
          <TwoPaneSheet side={webSide} footer={confirmFooter}>{confirmBody}</TwoPaneSheet>
        ) : (
          <SingleSheet wide={false} badge={badge} footer={confirmFooter}>{storeHead}{confirmBody}</SingleSheet>
        )}
      </PayFrame>,
    );
  }

  // ---- The bill, your details, then pay ----

  const hasProof = !!proofUri;
  const canSubmit = hasProof && !submitMutation.isPending;
  const detailsStep = step === 'bill' && wide ? 'details' : step;
  const showSavedSummary = hasSavedDetails && !editingDetails;

  const PICKER_HEIGHT = 260;
  const openUp = stateAnchor ? stateAnchor.y + stateAnchor.height + 6 + PICKER_HEIGHT > windowHeight - 12 && stateAnchor.y - 6 - PICKER_HEIGHT > 12 : false;
  const statePicker = showStatePicker ? (
    <Modal transparent visible animationType="none" onRequestClose={closeStatePicker}>
    <Pressable accessibilityLabel="Close state list" onPress={closeStatePicker} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
    <View style={[
      { position: 'absolute', borderRadius: 16, padding: 8, backgroundColor: C.surface, borderWidth: 1, borderColor: C.inputBorder, maxHeight: PICKER_HEIGHT, boxShadow: '0 12px 32px rgba(0,0,0,0.16)' } as object,
      stateAnchor
        ? { left: stateAnchor.x, width: stateAnchor.width, ...(openUp ? { bottom: windowHeight - stateAnchor.y + 6 } : { top: stateAnchor.y + stateAnchor.height + 6 }) }
        : { left: 20, right: 20, top: 120 },
    ]}>
      <View style={{ height: 40, borderRadius: 12, paddingHorizontal: 12, marginBottom: 6, flexDirection: 'row', alignItems: 'center', backgroundColor: C.timer }}>
        <TextInput
          value={stateSearchQuery}
          onChangeText={setStateSearchQuery}
          placeholder="Search state"
          placeholderTextColor={C.placeholder}
          autoFocus
          style={[{ flex: 1, color: C.ink, fontSize: 15, fontFamily: fontsLoaded ? 'PublicSans_400Regular' : WEB_SYSTEM_FONT }, WEB_NO_OUTLINE]}
        />
        <SearchClearButton visible={Boolean(stateSearchQuery.trim())} onPress={() => setStateSearchQuery('')} color={C.label} backgroundColor={C.chip} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {filteredStates.map((state) => (
          <Pressable
            key={state}
            onPress={() => { setDeliveryState(state); closeStatePicker(); }}
            style={(pressState) => ({ paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: state === deliveryState ? C.selected : pressState.pressed || isHovered(pressState) ? C.removeBg : 'transparent' })}
          >
            <T w={state === deliveryState ? '600' : '400'} style={{ color: C.ink, fontSize: 15 }}>{state}</T>
          </Pressable>
        ))}
        {filteredStates.length === 0 ? <T style={{ color: C.label, fontSize: 14, paddingHorizontal: 12, paddingVertical: 14 }}>No state found</T> : null}
      </ScrollView>
    </View>
    </Modal>
  ) : null;

  const stateField = deliveryStates.length > 0 ? (
    <View style={{ gap: 5 }}>
      <T w="600" style={{ color: C.fieldLabel, fontSize: 12.5 }}>State</T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Select your state in ${deliveryCountry.name}`}
        onPress={() => { if (showStatePicker) closeStatePicker(); else openStatePicker(); }}
        style={(state) => [
          { height: wide ? 42 : 44, borderRadius: wide ? 13 : 14, borderWidth: 1, borderColor: showStatePicker ? C.focus : isHovered(state) ? C.label : C.inputBorder, backgroundColor: C.surface, paddingLeft: 12, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
          showStatePicker ? FOCUS_RING : null,
          WEB_TRANSITION,
        ]}
      >
        <T numberOfLines={1} style={{ flex: 1, color: deliveryState ? C.ink : C.label, fontSize: wide ? 15 : 16 }}>{deliveryState || 'Select state'}</T>
        <ChevronDown size={16} color={C.label} strokeWidth={2.2} />
      </Pressable>
    </View>
  ) : (
    <PayInput label="State / region" value={deliveryState} onChangeText={setDeliveryState} placeholder="State or region" />
  );

  const pair = (left: React.ReactNode, right: React.ReactNode) => (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ flex: 1, minWidth: 0 }}>{left}</View>
      <View style={{ flex: 1, minWidth: 0 }}>{right}</View>
    </View>
  );
  const nameInput = <PayInput label="Full name" value={customerName} onChangeText={setCustomerName} placeholder="Your full name" autoComplete="name" />;
  const phoneInput = <PayInput label="Phone number" value={customerPhone} onChangeText={setCustomerPhone} placeholder="080…" keyboardType="phone-pad" autoComplete="tel" />;
  const detailsForm = (
    <View style={{ gap: wide ? 10 : 14 }}>
      {wide ? pair(nameInput, phoneInput) : <>{nameInput}{phoneInput}</>}
      {asksEmail ? (
        <PayInput
          label="Email"
          value={customerEmail}
          onChangeText={setCustomerEmail}
          placeholder="you@email.com"
          keyboardType="email-address"
          autoComplete="email"
          hint={wide ? undefined : 'For your confirmation and payment updates.'}
        />
      ) : null}
      <PayInput label="Delivery address" value={deliveryAddress} onChangeText={setDeliveryAddress} placeholder="House number, street, area" autoComplete="street-address" />
      <View ref={stateRowRef} collapsable={false} style={wide ? undefined : { gap: 14 }}>
        {/* Phones: State and Postcode each get the full width, so the state name never gets squeezed. */}
        {wide
          ? pair(stateField, <PayInput label="Postcode" value={deliveryPostcode} onChangeText={setDeliveryPostcode} placeholder="Optional" autoComplete="postal-code" />)
          : <>{stateField}<PayInput label="Postcode" value={deliveryPostcode} onChangeText={setDeliveryPostcode} placeholder="Optional" autoComplete="postal-code" /></>}
      </View>
      {statePicker}
    </View>
  );

  // Web keeps label and value on one line (the dialog has a fixed height); phones stack them so nothing is squeezed.
  const summaryRow = (label: string, value: string, first = false) => (
    wide ? (
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10, paddingHorizontal: 14, borderTopWidth: first ? 0 : 1, borderTopColor: C.hairline }}>
        <T style={{ color: C.label, fontSize: 12, flexShrink: 0 }}>{label}</T>
        <T w="600" style={{ color: C.ink, fontSize: 12, textAlign: 'right', flexShrink: 1 }}>{value}</T>
      </View>
    ) : (
      <View style={{ gap: 3, paddingVertical: 14, paddingHorizontal: 18, borderTopWidth: first ? 0 : 1, borderTopColor: C.softLine }}>
        <T style={{ color: C.label, fontSize: 12.5 }}>{label}</T>
        <T w="500" style={{ color: C.ink, fontSize: 15.5, lineHeight: 21 }}>{value}</T>
      </View>
    )
  );
  const clearDetails = () => {
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setDeliveryAddress('');
    setDeliveryState('');
    setDeliveryPostcode('');
    setEditingDetails(true);
  };
  const savedSummary = (
    <View style={{ gap: wide ? 14 : 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: wide ? 'flex-start' : 'center', paddingVertical: wide ? 0 : 7, paddingHorizontal: wide ? 0 : 12, borderRadius: 999, backgroundColor: wide ? 'transparent' : C.selected }}>
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={11} color={ON_LIME} strokeWidth={3} />
        </View>
        <T w={wide ? '400' : '500'} style={{ color: wide ? C.fieldLabel : C.ink, fontSize: 13 }}>{wide ? 'Saved from your last visit to this link' : 'Saved from your last visit'}</T>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Change your details"
        onPress={() => setEditingDetails(true)}
        style={(state) => [{ borderRadius: wide ? 20 : 22, overflow: 'hidden', backgroundColor: C.surface, borderWidth: 1, borderColor: isHovered(state) ? C.receiptEdge : C.hairline }, WEB_TRANSITION, WEB_NO_OUTLINE]}
      >
        {summaryRow('Name', customerName.trim(), true)}
        {summaryRow('Phone', customerPhone.trim())}
        {customerEmail.trim() || asksEmail ? summaryRow('Email', customerEmail.trim()) : null}
        {summaryRow('Deliver to', [deliveryAddress.trim(), deliveryState.trim()].filter(Boolean).join(', '))}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: wide ? 10 : 15, borderTopWidth: 1, borderTopColor: wide ? C.hairline : C.softLine }}>
          <T w="600" style={{ color: C.link, fontSize: wide ? 12 : 14 }}>Change details</T>
          <ChevronRight size={wide ? 13 : 15} color={C.link} strokeWidth={2.4} />
        </View>
      </Pressable>
      <T style={{ color: C.label, fontSize: wide ? 12.5 : 13.5, lineHeight: 20, textAlign: 'center' }}>
        {'Not you? '}
        <T w="600" accessibilityRole="button" onPress={clearDetails} style={{ color: C.ink, textDecorationLine: 'underline' }}>
          Use different details
        </T>
      </T>
    </View>
  );
  const detailsBody = showSavedSummary ? savedSummary : detailsForm;
  const continueToPay = (
    <LimeButton
      label={saveDetailsMutation.isPending ? 'Saving…' : 'Continue to pay'}
      enabled={areDetailsValid && !saveDetailsMutation.isPending}
      busy={saveDetailsMutation.isPending}
      onPress={() => saveDetailsMutation.mutate()}
    />
  );

  const bankCard = (
    <BankCard amountLabel={amountLabel} storeName={storeName} bankAccount={draft.bankAccount} reference={code} copiedKey={copiedKey} onCopy={handleCopy} />
  );
  const receiptRow = (
    <ReceiptRow
      name={hasProof ? proofName || 'Receipt photo' : null}
      uri={proofUri}
      onPick={handlePickProof}
      onRemove={() => { setProofUri(null); setProofName(''); }}
    />
  );
  const errorText = payError ? <T w="500" style={{ color: C.error, fontSize: 13, textAlign: 'center' }}>{payError}</T> : null;
  // The reassurance line sits directly above the button.
  const payFooter = (
    <>
      <T style={{ color: C.label, fontSize: 12, lineHeight: 17, textAlign: 'center' }}>
        {hasProof ? `${storeName} checks your receipt, then confirms your order.` : 'Your order is processed once your receipt is in.'}
      </T>
      <LimeButton
        label={submitMutation.isPending ? 'Sending…' : hasProof ? `I've sent ${amountLabel}` : 'Add your receipt to continue'}
        enabled={canSubmit}
        busy={submitMutation.isPending}
        onPress={() => submitMutation.mutate()}
      />
    </>
  );

  // ---- Web: one fixed-size two-pane dialog ----
  if (wide) {
    return withTheme(
      <PayFrame wide>
        {detailsStep === 'details' ? (
          <TwoPaneSheet side={webSide} footer={continueToPay}>
            <StepHeader title="Your details" right={stepLabel('Step 1 of 3')} />
            {detailsBody}
          </TwoPaneSheet>
        ) : (
          <TwoPaneSheet side={webSide} footer={payFooter}>
            <StepHeader
              title="Pay by bank transfer"
              right={(
                <Pressable accessibilityRole="button" accessibilityLabel="Edit your details" onPress={() => setStep('details')} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                  <ChevronLeft size={13} color={C.label} strokeWidth={2.4} />
                  <T w="600" style={{ color: C.label, fontSize: 12.5 }}>Your details</T>
                  <T style={{ color: C.label, fontSize: 12.5 }}> · Step 2 of 3</T>
                </Pressable>
              )}
            />
            <T style={{ color: C.body, fontSize: 14, lineHeight: 20, marginTop: -6 }}>{`Send ${amountLabel} from your bank app, then add your receipt.`}</T>
            {bankCard}
            {receiptRow}
            {errorText}
          </TwoPaneSheet>
        )}
      </PayFrame>,
    );
  }

  // ---- Phone ----
  const backButton = (onPress: () => void, label: string) => (
    <CircleButton label={label} onPress={onPress}>
      <ChevronLeft size={18} color={C.ink} strokeWidth={2.4} />
    </CircleButton>
  );

  if (detailsStep === 'bill') {
    return withTheme(
      <PayFrame wide={false}>
        <SingleSheet
          wide={false}
          badge={badge}
          footer={(
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Continue to pay"
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setStep('details'); }}
              style={(state) => [{ height: 56, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: isHovered(state) ? LIME_HOVER : LIME }, pressFeedback(state), WEB_TRANSITION]}
            >
              <B style={{ color: ON_LIME, fontSize: 16.5 }}>Continue to pay</B>
              <ArrowRight size={16} color={ON_LIME} strokeWidth={2.4} />
            </Pressable>
          )}
        >
          {storeHead}
          <View style={{ alignItems: 'center', gap: 8, marginTop: -8 }}>
            <BigAmount label={amountLabel} center />
            <TimerPill label={timeLabel} urgent={urgent} />
          </View>
          <BillCard lines={bill.lines} note={bill.note} totalLabel={amountLabel} storeName={storeName} format={formatMoney} />
        </SingleSheet>
      </PayFrame>,
    );
  }

  if (detailsStep === 'details') {
    return withTheme(
      <PayFrame wide={false}>
        <SingleSheet wide={false} left={backButton(() => setStep('bill'), 'Back to the bill')} footer={continueToPay}>
          {/* Centred, like the rest of the phone bill page and the Saved badge under it. */}
          {/* Small quiet step line, clear heading, then the same 20px rhythm as the badge and card below. */}
          <View style={{ gap: 8, paddingTop: 6, paddingBottom: 2, alignItems: 'center' }}>
            <T style={{ color: C.label, fontSize: 12.5, lineHeight: 16, textAlign: 'center' }}>{`Step 1 of 3 · ${amountLabel}`}</T>
            <H accessibilityRole="header" style={{ color: C.ink, fontSize: wide ? 24 : 21, lineHeight: wide ? 29 : 26, letterSpacing: wide ? -0.5 : -0.4, textAlign: 'center' }}>Your details</H>
          </View>
          {detailsBody}
        </SingleSheet>
      </PayFrame>,
    );
  }

  return withTheme(
    <PayFrame wide={false}>
      <SingleSheet wide={false} badge={badge} left={backButton(() => setStep('details'), 'Back to your details')} footer={payFooter}>
        {storeHead}
        <View style={{ alignItems: 'center', marginTop: -8 }}><BigAmount label={amountLabel} center /></View>
        {bankCard}
        {receiptRow}
        {errorText}
      </SingleSheet>
    </PayFrame>,
  );
}
