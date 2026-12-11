// Queue a label HTML document for direct Bluetooth printing. <DirectPrintHost /> (mounted once in the
// root layout) renders each label page, turns it into dots and sends it to the saved printer.
import { Platform } from 'react-native';
import { create } from 'zustand';
import { buildProductLabelsHtml } from '@/lib/product-label-html';
import { getSavedPrinter, type PrinterRole, type SavedPrinter } from './ble-printer';

export interface DirectPrintJob {
  id: number;
  html: string;
  widthMm: number;
  heightMm: number;
  printer: SavedPrinter;
  role: PrinterRole;
  resolve: () => void;
  reject: (error: Error) => void;
}

interface DirectPrintState {
  job: DirectPrintJob | null;
  setJob: (job: DirectPrintJob | null) => void;
}

export const useDirectPrintStore = create<DirectPrintState>((set) => ({
  job: null,
  setJob: (job) => set({ job }),
}));

let nextJobId = 1;

/**
 * iPhone/iPad can't show the printing pop-up while another pop-up is open or still closing, so
 * callers close their sheet first and wait for this before printing.
 */
export const waitForSheetsToClose = (): Promise<void> => (
  Platform.OS === 'web' ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, 600))
);

/**
 * Print label HTML (one or more `.page` elements) straight to the Bluetooth printer saved for this
 * kind of label. Returns false when none is set up, so callers can fall back to the print dialog.
 */
export async function printHtmlDirect(html: string, size: { widthMm: number; heightMm: number }, role: PrinterRole = 'shipping'): Promise<boolean> {
  const printer = await getSavedPrinter(role);
  if (!printer) return false;
  if (useDirectPrintStore.getState().job) throw new Error('A print is already in progress.');
  await new Promise<void>((resolve, reject) => {
    useDirectPrintStore.getState().setJob({
      id: nextJobId++,
      html,
      widthMm: size.widthMm,
      heightMm: size.heightMm,
      printer,
      role,
      resolve,
      reject,
    });
  });
  return true;
}

export const buildTestLabelHtml = (printerName: string): string => `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0"><style>
*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;background:#fff;color:#000}
.page{width:100mm;height:150mm;padding:4mm}
.box{border:0.8mm solid #000;border-radius:3mm;height:100%;padding:8mm;display:flex;flex-direction:column;justify-content:space-between}
h1{font-size:34pt;font-weight:900;letter-spacing:-0.5pt}h2{font-size:14pt;font-weight:700;margin-top:2mm}
.bar{background:#000;color:#fff;font-size:16pt;font-weight:800;padding:4mm;border-radius:2mm;text-align:center}
p{font-size:11pt;line-height:1.4}
</style></head><body><div class="page"><div class="box">
<div><h1>Fyll Print</h1><h2>Your printer is ready</h2></div>
<div class="bar">TEST LABEL</div>
<p>Printer: ${printerName.replace(/[<>&]/g, '')}<br>Printed straight from the Fyll app over Bluetooth.<br>${new Date().toLocaleString()}</p>
</div></div></body></html>`;

export const PRODUCT_TEST_LABEL_SIZE = { widthMm: 50, heightMm: 30 };

export const buildTestProductLabelHtml = (printerName: string): string => buildProductLabelsHtml([{
  title: 'Fyll test label',
  variant: printerName.replace(/[<>&]/g, ''),
  code: 'FYLL-TEST-01',
  codeLine: 'FYLL-TEST-01',
}], PRODUCT_TEST_LABEL_SIZE);
