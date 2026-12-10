// Turns a captured label picture (PNG, base64) into the 1-bit dot grid a thermal printer prints.
import UPNG from 'upng-js';

export const PRINTER_DOTS_PER_MM = 8; // 203 dpi thermal printers

export interface MonoBitmap {
  widthDots: number; // always a multiple of 8
  heightDots: number;
  // One bit per dot, rows top to bottom, most significant bit first. 1 = white (no print), 0 = black.
  data: Uint8Array;
}

const base64ToBytes = (base64: string): Uint8Array => {
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

export function pngToMonoBitmap(pngBase64: string, widthMm: number, heightMm: number, threshold = 170): MonoBitmap {
  const bytes = base64ToBytes(pngBase64);
  const img = UPNG.decode(bytes.buffer as ArrayBuffer);
  const rgba = new Uint8Array(UPNG.toRGBA8(img)[0]);
  const srcW = img.width;
  const srcH = img.height;

  const widthDots = Math.floor((widthMm * PRINTER_DOTS_PER_MM) / 8) * 8;
  const heightDots = Math.round(heightMm * PRINTER_DOTS_PER_MM);
  const bytesPerRow = widthDots / 8;
  const data = new Uint8Array(bytesPerRow * heightDots).fill(0xff);

  const scaleX = srcW / widthDots;
  const scaleY = srcH / heightDots;

  for (let y = 0; y < heightDots; y += 1) {
    const sy0 = Math.floor(y * scaleY);
    const sy1 = Math.max(sy0 + 1, Math.min(srcH, Math.floor((y + 1) * scaleY)));
    for (let x = 0; x < widthDots; x += 1) {
      const sx0 = Math.floor(x * scaleX);
      const sx1 = Math.max(sx0 + 1, Math.min(srcW, Math.floor((x + 1) * scaleX)));
      // Average the source pixels under this dot, so thin lines and small text survive the downscale.
      let sum = 0;
      let count = 0;
      for (let sy = sy0; sy < sy1; sy += 1) {
        let i = (sy * srcW + sx0) * 4;
        for (let sx = sx0; sx < sx1; sx += 1, i += 4) {
          const alpha = rgba[i + 3] / 255;
          const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
          sum += lum * alpha + 255 * (1 - alpha); // transparent = white paper
          count += 1;
        }
      }
      if (sum / count < threshold) {
        data[y * bytesPerRow + (x >> 3)] &= ~(0x80 >> (x & 7)) & 0xff;
      }
    }
  }

  return { widthDots, heightDots, data };
}
