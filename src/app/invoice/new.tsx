import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Landmark, Plus, Tag, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useQuery } from '@tanstack/react-query';
import { FYLL_LIME, FYLL_LIME_INK, isHovered } from '@/components/payments/payments-ui';
import { BackCircle, BigButton, ChoicePill, Muted, Panel, PaysNowBox, SectionTitle, SimpleInput, SimpleScreen, TopBar, useSimpleColors } from '@/components/services/simple-ui';
import { parseMoney } from '@/components/services/services-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { usePageHeadingStyle } from '@/lib/page-heading';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';
import { bankAccountSnapshot } from '@/lib/bank-account-regions';
import { generateCheckoutCode } from '@/lib/generateCheckoutCode';
import { invoiceTotals, nextInvoiceNumber } from '@/lib/invoices';
import { useInvoices, useSaveInvoice } from '@/lib/invoices-api';
import { newQuoteActivity, type Quote, type QuoteItem } from '@/lib/quotes';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore, { type BankAccount } from '@/lib/state/fyll-store';
import { supabaseSettings } from '@/lib/supabase/settings';

type Line = { id: string; name: string; price: string };
type DepositWay = '30' | '50' | '70' | 'full' | 'other';

const newId = () => Math.random().toString(36).slice(2, 12);
const NO_EXPIRY = '2099-12-31T23:59:59.000Z'; // invoices do not expire; the column is shared with quotes
const DEPOSITS: { key: DepositWay; label: string }[] = [{ key: '30', label: '30%' }, { key: '50', label: '50%' }, { key: '70', label: '70%' }, { key: 'full', label: 'All' }, { key: 'other', label: 'Other' }];
const withCommas = (text: string) => { const amount = parseMoney(text); return amount ? Math.round(amount).toLocaleString('en-NG') : ''; };
const digitsOf = (text: string) => text.replace(/\D/g, '');
const initialsOf = (text: string) => text.trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? '').join('') || 'F';

// A new invoice: who it is for, what she is making, and how much deposit. Continue opens the send screen.
export default function NewInvoiceScreen() {
  const c = useSimpleColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ customerId?: string }>();
  const { formatMoney } = useBusinessCurrency();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const currentUser = useAuthStore((s) => s.currentUser);
  const customers = useFyllStore((s) => s.customers);
  const invoicesQuery = useInvoices();
  const save = useSaveInvoice();
  const accounts = useQuery({
    queryKey: ['invoice-bank-accounts', businessId],
    enabled: Boolean(businessId),
    queryFn: async () => (await supabaseSettings.fetchSettings<BankAccount>('payment_accounts', businessId!)).map((row) => row.data),
  });
  // Coming back from adding a bank account shows it straight away.
  const refetchAccounts = accounts.refetch;
  useFocusEffect(useCallback(() => { void refetchAccounts(); }, [refetchAccounts]));
  const bankAccount = accounts.data?.find((account) => account.isDefault) ?? accounts.data?.[0] ?? null;

  const start = params.customerId ? customers.find((item) => item.id === params.customerId) : undefined;
  const [code, setCode] = useState<string>('');
  const [name, setName] = useState<string>(start?.fullName ?? '');
  const [phone, setPhone] = useState<string>(start?.phone ?? '');
  const [pickedId, setPickedId] = useState<string | undefined>(start?.id);
  const [lines, setLines] = useState<Line[]>([{ id: newId(), name: '', price: '' }]);
  const [way, setWay] = useState<DepositWay>('50');
  const [otherAmount, setOtherAmount] = useState<string>('');
  const [problem, setProblem] = useState<string>('');
  const [showDiscount, setShowDiscount] = useState<boolean>(false);
  const [discountText, setDiscountText] = useState<string>('');
  const [handover, setHandover] = useState<'pickup' | 'delivery'>('pickup');
  const [deliveryText, setDeliveryText] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    void generateCheckoutCode().then((next) => { if (!cancelled) setCode(next); });
    return () => { cancelled = true; };
  }, []);

  const madeItems: QuoteItem[] = lines
    .filter((line) => line.name.trim() && parseMoney(line.price) > 0)
    .map((line) => ({ id: line.id, name: line.name.trim(), quantity: 1, unitPrice: parseMoney(line.price), unitCost: 0, custom: true }));
  const subtotal = madeItems.reduce((sum, item) => sum + item.unitPrice, 0);
  // Delivery and a discount are saved as their own lines, so the pay page, PDF and email all show them.
  const deliveryFee = handover === 'delivery' ? parseMoney(deliveryText) : 0;
  const discount = showDiscount ? Math.min(parseMoney(discountText), subtotal + deliveryFee) : 0;
  const items: QuoteItem[] = [
    ...madeItems,
    ...(deliveryFee > 0 ? [{ id: 'delivery', name: 'Delivery', quantity: 1, unitPrice: deliveryFee, unitCost: 0, custom: true }] : []),
    ...(madeItems.length && discount > 0 ? [{ id: 'discount', name: 'Discount', quantity: 1, unitPrice: -discount, unitCost: 0, custom: true }] : []),
  ];
  const total = items.reduce((sum, item) => sum + item.unitPrice, 0);
  const deposit = way === 'full' ? total : way === 'other' ? Math.min(parseMoney(otherAmount), total) : Math.round((total * Number(way)) / 100);
  const totals = invoiceTotals(items, deposit);

  // A name or number she already has links the invoice to that customer.
  const term = name.trim().toLowerCase();
  const phoneDigits = digitsOf(phone);
  const known = useMemo(() => (pickedId ? customers.find((item) => item.id === pickedId) : undefined)
    ?? (term ? customers.find((item) => item.fullName.trim().toLowerCase() === term) : undefined)
    ?? (phoneDigits.length > 6 ? customers.find((item) => digitsOf(item.phone) === phoneDigits) : undefined), [customers, pickedId, term, phoneDigits]);
  const suggestions = useMemo(() => (term.length > 1 && !known
    ? customers.filter((item) => item.fullName.toLowerCase().includes(term)).slice(0, 3)
    : []), [customers, term, known]);
  const pick = (customer: (typeof customers)[number]) => { setName(customer.fullName); setPhone(customer.phone); setPickedId(customer.id); setProblem(''); };
  const setLine = (id: string, patch: Partial<Line>) => { setProblem(''); setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line))); };

  const { isMobile } = useBreakpoint();
  const wide = !isMobile;
  const heading = usePageHeadingStyle(false);
  const buttonLabel = useBricolageButtonLabel();
  const { businessName, businessLogo } = useBusinessSettings();
  const nextNumber = nextInvoiceNumber(invoicesQuery.data ?? []);

  const goSend = () => {
    if (showDiscount && parseMoney(discountText) > subtotal + deliveryFee) { setProblem('The discount cannot be more than the total.'); return; }
    const need = [name.trim().length > 1 ? '' : 'customer name', madeItems.length ? '' : 'an item with a price', total > 0 ? '' : 'a total above zero', totals.depositAmount > 0 && deposit > 0 ? '' : 'deposit amount'].filter(Boolean);
    if (need.length) { setProblem(`Still needed: ${need.join(', ')}.`); return; }
    if (!bankAccount) { setProblem('Add the bank account customers pay into first.'); return; }
    if (!businessId || !code) { setProblem('Still getting ready. Try again in a moment.'); return; }
    setProblem('');
    const now = new Date().toISOString();
    const invoice: Quote = {
      id: code,
      businessId,
      quoteNumber: nextNumber,
      status: 'accepted', // no accept step: the link opens on "Pay deposit"
      customerName: name.trim(),
      customerPhone: phone.trim(),
      customerEmail: known?.email?.trim() || undefined,
      ...(known?.id ? { customerId: known.id } : {}),
      items,
      total: totals.total,
      depositPercent: totals.depositPercent,
      depositAmount: totals.depositAmount,
      balance: totals.balance,
      validUntil: NO_EXPIRY,
      handover,
      bankAccount: bankAccountSnapshot(bankAccount),
      createdBy: currentUser?.name ?? 'Staff',
      createdByUserId: currentUser?.id ?? '',
      createdAt: now,
      updatedAt: now,
      acceptedAt: now,
      activity: [newQuoteActivity('Invoice created')],
    };
    save.mutate(invoice, {
      onSuccess: (saved) => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); router.replace(`/invoice/send?id=${encodeURIComponent(saved.id)}` as never); },
      onError: () => setProblem('That did not save. Check your connection and try again.'),
    });
  };

  const whoSection = (
    <>
        <Panel>
          <SectionTitle>Who is it for?</SectionTitle>
          {/* Name on its own full-width line, with matching customers right under it, then the number. */}
          <SimpleInput accessibilityLabel="Customer name" placeholder="Customer name. Type to find a customer" value={name} autoCapitalize="words" onChangeText={(text) => { setName(text); setPickedId(undefined); setProblem(''); }} />
          {suggestions.map((item) => (
            <Pressable key={item.id} accessibilityRole="button" onPress={() => pick(item)} style={(state) => ({ minHeight: 48, paddingHorizontal: 12, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: state.pressed || isHovered(state) ? c.softPress : c.soft })}>
              <Text style={{ flex: 1, color: c.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{item.fullName}</Text>
              {item.phone ? <Text style={{ color: c.muted, fontSize: 13 }}>{item.phone}</Text> : null}
            </Pressable>
          ))}
          <SimpleInput accessibilityLabel="WhatsApp number" placeholder="WhatsApp number" value={phone} keyboardType="phone-pad" onChangeText={(text) => { setPhone(text); setPickedId(undefined); }} />
          <Muted style={{ fontSize: 13, lineHeight: 18 }}>{known ? 'Already in your customers.' : 'New customer. We’ll save them when they pay.'}</Muted>
        </Panel>
  
      </>);
  const whatSection = (
    <>
        <Panel>
          <SectionTitle>What are you making?</SectionTitle>
          {lines.map((line, index) => (
            <View key={line.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <SimpleInput style={{ flex: 1, minWidth: 0 }} accessibilityLabel="Item" placeholder={index ? 'Like Lining' : 'Like Birthday dress'} value={line.name} onChangeText={(text) => setLine(line.id, { name: text })} />
              <SimpleInput style={{ width: 112, textAlign: 'right', fontWeight: '600', fontVariant: ['tabular-nums'] }} accessibilityLabel="Price in naira" placeholder="₦0" keyboardType="number-pad" value={line.price} onChangeText={(text) => setLine(line.id, { price: withCommas(text) })} />
              {lines.length > 1 ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Remove this item" hitSlop={6} onPress={() => setLines((current) => current.filter((item) => item.id !== line.id))} style={{ width: 28, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <X size={17} color={c.muted} strokeWidth={2.2} />
                </Pressable>
              ) : null}
            </View>
          ))}
          {showDiscount ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <View style={{ flex: 1, minWidth: 0, minHeight: 50, justifyContent: 'center', paddingHorizontal: 14 }}><Text style={{ color: c.text, fontSize: 16 }}>Discount</Text></View>
              <SimpleInput style={{ width: 112, textAlign: 'right', fontWeight: '600', fontVariant: ['tabular-nums'] }} accessibilityLabel="Discount in naira" placeholder="₦0" keyboardType="number-pad" value={discountText} onChangeText={(text) => { setDiscountText(withCommas(text)); setProblem(''); }} />
              <Pressable accessibilityRole="button" accessibilityLabel="Remove the discount" hitSlop={6} onPress={() => { setShowDiscount(false); setDiscountText(''); }} style={{ width: 28, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <X size={17} color={c.muted} strokeWidth={2.2} />
              </Pressable>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <BigButton small kind="soft" label="Add item" Icon={Plus} onPress={() => setLines((current) => [...current, { id: newId(), name: '', price: '' }])} />
            {showDiscount ? null : <BigButton small kind="soft" label="Add discount" Icon={Tag} onPress={() => setShowDiscount(true)} />}
          </View>
          {deliveryFee > 0 || discount > 0 ? (
            <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Muted>Items</Muted><Text style={{ color: c.text, fontSize: 15, fontVariant: ['tabular-nums'] }}>{formatMoney(subtotal)}</Text></View>
              {deliveryFee > 0 ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Muted>Delivery</Muted><Text style={{ color: c.text, fontSize: 15, fontVariant: ['tabular-nums'] }}>{formatMoney(deliveryFee)}</Text></View> : null}
              {discount > 0 ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Muted>Discount</Muted><Text style={{ color: c.lime, fontSize: 15, fontVariant: ['tabular-nums'] }}>{formatMoney(-discount)}</Text></View> : null}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>Total</Text>
            <Text style={{ color: c.text, fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(total)}</Text>
          </View>
        </Panel>
  
      </>);
  const handoverSection = (
    <Panel gap={12}>
      <SectionTitle>Pick up or delivery?</SectionTitle>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <ChoicePill fill label="They pick up" on={handover === 'pickup'} onPress={() => { setHandover('pickup'); setProblem(''); }} />
        <ChoicePill fill label="Delivery" on={handover === 'delivery'} onPress={() => { setHandover('delivery'); setProblem(''); }} />
      </View>
      {handover === 'delivery' ? (
        <>
          <SimpleInput accessibilityLabel="Delivery fee in naira" placeholder="Delivery fee, like ₦3,000" keyboardType="number-pad" value={deliveryText} onChangeText={(text) => { setDeliveryText(withCommas(text)); setProblem(''); }} />
          <Muted style={{ fontSize: 13, lineHeight: 18 }}>{deliveryFee > 0 ? 'Added to the invoice as Delivery.' : 'Leave it empty if delivery is free.'}</Muted>
        </>
      ) : <Muted style={{ fontSize: 13, lineHeight: 18 }}>No delivery fee. They collect it from you.</Muted>}
    </Panel>
  );
  const depositSection = (
    <>
        <Panel gap={12}>
          <SectionTitle>How much deposit do you want?</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {DEPOSITS.map((option) => <ChoicePill key={option.key} fill label={option.label} on={way === option.key} onPress={() => { setWay(option.key); setProblem(''); }} />)}
          </View>
          {way === 'other' ? (
            <SimpleInput accessibilityLabel="Deposit amount in naira" placeholder="Type the amount" keyboardType="number-pad" value={otherAmount} onChangeText={(text) => { setOtherAmount(withCommas(text)); setProblem(''); }} />
          ) : null}
          <PaysNowBox now={formatMoney(deposit)} later={formatMoney(Math.max(0, total - deposit))} />
        </Panel>
  
      </>);
  const bankSection = (
    <>
        {accounts.isLoading ? null : bankAccount ? (
          <View style={{ gap: 10 }}>
            <SectionTitle>They pay into</SectionTitle>
            <Panel padding={18} gap={16}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.limeBox }}>
                  <Landmark size={20} color={c.lime} strokeWidth={2} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>{bankAccount.bankName || 'Bank account'}</Text>
                  {bankAccount.accountName ? <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>{bankAccount.accountName}</Text> : null}
                </View>
                <BigButton small kind="soft" label="Change" onPress={() => router.push({ pathname: '/payment-accounts', params: { from: 'invoice' } } as never)} />
              </View>
              {bankAccount.accountNumber ? (
                <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 14, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
                  <Text style={{ color: c.muted, fontSize: 13 }}>Account number</Text>
                  <Text style={{ color: c.text, fontSize: 18, fontWeight: '600', letterSpacing: 0.6, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{bankAccount.accountNumber}</Text>
                </View>
              ) : null}
            </Panel>
          </View>
        ) : (
          <Panel style={{ borderColor: c.warn }}>
            <SectionTitle>Where should customers pay you?</SectionTitle>
            <Muted>Add your bank account. It shows on the invoice so they can transfer.</Muted>
            <BigButton label="Add bank account" Icon={Plus} onPress={() => router.push({ pathname: '/payment-accounts', params: { from: 'invoice' } } as never)} />
          </Panel>
        )}
      </>);
  const problemLine = problem ? <Text accessibilityRole="alert" style={{ color: c.warn, fontSize: 15, fontWeight: '600', textAlign: wide ? 'left' : 'center' }}>{problem}</Text> : null;

  if (wide) {
    const first = name.trim().split(/\s+/)[0] ?? '';
    const shownItems = items.length ? items : [];
    const brand = businessName?.trim() || 'Your business';
    return (
      <SimpleScreen wide>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <BackCircle />
          <Text accessibilityRole="header" style={{ color: c.text, ...heading }}>New invoice</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 24 }}>
          <View style={{ flex: 1, minWidth: 0, maxWidth: 760, gap: 14 }}>
            {whoSection}
            {whatSection}
            {handoverSection}
            {depositSection}
            {bankSection}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <View style={{ minWidth: 220 }}><BigButton label="Continue to send" onPress={goSend} busy={save.isPending} disabled={!code} /></View>
              {problemLine}
            </View>
          </View>

          <View accessibilityLabel="What the customer sees" style={{ width: 380, flexShrink: 0, gap: 10 }}>
            <Text style={{ color: c.muted, fontSize: 14, fontWeight: '600' }}>What {first || 'your customer'} sees</Text>
            <View style={{ borderRadius: 26, overflow: 'hidden', borderWidth: 1, borderColor: c.line, backgroundColor: c.card }}>
              <View style={{ backgroundColor: '#1E1E1E', padding: 22, gap: 18 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                    {businessLogo && /^https?:\/\//.test(businessLogo)
                      ? <Image source={{ uri: businessLogo }} style={{ width: 38, height: 38, borderRadius: 19 }} />
                      : <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#1E1E1E', fontSize: 14, fontWeight: '600' }}>{initialsOf(brand)}</Text></View>}
                    <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{brand}</Text>
                  </View>
                  <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}>{nextNumber}</Text>
                </View>
                <Text style={{ color: '#FFFFFF', fontSize: 24, lineHeight: 28, fontWeight: '600', letterSpacing: -0.6 }}>Your invoice{first ? `, ${first}` : ''}</Text>
              </View>
              <View style={{ paddingHorizontal: 22, paddingTop: 20, paddingBottom: 22, gap: 11 }}>
                {shownItems.length ? shownItems.map((item) => (
                  <View key={item.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                    <Text style={{ flex: 1, color: c.muted, fontSize: 15 }} numberOfLines={2}>{item.name}</Text>
                    <Text style={{ color: c.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(item.unitPrice)}</Text>
                  </View>
                )) : <Text style={{ color: c.muted, fontSize: 15 }}>Your items show here</Text>}
                <View style={{ height: 1, backgroundColor: c.line, marginVertical: 3 }} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <Text style={{ color: c.muted, fontSize: 15 }}>Total</Text>
                  <Text style={{ color: c.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(total)}</Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <Text style={{ color: c.muted, fontSize: 17 }}>Pay now</Text>
                  <Text style={{ color: c.text, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(deposit)}</Text>
                </View>
                {deposit < total ? (
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                    <Text style={{ color: c.muted, fontSize: 15 }}>Balance later</Text>
                    <Text style={{ color: c.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(Math.max(0, total - deposit))}</Text>
                  </View>
                ) : null}
                <View style={{ marginTop: 8, minHeight: 52, borderRadius: 999, backgroundColor: FYLL_LIME, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: FYLL_LIME_INK, fontSize: 16, ...buttonLabel }}>Pay {formatMoney(deposit)}</Text>
                </View>
              </View>
            </View>
            <Muted style={{ fontSize: 13, lineHeight: 18 }}>They pay on the Fyll Pay page and upload the receipt. You check it, then confirm.</Muted>
          </View>
        </View>
      </SimpleScreen>
    );
  }

  return (
    <SimpleScreen
      footer={(
        <>
          {problemLine}
          <BigButton label="Continue to send" onPress={goSend} busy={save.isPending} disabled={!code} />
        </>
      )}
    >
      <TopBar title="New invoice" />
      {whoSection}
      {whatSection}
      {handoverSection}
      {depositSection}
      {bankSection}
    </SimpleScreen>
  );
}
