import React, { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Bell, ChevronRight, Copy, FileText, Plus, Wallet } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { BackButton, FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, MoneyText, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { CreditReceiptSheet, type CreditReceipt } from '@/components/credit/CreditReceiptSheet';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import {
  balanceAfter, buildCreditAccounts, buildCreditReminderText, buildCreditStatementText, describeItems, dueLabel, formatLongDay, nextCreditNumber, type CreditEntry,
} from '@/lib/credit';
import { useCreditBillSync, useCreditEntries, useSaveCreditEntry, useSendCreditStatement } from '@/lib/credit-api';
import { buildWhatsAppUrl } from '@/lib/quotes';
import useAuthStore from '@/lib/state/auth-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

const newId = () => `cr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// One credit customer: what they owe and by when, what they took, and what they've paid. Opened with
// ?receipt=<entry id> (straight after saving a sale) it shows that receipt to send.
export default function CreditCustomerScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ customerId?: string; receipt?: string }>();
  const customerId = decodeURIComponent(String(params.customerId ?? ''));
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const { isMobile, isDesktop } = useBreakpoint();
  const { formatMoney } = useBusinessCurrency();
  const { businessName, businessSlug } = useBusinessSettings();
  const shopName = businessName?.trim() || 'Your business';
  const currentUser = useAuthStore((s) => s.currentUser);
  const credit = useCreditEntries();
  const save = useSaveCreditEntry();
  const statement = useSendCreditStatement();
  useCreditBillSync(credit.data);
  const [statementUrl, setStatementUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const account = useMemo(() => buildCreditAccounts(credit.data ?? []).find((a) => a.customerId === customerId) ?? null, [credit.data, customerId]);
  const [receiptId, setReceiptId] = useState<string | null>(typeof params.receipt === 'string' ? params.receipt : null);
  const [paying, setPaying] = useState<boolean>(false);

  const receipt: CreditReceipt | null = useMemo(() => {
    const entry = receiptId ? (credit.data ?? []).find((e) => e.id === receiptId) : null;
    if (!entry || !account) return null;
    const owedAfter = balanceAfter(credit.data ?? [], entry.id);
    return { entry, owedAfter, dueDate: entry.kind === 'sale' ? entry.dueDate ?? account.dueDate : account.dueDate };
  }, [account, credit.data, receiptId]);

  const closeReceipt = () => { setReceiptId(null); if (params.receipt) router.setParams({ receipt: undefined } as never); };
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/credit' as never));
  const remind = () => {
    if (!account) return;
    void Linking.openURL(buildWhatsAppUrl(account.phone, buildCreditReminderText({ account, businessName: shopName, money: formatMoney })));
  };
  // The statement: a Fyll Pay page listing what they still owe for, with a way to pay it. On the web the WhatsApp
  // tab has to open straight from the tap, or the browser blocks it, so it opens first and is pointed there after.
  const sendStatement = async () => {
    if (!account || statement.isPending) return;
    const tab = Platform.OS === 'web' && typeof window !== 'undefined' ? window.open('', '_blank') : null;
    try {
      const url = await statement.mutateAsync({ account, businessName: shopName, businessSlug, money: formatMoney });
      setStatementUrl(url);
      const wa = buildWhatsAppUrl(account.phone, buildCreditStatementText({ account, businessName: shopName, money: formatMoney, url }));
      if (tab) tab.location.href = wa; else void Linking.openURL(wa);
    } catch {
      tab?.close();
    }
  };
  const copyStatement = async () => {
    if (!statementUrl) return;
    await Clipboard.setStringAsync(statementUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const removeEntry = async (entry: CreditEntry) => {
    const now = new Date().toISOString();
    await save.mutateAsync({ ...entry, voidedAt: now, voidedBy: currentUser?.name ?? 'Staff', updatedAt: now });
  };

  if (!account) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: palette.page }} edges={['top']}>
        <View style={{ padding: 16, gap: 20 }}>
          <BackButton palette={palette} onPress={goBack} />
          {credit.isLoading ? <ActivityIndicator color={palette.muted} /> : (
            <Text style={{ color: palette.muted, fontSize: 14 }}>{credit.isError ? "Couldn't load this. Check your connection." : 'This customer has no credit yet.'}</Text>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const tone = account.standing === 'overdue' ? '#F2A79F' : '#C9CABF';
  const actionButton = (label: string, Icon: typeof Plus, onPress: () => void, primary = false) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      onPress={onPress}
      style={(state) => ({ flex: 1, minWidth: isDesktop ? 0 : 140, height: 50, paddingHorizontal: 16, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: primary ? (isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME) : (isHovered(state) || state.pressed ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.1)'), opacity: state.pressed ? 0.85 : 1 })}
    >
      <Icon size={16} color={primary ? FYLL_LIME_INK : '#FFFFFF'} strokeWidth={2.4} />
      <Text style={[{ color: primary ? FYLL_LIME_INK : '#FFFFFF', fontSize: 14.5 }, buttonLabel]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.page }} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: isMobile ? 16 : 24, paddingTop: isMobile ? 12 : 32, paddingBottom: 48 }}>
        <View style={{ width: '100%', maxWidth: 640, alignSelf: 'center', gap: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <BackButton palette={palette} onPress={goBack} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text accessibilityRole="header" style={{ color: palette.text, fontSize: 20, lineHeight: 26, fontWeight: '600' }} numberOfLines={1}>{account.name}</Text>
              {account.phone ? <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{account.phone}</Text> : null}
            </View>
          </View>

          <View style={{ borderRadius: 26, backgroundColor: palette.isDark ? '#262622' : '#1E1E1E', borderWidth: palette.isDark ? 1 : 0, borderColor: palette.border, padding: isDesktop ? 24 : 20, gap: 16 }}>
            <View style={{ gap: 2 }}>
              <Text style={{ color: '#C9CABF', fontSize: 14 }}>{account.owed > 0 ? 'Owes you' : 'All paid up'}</Text>
              <MoneyText style={{ color: '#FFFFFF', fontSize: 34, lineHeight: 42 }} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(account.owed)}</MoneyText>
              {account.owed > 0 ? <Text style={{ color: tone, fontSize: 13.5, fontWeight: account.standing === 'overdue' ? '600' : '400' }}>{dueLabel(account.dueDate)}{account.openItems.length ? ` · for ${describeItems(account.openItems)}` : ''}</Text> : null}
              <Text style={{ color: '#9A9B91', fontSize: 12.5, marginTop: 4 }}>Bought {formatMoney(account.taken)} · Paid {formatMoney(account.paid)}</Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {account.owed > 0 ? actionButton(statement.isPending ? 'Preparing…' : 'Send statement', FileText, () => { void sendStatement(); }, true) : null}
              {actionButton('Add sale', Plus, () => router.push(`/credit/new?customer=${encodeURIComponent(account.customerId)}` as never), account.owed <= 0)}
              {account.owed > 0 ? actionButton('Record payment', Wallet, () => setPaying(true)) : null}
              {account.owed > 0 ? actionButton('Remind', Bell, remind) : null}
            </View>
          </View>

          {statement.isError ? <Text accessibilityRole="alert" style={{ color: palette.danger, fontSize: 13.5 }}>{statement.error instanceof Error ? statement.error.message : "Couldn't make the statement. Try again."}</Text> : null}
          {statementUrl ? (
            <View style={{ padding: 14, borderRadius: 18, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }}>Statement ready</Text>
                <Text style={{ color: palette.muted, fontSize: 12.5 }} numberOfLines={1}>{statementUrl.replace(/^https?:\/\//, '')}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Copy statement link" onPress={() => { void copyStatement(); }} style={(state) => ({ height: 38, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: palette.border, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}>
                <Copy size={14} color={palette.text} strokeWidth={2.3} />
                <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>{copied ? 'Copied' : 'Copy link'}</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={{ gap: 10 }}>
            <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '600' }}>History</Text>
            <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
              {account.entries.map((e, i) => {
                const removed = Boolean(e.voidedAt);
                const title = e.kind === 'sale' ? describeItems(e.items) : 'Payment';
                const when = formatLongDay(e.date.slice(0, 10));
                const detail = removed ? `${when} · Removed` : e.kind === 'sale' ? `${when}${e.dueDate ? ` · pay by ${formatLongDay(e.dueDate)}` : ''}` : when;
                return (
                  <Pressable
                    key={e.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${title}, ${formatMoney(e.amount)}, ${detail}. Open receipt`}
                    onPress={() => setReceiptId(e.id)}
                    style={(state) => ({ minHeight: 64, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: i ? 1 : 0, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent', opacity: removed ? 0.55 : 1 })}
                  >
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={{ color: palette.text, fontSize: 14.5, fontWeight: '600', textDecorationLine: removed ? 'line-through' : 'none' }} numberOfLines={1}>{title}</Text>
                      <Text style={{ color: palette.muted, fontSize: 12.5 }} numberOfLines={1}>{detail} · {e.number}</Text>
                    </View>
                    <MoneyText style={{ color: e.kind === 'payment' ? palette.limeOnSurface : palette.text, fontSize: 15, textDecorationLine: removed ? 'line-through' : 'none' }} numberOfLines={1}>{e.kind === 'payment' ? `− ${formatMoney(e.amount)}` : formatMoney(e.amount)}</MoneyText>
                    <ChevronRight size={16} color={palette.faint} strokeWidth={2.2} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </ScrollView>

      {paying ? (
        <PaymentSheet
          owed={account.owed}
          money={formatMoney}
          firstName={account.name.split(' ')[0]}
          onClose={() => setPaying(false)}
          onSave={async (amount, note) => {
            const now = new Date().toISOString();
            const entry: CreditEntry = {
              id: newId(), kind: 'payment', customerId: account.customerId, customerName: account.name, customerPhone: account.phone,
              items: [], amount, date: now, note: note || undefined, number: nextCreditNumber(credit.data ?? []),
              createdBy: currentUser?.name ?? 'Staff', createdByUserId: currentUser?.id ?? '', createdAt: now, updatedAt: now,
            };
            await save.mutateAsync(entry);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
            setPaying(false);
            setReceiptId(entry.id);
          }}
        />
      ) : null}

      <CreditReceiptSheet
        receipt={receipt}
        businessName={shopName}
        money={formatMoney}
        onClose={closeReceipt}
        onRemove={receipt ? () => removeEntry(receipt.entry) : undefined}
      />
    </SafeAreaView>
  );
}

// Record what they paid: all of it in one tap, or part of it.
function PaymentSheet({ owed, money, firstName, onClose, onSave }: {
  owed: number;
  money: (n: number) => string;
  firstName: string;
  onClose: () => void;
  onSave: (amount: number, note: string) => Promise<void>;
}) {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const { isMobile } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const { currencySymbol } = useBusinessCurrency();
  // All of it, half, or another amount they type.
  const [choice, setChoice] = useState<'all' | 'half' | 'other'>('all');
  const [amountText, setAmountText] = useState<string>('');
  const [focused, setFocused] = useState<string | null>(null);
  const [note, setNote] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const half = Math.round(owed / 2);
  const amount = choice === 'all' ? owed : choice === 'half' ? half : Number(amountText.replace(/[^0-9.]/g, '')) || 0;
  const tooMuch = amount > owed + 0.005;
  const submit = async () => {
    if (amount <= 0 || tooMuch || busy) return;
    setBusy(true); setError('');
    try { await onSave(Math.round(amount * 100) / 100, note.trim()); } catch { setError("Couldn't save. Check your connection and try again."); setBusy(false); }
  };
  const chip = (label: string, value: 'all' | 'half' | 'other') => {
    const selected = choice === value;
    return (
      <Pressable key={label} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => setChoice(value)} style={{ height: 38, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center', borderWidth: 1, borderColor: selected ? FYLL_LIME : palette.border, backgroundColor: selected ? FYLL_LIME : palette.card }}>
        <Text style={{ color: selected ? FYLL_LIME_INK : palette.text, fontSize: 13.5, fontWeight: '600' }}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <Modal visible transparent animationType={isMobile ? 'slide' : 'fade'} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, justifyContent: isMobile ? 'flex-end' : 'center', alignItems: 'center', padding: isMobile ? 0 : 24 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(10,10,8,0.5)' }} />
          <View accessibilityViewIsModal style={{ width: '100%', maxWidth: isMobile ? undefined : 420, borderRadius: 24, borderBottomLeftRadius: isMobile ? 0 : 24, borderBottomRightRadius: isMobile ? 0 : 24, backgroundColor: palette.page, padding: isMobile ? 16 : 22, paddingBottom: (isMobile ? insets.bottom : 0) + 20, gap: 14 }}>
            <Text accessibilityRole="header" style={{ color: palette.text, fontSize: 17, fontWeight: '600' }}>What did {firstName} pay?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {chip(`All ${money(owed)}`, 'all')}
              {owed >= 2 ? chip(`Half ${money(half)}`, 'half') : null}
              {chip('Other amount', 'other')}
            </View>
            {choice === 'other' ? <View style={{ height: 52, borderRadius: 14, borderWidth: focused === 'amount' || tooMuch ? 1.5 : 1, borderColor: tooMuch ? palette.danger : focused === 'amount' ? FYLL_LIME : palette.border, backgroundColor: palette.inputBg, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 6 }}>
              <Text style={{ color: palette.muted, fontSize: 17 }}>{currencySymbol}</Text>
              <TextInput accessibilityLabel="Other amount paid" value={amountText} onChangeText={(t) => setAmountText(t.replace(/[^0-9.]/g, ''))} placeholder="Type the amount" placeholderTextColor={palette.faint} keyboardType="decimal-pad" autoFocus onFocus={() => setFocused('amount')} onBlur={() => setFocused(null)} style={{ flex: 1, height: '100%', color: palette.text, fontSize: 18, fontWeight: '600', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) }} selectionColor={palette.text} />
            </View> : null}
            {tooMuch ? <Text style={{ color: palette.danger, fontSize: 13 }}>That's more than the {money(owed)} they owe.</Text> : amount > 0 && amount < owed ? <Text style={{ color: palette.muted, fontSize: 13 }}>{money(owed - amount)} will still be owed.</Text> : null}
            <TextInput accessibilityLabel="Note" value={note} onChangeText={setNote} placeholder="Note (optional), e.g. Transfer" placeholderTextColor={palette.faint} onFocus={() => setFocused('note')} onBlur={() => setFocused(null)} style={{ ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null), height: 46, borderRadius: 14, borderWidth: focused === 'note' ? 1.5 : 1, borderColor: focused === 'note' ? FYLL_LIME : palette.border, backgroundColor: palette.inputBg, paddingHorizontal: 14, color: palette.text, fontSize: 15 }} selectionColor={palette.text} />
            {error ? <Text accessibilityRole="alert" style={{ color: palette.danger, fontSize: 13 }}>{error}</Text> : null}
            <Pressable accessibilityRole="button" onPress={() => { void submit(); }} disabled={amount <= 0 || tooMuch || busy} style={(state) => ({ height: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: amount <= 0 || tooMuch ? palette.softFill : isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME })}>
              {busy ? <ActivityIndicator color={FYLL_LIME_INK} /> : <Text style={[{ color: amount <= 0 || tooMuch ? palette.muted : FYLL_LIME_INK, fontSize: 15.5 }, buttonLabel]}>{amount > 0 && !tooMuch ? `Save ${money(amount)} paid` : 'Enter the amount'}</Text>}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
