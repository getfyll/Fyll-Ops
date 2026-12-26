import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { ArrowRight, Check, ChevronLeft, CircleAlert, Landmark, MessageCircle } from 'lucide-react-native';
import {
  B, BankCard, BigAmount, BillCard, CircleButton, ConfirmStep, H, LIME, LIME_HOVER, LimeButton, ON_LIME, PayFrame, PayHeading, PillButton, ReceiptRow, SingleSheet,
  SpinningRing, StoreBadge, StoreLine, T, TwoPaneSheet, WEB_TRANSITION, isHovered, pressFeedback, usePayKit,
} from '@/components/fyll-pay/pay-kit';
import { buildWhatsAppUrl } from '@/lib/quotes';
import { uploadSocialCheckoutProof } from '@/lib/storage-attachments';
import { formatCurrency } from '@/lib/state/fyll-store';
import { getQuotePublic, submitQuoteProof } from '@/lib/supabase/quote-public';

// The customer's page for paying a Fyll Services invoice or an accepted quote, built from the Fyll Pay kit so it
// matches every other Fyll payment link: the bill and amount, the bank card and receipt, then "Confirming your payment".
// Both are quote rows (an invoice is one saved as accepted, see src/lib/invoices.ts), read through the public quote RPCs.
// Phone: the bill, then pay. Web: the two-pane dialog. Only the words differ between the two kinds.
export function InvoicePayScreen({ code, kind = 'invoice', onViewQuote }: { code: string; kind?: 'invoice' | 'quote'; onViewQuote?: () => void }) {
  const { fontsSettled, palette: C, withTheme } = usePayKit();
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const [step, setStep] = useState<'bill' | 'pay'>('bill');
  const [proofUri, setProofUri] = useState<string | null>(null);
  const [proofName, setProofName] = useState<string>('');
  const [payError, setPayError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copiedTimer.current) clearTimeout(copiedTimer.current); }, []);

  const query = useQuery({
    queryKey: ['quote-public', code],
    enabled: Boolean(code),
    queryFn: () => getQuotePublic(code),
    // While the business checks the transfer, keep the Confirming screen live.
    refetchInterval: (state) => (state.state.data?.status === 'proof_submitted' ? 20000 : false),
  });

  const submit = useMutation({
    mutationFn: async () => {
      if (!proofUri) throw new Error('missing_proof');
      const upload = await uploadSocialCheckoutProof({ code, uri: proofUri, fileName: proofName || 'receipt.jpg' });
      const result = await submitQuoteProof({ code, proofImageUrl: upload.publicUrl });
      if (!result.ok) throw new Error(result.error ?? 'submit_failed');
    },
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPayError(null);
      setSentAt(Date.now());
      void query.refetch();
    },
    onError: () => setPayError('We could not send your receipt. Check your connection and try again.'),
  });

  const handleCopy = async (key: string, value: string) => {
    await Clipboard.setStringAsync(value);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopiedKey(key);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopiedKey(null), 1500);
  };
  const pickProof = async () => {
    setPayError(null);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setPayError('Allow access to your photos to add your receipt.'); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!result.canceled && result.assets[0]) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setProofUri(result.assets[0].uri);
        setProofName(result.assets[0].fileName ?? 'Receipt photo');
      }
    } catch {
      setPayError('Could not open your photos. Please try again.');
    }
  };

  const message = ({ title, body, tone = 'red' }: { title: string; body: string; tone?: 'red' | 'amber' }) => withTheme(
    <PayFrame wide={wide}>
      <SingleSheet wide={wide}>
        <View style={{ alignItems: 'center', gap: 12, paddingTop: wide ? 18 : 40, paddingHorizontal: 8 }}>
          <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: tone === 'red' ? '#FEE2E2' : '#FEF3C7', alignItems: 'center', justifyContent: 'center' }}>
            <CircleAlert size={34} color={tone === 'red' ? '#B91C1C' : '#B45309'} strokeWidth={2.2} />
          </View>
          <H accessibilityRole="header" style={{ color: C.ink, fontSize: 24, lineHeight: 29, letterSpacing: -0.5, marginTop: 6, textAlign: 'center' }}>{title}</H>
          <T style={{ color: C.body, fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 360 }}>{body}</T>
        </View>
      </SingleSheet>
    </PayFrame>,
    wide,
  );

  if (!fontsSettled || query.isLoading) {
    return withTheme(
      <PayFrame wide={wide}>
        <SingleSheet wide={wide}>
          <View style={{ minHeight: wide ? 260 : 360, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={C.spin} /></View>
        </SingleSheet>
      </PayFrame>,
      wide,
    );
  }
  const invoice = query.data;
  if (query.isError || !invoice) return message({ title: `We couldn’t find that ${kind}`, body: 'Double check the link, or ask the business to send it again.' });
  if (invoice.status === 'cancelled' || invoice.status === 'declined' || invoice.status === 'expired') {
    return message({ tone: 'amber', title: `This ${kind} was cancelled`, body: `Message ${invoice.businessName} if you still need to pay, and please don’t send a transfer for this link.` });
  }

  const storeName = invoice.businessName;
  const docLabel = `${kind === 'quote' ? 'Quote' : 'Invoice'} ${invoice.quoteNumber}`;
  const backLabel = kind === 'quote' ? 'Back to the quote' : 'Back to the invoice';
  const money = (value: number) => formatCurrency(value);
  // After the deposit is confirmed, the same link asks for the balance.
  const payingBalance = invoice.payingBalance && invoice.status !== 'paid' && invoice.status !== 'order_created';
  const amountLabel = money(payingBalance ? invoice.balance : invoice.depositAmount);
  const totalLabel = money(invoice.total);
  const isDeposit = invoice.balance > 0;
  const contactUrl = invoice.businessPhone ? buildWhatsAppUrl(invoice.businessPhone, `Hi ${storeName}, about ${kind} ${invoice.quoteNumber}.`) : '';
  const lines = invoice.items.map((item) => ({ qty: item.quantity, name: item.name, amount: item.unitPrice * item.quantity }));

  // How the total splits: what to pay now and what comes later. Only for a deposit.
  const splitRows = (compact: boolean) => (isDeposit ? (
    <View style={{ marginTop: 12, borderRadius: 14, backgroundColor: C.selected, paddingHorizontal: compact ? 12 : 16, paddingVertical: compact ? 4 : 6 }}>
      {(payingBalance
        ? [{ label: 'Deposit, paid', value: money(invoice.depositAmount), strong: false }, { label: 'Balance, pay now', value: amountLabel, strong: true }]
        : [{ label: 'Deposit, pay now', value: amountLabel, strong: true }, { label: 'Balance, pay later', value: money(invoice.balance), strong: false }]
      ).map((row, index) => (
        <View key={row.label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: compact ? 7 : 10, borderTopWidth: index ? 1 : 0, borderTopColor: C.softLine }}>
          <T w={row.strong ? '600' : '400'} style={{ color: row.strong ? C.ink : C.body, fontSize: compact ? 12.5 : 14.5 }}>{row.label}</T>
          <T w={row.strong ? '700' : '400'} style={{ color: row.strong ? C.ink : C.body, fontSize: compact ? 12.5 : 14.5, fontVariant: ['tabular-nums'] }}>{row.value}</T>
        </View>
      ))}
    </View>
  ) : null);
  // The pill under the amount: what the deposit is part of, or (paying in full) which invoice or quote this is.
  const amountCaption = (
    <View style={{ alignSelf: wide ? 'flex-start' : 'center', height: 28, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', backgroundColor: C.timer }}>
      <H style={{ color: C.timerInk, fontSize: 12.5, lineHeight: 17 }}>{payingBalance ? `Balance on ${totalLabel}` : isDeposit ? `Deposit on ${totalLabel}` : docLabel}</H>
    </View>
  );
  const viewQuote = onViewQuote ? (
    <Pressable accessibilityRole="link" onPress={onViewQuote} hitSlop={8} style={{ alignSelf: wide ? 'flex-start' : 'center' }}>
      <H style={{ color: C.link, fontSize: 13.5, textDecorationLine: 'underline' }}>View the quote</H>
    </Pressable>
  ) : null;
  const webSide = (
    <>
      <View style={{ marginTop: 40, gap: 14, alignItems: 'flex-start' }}>
        <StoreLine name={storeName} logo={invoice.businessLogo} />
        <BigAmount label={amountLabel} />
        {amountCaption}
      </View>
      <View style={{ marginTop: 26 }}>
        <BillCard compact lines={lines} note={invoice.note} totalLabel={totalLabel} storeName={storeName} format={money} />
        {splitRows(true)}
      </View>
      {viewQuote ? <View style={{ marginTop: 16 }}>{viewQuote}</View> : null}
    </>
  );
  // Phones: the business's name, then which invoice or quote this is, at the top of the card, under the badge.
  const phoneHead = (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <StoreLine name={storeName} logo={invoice.businessLogo} stacked />
      <T style={{ color: C.label, fontSize: 12.5, lineHeight: 18, textAlign: 'center' }}>{docLabel}</T>
    </View>
  );
  const badge = <StoreBadge name={storeName} logo={invoice.businessLogo} />;

  // ---- Receipt sent: confirming, then confirmed ----
  // While the balance is due, a confirmed deposit is not the end: the page asks for the balance instead.
  const confirmed = (invoice.status === 'deposit_paid' && !payingBalance) || invoice.status === 'paid' || invoice.status === 'order_created';
  if (sentAt !== null || invoice.status === 'proof_submitted' || confirmed) {
    const paidInFull = invoice.status === 'paid' || invoice.status === 'order_created' || (confirmed && !isDeposit);
    const firstName = invoice.customerName.trim().split(/\s+/)[0] ?? '';
    const receiptDetail = sentAt !== null
      ? [proofName || 'Receipt', new Date(sentAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })].join(' · ')
      : `Sent to ${storeName}`;
    const ring = wide ? 88 : 120;
    const body = (
      <View style={{ alignItems: 'center', paddingTop: wide ? 4 : 8 }}>
        <View style={{ width: ring, height: ring, alignItems: 'center', justifyContent: 'center' }}>
          {confirmed ? (
            <View style={[{ width: ring - 12, height: ring - 12, borderRadius: (ring - 12) / 2, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center' }, Platform.OS === 'web' ? ({ boxShadow: '0 0 0 12px rgba(213,224,87,0.25)' } as object) : null]}>
              <Check size={wide ? 36 : 48} color={ON_LIME} strokeWidth={2.8} />
            </View>
          ) : (
            <>
              <View style={{ position: 'absolute', top: 0, left: 0 }}><SpinningRing size={ring} thickness={wide ? 5 : 6} color={C.spin} track={C.ringTrack} /></View>
              <View style={{ width: ring - 24, height: ring - 24, borderRadius: (ring - 24) / 2, backgroundColor: C.iconDisc, alignItems: 'center', justifyContent: 'center' }}>
                <Landmark size={wide ? 30 : 40} color={C.ink} strokeWidth={1.8} />
              </View>
            </>
          )}
        </View>
        <H accessibilityRole="header" style={{ color: C.ink, fontSize: wide ? 22 : 28, lineHeight: wide ? 27 : 33, letterSpacing: -0.5, marginTop: wide ? 16 : 26, textAlign: 'center' }}>
          {confirmed ? (paidInFull ? 'Paid in full' : 'Deposit confirmed') : 'Confirming your payment'}
        </H>
        <T style={{ color: C.body, fontSize: wide ? 14 : 15, lineHeight: wide ? 20 : 22, marginTop: 6, textAlign: 'center', maxWidth: 340 }}>
          {confirmed
            ? paidInFull ? `${storeName} has your full payment of ${totalLabel}. Thank you.` : `${storeName} has confirmed your ${amountLabel} deposit. ${money(invoice.balance)} is left to pay later.`
            : `${storeName} is checking your ${amountLabel}. This usually takes a few minutes.`}
        </T>
        <View style={{ width: '100%', marginTop: wide ? 16 : 24, borderRadius: 22, backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline, paddingHorizontal: 18, paddingVertical: 2 }}>
          <ConfirmStep state="done" n={1} title="Receipt received" detail={receiptDetail} first />
          <ConfirmStep state={confirmed ? 'done' : 'working'} n={2} title={confirmed ? 'Payment checked' : 'Checking payment'} detail={`Matching ${amountLabel}${firstName ? ` from ${firstName}` : ''}`} />
          {payingBalance
            ? <ConfirmStep state="waiting" n={3} title="Paid in full" detail={`${money(invoice.depositAmount)} deposit and ${amountLabel} balance`} />
            : isDeposit
            ? <ConfirmStep state={paidInFull ? 'done' : 'waiting'} n={3} title={paidInFull ? 'Balance paid' : 'Balance'} detail={paidInFull ? docLabel : `${money(invoice.balance)} to pay later`} />
            : <ConfirmStep state={confirmed ? 'done' : 'waiting'} n={3} title={kind === 'quote' ? 'Payment confirmed' : 'Invoice paid'} detail={docLabel} />}
        </View>
      </View>
    );
    const footer = (
      <>
        {confirmed ? null : <T style={{ color: C.body, fontSize: 13, lineHeight: 18, textAlign: 'center' }}>You can close this. {storeName} will let you know.</T>}
        {contactUrl ? <PillButton tone="grey" label={`Message ${storeName}`} icon={<MessageCircle size={16} color={C.ink} strokeWidth={2.2} />} onPress={() => { void Linking.openURL(contactUrl); }} /> : null}
      </>
    );
    return withTheme(
      <PayFrame wide={wide}>
        {wide ? <TwoPaneSheet side={webSide} footer={footer}>{body}</TwoPaneSheet> : <SingleSheet wide={false} badge={badge} footer={footer}>{phoneHead}{body}</SingleSheet>}
      </PayFrame>,
      wide,
    );
  }

  // ---- The bill, then pay ----
  const hasProof = Boolean(proofUri);
  const rejectedNote = invoice.status === 'proof_rejected' ? (
    <View style={{ padding: 14, borderRadius: 16, backgroundColor: C.surface, borderWidth: 1.5, borderColor: 'rgba(220,38,38,0.35)', gap: 3 }}>
      <T w="700" style={{ color: C.ink, fontSize: 14.5 }}>{`${storeName} couldn’t find that payment`}</T>
      <T style={{ color: C.body, fontSize: 13, lineHeight: 19 }}>Check the transfer went through, then add your receipt again.</T>
    </View>
  ) : null;
  const bankCard = <BankCard amountLabel={amountLabel} storeName={storeName} bankAccount={invoice.bankAccount ?? { bankName: '', accountName: '', accountNumber: '' }} reference={invoice.quoteNumber} copiedKey={copiedKey} onCopy={(key, value) => { void handleCopy(key, value); }} />;
  const receiptRow = <ReceiptRow name={hasProof ? proofName || 'Receipt photo' : null} uri={proofUri} onPick={() => { void pickProof(); }} onRemove={() => { setProofUri(null); setProofName(''); }} />;
  const errorText = payError ? <T w="500" style={{ color: C.error, fontSize: 13, textAlign: 'center' }}>{payError}</T> : null;
  const payFooter = (
    <>
      <T style={{ color: C.label, fontSize: 12, lineHeight: 17, textAlign: 'center' }}>
        {`${storeName} checks your receipt, then confirms.`}
      </T>
      <LimeButton label={submit.isPending ? 'Sending…' : hasProof ? `I've sent ${amountLabel}` : 'Add your receipt to continue'} enabled={hasProof && !submit.isPending} busy={submit.isPending} onPress={() => submit.mutate()} />
    </>
  );

  if (wide) {
    return withTheme(
      <PayFrame wide>
        <TwoPaneSheet side={webSide} footer={payFooter}>
          <PayHeading title={payingBalance ? 'Pay the balance' : 'Pay by bank transfer'} sub={`Send ${amountLabel} from your bank app, then add your receipt.`} right={<T style={{ color: C.label, fontSize: 12.5 }}>{docLabel}</T>} />
          {rejectedNote}
          {bankCard}
          {receiptRow}
          {errorText}
        </TwoPaneSheet>
      </PayFrame>,
      true,
    );
  }

  if (step === 'bill' && invoice.status !== 'proof_rejected') {
    return withTheme(
      <PayFrame wide={false}>
        <SingleSheet
          wide={false}
          badge={badge}
          footer={(
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Continue to pay"
              onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setStep('pay'); }}
              style={(state) => [{ height: 56, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: isHovered(state) ? LIME_HOVER : LIME }, pressFeedback(state), WEB_TRANSITION]}
            >
              <B style={{ color: ON_LIME, fontSize: 16.5 }}>Continue to pay</B>
              <ArrowRight size={16} color={ON_LIME} strokeWidth={2.4} />
            </Pressable>
          )}
        >
          {phoneHead}
          <View style={{ alignItems: 'center', gap: 8, marginTop: -8 }}>
            <BigAmount label={amountLabel} center />
            {isDeposit || payingBalance ? amountCaption : null}
          </View>
          <View>
            <BillCard lines={lines} note={invoice.note} totalLabel={totalLabel} storeName={storeName} format={money} />
            {splitRows(false)}
          </View>
          {viewQuote}
        </SingleSheet>
      </PayFrame>,
      false,
    );
  }

  return withTheme(
    <PayFrame wide={false}>
      <SingleSheet
        wide={false}
        badge={badge}
        left={invoice.status === 'proof_rejected' ? undefined : <CircleButton label={backLabel} onPress={() => setStep('bill')}><ChevronLeft size={18} color={C.ink} strokeWidth={2.4} /></CircleButton>}
        footer={payFooter}
      >
        {phoneHead}
        <View style={{ alignItems: 'center', gap: 8, marginTop: -8 }}>
          <BigAmount label={amountLabel} center />
          {isDeposit || payingBalance ? amountCaption : null}
        </View>
        {rejectedNote}
        {bankCard}
        {receiptRow}
        {errorText}
      </SingleSheet>
    </PayFrame>,
    false,
  );
}
