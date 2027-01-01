import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { Check, Download, MessageCircle } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { buildCreditReceiptText, formatDay, formatLongDay, type CreditEntry } from '@/lib/credit';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { drawReceiptImage } from '@/lib/receipt-draw';
import { formatReceiptDate, receiptFileName, type ReceiptSpec } from '@/lib/receipt-image';
import { saveReceiptPicture, sendReceiptPicture } from '@/lib/receipt-share';
import { buildWhatsAppUrl } from '@/lib/quotes';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

export type CreditReceipt = { entry: CreditEntry; owedAfter: number; dueDate: string | null };

// The credit receipt uses the regular Fyll receipt design (receipt-draw.web.ts), with credit words:
// what they bought, what they still owe and by when. No QR: there is no live page to check.
export function creditReceiptSpec(r: CreditReceipt, businessName: string, logoUrl: string | null, money: (n: number) => string): ReceiptSpec {
  const sale = r.entry.kind === 'sale';
  const owing = r.owedAfter > 0;
  return {
    businessName: businessName.trim() || 'Your seller',
    logoUrl,
    amount: r.entry.amount,
    paidBy: r.entry.customerName,
    paidByLabel: sale ? 'Bought by' : 'Paid by',
    date: formatReceiptDate(r.entry.date),
    method: sale ? 'On credit' : 'Credit payment',
    orderNumber: null,
    receiptNo: r.entry.number,
    lines: sale
      ? r.entry.items.map((it) => ({ label: it.quantity > 1 ? `${it.name} × ${it.quantity}` : it.name, amount: it.quantity * it.price }))
      : [{ label: 'Paid towards their credit', amount: r.entry.amount }],
    totalLabel: sale ? 'This purchase' : 'Total paid',
    pill: sale ? (owing && r.dueDate ? `On credit · pay by ${formatDay(r.dueDate)}` : 'Bought on credit') : `Paid · confirmed by ${businessName.trim() || 'the seller'}`,
    afterTotal: owing
      ? [['Now owes', money(r.owedAfter)], ...(r.dueDate ? [['Due', formatLongDay(r.dueDate)] as [string, string]] : [])]
      : [['Balance', 'All paid up']],
    verifyUrl: '',
    brand: 'Lite',
  };
}

// Same colours as the picture: the paper stays white in dark mode.
const INK = '#1E1E1E';
const LABEL = '#6B6C63';
const ITEM = '#55564E';
const RULE = '#DCDCD2';
const PILL_BG = '#ECF0B3';
const PILL_INK = '#3B400C';

const Dashed = () => (
  <View style={{ height: 1, overflow: 'hidden', marginVertical: 9 }}>
    <View style={{ height: 2, borderWidth: 1, borderColor: RULE, borderStyle: 'dashed', borderRadius: 1 }} />
  </View>
);

// The receipt on screen, drawn like the saved picture. On phones this view is what gets shared.
function ReceiptPaper({ spec, money }: { spec: ReceiptSpec; money: (n: number) => string }) {
  const amountText = money(spec.amount);
  const amountSize = Math.min(42, Math.floor(450 / Math.max(1, amountText.length)));
  const row = (label: string, value: string, key: string) => (
    <View key={key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 20, paddingVertical: 7 }}>
      <Text style={{ color: LABEL, fontSize: 13.5, fontFamily: 'PublicSans_400Regular' }}>{label}</Text>
      <Text style={{ flexShrink: 1, textAlign: 'right', color: INK, fontSize: 13.5, fontFamily: 'PublicSans_600SemiBold' }}>{value}</Text>
    </View>
  );
  return (
    <View style={{ backgroundColor: '#FFFFFF', paddingHorizontal: 32, paddingTop: 36, paddingBottom: 30 }}>
      <View style={{ alignItems: 'center' }}>
        {spec.logoUrl ? (
          <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: RULE, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <Image source={{ uri: spec.logoUrl }} style={{ width: 40, height: 40 }} resizeMode="contain" />
          </View>
        ) : (
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: INK, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#FFFFFF', fontSize: 18, fontFamily: 'PublicSans_600SemiBold' }}>{(spec.businessName.trim()[0] ?? 'F').toUpperCase()}</Text>
          </View>
        )}
        <Text style={{ marginTop: 14, color: INK, fontSize: 15, fontFamily: 'PublicSans_600SemiBold', textAlign: 'center' }} numberOfLines={2}>{spec.businessName}</Text>
        <Text style={{ marginTop: 8, color: INK, fontSize: amountSize, lineHeight: amountSize * 1.15, letterSpacing: -1.2, fontFamily: 'BricolageGrotesque_600SemiBold' }}>{amountText}</Text>
        <View style={{ marginTop: 12, height: 28, borderRadius: 14, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: PILL_BG, maxWidth: '100%' }}>
          <Check size={13} color={PILL_INK} strokeWidth={2.6} />
          <Text style={{ color: PILL_INK, fontSize: 12.5, fontFamily: 'PublicSans_600SemiBold' }} numberOfLines={1}>{spec.pill}</Text>
        </View>
      </View>
      <View style={{ height: 22 }} />
      <Dashed />
      {row(spec.paidByLabel ?? 'Paid by', spec.paidBy, 'by')}
      {row('Date', spec.date, 'date')}
      {row('Method', spec.method, 'method')}
      {row('Receipt no.', spec.receiptNo, 'no')}
      <Dashed />
      {spec.lines.map((line, i) => (
        <View key={`l${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 5 }}>
          <Text style={{ flex: 1, color: ITEM, fontSize: 14, fontFamily: 'PublicSans_400Regular' }}>{line.label}</Text>
          {line.amount === null ? null : <Text style={{ color: ITEM, fontSize: 14, fontFamily: 'PublicSans_400Regular' }}>{money(line.amount)}</Text>}
        </View>
      ))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16, marginTop: 8 }}>
        <Text style={{ color: INK, fontSize: 15.5, fontFamily: 'PublicSans_600SemiBold' }}>{spec.totalLabel ?? 'Total paid'}</Text>
        <Text style={{ color: INK, fontSize: 15.5, fontFamily: 'PublicSans_600SemiBold' }}>{amountText}</Text>
      </View>
      {spec.afterTotal?.length ? (
        <View style={{ marginTop: 10 }}>
          <Dashed />
          {spec.afterTotal.map(([label, value], i) => (
            <View key={`a${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 7 }}>
              <Text style={{ color: i === 0 ? INK : LABEL, fontSize: i === 0 ? 15 : 13.5, fontFamily: i === 0 ? 'PublicSans_600SemiBold' : 'PublicSans_400Regular' }}>{label}</Text>
              <Text style={{ color: INK, fontSize: i === 0 ? 15 : 13.5, fontFamily: 'PublicSans_600SemiBold' }}>{value}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ marginTop: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7.5 }}>
        <Image source={wordmark} style={{ width: 31.8, height: 18 }} resizeMode="contain" />
        <View style={{ width: 1, height: 18, backgroundColor: '#D7D9CF' }} />
        <Text style={{ color: LABEL, fontSize: 20, fontFamily: 'PublicSans_500Medium' }}>{spec.brand ?? 'Pay'}</Text>
      </View>
    </View>
  );
}

const wordmark = require('../../../assets/fyll-ink.png');

export function CreditReceiptSheet({ receipt, businessName, money, onClose, onRemove }: {
  receipt: CreditReceipt | null;
  businessName: string;
  money: (n: number) => string;
  onClose: () => void;
  onRemove?: () => Promise<void>; // set it aside as a mistake: it stays on record but leaves the totals
}) {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const { isMobile } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const cardRef = useRef<View>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>('');
  const [confirmRemove, setConfirmRemove] = useState<boolean>(false);
  const [removing, setRemoving] = useState<boolean>(false);
  const { businessLogo } = useBusinessSettings();
  const spec = useMemo(() => (receipt ? creditReceiptSpec(receipt, businessName, businessLogo ?? null, money) : null), [receipt, businessName, businessLogo, money]);
  // Web: the picture is drawn as soon as the receipt opens, so Send can share it straight from the tap.
  const [blob, setBlob] = useState<Blob | null>(null);
  useEffect(() => {
    setBlob(null);
    if (!spec || Platform.OS !== 'web') return;
    let live = true;
    void drawReceiptImage(spec, money).then((b) => { if (live) setBlob(b); }).catch(() => undefined);
    return () => { live = false; };
  }, [spec, money]);
  if (!receipt || !spec) return null;
  const removed = Boolean(receipt.entry.voidedAt);
  const remove = async () => {
    if (!onRemove || removing) return;
    setRemoving(true); setNotice('');
    try { await onRemove(); setConfirmRemove(false); } catch { setNotice("Couldn't remove it. Check your connection and try again."); } finally { setRemoving(false); }
  };
  const phone = receipt.entry.customerPhone;

  const message = buildCreditReceiptText({ entry: receipt.entry, owedAfter: receipt.owedAfter, dueDate: receipt.dueDate, businessName, money });
  const sendWhatsApp = async () => {
    setNotice('');
    // Web with the picture ready: share the picture with the message (computers save it and open WhatsApp).
    if (Platform.OS === 'web' && blob) {
      const result = await sendReceiptPicture({ blob, fileName: receiptFileName(spec), message, phone: phone || undefined }).catch(() => null);
      if (result === 'saved') setNotice('Picture saved. Attach it in the WhatsApp chat (the message is copied too).');
      if (result) return;
    }
    void Linking.openURL(buildWhatsAppUrl(phone, message));
  };
  const saveImage = async () => {
    if (saving) return;
    setSaving(true); setNotice('');
    try {
      if (Platform.OS === 'web') {
        const picture = blob ?? await drawReceiptImage(spec, money);
        if (!picture) throw new Error('no picture');
        saveReceiptPicture(picture, receiptFileName(spec));
      } else {
        const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share the receipt' });
      }
    } catch {
      setNotice("Couldn't make the image. Try again, or send it on WhatsApp.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible transparent animationType={isMobile ? 'slide' : 'fade'} onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: isMobile ? 'flex-end' : 'center', alignItems: 'center', padding: isMobile ? 0 : 24 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close receipt" onPress={onClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(10,10,8,0.5)' }} />
        <View accessibilityViewIsModal style={{ width: '100%', maxWidth: isMobile ? undefined : 440, maxHeight: '92%', borderRadius: 24, borderBottomLeftRadius: isMobile ? 0 : 24, borderBottomRightRadius: isMobile ? 0 : 24, backgroundColor: palette.page, overflow: 'hidden' }}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: isMobile ? 16 : 22, paddingBottom: (isMobile ? insets.bottom : 0) + 20, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: FYLL_LIME }}>
                <Check size={16} color={FYLL_LIME_INK} strokeWidth={3} />
              </View>
              <Text accessibilityRole="header" style={{ flex: 1, color: palette.text, fontSize: 17, fontWeight: '600' }}>{removed ? 'Removed as a mistake' : receipt.entry.kind === 'sale' ? 'Credit receipt' : 'Payment receipt'}</Text>
            </View>

            {/* The receipt itself, in the regular Fyll receipt design. Always white, so the shared picture matches. */}
            <View ref={cardRef} collapsable={false} style={{ borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: palette.isDark ? 'rgba(255,255,255,0.08)' : '#ECECE6', opacity: removed ? 0.55 : 1 }}>
              <ReceiptPaper spec={spec} money={money} />
            </View>

            {notice ? <Text accessibilityRole="alert" style={{ color: notice.startsWith('Picture saved') ? palette.muted : palette.danger, fontSize: 13 }}>{notice}</Text> : null}
            {removed ? <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>This entry no longer counts towards what {receipt.entry.customerName.split(' ')[0]} owes.</Text> : null}
            {removed ? null : <Pressable accessibilityRole="button" onPress={() => { void sendWhatsApp(); }} style={(state) => ({ height: 52, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME, opacity: state.pressed ? 0.85 : 1 })}>
              <MessageCircle size={18} color={FYLL_LIME_INK} strokeWidth={2.4} />
              <Text style={[{ color: FYLL_LIME_INK, fontSize: 15.5 }, buttonLabel]}>{Platform.OS === 'web' ? 'Send receipt' : phone ? 'Send on WhatsApp' : 'Share on WhatsApp'}</Text>
            </Pressable>}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable accessibilityRole="button" onPress={() => { void saveImage(); }} disabled={saving} style={(state) => ({ flex: 1, height: 48, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1, borderColor: palette.border, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : palette.card })}>
                {saving ? <ActivityIndicator size="small" color={palette.text} /> : <Download size={16} color={palette.text} strokeWidth={2.3} />}
                <Text style={[{ color: palette.text, fontSize: 14.5 }, buttonLabel]}>{Platform.OS === 'web' ? 'Download image' : 'Share image'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={onClose} style={(state) => ({ flex: 1, height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.border, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : palette.card })}>
                <Text style={[{ color: palette.text, fontSize: 14.5 }, buttonLabel]}>Done</Text>
              </Pressable>
            </View>
            {onRemove && !removed ? (
              confirmRemove ? (
                <View style={{ padding: 14, borderRadius: 16, backgroundColor: palette.inset, gap: 10 }}>
                  <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }}>Remove this {receipt.entry.kind === 'sale' ? 'sale' : 'payment'}?</Text>
                  <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>Only if it was a mistake. It stays in the history, marked removed, and stops counting.</Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <Pressable accessibilityRole="button" onPress={() => setConfirmRemove(false)} style={{ flex: 1, height: 42, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.border }}>
                      <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }}>Keep</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => { void remove(); }} disabled={removing} style={{ flex: 1, height: 42, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.dangerBg, borderWidth: 1, borderColor: palette.dangerBorder }}>
                      {removing ? <ActivityIndicator size="small" color={palette.danger} /> : <Text style={{ color: palette.danger, fontSize: 14, fontWeight: '600' }}>Remove</Text>}
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable accessibilityRole="button" onPress={() => setConfirmRemove(true)} hitSlop={6} style={{ alignSelf: 'center', paddingVertical: 6 }}>
                  <Text style={{ color: palette.muted, fontSize: 13 }}>This was a mistake? Remove it</Text>
                </Pressable>
              )
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
