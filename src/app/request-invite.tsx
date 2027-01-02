import React, { useState } from 'react';
import { Linking, Platform, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { ArrowUpRight, Check, ChevronLeft, FileText, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { AuthField, AuthHeader, AuthPrimaryButton, AuthShell } from '@/components/auth/AuthShell';
import { FYLL_LIME, FYLL_LIME_INK, usePaymentsPalette } from '@/components/payments/payments-ui';
import { supabase } from '@/lib/supabase';

const AUTH_HERO_LOCAL_URI = '/images/auth-hero.png';
const AUTH_HERO_FALLBACK_URI = 'https://images.unsplash.com/photo-1623177579166-7029cf1d4d7e?auto=format&fit=crop&w=2000&q=80';

const noWebOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as object) : null;

// The free tools a business can use to write a missing policy (public/landing/tools).
const REFUND_TOOL_URL = 'https://fyll.app/tools/refund-policy-generator';
const DELIVERY_TOOL_URL = 'https://fyll.app/tools/delivery-policy-generator';
// Files go to a private bucket only Fyll admins can read (migration 20270102120000).
const FILES_BUCKET = 'invitation-request-files';
const MAX_FILE_BYTES = 10 * 1024 * 1024;

type Answer = boolean | null;
type PolicyKey = 'refund' | 'return' | 'delivery';
type EvidenceKind = 'link' | 'text' | 'file' | 'same_as_refund';
type PickedFile = { uri: string; name: string; mimeType?: string | null; size?: number | null };
type EvidenceDraft = { kind: EvidenceKind; link: string; text: string; file: PickedFile | null };
// What is saved for each policy in invitation_requests.policy_evidence.
type SavedEvidence = { kind: EvidenceKind; value: string; name?: string };

const emptyEvidence = (): EvidenceDraft => ({ kind: 'link', link: '', text: '', file: null });

const POLICY_NAMES: Record<PolicyKey, string> = { refund: 'Refund policy', return: 'Return policy', delivery: 'Delivery policy' };

// Ask for access to Fyll Ops. First a short check (selling, policies, Instagram or TikTok): anyone who
// doesn't meet it gets the answer straight away, with the free tools to fix it and Fyll Lite to start
// now. Only businesses that meet it see the form, where they share their policies for review.
export default function RequestInviteScreen() {
  const router = useRouter();
  const palette = usePaymentsPalette();
  const { width } = useWindowDimensions();
  const isWide = Platform.OS === 'web' && width >= 1200;

  const [heroUri, setHeroUri] = useState<string>(AUTH_HERO_LOCAL_URI);
  const [step, setStep] = useState<'check' | 'not_yet' | 'details' | 'sent'>('check');

  const [selling, setSelling] = useState<Answer>(null);
  const [refundPolicy, setRefundPolicy] = useState<Answer>(null);
  const [returnPolicy, setReturnPolicy] = useState<Answer>(null);
  const [deliveryPolicy, setDeliveryPolicy] = useState<Answer>(null);
  const [hasSocial, setHasSocial] = useState<Answer>(null);

  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [businessName, setBusinessName] = useState<string>('');
  const [onInstagram, setOnInstagram] = useState<boolean>(false);
  const [onTikTok, setOnTikTok] = useState<boolean>(false);
  const [instagramHandle, setInstagramHandle] = useState<string>('');
  const [tiktokHandle, setTiktokHandle] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [evidence, setEvidence] = useState<Record<PolicyKey, EvidenceDraft>>({
    refund: emptyEvidence(),
    return: emptyEvidence(),
    delivery: emptyEvidence(),
  });
  const [messageFocused, setMessageFocused] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const fail = (text: string) => {
    setError(text);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };

  // Store handles the same way every time: one leading @, no spaces. A pasted profile link works too.
  const cleanHandle = (value: string) => {
    const bare = value.trim()
      .replace(/^https?:\/\/(www\.)?(instagram\.com|tiktok\.com)\//i, '')
      .replace(/[/?#].*$/, '')
      .replace(/^@+/, '')
      .replace(/\s+/g, '');
    return bare ? `@${bare}` : '';
  };

  const updateEvidence = (key: PolicyKey, patch: Partial<EvidenceDraft>) => {
    setEvidence((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
    setError('');
  };

  // ── Step 1: the check ─────────────────────────────────────────────────────
  const checkRows: { key: string; question: string; value: Answer; set: (value: boolean) => void }[] = [
    { key: 'selling', question: 'Are you already selling to customers?', value: selling, set: setSelling },
    { key: 'refund', question: 'Do you have a written refund policy?', value: refundPolicy, set: setRefundPolicy },
    { key: 'return', question: 'Do you have a written return policy?', value: returnPolicy, set: setReturnPolicy },
    { key: 'delivery', question: 'Do you have a written delivery policy?', value: deliveryPolicy, set: setDeliveryPolicy },
    { key: 'social', question: 'Does your business have an Instagram or TikTok page?', value: hasSocial, set: setHasSocial },
  ];

  const handleCheck = () => {
    if (checkRows.some((row) => row.value === null)) {
      fail('Please answer every question');
      return;
    }
    setError('');
    const eligible = checkRows.every((row) => row.value === true);
    void Haptics.notificationAsync(eligible ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
    setStep(eligible ? 'details' : 'not_yet');
  };

  // ── Step 2: details and policies ──────────────────────────────────────────
  const uploadFile = async (folder: string, key: PolicyKey, file: PickedFile) => {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').slice(-80) || 'policy';
    const path = `requests/${folder}/${key}-${safeName}`;
    const response = await fetch(file.uri);
    if (!response.ok) throw new Error(`Could not read your ${POLICY_NAMES[key].toLowerCase()} file`);
    const blob = await response.blob();
    const { error: uploadError } = await supabase.storage.from(FILES_BUCKET).upload(path, blob, {
      upsert: false,
      contentType: file.mimeType ?? blob.type ?? undefined,
    });
    if (uploadError) throw new Error(`Could not upload your ${POLICY_NAMES[key].toLowerCase()}. Try a link or paste it instead.`);
    return path;
  };

  const pickFile = async (key: PolicyKey) => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/*', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || result.assets.length === 0) return;
    const [asset] = result.assets;
    if ((asset.size ?? 0) > MAX_FILE_BYTES) {
      fail('That file is over 10 MB. Try a smaller file, a link, or paste the policy instead.');
      return;
    }
    updateEvidence(key, { file: { uri: asset.uri, name: asset.name, mimeType: asset.mimeType, size: asset.size } });
  };

  const evidenceMissing = (key: PolicyKey) => {
    const draft = evidence[key];
    if (draft.kind === 'same_as_refund') return false;
    if (draft.kind === 'link') return !/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}/i.test(draft.link.trim());
    if (draft.kind === 'text') return draft.text.trim().length < 40;
    return !draft.file;
  };

  const handleSubmit = async () => {
    if (!fullName.trim() || !email.trim() || !businessName.trim() || !message.trim()) {
      fail('Please fill in your name, email, business name, and message');
      return;
    }
    if (!email.includes('@')) {
      fail('Invalid email address');
      return;
    }
    if (!onInstagram && !onTikTok) {
      fail('Pick Instagram or TikTok, and add your handle');
      return;
    }
    if (onInstagram && !cleanHandle(instagramHandle)) {
      fail('Add your Instagram handle, or untick Instagram');
      return;
    }
    if (onTikTok && !cleanHandle(tiktokHandle)) {
      fail('Add your TikTok handle, or untick TikTok');
      return;
    }
    const missing = (['refund', 'return', 'delivery'] as const).filter(evidenceMissing);
    if (missing.length > 0) {
      const first = evidence[missing[0]];
      fail(first.kind === 'text'
        ? `Paste the full ${POLICY_NAMES[missing[0]].toLowerCase()} (a few sentences at least)`
        : first.kind === 'file'
          ? `Upload your ${POLICY_NAMES[missing[0]].toLowerCase()}`
          : `Add a working link to your ${POLICY_NAMES[missing[0]].toLowerCase()}`);
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const folder = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const saved: Partial<Record<PolicyKey, SavedEvidence>> = {};
      for (const key of ['refund', 'return', 'delivery'] as const) {
        const draft = evidence[key];
        if (draft.kind === 'same_as_refund') saved[key] = { kind: 'same_as_refund', value: '' };
        else if (draft.kind === 'link') {
          const link = draft.link.trim();
          saved[key] = { kind: 'link', value: /^https?:\/\//i.test(link) ? link : `https://${link}` };
        } else if (draft.kind === 'text') saved[key] = { kind: 'text', value: draft.text.trim().slice(0, 15000) };
        else if (draft.file) saved[key] = { kind: 'file', value: await uploadFile(folder, key, draft.file), name: draft.file.name };
      }

      const instagram = onInstagram ? cleanHandle(instagramHandle) : null;
      const tiktok = onTikTok ? cleanHandle(tiktokHandle) : null;
      const { error: rpcError } = await supabase.rpc('submit_invitation_request', {
        full_name_input: fullName.trim(),
        email_input: email.trim(),
        business_name_input: businessName.trim(),
        message_input: message.trim(),
        refund_policy_input: true,
        return_policy_input: true,
        delivery_policy_input: true,
        instagram_handle_input: instagram,
        tiktok_handle_input: tiktok,
        already_selling_input: true,
        policy_evidence_input: saved,
      });
      if (rpcError) throw rpcError;

      supabase.functions.invoke('send-invite-request-notification', {
        body: {
          fullName: fullName.trim(),
          email: email.trim(),
          businessName: businessName.trim(),
          message: message.trim(),
          refundPolicy: true,
          returnPolicy: true,
          deliveryPolicy: true,
          instagramHandle: instagram ?? '',
          tiktokHandle: tiktok ?? '',
          policyEvidence: saved,
        },
      }).catch((notifyError) => {
        console.warn('Invitation request notification failed (non-fatal):', notifyError);
      });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStep('sent');
    } catch (err) {
      console.error('Invitation request failed:', err);
      fail((err as { message?: string })?.message ?? 'Could not send your request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Shared pieces ─────────────────────────────────────────────────────────
  const label = (text: string, optional = false) => (
    <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>
      {text}
      {optional ? <Text style={{ color: palette.faint, fontWeight: '400' }}>  optional</Text> : null}
    </Text>
  );
  const inputText = { flex: 1, color: palette.text, fontSize: 16 } as const;

  const hero = {
    uri: heroUri,
    onError: () => {
      if (heroUri !== AUTH_HERO_FALLBACK_URI) setHeroUri(AUTH_HERO_FALLBACK_URI);
    },
    title: 'Get early access.',
    body: 'Fyll Ops is invite-only while we grow. Answer five quick questions to see if your business is ready.',
    chips: ['Orders & stock', 'Payments', 'Team collaboration'],
  };

  const logInLink = (
    <Pressable onPress={() => router.replace('/login')} className="active:opacity-70">
      <Text style={{ color: palette.muted, fontSize: 14 }}>
        Have an invite code? <Text style={{ color: palette.limeOnSurface, fontWeight: '600' }}>Log in</Text>
      </Text>
    </Pressable>
  );

  const backButton = (onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress}
      className="w-10 h-10 rounded-full items-center justify-center mb-6 active:opacity-50"
      style={{ backgroundColor: palette.softFill }}
    >
      <ChevronLeft size={20} color={palette.text} strokeWidth={2} />
    </Pressable>
  );

  const errorBox = error ? (
    <View style={{ padding: 14, borderRadius: 14, backgroundColor: palette.dangerBg, borderWidth: 1, borderColor: palette.dangerBorder }}>
      <Text accessibilityRole="alert" style={{ color: palette.danger, fontSize: 13.5, lineHeight: 19 }}>{error}</Text>
    </View>
  ) : null;

  const pill = (text: string, selected: boolean, onPress: () => void, flex = false) => (
    <Pressable
      key={text}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{ flex: flex ? 1 : undefined, flexShrink: flex ? 1 : 0, minWidth: flex ? 0 : 64, paddingHorizontal: flex ? 14 : 22, height: 40, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: selected ? FYLL_LIME : 'transparent', borderWidth: selected ? 0 : 1, borderColor: palette.outline }}
    >
      {selected && flex ? <Check size={13} color={FYLL_LIME_INK} strokeWidth={3} /> : null}
      <Text numberOfLines={flex ? 1 : undefined} style={{ color: selected ? FYLL_LIME_INK : palette.textSoft, fontSize: 13, fontWeight: '600', flexShrink: 0 }}>{text}</Text>
    </Pressable>
  );

  // ── Sent ──────────────────────────────────────────────────────────────────
  if (step === 'sent') {
    const first = fullName.trim().split(/\s+/)[0];
    return (
      <AuthShell isWide={isWide} hero={hero}>
        <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: FYLL_LIME, marginBottom: 22 }}>
          <Check size={28} color={FYLL_LIME_INK} strokeWidth={3} />
        </View>
        <AuthHeader
          title="Request sent."
          subtitle={`Thanks${first ? `, ${first}` : ''}. We'll read your policies and reply to ${email.trim()}, usually within two working days. While you wait, you can use Fyll Lite for free.`}
        />
        <View style={{ gap: 12 }}>
          <AuthPrimaryButton label="Start with Fyll Lite" onPress={() => router.replace('/get-started')} />
          <Pressable onPress={() => router.replace('/start')} className="active:opacity-60" style={{ alignSelf: 'center', paddingVertical: 8 }}>
            <Text style={{ color: palette.muted, fontSize: 14, fontWeight: '500' }}>Back to start</Text>
          </Pressable>
        </View>
      </AuthShell>
    );
  }

  // ── Not yet ───────────────────────────────────────────────────────────────
  if (step === 'not_yet') {
    const todo: { key: string; title: string; body: string; link?: { label: string; url: string } }[] = [];
    if (selling === false) {
      todo.push({ key: 'selling', title: 'Start selling first', body: 'Fyll Ops is for businesses that already have customers. Fyll Lite below is a free way to take your first orders and payments.' });
    }
    if (refundPolicy === false || returnPolicy === false) {
      const which = refundPolicy === false && returnPolicy === false ? 'refund and return policy' : refundPolicy === false ? 'refund policy' : 'return policy';
      todo.push({ key: 'refund', title: `Write your ${which}`, body: 'Our free generator writes one for you in a few minutes. Put it in your bio or send it to customers before they pay.', link: { label: 'Free refund and returns policy generator', url: REFUND_TOOL_URL } });
    }
    if (deliveryPolicy === false) {
      todo.push({ key: 'delivery', title: 'Write your delivery policy', body: 'Say where you deliver, how long it takes and what it costs. The free generator does the writing.', link: { label: 'Free delivery policy generator', url: DELIVERY_TOOL_URL } });
    }
    if (hasSocial === false) {
      todo.push({ key: 'social', title: 'Set up an Instagram or TikTok page', body: 'Post your products there so customers, and we, can see your business.' });
    }

    return (
      <AuthShell isWide={isWide} hero={hero} topRight={logInLink}>
        {backButton(() => setStep('check'))}
        <AuthHeader
          title="Not yet, but you're close."
          subtitle="Fyll Ops invites businesses that have their policies in place and a page where they sell. Here is what to do, then check again."
        />
        <View style={{ gap: 18 }}>
          <View style={{ borderRadius: 18, backgroundColor: palette.softFill, paddingHorizontal: 16 }}>
            {todo.map((item, index) => (
              <View key={item.key} style={{ paddingVertical: 16, gap: 6, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: palette.hairline }}>
                <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{item.title}</Text>
                <Text style={{ color: palette.textSoft, fontSize: 13.5, lineHeight: 20 }}>{item.body}</Text>
                {item.link ? (
                  <Pressable onPress={() => { void Linking.openURL(item.link!.url); }} className="active:opacity-60" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                    <Text style={{ color: palette.limeOnSurface, fontSize: 14, fontWeight: '600' }}>{item.link.label}</Text>
                    <ArrowUpRight size={15} color={palette.limeOnSurface} strokeWidth={2.2} />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </View>

          <View style={{ borderRadius: 18, borderWidth: 1, borderColor: palette.outline, padding: 18, gap: 12 }}>
            <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Start today with Fyll Lite, free</Text>
            <Text style={{ color: palette.textSoft, fontSize: 13.5, lineHeight: 20 }}>
              You don't have to wait. Fyll Lite lets you make bills, payment links and receipts, collect payments by bank transfer, and give your business a more professional look. No approval needed.
            </Text>
            <AuthPrimaryButton label="Start with Fyll Lite" onPress={() => router.replace('/get-started')} />
          </View>

          <Pressable onPress={() => setStep('check')} className="active:opacity-60" style={{ alignSelf: 'center', paddingVertical: 6 }}>
            <Text style={{ color: palette.muted, fontSize: 14, fontWeight: '500' }}>
              Sorted it? <Text style={{ color: palette.limeOnSurface, fontWeight: '600' }}>Check again</Text>
            </Text>
          </Pressable>
        </View>
      </AuthShell>
    );
  }

  // ── Check ─────────────────────────────────────────────────────────────────
  if (step === 'check') {
    return (
      <AuthShell isWide={isWide} hero={hero} topRight={logInLink}>
        {backButton(() => router.replace('/start'))}
        <AuthHeader title="Request an invitation." subtitle="Five quick questions first. You'll know straight away if your business is ready for Fyll Ops." />
        <View style={{ gap: 18 }}>
          <View style={{ borderRadius: 18, backgroundColor: palette.softFill, paddingHorizontal: 16 }}>
            {checkRows.map((row, index) => (
              <View
                key={row.key}
                style={{ minHeight: 62, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: palette.hairline }}
              >
                <Text style={{ flex: 1, color: palette.textSoft, fontSize: 14, lineHeight: 20 }}>{row.question}</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {([true, false] as const).map((answer) => pill(answer ? 'Yes' : 'No', row.value === answer, () => { row.set(answer); setError(''); }))}
                </View>
              </View>
            ))}
          </View>
          {errorBox}
          <AuthPrimaryButton label="Check my answers" onPress={handleCheck} />
        </View>
      </AuthShell>
    );
  }

  // ── Details ───────────────────────────────────────────────────────────────
  const renderEvidence = (key: PolicyKey) => {
    const draft = evidence[key];
    const kinds: { kind: EvidenceKind; name: string }[] = [
      { kind: 'link', name: 'Link' },
      { kind: 'text', name: 'Type it' },
      { kind: 'file', name: 'Upload' },
      ...(key === 'return' ? [{ kind: 'same_as_refund' as const, name: 'In my refund policy' }] : []),
    ];
    const showError = Boolean(error) && evidenceMissing(key);
    return (
      <View key={key} style={{ gap: 10 }}>
        <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>{POLICY_NAMES[key]}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {kinds.map((option) => pill(option.name, draft.kind === option.kind, () => updateEvidence(key, { kind: option.kind })))}
        </View>
        {draft.kind === 'link' ? (
          <AuthField error={showError}>
            <TextInput
              value={draft.link}
              onChangeText={(link) => updateEvidence(key, { link })}
              placeholder="yourbusiness.com/refunds, a Linktree or Instagram highlight"
              placeholderTextColor={palette.faint}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={inputText}
              selectionColor={palette.text}
            />
          </AuthField>
        ) : draft.kind === 'text' ? (
          <View style={{ minHeight: 120, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 18, borderWidth: 1, backgroundColor: palette.inset, borderColor: showError ? palette.danger : palette.outline }}>
            <TextInput
              value={draft.text}
              onChangeText={(text) => updateEvidence(key, { text })}
              placeholder={`Paste your ${POLICY_NAMES[key].toLowerCase()} here`}
              placeholderTextColor={palette.faint}
              multiline
              textAlignVertical="top"
              style={[{ color: palette.text, fontSize: 15, lineHeight: 22, minHeight: 90 }, noWebOutline]}
              selectionColor={palette.text}
            />
          </View>
        ) : draft.kind === 'file' ? (
          draft.file ? (
            <View style={{ minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: palette.outline, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <FileText size={18} color={palette.textSoft} strokeWidth={2} />
              <Text numberOfLines={1} style={{ flex: 1, color: palette.text, fontSize: 14 }}>{draft.file.name}</Text>
              <Pressable accessibilityLabel="Remove file" onPress={() => updateEvidence(key, { file: null })} hitSlop={8} className="active:opacity-50">
                <X size={18} color={palette.muted} strokeWidth={2} />
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => { void pickFile(key); }}
              className="active:opacity-70"
              style={{ minHeight: 52, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: showError ? palette.danger : palette.outline, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 }}
            >
              <Text style={{ color: palette.textSoft, fontSize: 14, fontWeight: '600' }}>Choose a file</Text>
              <Text style={{ color: palette.faint, fontSize: 12, marginTop: 2 }}>PDF, Word, or a screenshot, up to 10 MB</Text>
            </Pressable>
          )
        ) : (
          <Text style={{ color: palette.faint, fontSize: 12.5 }}>We'll read your returns rules in your refund policy.</Text>
        )}
      </View>
    );
  };

  return (
    <AuthShell isWide={isWide} hero={hero} topRight={logInLink}>
      {backButton(() => setStep('check'))}
      <AuthHeader title="You're a good fit." subtitle="Tell us about your business and share your policies. We read every one before we send an invite." />

      <View style={{ gap: 18 }}>
        <View>
          {label('Full name')}
          <AuthField error={Boolean(error) && !fullName.trim()}>
            <TextInput
              value={fullName}
              onChangeText={(text) => { setFullName(text); setError(''); }}
              placeholder="Your name"
              placeholderTextColor={palette.faint}
              autoCapitalize="words"
              style={inputText}
              selectionColor={palette.text}
            />
          </AuthField>
        </View>

        <View>
          {label('Email address')}
          <AuthField error={Boolean(error) && !email.trim()}>
            <TextInput
              value={email}
              onChangeText={(text) => { setEmail(text); setError(''); }}
              placeholder="you@business.com"
              placeholderTextColor={palette.faint}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={inputText}
              selectionColor={palette.text}
            />
          </AuthField>
        </View>

        <View>
          {label('Business name')}
          <AuthField error={Boolean(error) && !businessName.trim()}>
            <TextInput
              value={businessName}
              onChangeText={(text) => { setBusinessName(text); setError(''); }}
              placeholder="Your business"
              placeholderTextColor={palette.faint}
              autoCapitalize="words"
              style={inputText}
              selectionColor={palette.text}
            />
          </AuthField>
        </View>

        <View>
          {label('Where are you on?')}
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {pill('Instagram', onInstagram, () => { setOnInstagram((value) => !value); setError(''); }, true)}
            {pill('TikTok', onTikTok, () => { setOnTikTok((value) => !value); setError(''); }, true)}
          </View>
          <Text style={{ color: palette.faint, fontSize: 12.5, marginTop: 8 }}>Pick both if you're on both.</Text>
        </View>

        {onInstagram ? (
          <View>
            {label('Instagram handle')}
            <AuthField error={Boolean(error) && !cleanHandle(instagramHandle)}>
              <TextInput
                value={instagramHandle}
                onChangeText={(text) => { setInstagramHandle(text); setError(''); }}
                placeholder="@yourbusiness"
                placeholderTextColor={palette.faint}
                autoCapitalize="none"
                autoCorrect={false}
                style={inputText}
                selectionColor={palette.text}
              />
            </AuthField>
          </View>
        ) : null}

        {onTikTok ? (
          <View>
            {label('TikTok handle')}
            <AuthField error={Boolean(error) && !cleanHandle(tiktokHandle)}>
              <TextInput
                value={tiktokHandle}
                onChangeText={(text) => { setTiktokHandle(text); setError(''); }}
                placeholder="@yourbusiness"
                placeholderTextColor={palette.faint}
                autoCapitalize="none"
                autoCorrect={false}
                style={inputText}
                selectionColor={palette.text}
              />
            </AuthField>
          </View>
        ) : null}

        <View style={{ borderRadius: 18, backgroundColor: palette.softFill, padding: 16, gap: 18 }}>
          <View>
            <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Share your policies</Text>
            <Text style={{ color: palette.faint, fontSize: 12.5, lineHeight: 18, marginTop: 4 }}>Add a link, paste the text, or upload a file. Only the Fyll team sees these.</Text>
          </View>
          {(['refund', 'return', 'delivery'] as const).map(renderEvidence)}
        </View>

        <View>
          {label('Message')}
          <View
            style={{
              minHeight: 110,
              paddingHorizontal: 18,
              paddingVertical: 14,
              borderRadius: 18,
              borderWidth: 1,
              backgroundColor: palette.inset,
              borderColor: error && !message.trim() ? palette.danger : messageFocused ? FYLL_LIME : palette.outline,
            }}
          >
            <TextInput
              value={message}
              onChangeText={(text) => { setMessage(text); setError(''); }}
              onFocus={() => setMessageFocused(true)}
              onBlur={() => setMessageFocused(false)}
              placeholder="What do you sell, and what are you looking to do with Fyll?"
              placeholderTextColor={palette.faint}
              multiline
              textAlignVertical="top"
              style={[{ color: palette.text, fontSize: 16, lineHeight: 23, minHeight: 80 }, noWebOutline]}
              selectionColor={palette.text}
            />
          </View>
        </View>

        {errorBox}

        <AuthPrimaryButton label={isSubmitting ? 'Sending...' : 'Send request'} onPress={handleSubmit} loading={isSubmitting} />
      </View>
    </AuthShell>
  );
}
