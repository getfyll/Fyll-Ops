import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, X } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { Card, ServicesPage } from '@/components/services/invoices-ui';
import { Chip, ErrorLine, Field, SavedLine, ServicesButton, TextButton } from '@/components/services/services-ui';
import { LimeToggle } from '@/components/settings/LimeToggle';
import { BUILT_IN_KINDS, makeRecordKind } from '@/lib/customer-records';
import { SERVICES_BUSINESS_TYPES, setupForType, useSaveServicesSetup, useServicesSetup, type ServicesSetup } from '@/lib/services-setup';

// What kind of service business this is, what it saves about each customer, and whether it takes bookings.
// ?first=1 is the first time, opened from Home: saving goes back to Home.
export default function ServicesSetupScreen() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const { setup, isReady } = useServicesSetup();
  const save = useSaveServicesSetup();
  const [draft, setDraft] = useState<ServicesSetup | null>(null);
  const [adding, setAdding] = useState<boolean>(false);
  const [name, setName] = useState<string>('');
  const [fields, setFields] = useState<string>('');
  const [problem, setProblem] = useState<string>('');
  const [saved, setSaved] = useState<boolean>(false);

  useEffect(() => { if (isReady && !draft) setDraft(setup); }, [isReady, setup, draft]);
  // Any change after a save turns the button back into Save.
  useEffect(() => { setSaved(false); }, [draft]);
  const current = draft ?? setup;
  const done = () => (first === '1' || !router.canGoBack() ? router.replace('/(tabs)' as never) : router.back());

  // One detail shows on every customer: picking another replaces it.
  const pickDetail = (kind: string) => setDraft({ ...current, details: [kind] });
  const addOwn = () => {
    const allKinds = [...BUILT_IN_KINDS, ...current.customKinds];
    const result = makeRecordKind(name, fields, allKinds);
    if ('error' in result) { setProblem(result.error); return; }
    setProblem('');
    setDraft({ ...current, customKinds: [...current.customKinds, result], details: [result.kind] });
    setAdding(false); setName(''); setFields('');
  };
  const submit = () => {
    if (!current.type) { setProblem('Pick what kind of business this is.'); return; }
    setProblem('');
    save.mutate(() => current, { onSuccess: () => { if (first === '1') done(); else setSaved(true); }, onError: (error) => setProblem(error instanceof Error && error.message ? error.message : 'That did not save. Try again.') });
  };

  return (
    <ServicesPage
      title={first === '1' ? 'Set up Fyll Services' : 'Your business type'}
      footer={(
        <>
          <ErrorLine text={problem} />
          {saved ? <SavedLine text="Saved. Your changes are in." /> : null}
          <ServicesButton label={first === '1' ? 'Start' : saved ? 'Saved' : 'Save'} Icon={saved ? Check : undefined} onPress={submit} busy={save.isPending} disabled={!isReady || saved} />
        </>
      )}
    >
      <Card title="What kind of business is this?">
        {SERVICES_BUSINESS_TYPES.map((item) => {
          const selected = current.type === item.type;
          return (
            <Pressable
              key={item.type}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => setDraft(setupForType(item.type, current))}
              style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderWidth: 1.5, borderColor: selected ? FYLL_LIME : palette.outline, backgroundColor: selected ? palette.nudgeBg : isHovered(state) ? palette.softFill : 'transparent' })}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{item.title}</Text>
                <Text style={{ color: palette.muted, fontSize: 13 }}>{item.detail}</Text>
              </View>
              <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? FYLL_LIME : 'transparent', borderWidth: selected ? 0 : 1.5, borderColor: palette.outline }}>
                {selected ? <Check size={15} color={FYLL_LIME_INK} strokeWidth={3} /> : null}
              </View>
            </Pressable>
          );
        })}
      </Card>

      <Card title="What you save about each customer">
        <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>Pick one. It shows on every customer’s page, ready to fill in.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {BUILT_IN_KINDS.map((kind) => <Chip key={kind.kind} label={kind.name} selected={current.details.includes(kind.kind)} onPress={() => pickDetail(kind.kind)} />)}
        </View>
        {current.customKinds.map((kind) => (
          <View key={kind.kind} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: palette.hairline }}>
            <Pressable accessibilityRole="radio" accessibilityState={{ selected: current.details.includes(kind.kind) }} onPress={() => pickDetail(kind.kind)} style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: current.details.includes(kind.kind) ? FYLL_LIME : 'transparent', borderWidth: current.details.includes(kind.kind) ? 0 : 1.5, borderColor: palette.outline }}>
              {current.details.includes(kind.kind) ? <Check size={14} color={FYLL_LIME_INK} strokeWidth={3} /> : null}
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '500' }}>{kind.name}</Text>
              <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={2}>{kind.fields.join(', ')}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${kind.name}`} hitSlop={6} onPress={() => setDraft({ ...current, customKinds: current.customKinds.filter((item) => item.kind !== kind.kind), details: current.details.filter((item) => item !== kind.kind) })} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill }}>
              <X size={16} color={palette.text} strokeWidth={2.2} />
            </Pressable>
          </View>
        ))}
        {adding ? (
          <View style={{ gap: 12, paddingTop: 4 }}>
            <Field label="What is it called?" value={name} onChangeText={setName} placeholder="Like Style notes" />
            <Field label="What do you want to save? Put a comma between each" value={fields} onChangeText={setFields} placeholder="Like Favourite colours, Fabric, Fit" multiline />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><ServicesButton kind="plain" label="Cancel" onPress={() => { setAdding(false); setProblem(''); }} /></View>
              <View style={{ flex: 1 }}><ServicesButton label="Add" onPress={addOwn} /></View>
            </View>
          </View>
        ) : <View style={{ alignItems: 'flex-start' }}><TextButton label="+ Add your own" onPress={() => setAdding(true)} /></View>}
        <Text style={{ color: palette.faint, fontSize: 13, lineHeight: 18 }}>Only this one shows on customer pages. Anything saved under another is kept, and shows again if you switch back.</Text>
      </Card>

      <Card title="Bookings">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: palette.text, fontSize: 15, fontWeight: '500' }}>Take bookings with a calendar</Text>
            <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 18 }}>Off keeps it simple: invoices and customers. Turn it on when you want appointments.</Text>
          </View>
          <LimeToggle
            value={current.bookings}
            onValueChange={(value) => setDraft({ ...current, bookings: value })}
            accessibilityLabel="Take bookings with a calendar"
            inactiveColor={palette.isDark ? 'rgba(255,255,255,0.18)' : '#DADADA'}
            inactiveBorderColor={palette.isDark ? 'rgba(255,255,255,0.18)' : '#DADADA'}
            inactiveThumbColor="#FFFFFF"
          />
        </View>
      </Card>
    </ServicesPage>
  );
}
