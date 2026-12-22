import React, { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Check, Copy, MessageCircle, Star } from 'lucide-react-native';
import type { Order } from '@/lib/state/fyll-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';
import { FYLL_LIME, FYLL_LIME_INK, usePaymentsPalette } from '@/components/payments/payments-ui';
import { canSendReviewLink, reviewMessage, reviewReasonMessage, reviewSummary, withWhatsappText } from '@/lib/review-links';
import { ReviewLinkError, useOrderReviewLink, useOrderReviewStatus } from '@/lib/review-links-api';

type Toast = (type: 'success' | 'error', message: string) => void;

const STAR = '#E8B931';

// The Review section of an order: where the review stands, and the link to send on WhatsApp or copy.
// The order screens only render it for delivered orders once Fyll Reviews is live (showsReviewSection).
export function OrderReviewSection({ order, onToast }: { order: Order; onToast?: Toast }) {
  const palette = usePaymentsPalette();
  const { isMobile } = useBreakpoint();
  const labelFont = useBricolageButtonLabel();
  const status = useOrderReviewStatus(order.id, true);
  const link = useOrderReviewLink(order.id);
  const [copied, setCopied] = useState<boolean>(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const state = link.data?.state ?? status.data ?? null;
  const checking = !state && status.isLoading;
  const sendable = !checking && canSendReviewLink(state);
  const busy = link.isPending;
  const summary = checking ? { title: 'Checking…', detail: 'Looking up this order in Fyll Reviews.' } : reviewSummary(state);
  const rating = state?.rating ?? null;

  const getLink = async () => {
    try {
      const result = link.data ?? (await link.mutateAsync());
      // The first link switches Fyll Reviews on for the business.
      if (result.storeCreated && !link.data) onToast?.('success', 'Reviews are on. You’ll see them in Fyll Reviews.');
      return result;
    } catch (error) {
      onToast?.('error', reviewReasonMessage(error instanceof ReviewLinkError ? error.reason : null));
      return null;
    }
  };

  const copy = async () => {
    const result = await getLink();
    if (!result) return;
    await Clipboard.setStringAsync(reviewMessage(order, result.url));
    onToast?.('success', 'Review message copied.');
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1600);
  };

  const whatsapp = async () => {
    const result = await getLink();
    if (!result) return;
    const message = reviewMessage(order, result.url);
    if (!result.whatsappUrl) {
      // No phone number Fyll Reviews can read: the message is still ready to paste.
      await Clipboard.setStringAsync(message);
      onToast?.('success', 'No phone number on this order. The message is copied, so paste it into WhatsApp.');
      return;
    }
    const whatsappUrl = withWhatsappText(result.whatsappUrl, message);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(whatsappUrl, '_blank', 'noopener');
      return;
    }
    try {
      await Linking.openURL(whatsappUrl);
    } catch {
      await Clipboard.setStringAsync(message);
      onToast?.('success', 'Couldn’t open WhatsApp. The message is copied instead.');
    }
  };

  const buttonBase = {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 7,
    ...(isMobile ? { flex: 1 } : null),
  };

  return (
    <View style={{ gap: 14 }}>
      <Text style={{ color: palette.text, fontSize: isMobile ? 14 : 16, lineHeight: isMobile ? 18 : 20, fontWeight: '600' }} numberOfLines={1}>
        Review
      </Text>

      <View style={{ flexDirection: isMobile ? 'column' : 'row', alignItems: isMobile ? 'stretch' : 'center', gap: 14 }}>
        <View style={{ flex: isMobile ? undefined : 1, minWidth: 0, gap: 4 }}>
          {rating ? <Stars rating={rating} empty={palette.outline} /> : null}
          <Text style={{ color: palette.text, fontSize: isMobile ? 13 : 15, fontWeight: '600' }} numberOfLines={1}>
            {summary.title}
            {rating ? <Text style={{ color: palette.muted, fontWeight: '500' }}>{`  ·  ${rating.toFixed(rating % 1 ? 1 : 0)} out of 5`}</Text> : null}
          </Text>
          <Text style={{ color: palette.faint, fontSize: isMobile ? 12 : 13 }}>{summary.detail}</Text>
        </View>

        {sendable ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => { void whatsapp(); }}
              disabled={busy}
              accessibilityLabel="Send review link on WhatsApp"
              className="active:opacity-80"
              style={{ ...buttonBase, backgroundColor: FYLL_LIME, opacity: busy ? 0.6 : 1 }}
            >
              {busy ? <ActivityIndicator size="small" color={FYLL_LIME_INK} style={{ height: 16, width: 16 }} /> : <MessageCircle size={16} color={FYLL_LIME_INK} strokeWidth={2.2} />}
              <Text style={{ color: FYLL_LIME_INK, fontSize: 14, ...labelFont }} numberOfLines={1}>WhatsApp</Text>
            </Pressable>
            <Pressable
              onPress={() => { void copy(); }}
              disabled={busy}
              accessibilityLabel="Copy review link"
              className="active:opacity-70"
              style={{ ...buttonBase, borderWidth: 1, borderColor: palette.outline, opacity: busy ? 0.6 : 1 }}
            >
              {copied ? <Check size={16} color={palette.text} strokeWidth={2.2} /> : <Copy size={16} color={palette.text} strokeWidth={2} />}
              <Text style={{ color: palette.text, fontSize: 14, ...labelFont }} numberOfLines={1}>{copied ? 'Copied' : 'Copy link'}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Stars({ rating, empty }: { rating: number; empty: string }) {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <View style={{ flexDirection: 'row', gap: 2 }} accessibilityLabel={`${rating} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} size={16} color={i < filled ? STAR : empty} fill={i < filled ? STAR : 'transparent'} strokeWidth={1.8} />
      ))}
    </View>
  );
}
