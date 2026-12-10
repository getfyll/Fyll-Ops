// Code 128 barcodes: the standard 1D barcode for product labels. Every handheld scanner, POS and
// the Fyll scanner read it. Numbers use Code C (denser), everything else Code B.

const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
const START_B = 104;
const START_C = 105;
const STOP = 106;

/** Printable ASCII only; anything else becomes '?'. */
const clean = (value: string) => value.replace(/[^\x20-\x7E]/g, '?');

/** The symbol values (start, data, checksum, stop). */
function encode(raw: string): number[] {
  const value = clean(raw) || '0';
  const numeric = /^\d+$/.test(value) && value.length >= 4 && value.length % 2 === 0;
  const codes: number[] = [];
  if (numeric) {
    codes.push(START_C);
    for (let i = 0; i < value.length; i += 2) codes.push(parseInt(value.slice(i, i + 2), 10));
  } else {
    codes.push(START_B);
    for (const char of value) codes.push(char.charCodeAt(0) - 32);
  }
  const checksum = codes.reduce((sum, code, index) => sum + code * (index === 0 ? 1 : index), 0) % 103;
  codes.push(checksum, STOP);
  return codes;
}

/**
 * Bars as [x, width] in modules, plus the total width. `quiet` is the blank margin each side in
 * modules (10 is the standard); pass 0 when the label already leaves white space around it.
 */
export function code128Bars(value: string, quiet = 10): { bars: [number, number][]; totalModules: number } {
  let x = quiet;
  const bars: [number, number][] = [];
  for (const code of encode(value)) {
    const pattern = PATTERNS[code];
    for (let i = 0; i < pattern.length; i += 1) {
      const width = Number(pattern[i]);
      if (i % 2 === 0) bars.push([x, width]);
      x += width;
    }
  }
  return { bars, totalModules: x + quiet };
}

/** An SVG string that stretches to its container (preserveAspectRatio none keeps bars crisp). */
export function code128Svg(value: string, className = 'barcode', quiet = 10): string {
  const { bars, totalModules } = code128Bars(value, quiet);
  const rects = bars.map(([x, w]) => `<rect x="${x}" y="0" width="${w}" height="10"/>`).join('');
  return `<svg class="${className}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} 10" preserveAspectRatio="none" shape-rendering="crispEdges"><g fill="#000">${rects}</g></svg>`;
}
