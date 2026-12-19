import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Check, Download, Send } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';
import { drawReceiptImage } from '@/lib/receipt-draw';
import { receiptFileName, type ReceiptSpec } from '@/lib/receipt-image';
import { saveReceiptPicture, sendReceiptPicture, type ReceiptSendResult } from '@/lib/receipt-share';

// Once a payment is confirmed: the receipt as a picture, the same design as Fyll Pay's, ready to send.
// The picture is drawn as soon as the card shows, so tapping Send opens the share sheet straight away
// (browsers only allow it right after a tap).
export function SendReceiptCard({ spec, message, phone, formatMoney }: { spec: ReceiptSpec; message: string; phone?: string; formatMoney: (value: number) => string }) {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const [result, setResult] = useState<ReceiptSendResult | null>(null);
  const [isSending, setIsSending] = useState<boolean>(false);
  const fileName = receiptFileName(spec);

  const picture = useQuery({
    // formatMoney is a function: its output for this amount stands in for it in the key.
    // eslint-disable-next-line @tanstack/query/exhaustive-deps
    queryKey: ['receipt-picture', spec, formatMoney(spec.amount)],
    queryFn: () => drawReceiptImage(spec, formatMoney),
    staleTime: Infinity,
  });
  const blob = picture.data ?? null;
  const previewUrl = useMemo(() => (blob && typeof URL !== 'undefined' ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  if (picture.isSuccess && !blob) return null; // Not drawn here (the phone app, for now).

  const send = async () => {
    if (!blob || isSending) return;
    setIsSending(true);
    try {
      setResult(await sendReceiptPicture({ blob, fileName, message, phone }));
    } finally {
      setIsSending(false);
    }
  };

  const note = result === 'shared'
    ? 'Sent. The message is copied too, in case WhatsApp left it off: paste it under the picture.'
    : result === 'saved'
      ? 'Receipt saved and WhatsApp opened with the message. Attach the picture in the chat.'
      : 'Sends the receipt picture with a thank-you and the tracking link.';

  return (
    <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <View style={{ width: 66, height: 96, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: palette.border, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
          {previewUrl ? (
            <Image source={{ uri: previewUrl }} style={{ width: 66, height: 96 }} resizeMode="cover" accessibilityLabel="Receipt preview" />
          ) : (
            <ActivityIndicator size="small" color="#6B6C63" />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Send the receipt</Text>
          <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 18 }}>{note}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          disabled={!blob || isSending}
          onPress={() => { void send(); }}
          style={(state) => ({ flex: 1.4, height: 46, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: isHovered(state) || state.pressed ? FYLL_LIME_HOVER : FYLL_LIME, opacity: blob ? 1 : 0.6 })}
        >
          {result === 'shared' ? <Check size={16} color={FYLL_LIME_INK} strokeWidth={2.6} /> : <Send size={15} color={FYLL_LIME_INK} strokeWidth={2.2} />}
          <Text style={{ color: FYLL_LIME_INK, fontSize: 15, ...buttonLabel }}>{result === 'shared' ? 'Sent' : 'Send receipt'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={!blob}
          onPress={() => { if (blob) saveReceiptPicture(blob, fileName); }}
          style={(state) => ({ flex: 1, height: 46, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1, borderColor: palette.outline, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent', opacity: blob ? 1 : 0.6 })}
        >
          <Download size={15} color={palette.text} strokeWidth={2.2} />
          <Text style={{ color: palette.text, fontSize: 15, ...buttonLabel }}>Save picture</Text>
        </Pressable>
      </View>
    </View>
  );
}
