// Web Bluetooth link to a thermal label printer. Works in Chrome and Edge (computer and Android).
// Safari, Firefox and every iPhone/iPad browser have no Web Bluetooth; those users use the Fyll app.
import { Platform } from 'react-native';

// Minimal Web Bluetooth types (not in the TS DOM lib).
interface WebBleCharacteristic {
  uuid: string;
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse: (value: Uint8Array) => Promise<void>;
  writeValueWithoutResponse: (value: Uint8Array) => Promise<void>;
}
interface WebBleService {
  uuid: string;
  getCharacteristics: () => Promise<WebBleCharacteristic[]>;
}
interface WebBleServer {
  connected: boolean;
  connect: () => Promise<WebBleServer>;
  disconnect: () => void;
  getPrimaryServices: () => Promise<WebBleService[]>;
}
export interface WebBleDevice {
  id: string;
  name?: string;
  gatt?: WebBleServer;
}
interface WebBluetooth {
  requestDevice: (options: { acceptAllDevices?: boolean; filters?: unknown[]; optionalServices?: string[] }) => Promise<WebBleDevice>;
  getDevices?: () => Promise<WebBleDevice[]>;
}

const getBluetooth = (): WebBluetooth | null => {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return null;
  return ((navigator as unknown as { bluetooth?: WebBluetooth }).bluetooth) ?? null;
};

export const isWebBluetoothSupported = Boolean(getBluetooth());

// The browser only lets us talk to services we list up front.
const PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb', // most label printers (TDL / QR-380A, Xprinter)
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000fff0-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
];

const PREFERRED_WRITE_CHARACTERISTICS = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000fff2-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
];

// The browser's chooser can't be sorted, so by default it only lists devices that look like label
// printers (by advertised service or name). "Show all devices" drops the filter.
const PRINTER_NAME_PREFIXES = [
  'QR', 'XP', 'TDL', 'Y4', 'SVANTTO', 'Svantto', 'HPRT', 'iDPRT', 'IDPRT', 'MUNBYN', 'Munbyn', 'Rollo', 'ROLLO',
  'Printer', 'PRINTER', 'Print', 'PRINT', 'Label', 'LABEL', 'POS', 'Xprinter', 'XPrinter', 'GP-', 'Gprinter',
  'BEEPRT', 'Beeprt', 'Phomemo', 'PM-', 'M110', 'M200', 'M220', 'D30', 'NIIMBOT', 'Zebra', 'ZD', 'JK-', 'MHT', 'PT-',
];
const PRINTER_FILTERS = [
  ...PRINTER_SERVICES.map((service) => ({ services: [service] })),
  ...PRINTER_NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
];

const known = new Map<string, WebBleDevice>();
let link: { device: WebBleDevice; characteristic: WebBleCharacteristic; chunkSize: number } | null = null;

/** Opens the browser's Bluetooth chooser. Must be called straight from a tap. */
export async function requestWebPrinter(options?: { showAll?: boolean }): Promise<WebBleDevice> {
  const bluetooth = getBluetooth();
  if (!bluetooth) throw new Error('This browser cannot use Bluetooth. Use Chrome or Edge, or the Fyll app on iPhone and iPad.');
  try {
    const device = await bluetooth.requestDevice(options?.showAll
      ? { acceptAllDevices: true, optionalServices: PRINTER_SERVICES }
      : { filters: PRINTER_FILTERS, optionalServices: PRINTER_SERVICES });
    known.set(device.id, device);
    return device;
  } catch (error) {
    const name = (error as { name?: string })?.name;
    if (name === 'NotFoundError') throw new Error('No printer chosen.');
    throw new Error(error instanceof Error ? error.message : 'Could not open Bluetooth.');
  }
}

/** The printer device this browser tab can already use, without asking again. */
export async function getKnownWebPrinter(id: string): Promise<WebBleDevice | null> {
  const cached = known.get(id);
  if (cached) return cached;
  const bluetooth = getBluetooth();
  if (!bluetooth?.getDevices) return null;
  try {
    const devices = await bluetooth.getDevices();
    const match = devices.find((device) => device.id === id) ?? null;
    if (match) known.set(id, match);
    return match;
  } catch {
    return null;
  }
}

export function disconnectWebPrinter(): void {
  link?.device.gatt?.disconnect();
  link = null;
}

async function connect(device: WebBleDevice) {
  if (link && link.device.id === device.id && link.device.gatt?.connected) return link;
  if (!device.gatt) throw new Error('This Bluetooth device cannot receive print jobs.');
  let server: WebBleServer;
  try {
    const gatt = device.gatt;
    server = await new Promise<WebBleServer>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out')), 15000);
      gatt.connect().then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
    });
  } catch {
    throw new Error(`Couldn't reach ${device.name ?? 'the printer'}. Check it is switched on and near this device.`);
  }
  const writable: WebBleCharacteristic[] = [];
  for (const service of await server.getPrimaryServices().catch(() => [] as WebBleService[])) {
    for (const characteristic of await service.getCharacteristics().catch(() => [] as WebBleCharacteristic[])) {
      if (characteristic.properties.write || characteristic.properties.writeWithoutResponse) writable.push(characteristic);
    }
  }
  const characteristic = PREFERRED_WRITE_CHARACTERISTICS
    .map((uuid) => writable.find((candidate) => candidate.uuid.toLowerCase() === uuid))
    .find((candidate): candidate is WebBleCharacteristic => Boolean(candidate))
    ?? writable[0];
  if (!characteristic) {
    server.disconnect();
    throw new Error(`${device.name ?? 'This device'} connected but does not accept print data. It may not be a supported label printer.`);
  }
  link = { device, characteristic, chunkSize: 180 };
  return link;
}

async function writeChunk(characteristic: WebBleCharacteristic, chunk: Uint8Array, withResponse: boolean) {
  const write = withResponse || !characteristic.properties.writeWithoutResponse
    ? characteristic.writeValueWithResponse(chunk)
    : characteristic.writeValueWithoutResponse(chunk);
  // Never wait forever on a printer that has gone quiet.
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), 10000);
    write.then(() => { clearTimeout(timer); resolve(); }, (error) => { clearTimeout(timer); reject(error); });
  });
}

/** Send raw printer commands. onProgress gets 0..1. */
export async function sendToWebPrinter(device: WebBleDevice, job: Uint8Array, onProgress?: (fraction: number) => void): Promise<void> {
  const active = await connect(device);
  const { characteristic } = active;
  let chunkIndex = 0;
  let offset = 0;
  while (offset < job.length) {
    const end = Math.min(job.length, offset + active.chunkSize);
    const chunk = job.slice(offset, end);
    chunkIndex += 1;
    const withResponse = chunkIndex % 20 === 0 && characteristic.properties.write;
    try {
      await writeChunk(characteristic, chunk, withResponse);
    } catch (error) {
      // Some links only take small packets: drop to the BLE minimum and retry this chunk.
      if (active.chunkSize > 20 && chunkIndex === 1) {
        active.chunkSize = 20;
        chunkIndex = 0;
        continue;
      }
      throw new Error(error instanceof Error ? `Printer stopped responding: ${error.message}` : 'Printer stopped responding.');
    }
    offset = end;
    if (chunkIndex % 10 === 0) onProgress?.(end / job.length);
  }
  onProgress?.(1);
}
