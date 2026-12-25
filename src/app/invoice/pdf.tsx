import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { WebView } from 'react-native-webview';
import * as Print from 'expo-print';
import { Download, MessageCircle } from 'lucide-react-native';
import { BigButton, Muted, SimpleScreen, TopBar, useSimpleColors } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { buildInvoiceHtml, invoicePdfName, shareInvoicePdf } from '@/lib/invoice-pdf';
import { buildInvoiceMessage } from '@/lib/invoices';
import { useInvoices } from '@/lib/invoices-api';
import { printHtmlOnWeb } from '@/lib/print-html-web';
import { buildQuoteUrl, buildWhatsAppUrl } from '@/lib/quotes';

// The invoice as a document: a preview, then share it on WhatsApp or save it as a PDF.
export default function InvoicePdfScreen() {
  const c = useSimpleColors();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { formatMoney } = useBusinessCurrency();
  const { businessName, businessSlug, businessLogo } = useBusinessSettings();
  const query = useInvoices();
  const invoice = query.invoices.find((item) => item.id === id);
  const [problem, setProblem] = useState<string>('');
  const [busy, setBusy] = useState<'share' | 'save' | null>(null);

  const html = useMemo(() => (invoice ? buildInvoiceHtml(invoice, {
    name: businessName?.trim() || 'Your business',
    logo: businessLogo,
    payUrl: buildQuoteUrl(invoice.id, { businessName, businessSlug }),
  }, formatMoney) : ''), [invoice, businessName, businessSlug, businessLogo, formatMoney]);

  if (!invoice) {
    return (
      <SimpleScreen>
        <TopBar title="Invoice PDF" />
        {query.isLoading ? <ActivityIndicator color={c.text} /> : <Muted>This invoice could not be found.</Muted>}
      </SimpleScreen>
    );
  }

  const name = invoicePdfName(invoice);
  const run = async (kind: 'share' | 'save', task: () => Promise<void>) => {
    setProblem('');
    setBusy(kind);
    try { await task(); } catch { setProblem('That did not work. Try again.'); } finally { setBusy(null); }
  };
  // On the web there is no file to attach, so WhatsApp gets the invoice message and its pay link.
  const share = () => run('share', async () => {
    if (Platform.OS === 'web') {
      const text = buildInvoiceMessage(invoice, businessName?.trim() || 'us', { businessName, businessSlug });
      await Linking.openURL(buildWhatsAppUrl(invoice.customerPhone, text));
      return;
    }
    await shareInvoicePdf(html, name);
  });
  const save = () => run('save', async () => {
    if (Platform.OS === 'web') await printHtmlOnWeb(html, name);
    else await Print.printAsync({ html });
  });

  return (
    <SimpleScreen
      footer={(
        <View style={{ gap: 8 }}>
          {problem ? <Text accessibilityRole="alert" style={{ color: c.warn, fontSize: 14, fontWeight: '600' }}>{problem}</Text> : null}
          <BigButton label="Share on WhatsApp" Icon={MessageCircle} busy={busy === 'share'} onPress={() => { void share(); }} />
          <BigButton kind="soft" label="Save as PDF" Icon={Download} busy={busy === 'save'} onPress={() => { void save(); }} />
        </View>
      )}
    >
      <TopBar title={`${invoice.quoteNumber}`} />
      <View style={{ height: 560, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: c.line, backgroundColor: '#FFFFFF' }}>
        {Platform.OS === 'web'
          ? React.createElement('iframe', { title: `${invoice.quoteNumber} preview`, srcDoc: html, style: { width: '100%', height: '100%', border: 0, background: '#FFFFFF' } })
          : <WebView originWhitelist={['*']} source={{ html }} style={{ flex: 1, backgroundColor: '#FFFFFF' }} scalesPageToFit />}
      </View>
      <Muted style={{ fontSize: 13 }}>
        {Platform.OS === 'web'
          ? 'Save as PDF opens the print screen. Choose Save as PDF there. Share on WhatsApp sends the invoice with its pay link.'
          : 'Share sends the PDF to WhatsApp, Mail or Files.'}
      </Muted>
    </SimpleScreen>
  );
}
