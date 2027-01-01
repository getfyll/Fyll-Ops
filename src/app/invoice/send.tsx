import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Copy, Link2, Mail, MessageCircle } from 'lucide-react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { BigButton, Muted, Panel, SimpleInput, SimpleScreen, TopBar, firstNameOf, useSimpleColors } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { balanceAsked, invoiceStage } from '@/lib/invoices';
import { useInvoiceActions } from '@/lib/invoice-actions';
import { useEmailInvoice, useInvoices } from '@/lib/invoices-api';
import { buildQuoteUrl, buildWhatsAppUrl, quoteLinkLabel, type Quote } from '@/lib/quotes';
import { FYLL_QR_BADGE, fyllQrShape } from '@/lib/qr/fyll-shape';
import { useBreakpoint } from '@/lib/useBreakpoint';

/** The message she sends, written the way she would say it. She can change it before sending. */
const startingMessage = (invoice: Quote, formatMoney: (value: number) => string, balanceStage: boolean, reminder: boolean) => {
  const first = firstNameOf(invoice.customerName);
  if (balanceStage) {
    return reminder
      ? `Hi ${first}, a quick reminder that ${formatMoney(invoice.balance)} is still left to pay on your invoice. You can pay it here:`
      : `Hi ${first}, thank you for your deposit. Your order is ready and ${formatMoney(invoice.balance)} is left to pay. You can pay it here:`;
  }
  return invoice.depositAmount < invoice.total
    ? `Hi ${first}, here’s your invoice for ${formatMoney(invoice.total)}. Please pay the ${formatMoney(invoice.depositAmount)} deposit so I can start:`
    : `Hi ${first}, here’s your invoice for ${formatMoney(invoice.total)}. You can pay it here:`;
};

/** The pay link as a QR code: the customer points their phone camera at it and the Fyll Pay page opens. */
// Same look as the QR codes in Fyll Pay (lib/qr/fyll-shape.ts).
function PayQr({ link, size }: { link: string; size: number }) {
  const { d, n } = useMemo(() => fyllQrShape(link), [link]);
  const quiet = 2;
  const badge = (size * n * FYLL_QR_BADGE) / (n + quiet * 2);
  return (
    <View style={{ padding: 14, borderRadius: 20, backgroundColor: '#FFFFFF', alignSelf: 'center' }}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} viewBox={`${-quiet} ${-quiet} ${n + quiet * 2} ${n + quiet * 2}`}>
          <Path d={d} fill="#1E1E1E" fillRule="evenodd" />
          <Circle cx={n / 2} cy={n / 2} r={(n * FYLL_QR_BADGE) / 2} fill="#1E1E1E" />
        </Svg>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Image source={require('../../../assets/fyll-light.png')} style={{ width: badge * 0.62, height: badge * 0.62 * (240 / 424) }} resizeMode="contain" />
        </View>
      </View>
    </View>
  );
}

// Send the invoice: how much they pay now, the message, then WhatsApp, email or copy the message with its link.
export default function SendInvoiceScreen() {
  const c = useSimpleColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { formatMoney } = useBusinessCurrency();
  const { businessName, businessSlug } = useBusinessSettings();
  const query = useInvoices();
  const invoice = query.invoices.find((item) => item.id === id);
  const actions = useInvoiceActions(invoice);
  const email = useEmailInvoice();
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [askEmail, setAskEmail] = useState<boolean>(false);
  const [address, setAddress] = useState<string>('');
  const { isDesktop } = useBreakpoint();
  useEffect(() => { if (invoice?.customerEmail && !address) setAddress(invoice.customerEmail); }, [invoice?.customerEmail, address]);

  if (!invoice) {
    return (
      <SimpleScreen>
        <TopBar title="Send" />
        {query.isLoading ? <ActivityIndicator color={c.text} /> : <Muted>This invoice could not be found.</Muted>}
      </SimpleScreen>
    );
  }

  const stage = invoiceStage(invoice);
  const balanceStage = stage === 'deposit_paid';
  const first = firstNameOf(invoice.customerName);
  const linkBusiness = { businessName, businessSlug };
  const link = buildQuoteUrl(invoice.id, linkBusiness);
  const reminder = balanceStage && balanceAsked(invoice);
  const message = note ?? startingMessage(invoice, formatMoney, balanceStage, reminder);
  const askAmount = balanceStage ? invoice.balance : invoice.depositAmount;
  const of = balanceStage ? `the balance on ${formatMoney(invoice.total)}` : invoice.depositAmount < invoice.total ? `as a deposit on ${formatMoney(invoice.total)}` : 'in full';
  const toInvoice = (sent: string) => router.replace(`/invoice/${encodeURIComponent(invoice.id)}?sent=${sent}` as never);

  const sendWhatsApp = () => {
    void Linking.openURL(buildWhatsAppUrl(invoice.customerPhone, `${message} ${link}`));
    actions.noteSent(balanceStage ? (reminder ? 'Balance reminder sent on WhatsApp' : 'Balance request sent on WhatsApp') : 'Sent on WhatsApp');
    toInvoice('whatsapp');
  };
  const copy = async () => {
    await Clipboard.setStringAsync(`${message} ${link}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  const sendEmail = () => {
    if (!address.trim()) { setAskEmail(true); return; }
    email.mutate({ id: invoice.id, toEmail: address, balance: balanceStage ? (reminder ? 'reminder' : 'request') : undefined }, {
      onSuccess: () => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); toInvoice('email'); },
    });
  };
  const preview = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(link, '_blank', 'noopener');
    else void Linking.openURL(link);
  };

  const form = (
    <>
      <Panel padding={16}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
          <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>Your message</Text>
          <Muted style={{ fontSize: 13 }}>Tap to edit</Muted>
        </View>
        <SimpleInput accessibilityLabel="Your message" multiline value={message} onChangeText={setNote} style={{ height: 112, paddingTop: 12, lineHeight: 22, textAlignVertical: 'top' }} />
        {(
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Link2 size={16} color={c.lime} strokeWidth={2} />
            <Text style={{ flex: 1, minWidth: 0, color: c.lime, fontSize: 14 }} numberOfLines={1}>{quoteLinkLabel(invoice.id, linkBusiness)}</Text>
            <Pressable accessibilityRole="link" onPress={preview} hitSlop={6} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}>
              <Text style={{ color: c.text, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' }}>Preview</Text>
            </Pressable>
          </View>
        )}
      </Panel>

      <BigButton label="Send on WhatsApp" Icon={MessageCircle} onPress={sendWhatsApp} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><BigButton kind="soft" label={email.isPending ? 'Sending…' : 'Email'} Icon={Mail} busy={email.isPending} onPress={sendEmail} /></View>
        <View style={{ flex: 1 }}><BigButton kind="soft" label={copied ? 'Message copied' : 'Copy message'} Icon={Copy} onPress={() => { void copy(); }} /></View>
      </View>

      {askEmail ? (
        <Panel padding={16}>
          <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>{first}’s email</Text>
          <SimpleInput accessibilityLabel={`${first}'s email`} placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} value={address} onChangeText={(text) => { setAddress(text); email.reset(); }} />
          <BigButton label={balanceStage ? `Email ${first} the balance` : `Email ${first} the invoice`} Icon={Mail} busy={email.isPending} disabled={!address.trim()} onPress={sendEmail} />
        </Panel>
      ) : null}

      {email.error instanceof Error || actions.problem ? (
        <Text accessibilityRole="alert" style={{ color: c.warn, fontSize: 15, fontWeight: '600', textAlign: 'center' }}>{email.error instanceof Error ? email.error.message : actions.problem}</Text>
      ) : null}
    </>
  );

  // The QR code on its own: title and one line above, no card around it.
  const qrCard = (
    // Same space above and below on phones: 30px between the amount, the code and the message.
    <View style={{ alignItems: 'center', gap: 12, paddingTop: 6, paddingBottom: 16 }}>
      <View style={{ gap: 2, alignItems: 'center' }}>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '600', textAlign: 'center' }}>Scan to pay</Text>
        <Muted style={{ fontSize: 13, textAlign: 'center' }}>Opens the Fyll Pay page</Muted>
      </View>
      <PayQr link={link} size={isDesktop ? 230 : 210} />
    </View>
  );

  // On a computer: left-aligned like the other pages, the message on the left and the QR code on the right.
  return (
    <SimpleScreen wide={isDesktop}>
      <TopBar title={`Send to ${first}`} />
      {isDesktop ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 24 }}>
          <View style={{ flex: 1, minWidth: 0, maxWidth: 720, gap: 14 }}>
            <View style={{ gap: 4, paddingBottom: 6 }}>
              <Muted>{first} pays now</Muted>
              <Text style={{ color: c.text, fontSize: 44, lineHeight: 50, fontWeight: '600', letterSpacing: -1.8, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{formatMoney(askAmount)}</Text>
              <Muted>{of}</Muted>
            </View>
            {form}
          </View>
          <View style={{ width: 340 }}>{qrCard}</View>
        </View>
      ) : (
        <>
      <View style={{ alignItems: 'center', gap: 4, paddingTop: 14, paddingBottom: 10 }}>
        <Muted>{first} pays now</Muted>
        <Text style={{ color: c.text, fontSize: 44, lineHeight: 50, fontWeight: '600', letterSpacing: -1.8, fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(askAmount)}</Text>
        <Muted>{of}</Muted>
      </View>

          {/* Phones: the QR code always shows, between the amount and the message. */}
          {qrCard}
          {form}
        </>
      )}
    </SimpleScreen>
  );
}
