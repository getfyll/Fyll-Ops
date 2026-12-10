// TSPL: the command language most 4x6 thermal label printers (Xprinter, TDL, iDPRT, HPRT...) understand.
import type { MonoBitmap } from './raster';

const ascii = (text: string): Uint8Array => {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i) & 0xff;
  return out;
};

const concat = (parts: Uint8Array[]): Uint8Array => {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

export function buildTsplBitmapJob(bitmap: MonoBitmap, widthMm: number, heightMm: number): Uint8Array {
  const bytesPerRow = bitmap.widthDots / 8;
  return concat([
    ascii(`SIZE ${widthMm} mm,${heightMm} mm\nGAP 2 mm,0 mm\nDIRECTION 1\nCLS\n`),
    ascii(`BITMAP 0,0,${bytesPerRow},${bitmap.heightDots},0,`),
    bitmap.data,
    ascii('\nPRINT 1,1\n'),
  ]);
}
