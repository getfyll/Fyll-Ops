import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { WebView } from 'react-native-webview';
import * as Print from 'expo-print';
import { Check, Download, Mail, MessageCircle } from 'lucide-react-native';
import { BigButton, Muted, SimpleScreen, TopBar, useSimpleColors } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { buildInvoiceHtml, invoicePdfName, shareInvoicePdf } from '@/lib/invoice-pdf';
import { balanceAsked, buildInvoiceMessage, invoiceStage } from '@/lib/invoices';
import { useEmailInvoice, useInvoices } from '@/lib/invoices-api';
import useFyllStore from '@/lib/state/fyll-store';
import { printHtmlOnWeb } from '@/lib/print-html-web';
import { buildQuoteUrl, buildWhatsAppUrl } from '@/lib/quotes';

// The invoice as a document: a preview, then share it on WhatsApp, email it or save it as a PDF.
// Tells the app how tall the invoice is, once it and its logo have loaded.
const MEASURE_JS = `(function(){function send(){window.ReactNativeWebView.postMessage(String(document.documentElement.scrollHeight));}send();window.addEventListener('load',send);setTimeout(send,400);})();true;`;

export default function InvoicePdfScreen() {
  const c = useSimpleColors();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { formatMoney } = useBusinessCurrency();
  const { businessName, businessSlug, businessLogo } = useBusinessSettings();
  const query = useInvoices();
  const invoice = query.invoices.find((item) => item.id === id);
  const [problem, setProblem] = useState<string>('');
  const [busy, setBusy] = useState<'share' | 'save' | null>(null);
  const router = useRouter();
  const email = useEmailInvoice();
  const customers = useFyllStore((s) => s.customers);
  // The preview grows to the invoice's full height, so the page scrolls instead of a box inside it.
  const [frameHeight, setFrameHeight] = useState<number>(560);

  const html = useMemo(() => (invoice ? buildInvoiceHtml(invoice, {
    name: businessName?.trim() || 'Your business',
    logo: businessLogo,
    payUrl: buildQuoteUrl(invoice.id, { businessName, businessSlug }),
  }, formatMoney) : ''), [invoice, businessName, businessSlug, businessLogo, formatMoney]);
  // On screen the page is only as tall as the invoice (printing still fills the A4 sheet).
  const previewHtml = useMemo(() => html.replace('</head>', '<style>.page{min-height:0!important}html,body{overflow:hidden}</style></head>'), [html]);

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
  // The same invoice email as the Send page (with its Pay button). No email saved: the Send page asks for one.
  const savedEmail = invoice.customerEmail?.trim() || (invoice.customerId ? customers.find((item) => item.id === invoice.customerId)?.email?.trim() : '') || '';
  const stage = invoiceStage(invoice);
  const canEmail = stage === 'waiting' || stage === 'check' || stage === 'deposit_paid';
  const sendEmail = () => {
    setProblem('');
    if (!savedEmail) { router.push(`/invoice/send?id=${encodeURIComponent(invoice.id)}` as never); return; }
    email.mutate({ id: invoice.id, toEmail: savedEmail, balance: stage === 'deposit_paid' ? (balanceAsked(invoice) ? 'reminder' : 'request') : undefined }, {
      onError: (error) => setProblem(error instanceof Error ? error.message : 'The email did not send. Try again.'),
    });
  };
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
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {canEmail ? (
              <View style={{ flex: 1 }}>
                <BigButton kind="soft" label={email.isSuccess ? 'Emailed' : 'Email'} Icon={email.isSuccess ? Check : Mail} busy={email.isPending} disabled={email.isSuccess} onPress={sendEmail} />
              </View>
            ) : null}
            <View style={{ flex: 1 }}><BigButton kind="soft" label="Save as PDF" Icon={Download} busy={busy === 'save'} onPress={() => { void save(); }} /></View>
          </View>
          {email.isSuccess ? <Muted style={{ fontSize: 13, textAlign: 'center' }}>Sent to {savedEmail}</Muted> : null}
        </View>
      )}
    >
      <TopBar title={`${invoice.quoteNumber}`} />
      <View style={{ height: frameHeight, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: c.line, backgroundColor: '#FFFFFF' }}>
        {Platform.OS === 'web'
          ? React.createElement('iframe', {
            title: `${invoice.quoteNumber} preview`,
            srcDoc: previewHtml,
            scrolling: 'no',
            onLoad: (event: { currentTarget: { contentDocument?: Document | null } }) => {
              const height = event.currentTarget.contentDocument?.documentElement.scrollHeight;
              if (height) setFrameHeight(height + 2);
            },
            style: { width: '100%', height: '100%', border: 0, background: '#FFFFFF', overflow: 'hidden', display: 'block' },
          })
          : (
            <WebView
              originWhitelist={['*']}
              source={{ html: previewHtml }}
              style={{ flex: 1, backgroundColor: '#FFFFFF' }}
              scrollEnabled={false}
              injectedJavaScript={MEASURE_JS}
              onMessage={(event) => { const height = Number(event.nativeEvent.data); if (height > 0) setFrameHeight(height + 2); }}
            />
          )}
      </View>
      <Muted style={{ fontSize: 13 }}>
        {Platform.OS === 'web'
          ? 'Save as PDF opens the print screen. Choose Save as PDF there. WhatsApp and Email send the invoice with its pay link.'
          : 'Share sends the PDF to WhatsApp, Mail or Files.'}
      </Muted>
    </SimpleScreen>
  );
}
