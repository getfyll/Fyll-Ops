import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { DesktopSidebar } from '@/components/DesktopSidebar';
import { BackButton, FYLL_LIME, FYLL_LIME_INK, StatusDot, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { INVOICE_STAGE_LABEL, INVOICE_STAGE_TONE, invoiceStage } from '@/lib/invoices';
import { formatQuoteDate, type Quote } from '@/lib/quotes';
import { useSettingsHeadingStyle } from '@/lib/page-heading';
import { useBreakpoint } from '@/lib/useBreakpoint';

/** A page opened from Fyll Services (an invoice, a new invoice, the setup): back button, title, content and a pinned footer. */
export function ServicesPage({ title, onBack, footer, children }: { title: string; onBack?: () => void; footer?: React.ReactNode; children: React.ReactNode }) {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { isDesktop, isMobile } = useBreakpoint();
  // ServicesPage is a settings page (Your business type), so its title uses the lighter settings weight.
  const heading = useSettingsHeadingStyle(false);
  const phoneHeading = useSettingsHeadingStyle(isMobile);
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never)));
  // On a computer it sits like the More page: left-aligned, 760 wide, the big page heading. Phones keep the top bar.
  if (isDesktop) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: palette.page }}>
        <DesktopSidebar />
        <View style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 28, paddingTop: 36, paddingBottom: 48, gap: 22, width: '100%', maxWidth: 760 }}>
            <View style={{ gap: 14 }}>
              <BackButton onPress={back} palette={palette} />
              <Text accessibilityRole="header" style={{ color: palette.text, ...heading }}>{title}</Text>
            </View>
            {children}
            {footer ? <View style={{ gap: 10, paddingTop: 4 }}>{footer}</View> : null}
          </ScrollView>
        </View>
      </View>
    );
  }
  // Phones: laid out like Bank accounts, with the back button and big heading at the top of the page, 24 at the sides, Save at the end.
  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: isMobile ? 24 : 28, paddingTop: 14, paddingBottom: 24, gap: 18, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          <View style={{ gap: 14 }}>
            <BackButton onPress={back} palette={palette} />
            <Text accessibilityRole="header" style={{ color: palette.text, ...phoneHeading }}>{title}</Text>
          </View>
          {children}
          {/* Save sits at the end of the page, like Bank accounts and Your business, not pinned to the screen. */}
          {footer ? <View style={{ gap: 10, paddingTop: 4 }}>{footer}</View> : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

/** A white card with a title, for one part of a page. */
export function Card({ title, children, action }: { title?: string; children: React.ReactNode; action?: React.ReactNode }) {
  const palette = usePaymentsPalette();
  return (
    <View style={{ backgroundColor: palette.card, borderRadius: 20, padding: 18, borderWidth: 1, borderColor: palette.border, gap: 14 }}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, color: palette.text, fontSize: 16, fontWeight: '600' }}>{title}</Text>
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function InvoiceRow({ invoice, onPress }: { invoice: Quote; onPress: () => void }) {
  const palette = usePaymentsPalette();
  const { formatMoney } = useBusinessCurrency();
  const stage = invoiceStage(invoice);
  const check = stage === 'check';
  const sub = stage === 'deposit_paid' && invoice.balance > 0 ? `${formatMoney(invoice.balance)} still to pay` : invoice.items.map((item) => item.name).join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${invoice.customerName}, ${formatMoney(invoice.total)}, ${(invoice.voidedAt ? 'Voided' : INVOICE_STAGE_LABEL[stage])}`}
      onPress={onPress}
      style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, borderWidth: 1, borderColor: check ? FYLL_LIME : palette.border, backgroundColor: state.pressed || isHovered(state) ? palette.cardHover : palette.card, opacity: stage === 'closed' ? 0.55 : 1 })}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Text style={{ flex: 1, color: palette.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{invoice.customerName}</Text>
          <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(invoice.total)}</Text>
        </View>
        {sub ? <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{sub}</Text> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><StatusDot tone={INVOICE_STAGE_TONE[stage]} label={(invoice.voidedAt ? 'Voided' : INVOICE_STAGE_LABEL[stage])} palette={palette} fontSize={13} /></View>
          <Text style={{ color: palette.faint, fontSize: 12 }}>{invoice.quoteNumber} · {formatQuoteDate(invoice.createdAt)}</Text>
        </View>
        {check ? (
          <View style={{ alignSelf: 'flex-start', marginTop: 6, borderRadius: 999, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', backgroundColor: FYLL_LIME }}>
            <Text style={{ color: FYLL_LIME_INK, fontSize: 13, fontWeight: '600' }}>Check the receipt</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
