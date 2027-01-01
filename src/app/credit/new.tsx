import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Plus, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { BackButton, FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, MoneyText, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { CreditDueField } from '@/components/credit/CreditDueField';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { buildCreditAccounts, formatLongDay, itemsTotal, monthEnd, nextCreditNumber, type CreditEntry, type CreditItem } from '@/lib/credit';
import { useCreditEntries, useSaveCreditEntry } from '@/lib/credit-api';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore, { type Customer } from '@/lib/state/fyll-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

type Line = { key: string; name: string; quantity: string; price: string };
const newLine = (): Line => ({ key: Math.random().toString(36).slice(2, 9), name: '', quantity: '1', price: '' });
const toNumber = (v: string) => { const n = Number(v.replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : 0; };
const newId = () => `cr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// A credit sale: who took what, and when they'll pay. Opened with ?customer=<id> it adds to that customer's credit.
export default function NewCreditSaleScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ customer?: string | string[] }>();
  const presetId = Array.isArray(params.customer) ? params.customer[0] : params.customer;
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const { isMobile, isDesktop } = useBreakpoint();
  const { height: windowHeight } = useWindowDimensions();
  const asModal = Platform.OS === 'web' && isDesktop; // web on a wide screen: a centred card like New bill
  const [focused, setFocused] = useState<string | null>(null);
  const { formatMoney, currencySymbol } = useBusinessCurrency();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const currentUser = useAuthStore((s) => s.currentUser);
  const customers = useFyllStore((s) => s.customers);
  const addCustomer = useFyllStore((s) => s.addCustomer);
  const credit = useCreditEntries();
  const save = useSaveCreditEntry();
  const accounts = useMemo(() => buildCreditAccounts(credit.data ?? []), [credit.data]);

  const preset = presetId ? accounts.find((a) => a.customerId === presetId) ?? null : null;
  const presetCustomer = presetId ? customers.find((c) => c.id === presetId) ?? null : null;
  const [name, setName] = useState<string>(preset?.name ?? presetCustomer?.fullName ?? '');
  const [phone, setPhone] = useState<string>(preset?.phone ?? presetCustomer?.phone ?? '');
  const [picked, setPicked] = useState<Customer | null>(presetCustomer);
  const [suggestOpen, setSuggestOpen] = useState<boolean>(false);
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [dueDate, setDueDate] = useState<string>(monthEnd());
  const [note, setNote] = useState<string>('');
  const [error, setError] = useState<string>('');
  const locked = Boolean(presetId);
  // Opened for a customer before the credit book loaded: fill their name and number in once it's there.
  useEffect(() => {
    if (!locked || name) return;
    const source = preset ? { name: preset.name, phone: preset.phone } : presetCustomer ? { name: presetCustomer.fullName, phone: presetCustomer.phone } : null;
    if (source) { setName(source.name); setPhone(source.phone); }
  }, [locked, name, preset, presetCustomer]);

  // Saved customers matching what's typed: credit customers first, then everyone else.
  const suggestions = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (!q || locked) return [];
    const creditIds = new Set(accounts.map((a) => a.customerId));
    return customers
      .filter((c) => c.fullName.toLowerCase().includes(q) || c.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§'))
      .sort((a, b) => Number(creditIds.has(b.id)) - Number(creditIds.has(a.id)))
      .slice(0, 5);
  }, [accounts, customers, locked, name]);

  const items: CreditItem[] = lines
    .map((l) => ({ name: l.name.trim(), quantity: Math.max(1, Math.round(toNumber(l.quantity) || 1)), price: toNumber(l.price) }))
    .filter((it) => it.name || it.price > 0);
  const total = itemsTotal(items);
  const owedNow = preset?.owed ?? (picked ? accounts.find((a) => a.customerId === picked.id)?.owed ?? 0 : 0);
  const missing = name.trim().length < 2 ? 'Add their name'
    : !items.length ? 'Add what they bought'
    : items.some((it) => !it.name) ? 'Name each item'
    : total <= 0 ? 'Add the prices'
    : null;

  const setLine = (key: string, patch: Partial<Line>) => setLines((list) => list.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const submit = async () => {
    if (missing || save.isPending || !businessId) return;
    setError('');
    try {
      let customer = picked && picked.fullName.trim().toLowerCase() === name.trim().toLowerCase() ? picked : presetCustomer;
      const customerId = customer?.id ?? presetId ?? Math.random().toString(36).substring(2, 15);
      if (!customer && !presetId) {
        // A new person: save them as a customer too, so they come up next time (and in Bills).
        customer = { id: customerId, fullName: name.trim(), email: '', phone: phone.trim(), defaultAddress: '', defaultState: '', createdAt: new Date().toISOString() };
        await addCustomer(customer, businessId);
      }
      const now = new Date().toISOString();
      const entry: CreditEntry = {
        id: newId(),
        kind: 'sale',
        customerId,
        customerName: name.trim(),
        customerPhone: phone.trim(),
        items,
        amount: total,
        dueDate,
        date: now,
        note: note.trim() || undefined,
        number: nextCreditNumber(credit.data ?? []),
        createdBy: currentUser?.name ?? 'Staff',
        createdByUserId: currentUser?.id ?? '',
        createdAt: now,
        updatedAt: now,
      };
      await save.mutateAsync(entry);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      router.replace(`/credit/${encodeURIComponent(customerId)}?receipt=${encodeURIComponent(entry.id)}` as never);
    } catch (e) {
      setError(e instanceof Error && e.message ? `Couldn't save: ${e.message}` : "Couldn't save. Check your connection and try again.");
    }
  };

  // The box being typed in gets the Fyll lime outline.
  const noWebOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;
  const input = (extra?: object, key?: string) => ({ height: 48, borderRadius: 14, borderWidth: key && focused === key ? 1.5 : 1, borderColor: key && focused === key ? FYLL_LIME : palette.border, backgroundColor: palette.inputBg, paddingHorizontal: 14, color: palette.text, fontSize: 15, ...noWebOutline, ...extra });
  const focusProps = (key: string) => ({ onFocus: () => setFocused(key), onBlur: () => setFocused((f) => (f === key ? null : f)) });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/credit' as never));
  const title = locked ? `Add to ${name || 'their'} credit` : 'Credit sale';
  const label = (text: string) => <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '600' }}>{text}</Text>;

  const leftColumn = (
          <>
            {/* Who */}
            <View style={{ gap: 8 }}>
              {label('Who is buying')}
              {locked ? (
                <View style={{ padding: 14, borderRadius: 16, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, gap: 2 }}>
                  <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{name}</Text>
                  <Text style={{ color: palette.muted, fontSize: 13 }}>{owedNow > 0 ? `Owes ${formatMoney(owedNow)} so far` : phone || 'No phone saved'}</Text>
                </View>
              ) : (
                <>
                  <TextInput accessibilityLabel="Customer name" value={name} onChangeText={(t) => { setName(t); setPicked(null); setSuggestOpen(true); }} onFocus={() => { setFocused('name'); setSuggestOpen(true); }} onBlur={() => { setFocused((f) => (f === 'name' ? null : f)); setTimeout(() => setSuggestOpen(false), 180); }} placeholder="Name" placeholderTextColor={palette.faint} autoCapitalize="words" style={input(undefined, 'name')} selectionColor={palette.text} />
                  {suggestOpen && suggestions.length ? (
                    <View style={{ borderRadius: 14, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
                      {suggestions.map((c, i) => {
                        const owes = accounts.find((a) => a.customerId === c.id)?.owed ?? 0;
                        return (
                          <Pressable key={c.id} accessibilityRole="button" onPress={() => { setPicked(c); setName(c.fullName); setPhone(c.phone); setSuggestOpen(false); }} style={(state) => ({ paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}>
                            <Text style={{ color: palette.text, fontSize: 14.5, fontWeight: '600' }} numberOfLines={1}>{c.fullName}</Text>
                            <Text style={{ color: palette.muted, fontSize: 12.5 }} numberOfLines={1}>{[c.phone, owes > 0 ? `owes ${formatMoney(owes)}` : ''].filter(Boolean).join(' · ') || 'Saved customer'}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                  <TextInput accessibilityLabel="Customer WhatsApp number" value={phone} onChangeText={setPhone} placeholder="WhatsApp number (for receipts)" placeholderTextColor={palette.faint} keyboardType="phone-pad" {...focusProps('phone')} style={input(undefined, 'phone')} selectionColor={palette.text} />
                  {picked && owedNow > 0 ? <Text style={{ color: palette.muted, fontSize: 13 }}>{picked.fullName.split(' ')[0]} already owes {formatMoney(owedNow)}. This adds to it.</Text> : null}
                </>
              )}
            </View>

            {/* What */}
            <View style={{ gap: 8 }}>
              {label('What they bought')}
              <View style={{ borderRadius: 18, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 12, gap: 10 }}>
                {/* One row per item, in three columns: what, how many, price each. */}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 }}>
                  <Text style={{ flex: 1, color: palette.faint, fontSize: 12, fontWeight: '600' }}>Item</Text>
                  <Text style={{ width: isMobile ? 54 : 72, color: palette.faint, fontSize: 12, fontWeight: '600', textAlign: 'center' }}>Qty</Text>
                  <Text style={{ width: isMobile ? 104 : 140, color: palette.faint, fontSize: 12, fontWeight: '600' }}>Price each</Text>
                  {lines.length > 1 ? <View style={{ width: 28 }} /> : null}
                </View>
                {lines.map((l, i) => (
                  <View key={l.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TextInput accessibilityLabel={`Item ${i + 1}`} value={l.name} onChangeText={(t) => setLine(l.key, { name: t })} placeholder={i === 0 ? 'e.g. Wig' : 'Item'} placeholderTextColor={palette.faint} {...focusProps(`name-${l.key}`)} style={input({ flex: 1, minWidth: 0, paddingHorizontal: 12 }, `name-${l.key}`)} selectionColor={palette.text} />
                    <TextInput accessibilityLabel={`Quantity for item ${i + 1}`} value={l.quantity} onChangeText={(t) => setLine(l.key, { quantity: t.replace(/[^0-9]/g, '') })} placeholder="1" placeholderTextColor={palette.faint} keyboardType="number-pad" {...focusProps(`qty-${l.key}`)} style={input({ width: isMobile ? 54 : 72, paddingHorizontal: 6, textAlign: 'center' }, `qty-${l.key}`)} selectionColor={palette.text} />
                    <View style={{ width: isMobile ? 104 : 140, flexDirection: 'row', alignItems: 'center', ...input(undefined, `price-${l.key}`), paddingHorizontal: 0 }}>
                      <Text style={{ color: palette.muted, fontSize: 15, paddingLeft: 10 }}>{currencySymbol}</Text>
                      <TextInput accessibilityLabel={`Price each for item ${i + 1}`} value={l.price} onChangeText={(t) => setLine(l.key, { price: t.replace(/[^0-9.]/g, '') })} placeholder="0" placeholderTextColor={palette.faint} keyboardType="decimal-pad" {...focusProps(`price-${l.key}`)} style={{ flex: 1, minWidth: 0, height: '100%', paddingHorizontal: 6, color: palette.text, fontSize: 15, ...noWebOutline }} selectionColor={palette.text} />
                    </View>
                    {lines.length > 1 ? (
                      <Pressable accessibilityRole="button" accessibilityLabel={`Remove item ${i + 1}`} onPress={() => setLines((list) => list.filter((x) => x.key !== l.key))} hitSlop={8} style={(state) => ({ width: 28, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}>
                        <X size={15} color={palette.faint} strokeWidth={2.2} />
                      </Pressable>
                    ) : null}
                  </View>
                ))}
                <Pressable accessibilityRole="button" onPress={() => setLines((list) => [...list, newLine()])} style={(state) => ({ height: 42, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}>
                  <Plus size={15} color={palette.text} strokeWidth={2.4} />
                  <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }}>Add another item</Text>
                </Pressable>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTopWidth: 1, borderTopColor: palette.hairline }}>
                  <Text style={{ color: palette.muted, fontSize: 14 }}>Total</Text>
                  <MoneyText style={{ color: palette.text, fontSize: 20 }}>{formatMoney(total)}</MoneyText>
                </View>
              </View>
            </View>

          </>
  );
  const rightColumn = (
          <>
            {/* When */}
            <View style={{ gap: 8 }}>
              {label('When they will pay')}
              <CreditDueField value={dueDate} onChange={setDueDate} />
            </View>

            <View style={{ gap: 8 }}>
              {label('Note (optional)')}
              <TextInput accessibilityLabel="Note" value={note} onChangeText={setNote} placeholder="e.g. Collected at the office" placeholderTextColor={palette.faint} {...focusProps('note')} style={input(undefined, 'note')} selectionColor={palette.text} />
            </View>

            {asModal ? (
              <View style={{ padding: 16, borderRadius: 16, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, gap: 4 }}>
                <Text style={{ color: palette.muted, fontSize: 13 }}>{name.trim() ? `${name.trim()} will owe` : 'They will owe'}</Text>
                <MoneyText style={{ color: palette.text, fontSize: 26 }}>{formatMoney(total)}</MoneyText>
                <Text style={{ color: palette.faint, fontSize: 12.5 }}>for this sale, by {formatLongDay(dueDate)}</Text>
              </View>
            ) : null}
            {error ? <Text accessibilityRole="alert" style={{ color: palette.danger, fontSize: 13.5 }}>{error}</Text> : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => { void submit(); }}
              disabled={Boolean(missing) || save.isPending}
              style={(state) => ({ height: 54, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: missing ? palette.softFill : isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME, opacity: state.pressed ? 0.85 : 1 })}
            >
              {save.isPending ? <ActivityIndicator color={FYLL_LIME_INK} /> : (
                <Text style={[{ color: missing ? palette.muted : FYLL_LIME_INK, fontSize: 16 }, buttonLabel]}>{missing ?? `Save ${formatMoney(total)} and get receipt`}</Text>
              )}
            </Pressable>
          </>
  );

  const form = (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false} style={asModal ? { flexShrink: 1 } : undefined} contentContainerStyle={{ paddingHorizontal: isMobile ? 16 : asModal ? 28 : 24, paddingTop: isMobile ? 12 : asModal ? 22 : 32, paddingBottom: asModal ? 28 : 48 }}>
          <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: 22 }}>
            {asModal ? null : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <BackButton palette={palette} onPress={close} />
              <Text accessibilityRole="header" style={{ flex: 1, color: palette.text, fontSize: 20, lineHeight: 26, fontWeight: '600' }} numberOfLines={1}>{title}</Text>
            </View>
            )}

            {leftColumn}
            {rightColumn}
          </View>
    </ScrollView>
  );

  if (asModal) {
    return (
      <View style={{ flex: 1 }}>
        <Pressable accessibilityLabel="Close" onPress={close} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.62)' }} />
        <View pointerEvents="box-none" style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          <View style={{ width: 980, maxWidth: '100%', height: Math.min(700, windowHeight - 48), flexShrink: 1, backgroundColor: palette.isDark ? '#161616' : '#FFFFFF', borderRadius: 24, borderWidth: 1, borderColor: palette.isDark ? 'rgba(255,255,255,0.08)' : '#E8E8E8', overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 20, paddingBottom: 18, paddingLeft: 28, paddingRight: 20, borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text accessibilityRole="header" style={{ color: palette.text, fontSize: 18, fontWeight: '600' }} numberOfLines={1}>{title}</Text>
                <Text style={{ color: palette.faint, fontSize: 13 }}>What they bought and when they'll pay. Fyll keeps the total.</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={(state) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) ? palette.outline : palette.softFill })}>
                <X size={18} color={palette.text} strokeWidth={2.3} />
              </Pressable>
            </View>
            {/* Two columns, like New bill: who and what on the left; when, note and save on the right. */}
            <View style={{ flex: 1, flexDirection: 'row', minHeight: 0 }}>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flex: 1.35 }} contentContainerStyle={{ padding: 28, gap: 22 }}>
                {leftColumn}
              </ScrollView>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flex: 1, borderLeftWidth: 1, borderLeftColor: palette.hairline, backgroundColor: palette.isDark ? '#121212' : '#FAFAF7' }} contentContainerStyle={{ padding: 28, gap: 22 }}>
                {rightColumn}
              </ScrollView>
            </View>
          </View>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.page }} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {form}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
