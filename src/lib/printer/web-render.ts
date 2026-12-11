// Web only: draw each label page of an HTML document onto a canvas (via an SVG foreignObject),
// then turn it into the 1-bit dot grid the thermal printer prints. No extra libraries needed.
import { PRINTER_DOTS_PER_MM, type MonoBitmap } from './raster';

const CSS_PX_PER_MM = 96 / 25.4;

export interface RenderedLabelPage {
  bitmap: MonoBitmap;
  previewUrl: string; // what the label looks like, for the on-screen preview
  copies: number; // identical labels in a row are drawn once and printed this many times
}

const PAGE_SELECTOR = '.page, .shipping-label-page, .label-page';

const blobToDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

// Pictures inside an SVG image can't load from the internet, so embed them first.
async function inlineImages(doc: Document): Promise<void> {
  const images = Array.from(doc.querySelectorAll('img'));
  await Promise.all(images.map(async (img) => {
    const src = img.getAttribute('src') ?? '';
    if (!src || src.startsWith('data:')) return;
    try {
      const response = await fetch(src, { mode: 'cors' });
      if (!response.ok) throw new Error('image failed');
      img.setAttribute('src', await blobToDataUrl(await response.blob()));
    } catch {
      img.remove();
    }
  }));
}

const loadImage = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('Could not draw the label.'));
  image.src = url;
});

function toMonoBitmap(rgba: Uint8ClampedArray, widthDots: number, heightDots: number, threshold: number): MonoBitmap {
  const bytesPerRow = widthDots / 8;
  const data = new Uint8Array(bytesPerRow * heightDots).fill(0xff);
  for (let y = 0; y < heightDots; y += 1) {
    for (let x = 0; x < widthDots; x += 1) {
      const i = (y * widthDots + x) * 4;
      const alpha = rgba[i + 3] / 255;
      const lum = (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * alpha + 255 * (1 - alpha);
      if (lum < threshold) data[y * bytesPerRow + (x >> 3)] &= ~(0x80 >> (x & 7)) & 0xff;
    }
  }
  return { widthDots, heightDots, data };
}

export async function renderLabelPagesForPrinter(html: string, widthMm: number, heightMm: number, threshold = 170): Promise<RenderedLabelPage[]> {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script').forEach((node) => node.remove());
  await inlineImages(doc);

  const tidy = doc.createElement('style');
  tidy.textContent = `html,body{margin:0!important;padding:0!important;background:#fff!important;width:${widthMm}mm;height:${heightMm}mm;overflow:hidden!important}`
    + '.page{margin:0!important;box-shadow:none!important}';
  doc.head.appendChild(tidy);

  // Outermost label elements only (a label page may wrap another matching element).
  const pages = Array.from(doc.querySelectorAll<HTMLElement>(PAGE_SELECTOR))
    .filter((page) => !page.parentElement?.closest(PAGE_SELECTOR));
  const pageCount = Math.max(1, pages.length);
  const cssW = Math.round(widthMm * CSS_PX_PER_MM);
  const cssH = Math.round(heightMm * CSS_PX_PER_MM);
  const widthDots = Math.floor((widthMm * PRINTER_DOTS_PER_MM) / 8) * 8;
  const heightDots = Math.round(heightMm * PRINTER_DOTS_PER_MM);
  const serializer = new XMLSerializer();
  const results: RenderedLabelPage[] = [];

  for (let index = 0; index < pageCount; index += 1) {
    const previous = results[results.length - 1];
    if (previous && index > 0 && pages[index] && pages[index - 1] && pages[index].innerHTML === pages[index - 1].innerHTML) {
      previous.copies += 1;
      continue;
    }
    pages.forEach((page, i) => { page.style.display = i === index ? 'block' : 'none'; });
    const xhtml = serializer.serializeToString(doc.documentElement);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cssW}" height="${cssH}" viewBox="0 0 ${cssW} ${cssH}">`
      + `<foreignObject x="0" y="0" width="${cssW}" height="${cssH}">${xhtml}</foreignObject></svg>`;
    const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);

    const canvas = document.createElement('canvas');
    canvas.width = widthDots;
    canvas.height = heightDots;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot prepare the label.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, widthDots, heightDots);
    context.drawImage(image, 0, 0, widthDots, heightDots);
    const pixels = context.getImageData(0, 0, widthDots, heightDots).data;
    results.push({ bitmap: toMonoBitmap(pixels, widthDots, heightDots, threshold), previewUrl: canvas.toDataURL('image/png'), copies: 1 });
  }
  return results;
}
