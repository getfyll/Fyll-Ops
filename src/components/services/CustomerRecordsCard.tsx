import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { Chip, ErrorLine, Field, ServicesButton, ServicesSheet, SheetBody, TextButton } from '@/components/services/services-ui';
import { BUILT_IN_KINDS, isOverAYearOld, makeRecordKind, recordId, recordKinds, saveVersion, showValue, valueChange, type CustomerRecord, type MeasureUnit, type RecordKind } from '@/lib/customer-records';
import { errorText, useCustomerRecords, useSaveCustomerRecord } from '@/lib/services-api';
import { useSaveServicesSetup, useServicesSetup } from '@/lib/services-setup';
import useAuthStore from '@/lib/state/auth-store';

const shortDate = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// Everything a business has saved about one customer, as simple tables: measurements, hair, nails or its own.
export function CustomerRecordsCard({ customerId }: { customerId: string }) {
  const palette = usePaymentsPalette();
  const query = useCustomerRecords();
  const all = useMemo(() => query.data ?? [], [query.data]);
  const { setup } = useServicesSetup();
  const saveSetup = useSaveServicesSetup();
  // A business that chose its type shows only the one detail it picked in settings.
  const single = Boolean(setup.type);
  const kinds = useMemo(() => recordKinds(all, setup, single), [all, setup, single]);
  const mine = all.filter((record) => record.customerId === customerId && record.versions.length > 0);
  const [picked, setPicked] = useState<string | null>(null);
  const [versionId, setVersionId] = useState<string | null>(null);
  const [unit, setUnit] = useState<MeasureUnit | null>(null);
  const [editing, setEditing] = useState<RecordKind | 'custom' | null>(null);

  const kind: RecordKind | undefined = kinds.find((item) => item.kind === picked) ?? kinds.find((item) => mine.some((record) => record.kind === item.kind)) ?? kinds[0];
  const record = kind ? mine.find((item) => item.kind === kind.kind) : undefined;
  const index = Math.max(0, record?.versions.findIndex((version) => version.id === versionId) ?? 0);
  const version = record?.versions[index];
  const shownUnit = unit ?? record?.versions[0].unit ?? 'in';
  const rows = version && kind ? kind.fields.filter((field) => version.values[field]) : [];
  const choose = (next: string) => { setPicked(next); setVersionId(null); };
  const close = () => setEditing(null);
  // A detail made here is kept for every customer, not just this one. A built-in name turns the built-in one on.
  const keepKind = (made: RecordKind) => {
    const builtIn = BUILT_IN_KINDS.find((item) => item.kind === made.kind);
    // A business that has not picked its type yet already sees every built-in detail and keeps made ones by saving them.
    if (setup.type) saveSetup.mutate((current) => (builtIn
      ? { ...current, details: [...new Set([...current.details, builtIn.kind])] }
      : { ...current, customKinds: [...current.customKinds.filter((item) => item.kind !== made.kind), made] }));
    setEditing(builtIn ? { ...builtIn, fields: [...builtIn.fields] } : made);
  };

  return (
    <View style={{ backgroundColor: palette.card, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: palette.border, gap: 16 }}>
      <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>{single && kind ? kind.name : 'Saved details'}</Text>
      {query.isLoading ? <SkeletonBox width="100%" height={90} /> : query.isError && !query.data ? (
        <View style={{ gap: 6, alignItems: 'flex-start' }}>
          <Text style={{ color: palette.muted, fontSize: 14 }}>Could not load the saved details.</Text>
          <TextButton label="Try again" onPress={() => { void query.refetch(); }} />
        </View>
      ) : (
        <>
          {single ? null : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {kinds.map((item) => <Chip key={item.kind} label={item.name} selected={item.kind === kind?.kind} onPress={() => choose(item.kind)} />)}
            <Chip label="+ Add your own" selected={false} onPress={() => setEditing('custom')} />
          </View>}

          {!kind ? (
            <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>Choose what you save about customers, like their measurements, in More, then Your business type.</Text>
          ) : version ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Text style={{ flex: 1, color: palette.muted, fontSize: 13 }}>{index === 0 ? 'Updated' : 'From'} {shortDate(version.at)}{version.by ? ` by ${version.by}` : ''}</Text>
                {kind.numeric ? <UnitSwitch value={shownUnit} onChange={setUnit} /> : null}
              </View>
              {kind.numeric && isOverAYearOld(record?.versions[0].at) ? <Text style={{ color: palette.warn, fontSize: 13, lineHeight: 18 }}>These are over a year old. Measure again before you cut.</Text> : null}
              <View style={{ borderRadius: 14, borderWidth: 1, borderColor: palette.border, overflow: 'hidden' }}>
                {rows.map((field, rowIndex) => {
                  const change = kind.numeric ? valueChange(field, version, record?.versions[index + 1], shownUnit) : '';
                  return (
                    <View key={field} style={{ flexDirection: 'row', gap: 12, minHeight: 46, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: rowIndex ? 1 : 0, borderTopColor: palette.hairline }}>
                      <Text style={{ flex: 1, color: palette.muted, fontSize: 14 }}>{field}</Text>
                      {change ? <Text style={{ color: palette.faint, fontSize: 13, fontVariant: ['tabular-nums'] }}>{change}</Text> : null}
                      <Text style={{ flexShrink: 1, color: palette.text, fontSize: 15, fontWeight: '500', textAlign: 'right', fontVariant: ['tabular-nums'] }}>{kind.numeric ? `${showValue(version.values[field], version.unit, shownUnit)} ${shownUnit}` : version.values[field]}</Text>
                    </View>
                  );
                })}
              </View>
              {record && record.versions.length > 1 ? (
                <View style={{ gap: 8 }}>
                  <Text style={{ color: palette.muted, fontSize: 13 }}>Past versions</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {record.versions.slice(0, 8).map((item, itemIndex) => <Chip key={item.id} label={itemIndex === 0 ? 'Latest' : shortDate(item.at)} selected={itemIndex === index} onPress={() => setVersionId(item.id)} />)}
                  </View>
                </View>
              ) : null}
            </>
          ) : <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>Nothing saved here yet. Save it once and use it every time they come back.</Text>}
          {kind ? <ServicesButton kind={version ? 'plain' : 'primary'} label={version ? `Update ${kind.name.toLowerCase()}` : `Add ${kind.name.toLowerCase()}`} onPress={() => setEditing(kind)} /> : null}
        </>
      )}
      <ServicesSheet onClose={close}>
        {editing === 'custom' ? <CustomKindForm kinds={kinds} onClose={close} onNext={keepKind} />
          : editing ? <RecordForm key={editing.kind} customerId={customerId} kind={editing} record={mine.find((item) => item.kind === editing.kind)} startUnit={shownUnit} onClose={close} onSaved={() => { choose(editing.kind); close(); }} />
            : null}
      </ServicesSheet>
    </View>
  );
}

function UnitSwitch({ value, onChange }: { value: MeasureUnit; onChange: (unit: MeasureUnit) => void }) {
  const palette = usePaymentsPalette();
  return (
    <View style={{ flexDirection: 'row', borderRadius: 999, padding: 3, backgroundColor: palette.segmentBg }}>
      {(['in', 'cm'] as const).map((unit) => (
        <Pressable key={unit} accessibilityRole="button" accessibilityLabel={unit === 'in' ? 'Inches' : 'Centimetres'} accessibilityState={{ selected: value === unit }} onPress={() => onChange(unit)} hitSlop={6} style={{ height: 32, minWidth: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: value === unit ? palette.inverseBg : 'transparent' }}>
          <Text style={{ color: value === unit ? palette.inverseText : palette.muted, fontSize: 13, fontWeight: '500' }}>{unit}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function CustomKindForm({ kinds, onClose, onNext }: { kinds: RecordKind[]; onClose: () => void; onNext: (kind: RecordKind) => void }) {
  const [name, setName] = useState<string>('');
  const [fields, setFields] = useState<string>('');
  const [problem, setProblem] = useState<string>('');
  const next = () => {
    const result = makeRecordKind(name, fields, kinds);
    if ('error' in result) setProblem(result.error); else onNext(result);
  };
  return (
    <SheetBody title="Add your own" onClose={onClose} footer={<><ErrorLine text={problem} /><ServicesButton label="Next" onPress={next} /></>}>
      <Field label="What is it called?" value={name} onChangeText={setName} placeholder="Like Eyelashes" />
      <Field label="What do you want to save? Put a comma between each" value={fields} onChangeText={setFields} placeholder="Like Curl, Length, Glue used" multiline />
    </SheetBody>
  );
}

function RecordForm({ customerId, kind, record, startUnit, onClose, onSaved }: { customerId: string; kind: RecordKind; record?: CustomerRecord; startUnit: MeasureUnit; onClose: () => void; onSaved: () => void }) {
  const palette = usePaymentsPalette();
  const staff = useAuthStore((s) => s.currentUser?.name);
  const save = useSaveCustomerRecord();
  const latest = record?.versions[0];
  const [unit, setUnit] = useState<MeasureUnit>(startUnit);
  const [extra, setExtra] = useState<string[]>([]);
  const [newRow, setNewRow] = useState<string>('');
  const fields = [...kind.fields, ...extra];
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(kind.fields.map((field) => [field, kind.numeric ? showValue(latest?.values[field], latest?.unit, startUnit) : latest?.values[field] ?? ''])));

  const changeUnit = (next: MeasureUnit) => {
    if (next === unit) return;
    setValues((current) => Object.fromEntries(Object.entries(current).map(([field, value]) => {
      const saved = latest?.values[field];
      // Untouched numbers are read from the saved value again, so flipping back and forth never changes them.
      const untouched = saved && value === showValue(saved, latest?.unit, unit);
      return [field, untouched ? showValue(saved, latest?.unit, next) : showValue(value.replace(',', '.'), unit, next)];
    })));
    setUnit(next);
  };
  const addRow = () => {
    const name = newRow.trim();
    if (name && !fields.some((field) => field.toLowerCase() === name.toLowerCase())) setExtra((current) => [...current, name]);
    setNewRow('');
  };

  return (
    <SheetBody
      title={record ? `Update ${kind.name.toLowerCase()}` : kind.name}
      onClose={onClose}
      footer={(
        <>
          <ErrorLine text={save.isError ? errorText(save.error) : ''} />
          <ServicesButton
            label="Save"
            busy={save.isPending}
            onPress={() => save.mutate({ id: recordId(customerId, kind.kind), build: (current, businessId) => saveVersion({ record: current, businessId, customerId, kind, values, unit, by: staff }) }, { onSuccess: onSaved })}
          />
        </>
      )}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ flex: 1, color: palette.muted, fontSize: 14, lineHeight: 20 }}>{record ? 'Change what is different. The old ones are kept.' : 'Fill in what you need and skip the rest.'}</Text>
        {kind.numeric ? <UnitSwitch value={unit} onChange={changeUnit} /> : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        {fields.map((field) => (
          <View key={field} style={{ flexGrow: 1, flexBasis: kind.numeric ? '44%' : '100%' }}>
            <Field label={field} value={values[field] ?? ''} onChangeText={(value) => setValues((current) => ({ ...current, [field]: value }))} keyboardType={kind.numeric ? 'decimal-pad' : 'default'} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Add another row" value={newRow} onChangeText={setNewRow} placeholder={kind.numeric ? 'Like Neck' : 'Like Allergies'} onSubmitEditing={addRow} /></View>
        <ServicesButton kind="plain" label="Add" onPress={addRow} disabled={!newRow.trim()} />
      </View>
    </SheetBody>
  );
}
