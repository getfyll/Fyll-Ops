// What a business keeps about a customer: body measurements, hair, nails, or anything it names itself.
// Each save adds a dated version, so last year's measurements are still there after an update.
// Stored in the staff-only `customer_records` table, one row per customer and kind.

export type MeasureUnit = 'in' | 'cm';

export interface CustomerRecordVersion {
  id: string;
  at: string;
  by?: string;
  unit?: MeasureUnit; // only for measurements
  values: Record<string, string>;
}

export interface CustomerRecord {
  id: string;
  businessId: string;
  customerId: string;
  kind: string; // 'measurements', 'hair', 'nails' or a slug of the name the business typed
  name: string;
  versions: CustomerRecordVersion[]; // newest first
  updatedAt: string;
}

export interface RecordKind {
  kind: string;
  name: string;
  numeric: boolean;
  fields: string[];
}

const TEMPLATES: RecordKind[] = [
  { kind: 'measurements', name: 'Measurements', numeric: true, fields: ['Bust or chest', 'Waist', 'Hip', 'Shoulder', 'Sleeve', 'Round sleeve', 'Thigh', 'Full length'] },
  { kind: 'hair', name: 'Hair', numeric: false, fields: ['Hair type', 'Length', 'Scalp', 'Usual style', 'Colour used'] },
  { kind: 'nails', name: 'Nails', numeric: false, fields: ['Shape', 'Length', 'Favourite colour', 'Allergies'] },
  { kind: 'dietary', name: 'Dietary', numeric: false, fields: ['Allergies', 'Diet, like vegan or halal', 'Does not eat', 'Spice level', 'Favourite dishes'] },
];

export const BUILT_IN_KINDS: readonly RecordKind[] = TEMPLATES;

const slug = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const recordId = (customerId: string, kind: string) => `${customerId}:${kind}`;

/**
 * The kinds this business uses, each with every extra row it has ever added.
 * `only`: just the kinds in `use.details` (a business that chose its one detail in settings).
 * Otherwise the built-in ones it keeps, the ones it made, and any kind already saved for a customer.
 * With no `use`, every built-in kind is shown.
 */
export const recordKinds = (records: CustomerRecord[], use?: { details: string[]; customKinds: RecordKind[] }, only = false): RecordKind[] => {
  const builtIn = use ? TEMPLATES.filter((template) => use.details.includes(template.kind)) : TEMPLATES;
  const kinds = new Map<string, RecordKind>(builtIn.map((template) => [template.kind, { ...template, fields: [...template.fields] }]));
  use?.customKinds.forEach((kind) => { if (!kinds.has(kind.kind) && (!only || use.details.includes(kind.kind))) kinds.set(kind.kind, { ...kind, fields: [...kind.fields] }); });
  records.forEach((record) => {
    if (only && !kinds.has(record.kind)) return;
    if (!kinds.has(record.kind)) {
      const template = TEMPLATES.find((item) => item.kind === record.kind);
      kinds.set(record.kind, template ? { ...template, fields: [...template.fields] } : { kind: record.kind, name: record.name, numeric: false, fields: [] });
    }
    const entry = kinds.get(record.kind)!;
    record.versions.forEach((version) => {
      Object.keys(version.values).forEach((field) => { if (!entry.fields.includes(field)) entry.fields.push(field); });
    });
  });
  return [...kinds.values()];
};

export const makeRecordKind = (name: string, fieldsText: string, existing: RecordKind[]): RecordKind | { error: string } => {
  const cleanName = name.trim();
  const fields = [...new Set(fieldsText.split(',').map((field) => field.trim()).filter(Boolean))];
  const kind = slug(cleanName);
  if (!kind) return { error: 'Give it a name, like Eyelashes.' };
  if (!fields.length) return { error: 'Add at least one thing to save, like Curl.' };
  if (existing.some((item) => item.kind === kind)) return { error: `You already have ${cleanName}.` };
  return { kind, name: cleanName, numeric: false, fields };
};

const trimNumber = (value: number, places: number) => String(Number(value.toFixed(places)));

/** Shows a saved value in the unit being viewed. Text, and anything that is not a number, is shown as it was typed. */
export const showValue = (value: string | undefined, from: MeasureUnit | undefined, to: MeasureUnit): string => {
  const text = (value ?? '').trim();
  const number = Number(text);
  if (!text || !Number.isFinite(number) || !from || from === to) return text;
  return to === 'cm' ? trimNumber(number * 2.54, 1) : trimNumber(number / 2.54, 2);
};

/** How much a measurement changed since the version before, for example "+1". Empty when nothing can be compared. */
export const valueChange = (field: string, latest: CustomerRecordVersion | undefined, previous: CustomerRecordVersion | undefined, unit: MeasureUnit) => {
  const now = showValue(latest?.values[field], latest?.unit, unit);
  const before = showValue(previous?.values[field], previous?.unit, unit);
  if (!now || !before) return '';
  const change = Number((Number(now) - Number(before)).toFixed(unit === 'cm' ? 1 : 2));
  return !Number.isFinite(change) || change === 0 ? '' : change > 0 ? `+${change}` : `−${Math.abs(change)}`;
};

/** Adds today's version on top. Values left as shown keep their exact saved number, so switching units never drifts. */
export const saveVersion = (input: {
  record?: CustomerRecord;
  businessId: string;
  customerId: string;
  kind: RecordKind;
  values: Record<string, string>;
  unit: MeasureUnit;
  by?: string;
  now?: Date;
}): { record: CustomerRecord } | { error: string } => {
  const { record, kind, unit } = input;
  const now = input.now ?? new Date();
  const latest = record?.versions[0];
  const typed = Object.entries(input.values).map(([field, value]) => [field, value.trim().replace(/,/g, '.')] as const);
  const rawText = new Map(Object.entries(input.values).map(([field, value]) => [field, value.trim()] as const));
  if (kind.numeric) {
    const wrong = typed.filter(([, value]) => value !== '' && !(Number(value) > 0)).map(([field]) => field);
    if (wrong.length) return { error: `Use numbers only for ${wrong.join(', ')}.` };
  }
  if (typed.every(([, value]) => value === '')) return { error: 'Fill in at least one box.' };

  const values: Record<string, string> = {};
  typed.forEach(([field, value]) => {
    if (!kind.numeric) { values[field] = rawText.get(field) ?? ''; return; }
    const saved = latest?.values[field];
    const untouched = saved !== undefined && latest?.unit && value === showValue(saved, latest.unit, unit);
    // Keep one unit for the whole version: the one being typed in, unless nothing but untouched values remain in the old one.
    values[field] = untouched && latest.unit !== unit ? String(unit === 'cm' ? Number(saved) * 2.54 : Number(saved) / 2.54) : untouched ? saved : value;
    if (value === '') values[field] = '';
  });

  const version: CustomerRecordVersion = {
    id: `v-${now.getTime().toString(36)}`,
    at: now.toISOString(),
    ...(input.by ? { by: input.by } : {}),
    ...(kind.numeric ? { unit } : {}),
    values,
  };
  return {
    record: {
      id: recordId(input.customerId, kind.kind),
      businessId: input.businessId,
      customerId: input.customerId,
      kind: kind.kind,
      name: kind.name,
      versions: [version, ...(record?.versions ?? [])],
      updatedAt: now.toISOString(),
    },
  };
};

/** Bodies change: after a year, ask the business to check before cutting. */
export const isOverAYearOld = (at: string | undefined, now = new Date()) => {
  const time = new Date(at ?? '').getTime();
  return Number.isFinite(time) && now.getTime() - time > 365 * 24 * 60 * 60 * 1000;
};
