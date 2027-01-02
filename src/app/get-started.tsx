import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Check, ChevronLeft, CreditCard, LayoutGrid, Package, Store, type LucideIcon } from 'lucide-react-native';
import { planForGoals, toggleGoal, type StartGoal } from '@/lib/start-goals';
import useAuthStore from '@/lib/state/auth-store';
import { formatCurrency, SOCIAL_CHECKOUT_EXPIRY_MS, type BankAccount, type SocialCheckoutDraft } from '@/lib/state/fyll-store';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';
import { saveAppMode } from '@/lib/app-mode';
import { mergeBusinessData } from '@/lib/business-data';
import { isNigerianMobile, normalizeNigerianPhone } from '@/lib/nigerian-phone';
import { composeBillNote, readBill, readMoney, type DeliveryMode } from '@/lib/bill-draft';
import { bankAccountSnapshot } from '@/lib/bank-account-regions';
import { generateCheckoutCode } from '@/lib/generateCheckoutCode';
import { supabaseData } from '@/lib/supabase/data';
import { supabaseSettings } from '@/lib/supabase/settings';
import { buildSocialCheckoutUrl, getPaymentLinkOrigin } from '@/lib/tracking-url';
import { openWhatsApp } from '@/lib/open-whatsapp';
import { FyllProductLockup } from '@/components/FyllLogo';

// Get started: a free Fyll Lite account and a first bill in about two minutes. Five steps: account, what to start
// with, the business, where customers pay, the first bill. Then the usual Bills page. Everything here can be changed
// later in More. Dark only, like the designs.

const C = {
  ground: '#141414',
  raised: '#1E1E1E',
  ink: '#F4F4EF',
  label: '#D5D6CC',
  muted: '#9D9E94',
  hint: '#8C8D84',
  placeholder: '#6B6C63',
  edge: 'rgba(255,255,255,0.1)',
  edgeSoft: 'rgba(255,255,255,0.07)',
  lime: '#D5E057',
  limeInk: '#1E1E1E',
  limeWash: 'rgba(213,224,87,0.07)',
  error: '#FF7A6B',
};


const STEPS = 5;
type Step = 1 | 2 | 3 | 4 | 5;

// Fyll grows with you: what they tick decides which tools they start with (src/lib/start-goals.ts).
const START_OPTIONS: { key: StartGoal; title: string; sub: string; Icon: LucideIcon }[] = [
  { key: 'pay', title: 'Get paid by customers', sub: 'Make bills and payment links, keep a record of every sale', Icon: CreditCard },
  { key: 'shop', title: 'Sell online', sub: 'A shop link customers can order from', Icon: Store },
  { key: 'stock', title: 'Keep track of my stock', sub: 'Know what you have and what is running low', Icon: Package },
  { key: 'all', title: 'Run everything', sub: 'Orders, delivery, stock, team, money, the full Fyll Ops', Icon: LayoutGrid },
];

const CATEGORIES = ['Skincare', 'Accessories', 'Fashion', 'Food and drink', 'Beauty', 'Something else'];
const CHANNELS = ['Instagram', 'WhatsApp', 'Pop-ups and events', 'A website', 'In a shop'];
const BANKS = ['Kuda Bank', 'Moniepoint', 'GTBank', 'Access Bank', 'OPay', 'Zenith Bank', 'First Bank', 'Other'];

const EXAMPLE_BILL = '2x Face serum 30ml 8,500\n1x Lip balm 3,000';
const readMoneyLabel = (value: number) => value.toLocaleString('en-NG');

function Field({ label, hint, prefix, ...input }: TextInputProps & { label?: string; hint?: string; prefix?: string }) {
  const [focused, setFocused] = useState<boolean>(false);
  return (
    <View style={{ gap: 8 }}>
      {label ? <Text style={{ color: C.label, fontSize: 13, fontWeight: '600' }}>{label}</Text> : null}
      <View style={{ minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: focused ? 'rgba(213,224,87,0.6)' : C.edge, backgroundColor: C.raised, paddingHorizontal: 16, flexDirection: 'row', alignItems: input.multiline ? 'flex-start' : 'center', gap: 10 }}>
        {prefix ? <Text style={{ color: C.hint, fontSize: 16 }}>{prefix}</Text> : null}
        <TextInput
          placeholderTextColor={C.placeholder}
          {...input}
          onFocus={(event) => { setFocused(true); input.onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); input.onBlur?.(event); }}
          style={[
            { flex: 1, minWidth: 0, minHeight: 48, color: C.ink, fontSize: 16, paddingVertical: input.multiline ? 14 : 0, lineHeight: input.multiline ? 24 : undefined, textAlignVertical: input.multiline ? 'top' : 'center' },
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
            input.style,
          ]}
        />
      </View>
      {hint ? <Text style={{ color: C.hint, fontSize: 13, lineHeight: 19 }}>{hint}</Text> : null}
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={(state) => ({ height: 40, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, justifyContent: 'center', borderColor: selected ? C.ink : 'rgba(255,255,255,0.14)', backgroundColor: selected ? C.ink : state.pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}
    >
      <Text style={{ color: selected ? C.ground : C.label, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export default function GetStartedScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const buttonLabel = useBricolageButtonLabel();
  const signup = useAuthStore((s) => s.signup);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const userName = useAuthStore((s) => s.currentUser?.name ?? '');
  const userId = useAuthStore((s) => s.currentUser?.id ?? '');
  const { saveSettings, businessSlug } = useBusinessSettings();

  // Signed in already (a refresh halfway through): carry on from the business step.
  // Step 2 ("What do you want to start with?") is skipped: Get started is the free Fyll Lite sign-up,
  // and the database keeps every new business without an invite on Lite (20261223120000_fyll_lite_lock),
  // so offering the shop, stock or full Fyll Ops there promised things they wouldn't get.
  // Only when that sign-in has a business: someone signed in without one (a console account, say) starts at
  // the account step, and signing up there replaces that sign-in.
  const [step, setStep] = useState<Step>(isAuthenticated && businessId ? 3 : 1);
  const [error, setError] = useState<string>('');

  // 1 · Account
  const [name, setName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  // 2 · Start with
  const [goals, setGoals] = useState<StartGoal[]>(['pay']);
  // 3 · Business
  const [businessName, setBusinessName] = useState<string>('');
  const [category, setCategory] = useState<string>('');
  const [channels, setChannels] = useState<string[]>(['WhatsApp']);
  // 4 · Bank
  const [bank, setBank] = useState<string>('');
  const [otherBank, setOtherBank] = useState<string>('');
  const [accountNumber, setAccountNumber] = useState<string>('');
  const [accountName, setAccountName] = useState<string>('');
  const [savedAccount, setSavedAccount] = useState<BankAccount | null>(null);
  // 5 · First bill
  const [billText, setBillText] = useState<string>(EXAMPLE_BILL);
  const [created, setCreated] = useState<{ code: string; url: string; amount: number } | null>(null);
  const [linkCopied, setLinkCopied] = useState<boolean>(false);

  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('delivery');
  const [deliveryArea, setDeliveryArea] = useState<string>('');
  const [deliveryFee, setDeliveryFee] = useState<string>('');
  const [deliveryTouched, setDeliveryTouched] = useState<boolean>(false);

  // Delivery has its own fields (as on New bill); a delivery line typed in the note fills them in.
  const bill = useMemo(() => readBill(billText, '₦'), [billText]);
  const noteDelivery = bill.deliveryMode;
  const mode: DeliveryMode = deliveryTouched ? deliveryMode : noteDelivery ?? deliveryMode;
  const area = deliveryArea.trim() || (noteDelivery === 'delivery' ? bill.deliveryArea : '');
  const fee = mode === 'delivery' ? (deliveryFee ? readMoney(deliveryFee) : noteDelivery === 'delivery' ? bill.deliveryFee : 0) : 0;
  const billTotal = bill.itemsTotal + fee;
  const billNote = composeBillNote(bill.body, { mode, area, fee });
  const firstName = name.trim().split(/\s+/)[0] || userName.trim().split(/\s+/)[0] || '';
  const shownBusinessName = businessName.trim() || (firstName ? `${firstName}'s business` : 'your business');
  const bankName = bank === 'Other' ? otherBank.trim() : bank;
  const accountDigits = accountNumber.replace(/\D/g, '');

  const fail = (message: string) => {
    setError(message);
    if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };
  const next = (to: Step) => {
    setError('');
    setStep(to);
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
  };

  const createAccount = useMutation({
    mutationFn: async () => {
      const result = await signup({
        businessName: firstName ? `${firstName}'s business` : 'My business',
        name: name.trim(),
        email: email.trim(),
        password,
      });
      if (!result.success) throw new Error(result.error || 'Could not create your account.');
      const id = useAuthStore.getState().businessId;
      // Free sign-ups start in Fyll Lite; step 2 can change it. The WhatsApp number goes on bills.
      if (id) {
        await saveAppMode(id, 'lite').catch(() => undefined);
        await mergeBusinessData(id, { businessPhone: normalizeNigerianPhone(phone), signupSource: 'get-started' }).catch(() => undefined);
      }
    },
    onSuccess: () => next(3),
    onError: (err) => fail(err instanceof Error ? err.message : 'Could not create your account.'),
  });

  const saveGoal = useMutation({
    mutationFn: async () => {
      if (!businessId) throw new Error('Your account is still loading. Try again in a moment.');
      const plan = planForGoals(goals);
      await saveAppMode(businessId, plan.appMode);
      await mergeBusinessData(businessId, { startGoals: goals, enabledFeatures: plan.enabledFeatures });
    },
    onSuccess: () => next(3),
    onError: (err) => fail(err instanceof Error ? err.message : 'Could not save that.'),
  });

  const saveBusiness = useMutation({
    mutationFn: async () => {
      if (!businessId) throw new Error('Your account is still loading. Try again in a moment.');
      const trimmed = businessName.trim();
      // Start in Fyll Lite (what the skipped "start with" step saved for "Get paid by customers").
      const plan = planForGoals(['pay']);
      await saveAppMode(businessId, plan.appMode);
      await mergeBusinessData(businessId, { startGoals: ['pay'], enabledFeatures: plan.enabledFeatures });
      const result = await saveSettings({ businessName: trimmed, companyName: trimmed, ...(phone ? { businessPhone: normalizeNigerianPhone(phone) } : {}) });
      if (!result.success) throw new Error(result.error || 'Could not save your business.');
      await mergeBusinessData(businessId, { businessCategory: category, salesChannels: channels });
    },
    onSuccess: () => next(4),
    onError: (err) => fail(err instanceof Error ? err.message : 'Could not save your business.'),
  });

  const saveBank = useMutation({
    mutationFn: async () => {
      if (!businessId) throw new Error('Your account is still loading. Try again in a moment.');
      const existing = await supabaseSettings.fetchSettings<BankAccount>('payment_accounts', businessId)
        .then((rows) => rows.map((row) => row.data))
        .catch(() => [] as BankAccount[]);
      const account: BankAccount = {
        id: `bank-${Date.now()}`,
        countryCode: 'NG',
        currency: 'NGN',
        bankName,
        accountName: accountName.trim(),
        accountNumber: accountDigits,
        isDefault: true,
      };
      const rest = existing.filter((entry) => entry.accountNumber !== accountDigits).map((entry) => ({ ...entry, isDefault: false }));
      await supabaseSettings.upsertSettings('payment_accounts', businessId, [account, ...rest], userName || name.trim() || 'Owner');
      return account;
    },
    onSuccess: (account) => { setSavedAccount(account); next(5); },
    onError: (err) => fail(err instanceof Error ? err.message : 'Could not save the account.'),
  });

  const createBill = useMutation({
    mutationFn: async () => {
      if (!businessId || !savedAccount) throw new Error('Add your bank account first.');
      const code = await generateCheckoutCode();
      const now = Date.now();
      const draft: SocialCheckoutDraft = {
        id: code,
        businessId,
        status: 'awaiting_payment',
        billNote,
        amount: billTotal,
        bankAccount: bankAccountSnapshot(savedAccount),
        createdBy: userName || name.trim() || 'Owner',
        createdByUserId: userId,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + SOCIAL_CHECKOUT_EXPIRY_MS).toISOString(),
        updatedAt: new Date(now).toISOString(),
      };
      await supabaseData.upsertCollection('social_checkouts', businessId, [draft]);
      await queryClient.invalidateQueries({ queryKey: ['social-checkouts', businessId] });
      const url = buildSocialCheckoutUrl({ origin: getPaymentLinkOrigin(), businessName: shownBusinessName, businessSlug, code });
      return { code, url, amount: billTotal };
    },
    onSuccess: (result) => { setCreated(result); setError(''); },
    onError: (err) => fail(err instanceof Error ? err.message : 'Could not create the bill.'),
  });

  const finish = () => router.replace('/(tabs)' as never);
  const billMessage = (link: string) => `Hi, here's your bill from ${shownBusinessName}: ${formatCurrency(billTotal)}. Pay and send your receipt here: ${link}`;

  // What each step needs before Continue works.
  const ready: Record<Step, boolean> = {
    1: name.trim().length > 1 && email.includes('@') && password.length >= 6 && isNigerianMobile(phone),
    2: true,
    3: businessName.trim().length > 1,
    4: Boolean(bankName) && accountDigits.length === 10 && accountName.trim().length > 2,
    5: bill.items.length > 0 && billTotal > 0,
  };
  const busy = createAccount.isPending || saveGoal.isPending || saveBusiness.isPending || saveBank.isPending || createBill.isPending;

  const onContinue = () => {
    if (!ready[step] || busy) {
      if (step === 1 && !isNigerianMobile(phone) && phone) fail('Check your WhatsApp number: 11 digits, like 0803 555 0142.');
      return;
    }
    setError('');
    if (step === 1) createAccount.mutate();
    else if (step === 2) saveGoal.mutate();
    else if (step === 3) saveBusiness.mutate();
    else if (step === 4) saveBank.mutate();
    else if (!created) createBill.mutate();
  };

  const primaryLabel = step === 1
    ? 'Create my account'
    : step === 5
      ? (billTotal > 0 ? `Create bill · ${formatCurrency(billTotal)}` : 'Create bill')
      : 'Continue';

  const heading = (title: string, sub: string) => (
    <View style={{ gap: 10 }}>
      <Text style={{ color: C.ink, fontSize: 32, lineHeight: 35, fontWeight: '600', letterSpacing: -1 }}>{title}</Text>
      <Text style={{ color: C.muted, fontSize: 15, lineHeight: 22 }}>{sub}</Text>
    </View>
  );

  const optionCard = (option: (typeof START_OPTIONS)[number]) => {
    const on = goals.includes(option.key);
    return (
      <Pressable
        key={option.key}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        onPress={() => setGoals((current) => toggleGoal(current, option.key))}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, borderWidth: 1.5, borderColor: on ? C.lime : 'rgba(255,255,255,0.08)', backgroundColor: on ? C.limeWash : C.raised }}
      >
        <View style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.lime : 'rgba(255,255,255,0.07)' }}>
          <option.Icon size={21} color={on ? C.limeInk : C.label} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={{ color: C.ink, fontSize: 16, fontWeight: '600' }}>{option.title}</Text>
            {option.key === 'pay' ? (
              <View style={{ height: 22, paddingHorizontal: 9, borderRadius: 999, justifyContent: 'center', backgroundColor: 'rgba(213,224,87,0.16)' }}>
                <Text style={{ color: C.lime, fontSize: 11.5, fontWeight: '600' }}>Easiest start</Text>
              </View>
            ) : null}
          </View>
          <Text style={{ color: C.muted, fontSize: 13.5, lineHeight: 19 }}>{option.sub}</Text>
        </View>
        <View style={{ width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: on ? C.lime : 'rgba(255,255,255,0.25)', backgroundColor: on ? C.lime : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          {on ? <Check size={14} color={C.limeInk} strokeWidth={3} /> : null}
        </View>
      </Pressable>
    );
  };

  const body = (() => {
    if (step === 1) {
      return (
        <>
          {/* fyll | Lite, small, so they know this is the free Fyll Lite account. */}
          <FyllProductLockup label="Lite" dark size={16} />
          {heading('Get paid.\nKeep a record.', 'Make a bill, send it to your customer, and see every sale in one place. Free, and takes about two minutes.')}
          <View style={{ gap: 14 }}>
            <Field label="Your name" value={name} onChangeText={setName} placeholder="Amaka Obi" autoComplete="name" textContentType="name" />
            <Field label="Your WhatsApp number" prefix="+234" value={phone} onChangeText={setPhone} placeholder="803 555 0142" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
            <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" />
            <Field label="Password" value={password} onChangeText={setPassword} placeholder="At least 6 characters" secureTextEntry autoComplete="new-password" textContentType="newPassword" onSubmitEditing={onContinue} />
          </View>
        </>
      );
    }
    if (step === 2) {
      return (
        <>
          {heading('What do you want\nto start with?', 'Tick what you need now. Fyll grows with you: turn on more any time in Settings.')}
          <View style={{ gap: 10 }}>{START_OPTIONS.map(optionCard)}</View>
        </>
      );
    }
    if (step === 3) {
      return (
        <>
          {heading('Tell us about\nyour business', 'So we can set things up the way you sell.')}
          <Field label="Business name" value={businessName} onChangeText={setBusinessName} placeholder="Glow by Amaka" autoCapitalize="words" />
          <View style={{ gap: 10 }}>
            <Text style={{ color: C.label, fontSize: 13, fontWeight: '600' }}>What do you sell?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CATEGORIES.map((entry) => <Chip key={entry} label={entry} selected={category === entry} onPress={() => setCategory(entry)} />)}
            </View>
          </View>
          <View style={{ gap: 10 }}>
            <Text style={{ color: C.label, fontSize: 13, fontWeight: '600' }}>Where do customers find you?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CHANNELS.map((entry) => (
                <Chip key={entry} label={entry} selected={channels.includes(entry)} onPress={() => setChannels((list) => (list.includes(entry) ? list.filter((x) => x !== entry) : [...list, entry]))} />
              ))}
            </View>
            <Text style={{ color: C.hint, fontSize: 13, lineHeight: 19 }}>Pick all that apply. You keep selling there, Fyll works behind it.</Text>
          </View>
        </>
      );
    }
    if (step === 4) {
      return (
        <>
          {heading('Where should\ncustomers pay you?', 'Your bill shows these details, so customers can pay you by transfer.')}
          <View style={{ gap: 10 }}>
            <Text style={{ color: C.label, fontSize: 13, fontWeight: '600' }}>Bank</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {BANKS.map((entry) => <Chip key={entry} label={entry} selected={bank === entry} onPress={() => setBank(entry)} />)}
            </View>
          </View>
          {bank === 'Other' ? <Field label="Bank name" value={otherBank} onChangeText={setOtherBank} placeholder="e.g. Wema Bank" autoCapitalize="words" /> : null}
          <Field
            label="Account number"
            value={accountNumber}
            onChangeText={(value) => setAccountNumber(value.replace(/\D/g, '').slice(0, 10))}
            placeholder="10 digits"
            keyboardType="number-pad"
            maxLength={10}
            style={{ fontSize: 18, letterSpacing: 1, fontWeight: '600' }}
            hint={accountDigits.length > 0 && accountDigits.length < 10 ? `Enter all 10 digits (${accountDigits.length} so far).` : undefined}
          />
          <Field label="Account name" value={accountName} onChangeText={setAccountName} placeholder="As your bank shows it" autoCapitalize="characters" hint="Customers see this name, so they know it's really you." />
        </>
      );
    }
    if (created) {
      return (
        <View style={{ alignItems: 'center', gap: 16, paddingTop: 30 }}>
          <View style={{ width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(185,196,106,0.14)' }}>
            <Check size={28} color="#C9D36E" strokeWidth={2.6} />
          </View>
          <Text style={{ color: C.ink, fontSize: 40, fontWeight: '600', letterSpacing: -1.4 }}>{formatCurrency(created.amount)}</Text>
          <Text style={{ color: C.muted, fontSize: 15 }}>Your first bill is ready to send</Text>
          <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingRight: 6, paddingLeft: 16, borderRadius: 14, backgroundColor: C.raised, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
            <Text style={{ flex: 1, color: C.ink, fontSize: 15 }} numberOfLines={1} selectable>{created.url.replace(/^https?:\/\//, '')}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => { void Clipboard.setStringAsync(created.url); setLinkCopied(true); setTimeout(() => setLinkCopied(false), 1600); }}
              style={{ height: 38, paddingHorizontal: 14, borderRadius: 10, justifyContent: 'center', backgroundColor: linkCopied ? C.lime : 'rgba(255,255,255,0.08)' }}
            >
              <Text style={{ color: linkCopied ? C.limeInk : C.ink, fontSize: 13, fontWeight: '600' }}>{linkCopied ? 'Copied' : 'Copy'}</Text>
            </Pressable>
          </View>
          <Text style={{ color: C.hint, fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 300 }}>Send it to a customer, or open it yourself to see what they see.</Text>
        </View>
      );
    }
    return (
      <>
        {heading('Send your first bill', 'Type what the customer bought, the way you would in a DM. No products to set up.')}
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: C.label, fontSize: 13, fontWeight: '600' }}>What they bought</Text>
            {billText === EXAMPLE_BILL ? (
              <View style={{ height: 22, paddingHorizontal: 9, borderRadius: 999, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.07)' }}>
                <Text style={{ color: '#B9BAB0', fontSize: 11.5, fontWeight: '600' }}>Example, edit it</Text>
              </View>
            ) : null}
          </View>
          <Field value={billText} onChangeText={setBillText} multiline numberOfLines={3} placeholder={'2x Item name 5,000\nAnother item 3,000'} />
          {bill.items.length > 0 ? (
            <View style={{ borderRadius: 14, borderWidth: 1, borderColor: C.edgeSoft, overflow: 'hidden' }}>
              {bill.items.map((item, index) => (
                <View key={`${item.name}-${index}`} style={{ flexDirection: 'row', gap: 10, paddingVertical: 11, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' }}>
                  <Text style={{ minWidth: 24, color: C.hint, fontSize: 14 }}>{item.qty ?? 1}×</Text>
                  <Text style={{ flex: 1, color: C.label, fontSize: 14 }} numberOfLines={2}>{item.name}</Text>
                  <Text style={{ color: C.ink, fontSize: 14, fontWeight: '600' }}>{formatCurrency(item.amount)}</Text>
                </View>
              ))}
              {mode === 'pickup' || fee > 0 ? (
                <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 11, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' }}>
                  <Text style={{ flex: 1, color: C.label, fontSize: 14 }}>{mode === 'pickup' ? 'Pickup' : area ? `Delivery · ${area}` : 'Delivery'}</Text>
                  {fee > 0 ? <Text style={{ color: C.ink, fontSize: 14, fontWeight: '600' }}>{formatCurrency(fee)}</Text> : null}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 14, backgroundColor: '#1B1B1B' }}>
                <Text style={{ color: C.ink, fontSize: 14, fontWeight: '600' }}>Total</Text>
                <Text style={{ color: C.ink, fontSize: 22, fontWeight: '600', letterSpacing: -0.5 }}>{formatCurrency(billTotal)}</Text>
              </View>
            </View>
          ) : (
            <Text style={{ color: C.hint, fontSize: 13, lineHeight: 19 }}>Put a price at the end of each line, like "Lip balm 3,000".</Text>
          )}
        </View>
        <View style={{ gap: 10 }}>
          <Text style={{ color: C.label, fontSize: 13, fontWeight: '600' }}>Delivery</Text>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', padding: 4, borderRadius: 999, backgroundColor: C.raised, borderWidth: 1, borderColor: C.edgeSoft }}>
            {([['delivery', 'Deliver to them'], ['pickup', 'They pick it up']] as const).map(([key, label]) => {
              const on = mode === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => { setDeliveryMode(key); setDeliveryTouched(true); }}
                  style={{ flex: 1, height: 42, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.lime : 'transparent' }}
                >
                  <Text style={{ color: on ? C.limeInk : C.label, fontSize: 14, fontWeight: '600' }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          {mode === 'delivery' ? (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1.4 }}>
                <Field value={deliveryArea} onChangeText={(value) => { setDeliveryArea(value); setDeliveryMode('delivery'); setDeliveryTouched(true); }} placeholder={area || 'Area, e.g. Lekki'} autoCapitalize="words" />
              </View>
              <View style={{ flex: 1 }}>
                <Field prefix="₦" value={deliveryFee} onChangeText={(value) => { setDeliveryFee(value.replace(/[^\d,.]/g, '')); setDeliveryMode('delivery'); setDeliveryTouched(true); }} placeholder={fee > 0 && !deliveryFee ? readMoneyLabel(fee) : 'Fee'} keyboardType="number-pad" />
              </View>
            </View>
          ) : (
            <Text style={{ color: C.hint, fontSize: 13, lineHeight: 19 }}>No delivery fee. The bill says Pickup.</Text>
          )}
        </View>
        {billTotal > 0 ? (
          <View style={{ gap: 6 }}>
            <Text style={{ color: C.hint, fontSize: 13, fontWeight: '600' }}>Customer will see</Text>
            <View style={{ padding: 14, borderRadius: 14, backgroundColor: C.raised }}>
              <Text style={{ color: C.label, fontSize: 13.5, lineHeight: 21 }}>
                Hi, here's your bill from {shownBusinessName}: <Text style={{ color: C.ink, fontWeight: '600' }}>{formatCurrency(billTotal)}</Text>. Pay and send your receipt here: <Text style={{ color: C.lime }}>your payment link</Text>
              </Text>
            </View>
          </View>
        ) : null}
      </>
    );
  })();

  const primaryButton = (label: string, onPress: () => void, enabled: boolean, loading = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !enabled }}
      onPress={onPress}
      style={(state) => ({ height: 54, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.lime, opacity: enabled ? (state.pressed ? 0.85 : 1) : 0.4 })}
    >
      {loading ? <ActivityIndicator color={C.limeInk} /> : <Text style={{ color: C.limeInk, fontSize: 16, ...buttonLabel }}>{label}</Text>}
    </Pressable>
  );
  const ghostButton = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={(state) => ({ height: 50, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', backgroundColor: state.pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}
    >
      <Text style={{ color: C.ink, fontSize: 15, ...buttonLabel }}>{label}</Text>
    </Pressable>
  );

  const footer = step === 5 && created ? (
    <>
      {primaryButton('Send on WhatsApp', () => { void openWhatsApp(undefined, billMessage(created.url)); }, true)}
      {ghostButton('Go to my bills', finish)}
    </>
  ) : (
    <>
      {primaryButton(primaryLabel, onContinue, ready[step] && !busy, busy)}
      {step === 1 ? ghostButton('I already have an account', () => router.replace('/login' as never)) : null}
      {step === 5 ? (
        <Pressable accessibilityRole="button" onPress={finish} style={{ minHeight: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: C.muted, fontSize: 14, fontWeight: '600' }}>Skip for now</Text>
        </Pressable>
      ) : null}
      {step === 1 ? <Text style={{ color: C.hint, fontSize: 12, textAlign: 'center' }}>By continuing you agree to Fyll's terms and privacy notice</Text> : null}
    </>
  );

  // You can't go back to the sign-up step once the account exists.
  const canGoBack = step > 3 && !created;
  // What the progress bar shows: four steps, since step 2 is skipped.
  const shownStep = step === 1 ? 1 : step - 1;
  const shownSteps = STEPS - 1;

  return (
    <View style={{ flex: 1, backgroundColor: C.ground }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={{ flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center' }}>
            <View style={{ paddingTop: 14, paddingHorizontal: 20, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              {canGoBack ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => next((step === 3 ? 1 : step - 1) as Step)} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' }}>
                  <ChevronLeft size={19} color={C.ink} strokeWidth={2.4} />
                </Pressable>
              ) : <View style={{ width: 40 }} />}
              <View accessibilityLabel={`Step ${shownStep} of ${shownSteps}`} style={{ flex: 1, flexDirection: 'row', gap: 5 }}>
                {Array.from({ length: shownSteps }, (_, index) => (
                  <View key={index} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: index < shownStep ? C.lime : 'rgba(255,255,255,0.12)' }} />
                ))}
              </View>
              <Text style={{ width: 40, textAlign: 'right', color: C.hint, fontSize: 12.5 }}>{shownStep}/{shownSteps}</Text>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingTop: 22, paddingHorizontal: 20, paddingBottom: 20, gap: 24 }}>
              {body}
              {error ? <Text style={{ color: C.error, fontSize: 14, lineHeight: 20 }}>{error}</Text> : null}
            </ScrollView>
            <View style={{ paddingTop: 12, paddingHorizontal: 20, paddingBottom: 20, gap: 10 }}>{footer}</View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
