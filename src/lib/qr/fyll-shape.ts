import qrcodeFactory from '../qrcode-core';

// The Fyll Pay QR look, same as the Fyll Pay app (fyll-pay-app/src/lib/qrShape.ts): soft rounded squares,
// rounded corner markers and a small round fyll badge in the middle. Still a standard QR, so any camera reads it.
// Tested against two QR readers: it scans as well as plain squares. Keep the badge small and the level M.

// Badge diameter as a share of the code's width (modules, not counting the quiet zone).
export const FYLL_QR_BADGE = 0.13;

function round(x: number, y: number, w: number, h: number, r: number) {
  return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
}

// One SVG path (draw with fill-rule evenodd) in module units, 0..n.
export function fyllQrShape(value: string) {
  // At least version 4 (33 × 33), so short and long links share one pattern density.
  let q = qrcodeFactory(0, 'M');
  q.addData(value);
  q.make();
  if (q.getModuleCount() < 33) {
    q = qrcodeFactory(4, 'M');
    q.addData(value);
    q.make();
  }
  const n: number = q.getModuleCount();
  const inFinder = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const mid = n / 2;
  const hole = (n * FYLL_QR_BADGE) / 2 + 0.6;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!q.isDark(r, c) || inFinder(r, c)) continue;
      if (Math.hypot(c + 0.5 - mid, r + 0.5 - mid) < hole) continue;
      d += round(c + 0.04, r + 0.04, 0.92, 0.92, 0.3);
    }
  }
  for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    d += round(c, r, 7, 7, 2.2) + round(c + 1, r + 1, 5, 5, 1.5) + round(c + 2, r + 2, 3, 3, 1);
  }
  return { d, n };
}
