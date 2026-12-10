// Product (inventory) label HTML: name and variant on top, a Code 128 barcode across the label,
// the code in small type under it. Used by the product label screen and the Fyll Print queue,
// and turned into printer dots for Bluetooth printing.
import { code128Bars, code128Svg } from '@/lib/barcode128';

export interface ProductLabelContent {
  title: string;
  variant?: string;
  price?: string;
  code: string; // what the barcode holds (barcode number, else SKU)
  codeLine: string; // the text printed under the barcode
}

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const DOTS_PER_MM = 8; // 203 dpi thermal printers

// Whole printer dots per bar module keep every bar the same width when printed, which is what
// makes a small barcode scan reliably.
// The label's side padding is the barcode's quiet zone, so the bars themselves get the full width.
export function barcodeWidthMm(code: string, maxWidthMm: number): number {
  const { totalModules } = code128Bars(code, 0);
  const dotsPerModule = Math.floor((maxWidthMm * DOTS_PER_MM) / totalModules);
  if (dotsPerModule < 1) return maxWidthMm;
  return (totalModules * Math.min(dotsPerModule, 4)) / DOTS_PER_MM;
}

export function buildProductLabelsHtml(items: ProductLabelContent[], size: { widthMm: number; heightMm: number }): string {
  const widthMm = Number.isFinite(size.widthMm) && size.widthMm > 0 ? size.widthMm : 50;
  const heightMm = Number.isFinite(size.heightMm) && size.heightMm > 0 ? size.heightMm : 30;
  const pageInset = 1.3;
  const padX = 1.8;
  const innerWidthMm = widthMm - pageInset * 2 - padX * 2 - 0.8;
  const barcodeHeightMm = Math.max(7, Math.min(12, heightMm * 0.32));

  const labels = items.map((item, index) => {
    const code = item.code || item.title || 'FYLL';
    // Long codes may use some of the side padding, keeping at least ~1.2 mm of white each side.
    let barWidth = barcodeWidthMm(code, innerWidthMm);
    const oneDotWidth = code128Bars(code, 0).totalModules / DOTS_PER_MM;
    if (oneDotWidth > innerWidthMm && oneDotWidth <= innerWidthMm + (padX - 1.2) * 2) barWidth = oneDotWidth;
    const barMargin = Math.min(0, (innerWidthMm - barWidth) / 2);
    const pageBreak = index < items.length - 1 ? 'page-break-after: always;' : '';
    return `
      <div class="label-page page" style="${pageBreak}">
        <div class="label">
          <table class="stack">
            <tr><td class="top">
              <div class="title">${escapeHtml(item.title)}</div>
              ${item.variant ? `<div class="sub">${escapeHtml(item.variant)}</div>` : ''}
              ${item.price ? `<div class="price">${escapeHtml(item.price)}</div>` : ''}
            </td></tr>
            <tr><td class="bars">
              <div class="bar-wrap" style="width:${barWidth.toFixed(3)}mm;${barMargin < 0 ? `margin-left:${barMargin.toFixed(3)}mm;margin-right:${barMargin.toFixed(3)}mm;` : ''}">${code128Svg(code, 'barcode', 0)}</div>
              <div class="code">${escapeHtml(item.codeLine || code)}</div>
            </td></tr>
          </table>
        </div>
      </div>`;
  }).join('');

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
      @page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }
      *, *::before, *::after { margin: 0; padding: 0; box-sizing: border-box; }
      body { font-family: Arial, Helvetica, sans-serif; width: ${widthMm}mm; background: #fff; color: #000; }
      /* Plain tables, not Flexbox/Grid: iOS's print/PDF pipeline is unreliable with those. */
      .label-page { width: ${widthMm}mm; height: ${heightMm}mm; padding: ${pageInset}mm; overflow: hidden; }
      .label-page:last-child { page-break-after: auto; }
      .label { width: 100%; height: 100%; border: 0.4mm solid #000; border-radius: 1.5mm; padding: 1.2mm ${padX}mm 0.9mm; overflow: hidden; }
      .stack { width: 100%; height: 100%; border-collapse: collapse; table-layout: fixed; }
      .stack td { padding: 0; text-align: center; overflow: hidden; }
      .stack td.bars { overflow: visible; }
      .top { vertical-align: middle; }
      .bars { vertical-align: bottom; height: ${(barcodeHeightMm + 2.6).toFixed(2)}mm; }
      .title { font-size: ${widthMm >= 50 ? '9pt' : '8pt'}; font-weight: 800; line-height: 1.1; letter-spacing: -0.1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .price { font-size: 8pt; font-weight: 800; line-height: 1.1; margin-top: 0.4mm; white-space: nowrap; }
      .sub { font-size: 6.5pt; font-weight: 700; color: #000; line-height: 1.15; margin-top: 0.4mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bar-wrap { height: ${barcodeHeightMm.toFixed(2)}mm; margin: 0 auto; }
      .barcode { width: 100%; height: 100%; display: block; }
      .code { font-family: 'Courier New', Courier, monospace; font-size: 6pt; font-weight: 700; letter-spacing: 0.4px; line-height: 1; margin-top: 0.5mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    </style>
  </head>
  <body>${labels}</body>
</html>`;
}
