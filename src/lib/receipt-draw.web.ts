import { Asset } from 'expo-asset';
import { buildQrMatrix, QR_QUIET_ZONE } from '@/lib/qr';
import type { ReceiptSpec } from '@/lib/receipt-image';

// Web: the receipt drawn straight onto a canvas, following Fyll Pay's PDF receipt (plain white page,
// 32 side padding, 52 store logo, 92 QR, ink fyll | Pay at the bottom). 390 wide, drawn at 3x: 1170 px.
// Fixed colours: the paper stays white in dark mode.

const wordmarkAsset = require('../../assets/fyll-ink.png');

const WIDTH = 390;
const SCALE = 3;
const PAD = 32;
const INK = '#1E1E1E';
const LABEL = '#6B6C63';
const ITEM = '#55564E';
const RULE = '#DCDCD2';
const PILL_BG = '#ECF0B3';
const PILL_INK = '#3B400C';
const LOGO_RULE = '#D7D9CF';

const FALLBACK = '"Helvetica Neue", Arial, sans-serif';
const sans = (weight: 400 | 500 | 600) =>
  `${weight === 600 ? 'PublicSans_600SemiBold' : weight === 500 ? 'PublicSans_500Medium' : 'PublicSans_400Regular'}, ${FALLBACK}`;
const DISPLAY = `BricolageGrotesque_600SemiBold, ${FALLBACK}`;

const loadImage = (uri: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const image = new (globalThis as any).Image() as HTMLImageElement;
    // A store logo without CORS headers fails to load here (and we fall back to its first letter)
    // instead of tainting the canvas, which would stop it saving.
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = uri;
  });

const assetUri = (asset: unknown) => (typeof asset === 'string' ? asset : Asset.fromModule(asset as number).uri);

const wrap = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number) => {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
};

const dashed = (ctx: CanvasRenderingContext2D, y: number) => {
  ctx.save();
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(PAD, y + 0.5);
  ctx.lineTo(WIDTH - PAD, y + 0.5);
  ctx.stroke();
  ctx.restore();
};

const roundedRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const drawQr = (ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number) => {
  let matrix: boolean[][];
  try {
    matrix = buildQrMatrix(value, 'M');
  } catch {
    return;
  }
  const total = matrix.length + QR_QUIET_ZONE * 2;
  const unit = size / total;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = INK;
  matrix.forEach((row, r) => row.forEach((on, c) => {
    if (on) ctx.fillRect(x + (c + QR_QUIET_ZONE) * unit, y + (r + QR_QUIET_ZONE) * unit, unit + 0.02, unit + 0.02);
  }));
};

export async function drawReceiptImage(spec: ReceiptSpec, formatMoney: (value: number) => string): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  await Promise.all(
    ['400 14px PublicSans_400Regular', '500 14px PublicSans_500Medium', '600 14px PublicSans_600SemiBold', '600 42px BricolageGrotesque_600SemiBold']
      .map((font) => (document as any).fonts?.load?.(font).catch(() => undefined)),
  );
  const [logo, wordmark] = await Promise.all([
    spec.logoUrl ? loadImage(spec.logoUrl) : Promise.resolve(null),
    loadImage(assetUri(wordmarkAsset)),
  ]);

  // Drawn on a tall canvas first, then cropped to the height the content needs.
  const draft = document.createElement('canvas');
  draft.width = WIDTH * SCALE;
  draft.height = 2400 * SCALE;
  const ctx = draft.getContext('2d');
  if (!ctx) return null;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, WIDTH, 2400);
  ctx.textBaseline = 'alphabetic';
  const center = WIDTH / 2;
  const inner = WIDTH - PAD * 2;
  let y = 36;

  // Store logo: contained in a 52 circle with a light outline, or the first letter on a dark circle.
  const r = 26;
  ctx.save();
  ctx.beginPath();
  ctx.arc(center, y + r, r, 0, Math.PI * 2);
  if (logo) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();
    const box = 40;
    const ratio = Math.min(box / logo.width, box / logo.height);
    const w = logo.width * ratio;
    const h = logo.height * ratio;
    ctx.drawImage(logo, center - w / 2, y + r - h / 2, w, h);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(center, y + r, r - 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = RULE;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 18px ${sans(600)}`;
    ctx.textAlign = 'center';
    ctx.fillText((spec.businessName.trim()[0] ?? 'F').toUpperCase(), center, y + r + 6.5);
  }
  y += r * 2 + 14;

  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = `600 15px ${sans(600)}`;
  ctx.fillText(spec.businessName, center, y + 15);
  y += 21 + 8;

  const amountText = formatMoney(spec.amount);
  const amountSize = Math.min(42, Math.floor(450 / Math.max(1, amountText.length)));
  ctx.font = `600 ${amountSize}px ${DISPLAY}`;
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '-1.2px';
  ctx.fillText(amountText, center, y + amountSize * 0.92);
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '0px';
  y += 48 + 12;

  // "✓ Paid · confirmed by {business}"
  const pillText = spec.pill ?? `Paid · confirmed by ${spec.businessName}`;
  ctx.font = `600 12.5px ${sans(600)}`;
  const pillTextWidth = Math.min(ctx.measureText(pillText).width, inner - 12 * 2 - 13 - 6);
  const pillWidth = 12 + 13 + 6 + pillTextWidth + 12;
  const pillX = center - pillWidth / 2;
  roundedRect(ctx, pillX, y, pillWidth, 28, 14);
  ctx.fillStyle = PILL_BG;
  ctx.fill();
  ctx.strokeStyle = PILL_INK;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pillX + 12 + 2, y + 14.5);
  ctx.lineTo(pillX + 12 + 5.2, y + 17.5);
  ctx.lineTo(pillX + 12 + 11, y + 10.5);
  ctx.stroke();
  ctx.fillStyle = PILL_INK;
  ctx.textAlign = 'left';
  ctx.fillText(pillText, pillX + 12 + 13 + 6, y + 18.5, pillTextWidth);
  y += 28 + 22;

  dashed(ctx, y);
  y += 9;

  // Paid by / Date / Method / Order / Receipt no.
  const rows: [string, string][] = [
    [spec.paidByLabel ?? 'Paid by', spec.paidBy],
    ['Date', spec.date],
    ['Method', spec.method],
    ...(spec.orderNumber ? [['Order', spec.orderNumber] as [string, string]] : []),
    ['Receipt no.', spec.receiptNo],
  ];
  rows.forEach(([label, value]) => {
    ctx.font = `400 13.5px ${sans(400)}`;
    const labelWidth = ctx.measureText(label).width;
    ctx.font = `600 13.5px ${sans(600)}`;
    const valueLines = wrap(ctx, value, inner - labelWidth - 20);
    y += 7;
    ctx.textAlign = 'left';
    ctx.fillStyle = LABEL;
    ctx.font = `400 13.5px ${sans(400)}`;
    ctx.fillText(label, PAD, y + 14);
    ctx.textAlign = 'right';
    ctx.fillStyle = INK;
    ctx.font = `600 13.5px ${sans(600)}`;
    valueLines.forEach((line, index) => ctx.fillText(line, WIDTH - PAD, y + 14 + index * 19));
    y += valueLines.length * 19 + 7;
  });
  y += 8;
  dashed(ctx, y);
  y += 9;

  // The bill's lines, then the total.
  spec.lines.forEach((line) => {
    ctx.font = `400 14px ${sans(400)}`;
    const amount = line.amount === null ? '' : formatMoney(line.amount);
    const amountWidth = amount ? ctx.measureText(amount).width + 16 : 0;
    const labelLines = wrap(ctx, line.label, inner - amountWidth);
    y += 5;
    ctx.fillStyle = ITEM;
    ctx.textAlign = 'left';
    labelLines.forEach((text, index) => ctx.fillText(text, PAD, y + 15 + index * 20));
    if (amount) {
      ctx.textAlign = 'right';
      ctx.fillText(amount, WIDTH - PAD, y + 15);
    }
    y += labelLines.length * 20 + 5;
  });
  y += 8;
  ctx.fillStyle = INK;
  ctx.font = `600 15.5px ${sans(600)}`;
  ctx.textAlign = 'left';
  ctx.fillText(spec.totalLabel ?? 'Total paid', PAD, y + 16);
  ctx.textAlign = 'right';
  ctx.fillText(formatMoney(spec.amount), WIDTH - PAD, y + 16);
  y += 22;
  // Credit receipts: what they owe after this, and by when.
  if (spec.afterTotal?.length) {
    y += 10;
    dashed(ctx, y);
    y += 6;
    spec.afterTotal.forEach(([label, value], index) => {
      y += 7;
      const strong = index === 0;
      ctx.textAlign = 'left';
      ctx.fillStyle = strong ? INK : LABEL;
      ctx.font = strong ? `600 15px ${sans(600)}` : `400 13.5px ${sans(400)}`;
      ctx.fillText(label, PAD, y + 15);
      ctx.textAlign = 'right';
      ctx.fillStyle = INK;
      ctx.font = strong ? `600 15px ${sans(600)}` : `600 13.5px ${sans(600)}`;
      ctx.fillText(value, WIDTH - PAD, y + 15);
      y += 20 + 7;
    });
  }
  y += 26;

  // QR to the live receipt, so anyone can check it's real. Credit receipts have no live page to check.
  if (spec.verifyUrl) {
  const qr = 92;
  drawQr(ctx, spec.verifyUrl, PAD - 6, y, qr);
  const textX = PAD + qr + 10;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `600 13px ${sans(600)}`;
  ctx.fillText('Scan to verify', textX, y + qr / 2 - 6);
  ctx.fillStyle = ITEM;
  ctx.font = `400 12.5px ${sans(400)}`;
  ctx.fillText('Or open', textX, y + qr / 2 + 13);
  ctx.fillText(spec.verifyUrl.replace(/^https?:\/\//, ''), textX, y + qr / 2 + 31, WIDTH - PAD - textX);
  y += qr + 30;
  }

  // fyll | Pay, ink, centred. Proportions from Fyll Pay's Logo for height h.
  const h = 18;
  const markW = 1.765 * h;
  const gap = 0.42 * h;
  ctx.font = `500 ${1.12 * h}px ${sans(500)}`;
  const brand = spec.brand ?? 'Pay';
  const payW = ctx.measureText(brand).width;
  const lockupW = markW + gap + 1 + gap + payW;
  let x = center - lockupW / 2;
  if (wordmark) ctx.drawImage(wordmark, x, y, markW, h);
  x += markW + gap;
  ctx.fillStyle = LOGO_RULE;
  ctx.fillRect(x, y, 1, h);
  x += 1 + gap;
  ctx.fillStyle = LABEL;
  ctx.textAlign = 'left';
  ctx.fillText(brand, x, y + h * 0.82);
  y += h + 34;

  const out = document.createElement('canvas');
  out.width = WIDTH * SCALE;
  out.height = Math.ceil(y * SCALE);
  const outCtx = out.getContext('2d');
  if (!outCtx) return null;
  outCtx.drawImage(draft, 0, 0);
  return new Promise<Blob | null>((resolve) => out.toBlob((blob) => resolve(blob), 'image/png'));
}
