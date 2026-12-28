import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, TextInput, Alert, ActivityIndicator, Platform, Share, ScrollView, ImageBackground, Linking, KeyboardAvoidingView, useWindowDimensions, type PressableStateCallbackType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Check, ChevronDown, ChevronRight, ChevronUp, Clock, Plus, Sparkles, User, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import useAuthStore from '@/lib/state/auth-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { supabaseSettings } from '@/lib/supabase/settings';
import { supabaseData } from '@/lib/supabase/data';
import { generateCheckoutCode } from '@/lib/generateCheckoutCode';
import { buildSocialCheckoutUrl, getPaymentLinkOrigin } from '@/lib/tracking-url';
import useFyllStore, { formatCurrency, SOCIAL_CHECKOUT_EXPIRY_MS, type BankAccount, type Customer, type SocialCheckoutDraft } from '@/lib/state/fyll-store';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, MoneyText, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { bankAccountSnapshot } from '@/lib/bank-account-regions';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';
import { composeBillNote, readBill, readMoney, type DeliveryMode } from '@/lib/bill-draft';

// New payment link, presented over Payments: a centred dialog on desktop and
// a bottom sheet on phones. Staff paste the bill they sent in the DM, we add
// it up, and the right-hand preview shows exactly what the customer gets.

// Fyll Field, the official texture used behind the Fyll Pay card.
const FYLL_FIELD = require('../../../assets/fyll-field-phone.jpg');

const noWebOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

const formatPlain = (value: number) => value.toLocaleString('en-NG', { maximumFractionDigits: 2 });

function formatExpiry(ms: number) {
  const date = new Date(ms);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const isTomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).toDateString() === date.toDateString();
  return isTomorrow ? `tomorrow, ${time}` : `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
}

export default function NewSocialCheckoutScreen() {
  const buttonLabelStyle = useBricolageButtonLabel();
  const router = useRouter();
  const queryClient = useQueryClient();
  const palette = usePaymentsPalette();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { isDesktop } = useBreakpoint();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const currentUser = useAuthStore((s) => s.currentUser);
  const { businessName, businessSlug } = useBusinessSettings();
  const { currencySymbol, formatMoney } = useBusinessCurrency();

  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [showAccountPicker, setShowAccountPicker] = useState<boolean>(false);
  const [billText, setBillText] = useState<string>('');
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('delivery');
  const [deliveryArea, setDeliveryArea] = useState<string>('');
  const [deliveryFee, setDeliveryFee] = useState<string>('');
  // Fields Fyll filled from the note keep following it until the seller types in them.
  const [deliveryTouched, setDeliveryTouched] = useState<boolean>(false);
  // True once the seller types the delivery area themselves: picking a customer then leaves it alone.
  const [areaTyped, setAreaTyped] = useState<boolean>(false);
  const [amount, setAmount] = useState<string>('');
  const [amountEdited, setAmountEdited] = useState<boolean>(false);
  // "New bill for Tola" opens this page with the customer already filled in.
  const { customerName: presetName, customerPhone: presetPhone } = useLocalSearchParams<{ customerName?: string; customerPhone?: string }>();
  const [customerName, setCustomerName] = useState<string>(presetName ?? '');
  const [customerPhone, setCustomerPhone] = useState<string>(presetPhone ?? '');
  const [nameTouched, setNameTouched] = useState<boolean>(Boolean(presetName));
  const [phoneTouched, setPhoneTouched] = useState<boolean>(Boolean(presetPhone));
  // Folded into one line so the page stays short; Fyll fills it from the bill anyway.
  const [showCustomerFields, setShowCustomerFields] = useState<boolean>(false);
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [created, setCreated] = useState<{ code: string; url: string; expiresAtMs: number } | null>(null);
  const [linkCopied, setLinkCopied] = useState<boolean>(false);
  const [messageCopied, setMessageCopied] = useState<boolean>(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  // Saved customers drop down under the name and number boxes: tap one to fill the bill in.
  const customers = useFyllStore((s) => s.customers);
  const [customerPickerFor, setCustomerPickerFor] = useState<'name' | 'phone' | null>(null);
  // The saved customer the seller picked: their email and address go on the bill, so the pay page can skip the form.
  const [pickedCustomer, setPickedCustomer] = useState<Customer | null>(null);

  useEffect(() => {
    if (!businessId) return;
    supabaseSettings.fetchSettings<BankAccount>('payment_accounts', businessId).then((rows) => {
      const list = rows.map((row) => row.data);
      setAccounts(list);
      const defaultAccount = list.find((a) => a.isDefault) ?? list[0];
      if (defaultAccount) setSelectedAccountId(defaultAccount.id);
    });
  }, [businessId]);

  const readNote = useMemo(() => readBill(billText, currencySymbol), [billText, currencySymbol]);
  const deliverySum = deliveryMode === 'delivery' ? readMoney(deliveryFee) : 0;
  const billNote = composeBillNote(readNote.body, { mode: deliveryMode, area: deliveryArea, fee: deliverySum });
  const itemsSum = readNote.itemsTotal;
  const billTotal = itemsSum + deliverySum;
  const hasPricedItem = readNote.items.length > 0;
  const nameFound = !nameTouched && Boolean(readNote.customerName);
  const phoneFound = !phoneTouched && Boolean(readNote.customerPhone);
  const deliveryFound = !deliveryTouched && readNote.deliveryMode !== null;

  useEffect(() => { if (!nameTouched) setCustomerName(readNote.customerName); }, [nameTouched, readNote.customerName]);
  useEffect(() => { if (!phoneTouched) setCustomerPhone(readNote.customerPhone); }, [phoneTouched, readNote.customerPhone]);
  useEffect(() => {
    if (deliveryTouched) return;
    setDeliveryMode(readNote.deliveryMode ?? 'delivery');
    setDeliveryArea(readNote.deliveryArea);
    setDeliveryFee(readNote.deliveryFee > 0 ? String(readNote.deliveryFee) : '');
  }, [deliveryTouched, readNote.deliveryMode, readNote.deliveryArea, readNote.deliveryFee]);

  // The total follows the bill until staff type their own figure.
  useEffect(() => {
    if (!amountEdited) setAmount(billTotal > 0 ? String(billTotal) : '');
  }, [amountEdited, billTotal]);

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId) ?? null;
  const parsedAmount = parseFloat(amount.replace(/,/g, '')) || 0;
  const isFormValid = parsedAmount > 0 && !!selectedAccount;
  const adjustment = amountEdited ? parsedAmount - billTotal : 0;

  // Same wording staff have always sent; the preview below renders this exact text.
  const buildPaymentMessage = (link: string) => [
    'Kindly make payment using the below information.',
    '',
    'Bill',
    billNote || 'No bill details provided.',
    '',
    `Amount: ${formatMoney(parsedAmount)}`,
    '',
    'Bank Transfer Link',
    link,
    '',
    'Your payment link expires in 24 hours.',
  ].join('\n');

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/payments' as never);
  };

  const billCustomerDetails = (): Pick<SocialCheckoutDraft, 'customerEmail' | 'deliveryAddress' | 'deliveryState' | 'deliveryPostcode'> => {
    const picked = pickedCustomer && pickedCustomer.fullName.trim() === customerName.trim() ? pickedCustomer : null;
    if (!picked) return {};
    const sendAddress = deliveryMode === 'delivery' && !areaTyped;
    return {
      customerEmail: picked.email?.trim() || undefined,
      deliveryAddress: sendAddress ? picked.defaultAddress?.trim() || undefined : undefined,
      deliveryState: sendAddress ? picked.defaultState?.trim() || undefined : undefined,
      deliveryPostcode: sendAddress ? picked.defaultPostcode?.trim() || undefined : undefined,
    };
  };

  const resetForm = () => {
    setCreated(null);
    setBillText('');
    setDeliveryMode('delivery');
    setDeliveryArea('');
    setAreaTyped(false);
    setPickedCustomer(null);
    setDeliveryFee('');
    setDeliveryTouched(false);
    setNameTouched(false);
    setPhoneTouched(false);
    setShowCustomerFields(false);
    setAmount('');
    setAmountEdited(false);
    setCustomerName('');
    setCustomerPhone('');
    setLinkCopied(false);
    setMessageCopied(false);
  };

  const handleCreate = async () => {
    if (!isFormValid || !businessId || !selectedAccount || isCreating) return;
    setIsCreating(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    try {
      const code = await generateCheckoutCode();
      const now = Date.now();
      const expiresAtMs = now + SOCIAL_CHECKOUT_EXPIRY_MS;

      const draft: SocialCheckoutDraft = {
        id: code,
        businessId,
        status: 'awaiting_payment',
        billNote,
        amount: parsedAmount,
        bankAccount: bankAccountSnapshot(selectedAccount),
        createdBy: currentUser?.name ?? 'Staff',
        createdByUserId: currentUser?.id ?? '',
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(expiresAtMs).toISOString(),
        updatedAt: new Date(now).toISOString(),
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        // A saved customer brings their email and address, so on the pay page they just check them (with Edit
        // there for a different address) instead of typing everything again.
        ...billCustomerDetails(),
      };

      await supabaseData.upsertCollection('social_checkouts', businessId, [draft]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['social-checkouts', businessId] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-social-checkouts', businessId] }),
      ]);

      const url =
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? buildSocialCheckoutUrl({ origin: getPaymentLinkOrigin(), businessName, businessSlug, code })
          : buildSocialCheckoutUrl({ origin: '', businessName, businessSlug, code });

      setCreated({ code, url, expiresAtMs });
    } catch {
      Alert.alert('Could not create link', 'Please check your connection and try again.');
    } finally {
      setIsCreating(false);
    }
  };

  const flash = (set: (value: boolean) => void) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    set(true);
    setTimeout(() => set(false), 1800);
  };

  const handleCopyLink = async () => {
    if (!created) return;
    await Clipboard.setStringAsync(created.url);
    flash(setLinkCopied);
  };

  const handleCopyMessage = async () => {
    if (!created) return;
    await Clipboard.setStringAsync(buildPaymentMessage(created.url));
    flash(setMessageCopied);
  };

  const handleShareWhatsApp = async () => {
    if (!created) return;
    const text = encodeURIComponent(buildPaymentMessage(created.url));
    // Nigerian numbers typed as 080… become 23480… for wa.me.
    const digits = customerPhone.replace(/\D/g, '');
    const phone = digits.startsWith('0') ? `234${digits.slice(1)}` : digits;
    const url = `https://wa.me/${phone.length >= 10 ? phone : ''}?text=${text}`;
    try {
      if (Platform.OS === 'web') {
        window.open(url, '_blank', 'noopener');
        return;
      }
      if (await Linking.canOpenURL(url)) await Linking.openURL(url);
      else await Share.share({ message: buildPaymentMessage(created.url) });
    } catch {
      // share sheet dismissed — nothing to do
    }
  };

  const fieldStyle = (key: string, extra?: object) => [
    {
      minHeight: 46,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: focusedField === key ? FYLL_LIME : palette.border,
      backgroundColor: palette.inputBg,
      color: palette.text,
      fontSize: isDesktop ? 14.5 : 15,
    },
    extra,
    noWebOutline,
  ];
  const ghostButton = (state: PressableStateCallbackType, height = 44) => ({
    height,
    paddingHorizontal: 18,
    borderRadius: 999,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 7,
    borderWidth: 1,
    borderColor: isHovered(state) ? (palette.isDark ? 'rgba(255,255,255,0.3)' : '#BDBDBD') : palette.outline,
    backgroundColor: state.pressed ? palette.softFill : 'transparent',
  });
  const limeButton = (state: PressableStateCallbackType, enabled: boolean, height: number) => ({
    height,
    paddingHorizontal: 22,
    borderRadius: 999,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 7,
    backgroundColor: enabled ? (isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME) : palette.softFill,
    opacity: state.pressed && enabled ? 0.85 : 1,
  });


  const sectionTitle = (text: string, right?: React.ReactNode) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 22 }}>
      <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' }}>{text}</Text>
      {right}
    </View>
  );
  const moneyField = (key: string, value: string, onChange: (text: string) => void, label: string, width: number) => (
    <View style={{ width, flexDirection: 'row', alignItems: 'center', gap: 4, height: 46, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: focusedField === key ? FYLL_LIME : palette.border, backgroundColor: palette.inputBg }}>
      <Text style={{ color: palette.faint, fontSize: 15 }}>{currencySymbol}</Text>
      <TextInput
        accessibilityLabel={label}
        value={focusedField === key ? value : readMoney(value) > 0 ? formatPlain(readMoney(value)) : ''}
        onChangeText={(text) => onChange(text.replace(/[^\d.]/g, ''))}
        onFocus={() => setFocusedField(key)}
        onBlur={() => setFocusedField(null)}
        placeholder="0"
        placeholderTextColor={palette.faint}
        keyboardType="decimal-pad"
        style={[{ flex: 1, minWidth: 0, height: '100%', color: palette.text, fontSize: 15, textAlign: 'right', fontVariant: ['tabular-nums'] }, noWebOutline]}
        selectionColor={palette.text}
      />
    </View>
  );
  const foundTag = (show: boolean) => (show ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Sparkles size={12} color={palette.limeOnSurface} strokeWidth={2.2} />
      <Text style={{ color: palette.limeOnSurface, fontSize: 12, fontWeight: '600' }}>Found in the bill</Text>
    </View>
  ) : null);

  const noteSection = (
    <View style={[{ gap: 10 }, isDesktop ? { flex: 1 } : null]}>
      {sectionTitle('The bill')}
      <TextInput
        accessibilityLabel="The bill"
        autoFocus={isDesktop}
        placeholder={'Type or paste the bill, the way you send it in the chat.\n\nTola Ade 0803 123 4567\n2x Gold hoop earrings 8,500\nSilver chain 6,000\nDelivery Lekki 5,000'}
        placeholderTextColor={palette.faint}
        value={billText}
        onChangeText={setBillText}
        onFocus={() => setFocusedField('bill')}
        onBlur={() => setFocusedField(null)}
        multiline
        textAlignVertical="top"
        style={[{ minHeight: isDesktop ? 180 : 200, flex: isDesktop ? 1 : undefined, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: focusedField === 'bill' ? FYLL_LIME : palette.border, backgroundColor: palette.isDark ? '#1B1B1B' : '#FFFDF6', color: palette.text, fontSize: 15, lineHeight: 24 }, noWebOutline]}
        selectionColor={palette.text}
      />
      <Text style={{ color: palette.faint, fontSize: 12.5, lineHeight: 18 }}>Put a price at the end of each line. Fyll finds the name, number and delivery, and adds it up.</Text>
    </View>
  );

  const customerSummary = [customerName.trim(), customerPhone.trim()].filter(Boolean).join(' · ');
  const digitsOnly = (value: string) => value.replace(/\D/g, '').replace(/^234/, '0');
  const customerMatches = (() => {
    if (!customerPickerFor) return [] as Customer[];
    const named = customers.filter((c) => c.fullName?.trim());
    const query = customerPickerFor === 'name' ? customerName.trim().toLowerCase() : digitsOnly(customerPhone);
    const list = !query ? named : named.filter((c) => (
      customerPickerFor === 'name'
        ? c.fullName.toLowerCase().includes(query)
        : digitsOnly(c.phone ?? '').includes(query)
    ));
    // Already picked: nothing left to suggest.
    if (list.length === 1 && list[0].fullName.trim() === customerName.trim() && digitsOnly(list[0].phone ?? '') === digitsOnly(customerPhone)) return [];
    return list.slice(0, 5);
  })();
  const pickCustomer = (customer: Customer) => {
    Haptics.selectionAsync();
    setNameTouched(true);
    setCustomerName(customer.fullName.trim());
    if (customer.phone?.trim()) { setPhoneTouched(true); setCustomerPhone(customer.phone.trim()); }
    // Their saved address goes into Delivery, unless the seller typed an area or chose pick up.
    const address = customer.defaultAddress?.trim() ?? '';
    const state = customer.defaultState?.trim() ?? '';
    const where = address && state && !address.toLowerCase().includes(state.toLowerCase()) ? `${address}, ${state}` : address || state;
    if (where && !areaTyped && deliveryMode === 'delivery') {
      setDeliveryTouched(true); // stop the bill reader from replacing it
      setDeliveryArea(where);
    }
    setPickedCustomer(customer);
    setCustomerPickerFor(null);
  };
  // Blur fires before the tap on a suggestion lands (web), so close the list a moment later.
  // Only closes the list it was opened for, so moving from name to number keeps it open.
  const closePickerSoon = (field: 'name' | 'phone') => { setTimeout(() => setCustomerPickerFor((open) => (open === field ? null : open)), 180); };
  const customerSuggestions = customerMatches.length > 0 ? (
    <View accessibilityRole="menu" style={{ borderRadius: 14, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
      <Text style={{ color: palette.faint, fontSize: 11.5, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 }}>Your customers</Text>
      {customerMatches.map((customer, index) => (
        <Pressable
          key={customer.id}
          accessibilityRole="menuitem"
          accessibilityLabel={`Use ${customer.fullName}`}
          onPress={() => pickCustomer(customer)}
          style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: palette.border, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
        >
          <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill }}>
            <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>{customer.fullName.trim().charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text style={{ color: palette.text, fontSize: 14.5, fontWeight: '600' }} numberOfLines={1}>{customer.fullName.trim()}</Text>
            {customer.phone?.trim() || customer.defaultAddress?.trim() ? (
              <Text style={{ color: palette.muted, fontSize: 12.5 }} numberOfLines={1}>{[customer.phone?.trim(), customer.defaultAddress?.trim()].filter(Boolean).join(' · ')}</Text>
            ) : null}
          </View>
        </Pressable>
      ))}
    </View>
  ) : null;
  const customerSection = !showCustomerFields ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={customerSummary ? `Customer, ${customerSummary}. Change` : 'Add the customer'}
      onPress={() => setShowCustomerFields(true)}
      style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: palette.border, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : palette.inputBg })}
    >
      <User size={17} color={palette.muted} strokeWidth={2} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: customerSummary ? palette.text : palette.muted, fontSize: 14.5, fontWeight: customerSummary ? '600' : '400' }} numberOfLines={1}>{customerSummary || 'Add name and number'}</Text>
        {nameFound || phoneFound ? foundTag(true) : !customerSummary ? <Text style={{ color: palette.faint, fontSize: 12 }}>Optional, or Fyll finds it in the bill</Text> : null}
      </View>
      <Text style={{ color: palette.limeOnSurface, fontSize: 13.5, ...buttonLabelStyle }}>{customerSummary ? 'Change' : 'Add'}</Text>
    </Pressable>
  ) : (
    <View style={{ gap: 10 }}>
      {sectionTitle('Customer', <Pressable accessibilityRole="button" onPress={() => setShowCustomerFields(false)} hitSlop={8}><Text style={{ color: palette.limeOnSurface, fontSize: 13.5, ...buttonLabelStyle }}>Done</Text></Pressable>)}
      <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: 8 }}>
        <TextInput accessibilityLabel="Customer name" placeholder="Name" placeholderTextColor={palette.faint} value={customerName} onChangeText={(text) => { setNameTouched(true); setCustomerName(text); setCustomerPickerFor('name'); }} onFocus={() => { setFocusedField('name'); setCustomerPickerFor('name'); }} onBlur={() => { setFocusedField(null); closePickerSoon('name'); }} style={fieldStyle('name', { flex: isDesktop ? 1 : undefined })} selectionColor={palette.text} />
        <TextInput accessibilityLabel="Customer WhatsApp number" placeholder="WhatsApp number" placeholderTextColor={palette.faint} value={customerPhone} onChangeText={(text) => { setPhoneTouched(true); setCustomerPhone(text); setCustomerPickerFor('phone'); }} onFocus={() => { setFocusedField('phone'); setCustomerPickerFor('phone'); }} onBlur={() => { setFocusedField(null); closePickerSoon('phone'); }} keyboardType="phone-pad" style={fieldStyle('phone', { flex: isDesktop ? 1 : undefined })} selectionColor={palette.text} />
      </View>
      {customerSuggestions}
    </View>
  );

  const deliverySection = (
    <View style={{ gap: 10 }}>
      {sectionTitle('Delivery', foundTag(deliveryFound))}
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 6, padding: 4, borderRadius: 999, backgroundColor: palette.segmentBg }}>
        {([['delivery', 'Deliver to them'], ['pickup', 'They pick it up']] as const).map(([mode, text]) => {
          const active = deliveryMode === mode;
          return (
            <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ selected: active }} onPress={() => { Haptics.selectionAsync(); setDeliveryTouched(true); setDeliveryMode(mode); }} style={{ flex: 1, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? FYLL_LIME : 'transparent' }}>
              <Text style={{ color: active ? FYLL_LIME_INK : palette.muted, fontSize: 14, fontWeight: '600' }}>{text}</Text>
            </Pressable>
          );
        })}
      </View>
      {deliveryMode === 'delivery' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput accessibilityLabel="Delivery area" placeholder="Area, like Lekki Phase 1" placeholderTextColor={palette.faint} value={deliveryArea} onChangeText={(text) => { setDeliveryTouched(true); setAreaTyped(true); setDeliveryArea(text); }} onFocus={() => setFocusedField('area')} onBlur={() => setFocusedField(null)} style={fieldStyle('area', { flex: 1, minWidth: 0 })} selectionColor={palette.text} />
          {moneyField('delivery-fee', deliveryFee, (text) => { setDeliveryTouched(true); setDeliveryFee(text); }, 'Delivery fee', isDesktop ? 150 : 130)}
        </View>
      ) : (
        <Text style={{ color: palette.faint, fontSize: 12.5 }}>No delivery fee. The bill says Pickup.</Text>
      )}
    </View>
  );

  const totalRow = (label: string, value: number, strong = false) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
      <Text style={{ color: strong ? palette.text : palette.muted, fontSize: strong ? 15 : 14, fontWeight: strong ? '600' : '400' }}>{label}</Text>
      <Text style={{ color: strong ? palette.text : palette.textSoft, fontSize: strong ? 15 : 14, fontWeight: strong ? '600' : '400', fontVariant: ['tabular-nums'] }}>{value < 0 ? `-${formatMoney(-value)}` : formatMoney(value)}</Text>
    </View>
  );
  const totalsSection = (
    <View style={{ gap: 10, padding: 16, borderRadius: 14, backgroundColor: palette.isDark ? '#1B1B1B' : '#FAFAF8', borderWidth: 1, borderColor: palette.hairline }}>
      {readNote.items.map((line, index) => (
        <View key={`${line.name}-${index}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ flex: 1, color: palette.textSoft, fontSize: 14 }} numberOfLines={1}>{line.qty ? <Text style={{ color: palette.faint }}>{line.qty}× </Text> : null}{line.name}</Text>
          <Text style={{ color: palette.textSoft, fontSize: 14, fontVariant: ['tabular-nums'] }}>{formatMoney(line.amount)}</Text>
        </View>
      ))}
      {readNote.items.length === 0 ? <Text style={{ color: palette.faint, fontSize: 13.5 }}>Items with a price show here.</Text> : null}
      {deliveryMode === 'delivery' ? totalRow('Delivery', deliverySum) : null}
      {amountEdited && Math.abs(adjustment) >= 0.01 ? totalRow(adjustment < 0 ? 'Discount' : 'Extra', adjustment) : null}
      <View style={{ height: 1, backgroundColor: palette.hairline }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Total</Text>
          {amountEdited ? (
            <Pressable onPress={() => setAmountEdited(false)} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
              <Text style={{ color: palette.limeOnSurface, fontSize: 12.5, ...buttonLabelStyle }}>Use {formatMoney(billTotal)}</Text>
            </Pressable>
          ) : (
            <Text style={{ color: palette.faint, fontSize: 12.5 }}>{hasPricedItem ? 'Added up for you. Tap it to give a discount.' : 'Type the total if the bill has no prices.'}</Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 46, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: focusedField === 'amount' ? FYLL_LIME : palette.outline, backgroundColor: palette.page }}>
          <Text style={{ color: palette.faint, fontSize: 15 }}>{currencySymbol}</Text>
          <TextInput
            accessibilityLabel="Total amount"
            value={focusedField === 'amount' ? amount : parsedAmount > 0 ? formatPlain(parsedAmount) : ''}
            onChangeText={(text) => {
              setAmountEdited(true);
              setAmount(text.replace(/[^\d.]/g, ''));
            }}
            onFocus={() => setFocusedField('amount')}
            onBlur={() => setFocusedField(null)}
            placeholder="0"
            placeholderTextColor={palette.faint}
            keyboardType="decimal-pad"
            style={[{ minWidth: 70, maxWidth: 150, color: palette.text, fontSize: isDesktop ? 20 : 19, fontWeight: '600', textAlign: 'right', fontVariant: ['tabular-nums'] }, noWebOutline]}
            selectionColor={palette.text}
          />
        </View>
      </View>
    </View>
  );

  const accountSection = (
    <View style={{ gap: 8 }}>
      {accounts.length === 0 ? (
        <Pressable
          onPress={() => router.push('/payment-accounts' as never)}
          style={(state) => ({ padding: 14, borderRadius: 12, borderWidth: 1, borderColor: palette.warnBorder, backgroundColor: isHovered(state) ? palette.warnBg : 'transparent' })}
        >
          <Text style={{ color: palette.warn, fontSize: 14, ...buttonLabelStyle }}>No bank accounts yet — add one</Text>
        </Pressable>
      ) : (
        <>
          {selectedAccount ? (
            // The same card the customer sees on Fyll Pay: Fyll Field behind dark glass, the account number large.
            <View style={{ borderRadius: 22, overflow: 'hidden' }}>
            <ImageBackground source={FYLL_FIELD} resizeMode="cover" style={{ borderRadius: 22, overflow: 'hidden' }} imageStyle={{ borderRadius: 22 }}>
              <View style={[{ backgroundColor: 'rgba(34,36,26,0.62)', padding: 16, gap: 12, borderRadius: 22, overflow: 'hidden' }, Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px)' } as object) : null]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 13 }}>Customer pays into</Text>
                  {accounts.length > 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Choose which of your ${accounts.length} bank accounts the customer pays into`}
                      onPress={() => setShowAccountPicker((value) => !value)}
                      style={(state) => ({ height: 34, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: isHovered(state) || state.pressed ? FYLL_LIME : '#FFFFFF' })}
                    >
                      <Text style={{ color: '#141414', fontSize: 13, ...buttonLabelStyle }}>{showAccountPicker ? 'Done' : `Choose account · ${accounts.length}`}</Text>
                      {showAccountPicker ? <ChevronUp size={14} color="#141414" strokeWidth={2.4} /> : <ChevronDown size={14} color="#141414" strokeWidth={2.4} />}
                    </Pressable>
                  ) : null}
                </View>
                <View style={{ borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.06)' }}>
                  <View style={{ paddingHorizontal: 16, paddingVertical: isDesktop ? 12 : 14, gap: 2 }}>
                    <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 12 }}>Account number</Text>
                    <Text selectable style={{ color: '#FFFFFF', fontSize: 24, letterSpacing: 1, fontFamily: 'PublicSans_700Bold', fontVariant: ['tabular-nums'] }}>{selectedAccount.accountNumber}</Text>
                  </View>
                  {[{ label: 'Bank', value: selectedAccount.bankName }, { label: 'Account name', value: selectedAccount.accountName }].filter((row) => row.value).map((row) => (
                    <View key={row.label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingVertical: isDesktop ? 10 : 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)' }}>
                      <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 14 }}>{row.label}</Text>
                      <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '500', flexShrink: 1, textAlign: 'right' }}>{row.value}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </ImageBackground>
            </View>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => setShowAccountPicker(true)} style={(state) => ({ padding: 14, borderRadius: 14, borderWidth: 1, borderColor: palette.border, backgroundColor: isHovered(state) ? palette.cardHover : palette.inputBg })}>
              <Text style={{ color: palette.text, fontSize: 14.5, ...buttonLabelStyle }}>Choose an account</Text>
            </Pressable>
          )}
          {showAccountPicker ? (
            <View style={{ borderRadius: 12, borderWidth: 1, borderColor: palette.border, overflow: 'hidden' }}>
              {accounts.map((account, index) => {
                const isSelected = account.id === selectedAccountId;
                return (
                  <Pressable
                    key={account.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSelectedAccountId(account.id);
                      setShowAccountPicker(false);
                    }}
                    style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ color: palette.text, fontSize: 14, fontWeight: isSelected ? '600' : '500' }} numberOfLines={1}>{account.bankName} · {account.accountNumber}</Text>
                      <Text style={{ color: palette.faint, fontSize: 12.5, marginTop: 1 }} numberOfLines={1}>{account.accountName}{account.isDefault ? ' · Default' : ''}</Text>
                    </View>
                    {isSelected ? <Check size={16} color={palette.text} strokeWidth={2.6} /> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </>
      )}
    </View>
  );

  const createButton = (height: number) => (
    <Pressable
      accessibilityRole="button"
      onPress={handleCreate}
      disabled={!isFormValid || isCreating}
      style={(state) => limeButton(state, isFormValid, height)}
    >
      {isCreating ? (
        <ActivityIndicator color={FYLL_LIME_INK} size="small" />
      ) : (
        <Text style={{ color: isFormValid ? FYLL_LIME_INK : palette.faint, fontSize: isDesktop ? 15 : 16, ...buttonLabelStyle }}>
          {parsedAmount > 0 ? `Create bill · ${formatCurrency(parsedAmount)}` : 'Create bill'}
        </Text>
      )}
    </Pressable>
  );

  const expiryNote = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      <Clock size={15} color={palette.faint} strokeWidth={2} />
      <Text style={{ color: palette.faint, fontSize: 12.5 }}>Link expires 24 hours after you create it</Text>
    </View>
  );

  // Computers: two columns so the whole bill fits without scrolling. The bill and where the money goes on
  // the left; who it is for, delivery and the total on the right.
  const formBody = isDesktop ? (
    <View style={{ flex: 1, flexDirection: 'row', minHeight: 0 }}>
      <ScrollView style={{ flex: 1.1 }} contentContainerStyle={{ flexGrow: 1, paddingVertical: 20, paddingLeft: 26, paddingRight: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
        {noteSection}
        {accountSection}
      </ScrollView>
      <ScrollView style={{ flex: 1, borderLeftWidth: 1, borderLeftColor: palette.hairline }} contentContainerStyle={{ paddingVertical: 20, paddingLeft: 20, paddingRight: 26, gap: 18 }} keyboardShouldPersistTaps="handled">
        {customerSection}
        {deliverySection}
        {totalsSection}
      </ScrollView>
    </View>
  ) : (
    // Phones: one scrolling page with the button at the end, so the keyboard
    // never covers the fields or the Create button.
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 18, paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 16) + 24, gap: 20 }} keyboardShouldPersistTaps="handled">
      {noteSection}
      {customerSection}
      {deliverySection}
      {totalsSection}
      {accountSection}
      <View style={{ gap: 10, paddingTop: 4 }}>
        {createButton(58)}
        <Text style={{ color: palette.faint, fontSize: 12.5, textAlign: 'center' }}>Link expires 24 hours after you create it</Text>
      </View>
    </ScrollView>
  );

  const formFooter = isDesktop ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16, paddingLeft: 28, paddingRight: 20, borderTopWidth: 1, borderTopColor: palette.hairline }}>
      <View style={{ flex: 1 }}>{expiryNote}</View>
      <Pressable onPress={close} style={(state) => ghostButton(state)}>
        <Text style={{ color: palette.text, fontSize: 15, ...buttonLabelStyle }}>Cancel</Text>
      </Pressable>
      {createButton(52)}
    </View>
  ) : (
    <View style={{ paddingTop: 12, paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 14) + 10, borderTopWidth: 1, borderTopColor: palette.hairline, gap: 10 }}>
      {createButton(58)}
      <Text style={{ color: palette.faint, fontSize: 12.5, textAlign: 'center' }}>Link expires 24 hours after you create it</Text>
    </View>
  );

  const successBody = created ? (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 24, paddingHorizontal: isDesktop ? 20 : 32, paddingBottom: isDesktop ? 24 : Math.max(insets.bottom, 14) + 20 }}>
      <View style={{ width: '100%', maxWidth: isDesktop ? 460 : 400, alignItems: 'center', gap: 20 }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: palette.tones.verified.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={26} color={palette.tones.verified.ink} strokeWidth={2.6} />
        </View>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <MoneyText style={{ color: palette.text, fontSize: 34, letterSpacing: -0.6 }}>{formatCurrency(parsedAmount)}</MoneyText>
          <Text style={{ color: palette.faint, fontSize: 13.5, textAlign: 'center' }}>
            {[customerName.trim() || null, selectedAccount?.bankName ?? null, `expires ${formatExpiry(created.expiresAtMs)}`].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingRight: 6, paddingLeft: 16, borderRadius: 14, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.inputBg }}>
          <Text style={{ flex: 1, color: palette.text, fontSize: 15 }} numberOfLines={1} selectable>{created.url.replace(/^https?:\/\//, '')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Copy link"
            onPress={handleCopyLink}
            style={(state) => ({ height: 36, paddingHorizontal: 12, borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: isHovered(state) ? palette.outline : palette.softFill })}
          >
            {linkCopied ? <Check size={14} color={palette.text} strokeWidth={2.6} /> : null}
            <Text style={{ color: palette.text, fontSize: 13, ...buttonLabelStyle }}>{linkCopied ? 'Copied' : 'Copy'}</Text>
          </Pressable>
        </View>
        <View style={{ width: '100%', flexDirection: isDesktop ? 'row' : 'column', gap: 8 }}>
          <Pressable accessibilityRole="button" onPress={handleCopyMessage} style={(state) => ({ ...limeButton(state, true, isDesktop ? 46 : 50), flex: isDesktop ? 1 : undefined })}>
            {messageCopied ? <Check size={16} color={FYLL_LIME_INK} strokeWidth={2.6} /> : null}
            <Text style={{ color: FYLL_LIME_INK, fontSize: 15, ...buttonLabelStyle }}>{messageCopied ? 'Message copied' : 'Copy message'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={handleShareWhatsApp} style={(state) => ({ ...ghostButton(state, 46), flex: isDesktop ? 1 : undefined })}>
            <Text style={{ color: palette.text, fontSize: 14.5, ...buttonLabelStyle }}>Share to WhatsApp</Text>
          </Pressable>
        </View>
        <View style={{ width: '100%', flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace(`/social-checkout/${created.code}` as never)}
            style={(state) => ({ flex: isDesktop ? undefined : 1, height: 44, paddingHorizontal: 16, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1.5, borderColor: FYLL_LIME, backgroundColor: state.pressed || isHovered(state) ? 'rgba(213,224,87,0.14)' : 'transparent' })}
          >
            <ArrowUpRight size={15} color={palette.isDark ? FYLL_LIME : palette.limeOnSurface} strokeWidth={2.2} />
            <Text style={{ color: palette.isDark ? FYLL_LIME : palette.limeOnSurface, fontSize: 13.5, ...buttonLabelStyle }}>View payment</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={resetForm}
            style={(state) => ({ flex: isDesktop ? undefined : 1, height: 44, paddingHorizontal: 16, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1.5, borderColor: FYLL_LIME, backgroundColor: state.pressed || isHovered(state) ? 'rgba(213,224,87,0.14)' : 'transparent' })}
          >
            <Plus size={15} color={palette.isDark ? FYLL_LIME : palette.limeOnSurface} strokeWidth={2.2} />
            <Text style={{ color: palette.isDark ? FYLL_LIME : palette.limeOnSurface, fontSize: 13.5, ...buttonLabelStyle }}>Create another</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  ) : null;

  const title = created ? 'Link ready' : 'New bill';
  const subtitle = created
    ? isDesktop ? 'Send it in the same DM. It shows up in Payments as unpaid until they pay.' : 'Send it in the same DM'
    : isDesktop ? 'Add what they are buying. Fyll adds it up and makes the payment link.' : 'Fyll adds it up and makes the link';

  return (
    <View style={{ flex: 1 }}>
      <Pressable accessibilityLabel="Close" onPress={close} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.62)' }} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
        style={{ flex: 1, justifyContent: isDesktop ? 'center' : 'flex-start', alignItems: 'center', padding: isDesktop ? 24 : 0 }}
      >
        <View
          accessibilityRole="none"
          style={[
            {
              width: isDesktop ? 980 : '100%',
              maxWidth: '100%',
              height: isDesktop ? Math.min(700, windowHeight - 48) : '100%',
              flexShrink: 1,
              paddingTop: isDesktop ? 0 : insets.top,
              backgroundColor: palette.isDark ? '#161616' : '#FFFFFF',
              borderRadius: isDesktop ? 24 : 0,
              borderWidth: isDesktop ? 1 : 0,
              borderColor: palette.isDark ? 'rgba(255,255,255,0.08)' : '#E8E8E8',
              overflow: 'hidden',
            },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: isDesktop ? 20 : 12, paddingBottom: isDesktop ? 18 : 14, paddingLeft: isDesktop ? 28 : 20, paddingRight: isDesktop ? 20 : 14, borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: palette.text, fontSize: isDesktop ? 18 : 17, fontWeight: '600' }}>{title}</Text>
              <Text style={{ color: palette.faint, fontSize: isDesktop ? 13 : 12.5 }}>{subtitle}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={close}
              style={(state) => ({ width: isDesktop ? 40 : 36, height: isDesktop ? 40 : 36, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) ? palette.outline : palette.softFill })}
            >
              <X size={isDesktop ? 18 : 16} color={palette.text} strokeWidth={2.3} />
            </Pressable>
          </View>
          {created ? successBody : (
            <>
              {formBody}
              {isDesktop ? formFooter : null}
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
