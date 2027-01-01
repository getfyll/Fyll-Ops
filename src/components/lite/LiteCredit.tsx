import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronRight, Plus } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, MoneyText, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useLitePageStyle } from '@/components/lite/LiteRowList';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { buildCreditAccounts, dueLabel, totalOwed, type CreditAccount } from '@/lib/credit';
import { useCreditBillSync, useCreditEntries } from '@/lib/credit-api';
import { usePageHeadingStyle } from '@/lib/page-heading';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

// Fyll Lite's credit book: who owes, how much, and when they said they'd pay. Overdue first, paid-up last.
export function LiteCredit() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const buttonLabel = useBricolageButtonLabel();
  const pageStyle = useLitePageStyle();
  const { isMobile, isDesktop } = useBreakpoint();
  const headingStyle = usePageHeadingStyle(isMobile);
  const { formatMoney } = useBusinessCurrency();
  const credit = useCreditEntries();
  useCreditBillSync(credit.data); // paid statements become payments here
  const accounts = useMemo(() => buildCreditAccounts(credit.data ?? []), [credit.data]);
  const owing = accounts.filter((a) => a.owed > 0);
  const settled = accounts.filter((a) => a.owed <= 0);
  const [showSettled, setShowSettled] = useState<boolean>(false);
  const owed = totalOwed(accounts);
  const overdue = owing.filter((a) => a.standing === 'overdue');
  const newSale = () => router.push('/credit/new' as never);

  const summary = !credit.data ? '…'
    : owing.length === 0 ? 'Nobody owes you right now'
    : `Owed by ${owing.length} ${owing.length === 1 ? 'person' : 'people'}${overdue.length ? ` · ${overdue.length} overdue` : ''}`;

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={credit.isRefetching && !credit.isLoading} onRefresh={() => { void credit.refetch(); }} tintColor={palette.muted} />}
          contentContainerStyle={pageStyle}
        >
          <View style={{ gap: 2 }}>
            <Text accessibilityRole="header" style={{ color: palette.text, ...headingStyle }}>Credit</Text>
            <Text style={{ color: palette.muted, fontSize: 14 }}>People who buy now and pay later</Text>
          </View>

          <View style={{ borderRadius: 26, backgroundColor: palette.isDark ? '#262622' : '#1E1E1E', borderWidth: palette.isDark ? 1 : 0, borderColor: palette.border, padding: isDesktop ? 24 : 20, gap: 16, flexDirection: isDesktop ? 'row' : 'column', alignItems: isDesktop ? 'center' : 'stretch', justifyContent: 'space-between' }}>
            <View style={{ gap: 2, flexShrink: 1 }}>
              <Text style={{ color: '#C9CABF', fontSize: 14 }}>Owed to you</Text>
              <MoneyText style={{ color: '#FFFFFF', fontSize: 34, lineHeight: 42 }} numberOfLines={1} adjustsFontSizeToFit>{credit.data ? formatMoney(owed) : '…'}</MoneyText>
              <Text style={{ color: overdue.length ? '#F2A79F' : '#C9CABF', fontSize: 13 }} numberOfLines={1}>{summary}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={newSale}
              style={(state) => ({ height: 54, paddingHorizontal: 28, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME, opacity: state.pressed ? 0.85 : 1 })}
            >
              <Plus size={18} color={FYLL_LIME_INK} strokeWidth={2.6} />
              <Text style={[{ color: FYLL_LIME_INK, fontSize: 16 }, buttonLabel]}>Credit sale</Text>
            </Pressable>
          </View>

          {credit.isLoading ? <ActivityIndicator style={{ marginTop: 24 }} color={palette.muted} /> : null}
          {credit.isError && !credit.data ? (
            <Pressable accessibilityRole="button" onPress={() => { void credit.refetch(); }} style={{ padding: 20, borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, gap: 4 }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Could not load your credit book</Text>
              <Text style={{ color: palette.muted, fontSize: 13 }}>Check your connection, then tap to try again.</Text>
            </Pressable>
          ) : null}
          {credit.data && accounts.length === 0 ? (
            <View style={{ padding: 22, borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, gap: 6 }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>No credit yet</Text>
              <Text style={{ color: palette.muted, fontSize: 13.5, lineHeight: 20 }}>When someone buys now and pays later, tap Credit sale. Write down what they bought and when they'll pay, and send them a receipt.</Text>
            </View>
          ) : null}

          {owing.length ? (
            <View style={{ gap: 10 }}>
              <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '600' }}>Who owes you</Text>
              <AccountList accounts={owing} formatMoney={formatMoney} onOpen={(id) => router.push(`/credit/${encodeURIComponent(id)}` as never)} />
            </View>
          ) : null}

          {settled.length ? (
            <View style={{ gap: 10 }}>
              <Pressable accessibilityRole="button" onPress={() => setShowSettled((v) => !v)} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
                <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '600' }}>{showSettled ? 'Hide paid up' : `Paid up (${settled.length})`}</Text>
              </Pressable>
              {showSettled ? <AccountList accounts={settled} formatMoney={formatMoney} onOpen={(id) => router.push(`/credit/${encodeURIComponent(id)}` as never)} /> : null}
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function AccountList({ accounts, formatMoney, onOpen }: { accounts: CreditAccount[]; formatMoney: (n: number) => string; onOpen: (customerId: string) => void }) {
  const palette = usePaymentsPalette();
  return (
    <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
      {accounts.map((a, i) => {
        const tone = a.standing === 'overdue' ? palette.danger : a.standing === 'due_soon' ? palette.limeOnSurface : palette.muted;
        return (
          <Pressable
            key={a.customerId}
            accessibilityRole="button"
            accessibilityLabel={`${a.name}, ${a.owed > 0 ? `owes ${formatMoney(a.owed)}, ${dueLabel(a.dueDate)}` : 'paid up'}`}
            onPress={() => onOpen(a.customerId)}
            style={(state) => ({ minHeight: 68, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}
          >
            <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{(a.name.trim()[0] ?? '?').toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{a.name}</Text>
              <Text style={{ color: tone, fontSize: 13, fontWeight: a.standing === 'overdue' ? '600' : '400' }} numberOfLines={1}>{a.owed > 0 ? dueLabel(a.dueDate) : 'Paid up'}</Text>
            </View>
            {a.owed > 0 ? <MoneyText style={{ color: palette.text, fontSize: 15 }} numberOfLines={1}>{formatMoney(a.owed)}</MoneyText> : null}
            <ChevronRight size={17} color={palette.faint} strokeWidth={2.2} />
          </Pressable>
        );
      })}
    </View>
  );
}
