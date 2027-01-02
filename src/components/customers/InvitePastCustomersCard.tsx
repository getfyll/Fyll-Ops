import React, { useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { CircleCheck, Mail, X } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette, type PaymentsPalette } from '@/components/payments/payments-ui';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';
import {
  accountInvitesQueryKey,
  describeAccountInviteError,
  fetchAccountInviteStats,
  fetchInviteShopperReward,
  formatNaira,
  inviteShopperRewardQueryKey,
  sendAllAccountInvites,
  type InviteShopperReward,
} from '@/lib/account-invites';

type Props = {
  businessId: string | null;
  storeName: string;
  storeLogo?: string | null;
};

const plural = (count: number, one: string, many: string) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** Customers: send each recent buyer one email so their orders are waiting in a free Fyll account. */
export function InvitePastCustomersCard({ businessId, storeName, storeLogo }: Props) {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const queryClient = useQueryClient();
  const store = storeName.trim() || 'your store';

  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  // What the confirm sheet was opened for, so the progress line keeps one total while the numbers reload.
  const [sendTarget, setSendTarget] = useState<number>(0);

  const stats = useQuery({
    queryKey: accountInvitesQueryKey(businessId),
    queryFn: fetchAccountInviteStats,
    enabled: Boolean(businessId),
    staleTime: 60_000,
    retry: 1,
  });

  const reward = useQuery({
    queryKey: inviteShopperRewardQueryKey(businessId),
    queryFn: () => fetchInviteShopperReward(businessId as string),
    enabled: Boolean(businessId) && previewOpen,
    staleTime: 60_000,
  });

  const send = useMutation({
    mutationFn: () => sendAllAccountInvites(setProgress),
    onSuccess: () => {
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    onError: () => {
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: accountInvitesQueryKey(businessId) });
    },
  });

  const eligible = stats.data?.eligible ?? 0;
  const canSend = eligible > 0 && !send.isPending;

  const openConfirm = () => {
    if (!canSend) return;
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    send.reset();
    setProgress(0);
    setSendTarget(eligible);
    setConfirmOpen(true);
  };
  const closeConfirm = () => {
    if (send.isPending) return;
    setConfirmOpen(false);
  };

  return (
    <View style={{ borderRadius: 20, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, padding: 18, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.nudgeBg }}>
          <Mail size={18} color={palette.limeOnSurface} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' }}>Invite past customers</Text>
          <Text style={{ color: palette.text, fontSize: 17, fontWeight: '600' }}>Bring your customers into Fyll</Text>
          <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>
            Send your recent buyers one email from {store}. Their orders and deliveries will be waiting in a free Fyll account.
          </Text>
        </View>
      </View>

      {stats.isPending ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ActivityIndicator size="small" color={palette.muted} />
          <Text style={{ color: palette.faint, fontSize: 14 }}>Checking your recent buyers…</Text>
        </View>
      ) : stats.isError ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Text style={{ color: palette.danger, fontSize: 14, flexShrink: 1 }}>{describeAccountInviteError(stats.error)}</Text>
          <Pressable accessibilityRole="button" onPress={() => void stats.refetch()}>
            <Text style={{ color: palette.limeOnSurface, fontSize: 14, fontWeight: '600' }}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ gap: 4 }}>
          <Text style={{ color: palette.textSoft, fontSize: 14 }}>
            <Text style={{ color: palette.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{eligible.toLocaleString()}</Text>
            {eligible === 1 ? ' buyer from the last 90 days can be invited' : ' buyers from the last 90 days can be invited'}
          </Text>
          <Text style={{ color: palette.faint, fontSize: 13.5 }}>
            <Text style={{ color: palette.textSoft, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{(stats.data?.sent ?? 0).toLocaleString()}</Text> invited ·{' '}
            <Text style={{ color: palette.textSoft, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{(stats.data?.joined ?? 0).toLocaleString()}</Text> joined Fyll
          </Text>
        </View>
      )}

      {stats.isSuccess && eligible === 0 ? (
        <Text style={{ color: palette.faint, fontSize: 13.5 }}>Everyone from the last 90 days has been invited or already has an account.</Text>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={openConfirm}
          style={(state) => ({
            height: 44,
            paddingHorizontal: 18,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: isHovered(state) && canSend ? FYLL_LIME_HOVER : FYLL_LIME,
            opacity: canSend ? (state.pressed ? 0.85 : 1) : 0.45,
          })}
        >
          <Text style={{ color: FYLL_LIME_INK, fontSize: 15, ...buttonLabel }}>
            {eligible > 0 ? `Invite ${plural(eligible, 'buyer', 'buyers')}` : 'Invite buyers'}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setPreviewOpen(true)}>
          <Text style={{ color: palette.limeOnSurface, fontSize: 14.5, fontWeight: '600' }}>See the email</Text>
        </Pressable>
      </View>

      <Sheet visible={confirmOpen} onClose={closeConfirm} palette={palette}>
        {send.isSuccess ? (
          <View style={{ gap: 16, alignItems: 'flex-start' }}>
            <CircleCheck size={28} color={palette.limeOnSurface} strokeWidth={2} />
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: '600' }}>
              {send.data > 0 ? `Invites sent to ${plural(send.data, 'buyer', 'buyers')}` : 'No invites needed sending'}
            </Text>
            <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>
              When they sign in with their email, their orders from {store} are already there.
            </Text>
            <SheetButton label="Done" onPress={closeConfirm} palette={palette} primary />
          </View>
        ) : send.isPending ? (
          <View style={{ gap: 14 }}>
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: '600' }}>
              Sending… {Math.min(progress, sendTarget).toLocaleString()} of {sendTarget.toLocaleString()}
            </Text>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: palette.softFill, overflow: 'hidden' }}>
              <View style={{ width: `${sendTarget > 0 ? Math.min(100, Math.round((progress / sendTarget) * 100)) : 0}%`, height: 8, borderRadius: 4, backgroundColor: FYLL_LIME }} />
            </View>
            <Text style={{ color: palette.faint, fontSize: 13.5 }}>Keep this open until it finishes.</Text>
          </View>
        ) : (
          <View style={{ gap: 16 }}>
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: '600' }}>
              Send one email to {plural(sendTarget, 'buyer', 'buyers')}?
            </Text>
            <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>Each buyer only ever gets this once from your store.</Text>
            {send.isError ? (
              <Text style={{ color: palette.danger, fontSize: 14, lineHeight: 20 }}>
                {progress > 0 ? `${plural(progress, 'invite was', 'invites were')} sent, then it stopped. ` : ''}
                {describeAccountInviteError(send.error)}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <SheetButton label="Cancel" onPress={closeConfirm} palette={palette} />
              <SheetButton label={send.isError ? 'Try again' : 'Send invites'} onPress={() => send.mutate()} palette={palette} primary />
            </View>
          </View>
        )}
      </Sheet>

      <Sheet visible={previewOpen} onClose={() => setPreviewOpen(false)} palette={palette} wide>
        <EmailPreview store={store} storeLogo={storeLogo} reward={reward.data ?? null} palette={palette} onClose={() => setPreviewOpen(false)} />
      </Sheet>
    </View>
  );
}

function Sheet({ visible, onClose, palette, wide = false, children }: { visible: boolean; onClose: () => void; palette: PaymentsPalette; wide?: boolean; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <Pressable
          onPress={(event) => event.stopPropagation()}
          style={{ width: '100%', maxWidth: wide ? 480 : 420, maxHeight: '90%', borderRadius: 22, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, overflow: 'hidden' }}
        >
          <ScrollView contentContainerStyle={{ padding: 22 }} showsVerticalScrollIndicator={false}>{children}</ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function SheetButton({ label, onPress, palette, primary = false }: { label: string; onPress: () => void; palette: PaymentsPalette; primary?: boolean }) {
  const buttonLabel = useBricolageButtonLabel();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={(state) => ({
        height: 44,
        paddingHorizontal: 18,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? (isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME) : 'transparent',
        borderWidth: primary ? 0 : 1,
        borderColor: palette.outline,
        opacity: state.pressed ? 0.85 : 1,
      })}
    >
      <Text style={{ color: primary ? FYLL_LIME_INK : palette.text, fontSize: 15, ...buttonLabel }}>{label}</Text>
    </Pressable>
  );
}

// A mock of the email Fyll Store sends (accountInviteEmail in its store-emails.ts), with a sample buyer. When the store
// has the shopper reward on, buyers with a delivered order get the reward version, so the preview shows both.
function EmailPreview({ store, storeLogo, reward, palette, onClose }: { store: string; storeLogo?: string | null; reward: InviteShopperReward | null; palette: PaymentsPalette; onClose: () => void }) {
  const [version, setVersion] = useState<'reward' | 'plain'>('reward');
  const showReward = Boolean(reward) && version === 'reward';
  const amount = reward ? formatNaira(reward.amount) : '';
  const minimum = reward && reward.minSubtotal > 0 ? ` over ${formatNaira(reward.minSubtotal)}` : '';

  const subject = showReward ? `${amount} off your next ${store} order` : `Your ${store} orders are waiting for you`;
  const headline = showReward ? `Your ${amount} is waiting at ${store}` : `Track every order from ${store}`;
  const intro = showReward
    ? `Hi Ada, thanks for shopping with ${store}. You have ${amount} off your next order${minimum}, and your past orders are waiting in a free Fyll account. Sign in with ada@example.com to see them.`
    : `Hi Ada, your orders from ${store} are ready in a free Fyll account. Sign in with ada@example.com and they're all there.`;
  const lines = [
    ...(showReward ? [`🎁 ${amount} off your next order${minimum}`] : []),
    `📦 Track every ${store} order and delivery`,
    '🧾 Your past orders and receipts, in one place',
  ];

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' }}>The email</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill, opacity: pressed ? 0.6 : 1 })}>
          <X size={16} color={palette.muted} strokeWidth={2} />
        </Pressable>
      </View>
      {reward ? (
        <View style={{ flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: palette.segmentBg, alignSelf: 'flex-start' }}>
          {([['reward', 'Delivered buyers'], ['plain', 'Everyone else']] as const).map(([key, label]) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: version === key }}
              onPress={() => setVersion(key)}
              style={{ height: 32, paddingHorizontal: 12, borderRadius: 9, justifyContent: 'center', backgroundColor: version === key ? palette.card : 'transparent' }}
            >
              <Text style={{ color: version === key ? palette.text : palette.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={{ borderRadius: 16, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.inset, padding: 12, gap: 2 }}>
        <Text style={{ color: palette.faint, fontSize: 12.5 }}>From {store}</Text>
        <Text style={{ color: palette.text, fontSize: 14.5, fontWeight: '600' }}>{subject}</Text>
      </View>
      <View style={{ borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#ECECEC', padding: 22, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {storeLogo ? (
            <Image source={{ uri: storeLogo }} style={{ width: 36, height: 36, borderRadius: 10 }} resizeMode="cover" />
          ) : (
            <View style={{ width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F2EA' }}>
              <Text style={{ color: '#4A4B40', fontSize: 15, fontWeight: '700' }}>{store.charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <Text style={{ color: '#111111', fontSize: 15, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{store}</Text>
        </View>
        <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, height: 24, borderRadius: 12, justifyContent: 'center', backgroundColor: showReward ? 'rgba(194,209,48,0.24)' : '#F0F0F0' }}>
          <Text style={{ color: showReward ? '#3F4A08' : '#4A4A4A', fontSize: 12, fontWeight: '600' }}>{showReward ? `${amount} off` : 'Your orders'}</Text>
        </View>
        <Text style={{ color: '#111111', fontSize: 21, fontWeight: '700', letterSpacing: -0.3 }}>{headline}</Text>
        <Text style={{ color: '#4A4A4A', fontSize: 14.5, lineHeight: 21 }}>{intro}</Text>
        <View style={{ alignSelf: 'flex-start', height: 42, paddingHorizontal: 18, borderRadius: 10, justifyContent: 'center', backgroundColor: '#111111' }}>
          <Text style={{ color: '#FFFFFF', fontSize: 14.5, fontWeight: '600' }}>See my orders</Text>
        </View>
        <View style={{ gap: 8, paddingTop: 4 }}>
          <Text style={{ color: '#111111', fontSize: 14, fontWeight: '600' }}>What you get</Text>
          {lines.map((line) => (
            <Text key={line} style={{ color: '#333333', fontSize: 14 }}>{line}</Text>
          ))}
        </View>
        <View style={{ height: 1, backgroundColor: '#F0F0F0' }} />
        <Text style={{ color: '#8A8A8A', fontSize: 12.5, lineHeight: 18 }}>
          You&apos;re getting this because you bought from {store}. They&apos;ll only send it once.
        </Text>
        <Text style={{ color: '#8A8A8A', fontSize: 12.5, textDecorationLine: 'underline' }}>Don&apos;t email me about this</Text>
      </View>
      <Text style={{ color: palette.faint, fontSize: 13, lineHeight: 19 }}>
        {reward
          ? `Buyers with a delivered order get the ${amount} version. Buyers with more than ₦500 of Fyll Credit at your store also see their credit.`
          : 'Switch on the shopper reward in your storefront settings and buyers with a delivered order get ₦1,000 off their next order. Buyers with more than ₦500 of Fyll Credit at your store also see their credit.'}
      </Text>
    </View>
  );
}
