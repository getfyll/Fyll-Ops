// A payment link's bill is the free text staff paste from the DM ("2x Gold hoop earrings  8,500").
// Shared by the staff composer (social-checkout/new.tsx) and the customer bill page (checkout.tsx)
// so both read the same lines.

export type BillLine = { qty: number | null; name: string; amount: number };

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const amountPattern = (currencySymbol: string) => {
  const symbol = currencySymbol.trim();
  return new RegExp(`^(?:(\\d+)\\s*[x×]\\s*)?(.+?)[\\s:–-]+(?:${symbol ? `${escapeRegExp(symbol)}|` : ''}₦)?\\s*([\\d,]+(?:\\.\\d+)?)\\s*$`, 'i');
};

const parseLine = (line: string, pattern: RegExp): BillLine | null => {
  const match = line.match(pattern);
  if (!match) return null;
  const unit = Number(match[3].replace(/,/g, ''));
  if (!Number.isFinite(unit) || unit <= 0) return null;
  const qty = match[1] ? Number(match[1]) : null;
  return { qty, name: match[2].trim(), amount: unit * (qty ?? 1) };
};

/** Lines with a trailing price; quantity is optional ("Delivery Lekki 5,000"). Other lines are ignored. */
export function parseBill(text: string, currencySymbol: string): BillLine[] {
  return splitBillNote(text, currencySymbol).lines;
}

/** The priced lines, plus whatever else the seller wrote (kept as a note to the customer). */
export function splitBillNote(text: string, currencySymbol: string): { lines: BillLine[]; note: string } {
  const pattern = amountPattern(currencySymbol);
  const lines: BillLine[] = [];
  const noteParts: string[] = [];
  text
    .split('\n')
    .map((raw) => raw.trim())
    .filter(Boolean)
    .forEach((raw) => {
      const line = parseLine(raw, pattern);
      if (line) lines.push(line);
      else noteParts.push(raw);
    });
  return { lines, note: noteParts.join('\n') };
}
