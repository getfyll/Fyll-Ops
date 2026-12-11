// Bluetooth (BLE) connection to a thermal label printer: find it, remember it, send print jobs to it.
// iOS and Android here; Chrome/Edge on the web go through web-ble-printer.ts.
import { PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BleManager as BleManagerType, Characteristic, Device } from 'react-native-ble-plx';
import { disconnectWebPrinter, isWebBluetoothSupported } from './web-ble-printer';

export interface SavedPrinter {
  id: string;
  name: string;
}

export interface FoundPrinter {
  id: string;
  name: string;
  rssi: number | null;
  likelyPrinter: boolean;
}

/** Which labels a printer is for: 4x6 shipping labels, or small product (barcode) labels. */
export type PrinterRole = 'shipping' | 'product';
const SAVED_PRINTER_KEYS: Record<PrinterRole, string> = {
  shipping: 'fyll.labelPrinter.v1',
  product: 'fyll.labelPrinter.product.v1',
};

// Write channels used by common Chinese thermal printer Bluetooth modules, best first.
const PREFERRED_WRITE_CHARACTERISTICS = [
  '00002af1-0000-1000-8000-00805f9b34fb', // service 18F0 — most label printers (incl. TDL / QR-380A)
  '49535343-8841-43f4-a8d4-ecbe34729bb3', // ISSC transparent UART
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000fff2-0000-1000-8000-00805f9b34fb',
];

const PRINTER_SERVICE_HINTS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
];

const PRINTER_NAME_HINT = /print|label|qr-|xp-|tdl|y42|hprt|idprt|munbyn|rollo|zebra|phomemo|niimbot|gprinter|beeprt|svantto|^p\d|thermal|pos/i;

export const isDirectPrintSupported = Platform.OS === 'ios' || Platform.OS === 'android';
/** Native app, or a browser with Web Bluetooth (Chrome / Edge). */
export const canPrintDirect = isDirectPrintSupported || isWebBluetoothSupported;

let manager: BleManagerType | null = null;
const getManager = (): BleManagerType => {
  if (!isDirectPrintSupported) throw new Error('Bluetooth printing works in the Fyll app on phone or tablet.');
  if (!manager) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { BleManager } = require('react-native-ble-plx') as typeof import('react-native-ble-plx');
    manager = new BleManager();
  }
  return manager;
};

const otherRole = (role: PrinterRole): PrinterRole => (role === 'product' ? 'shipping' : 'product');

async function readPrinter(role: PrinterRole): Promise<SavedPrinter | null> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_PRINTER_KEYS[role]);
    return raw ? (JSON.parse(raw) as SavedPrinter) : null;
  } catch {
    return null;
  }
}

/**
 * The printer for this kind of label. One paired printer serves both kinds until a different one is
 * chosen for one of them, so `shared` is true when this role is borrowing the other role's printer.
 */
export async function getPrinterSetup(role: PrinterRole = 'shipping'): Promise<{ printer: SavedPrinter | null; shared: boolean }> {
  if (!canPrintDirect) return { printer: null, shared: false };
  const own = await readPrinter(role);
  if (own) return { printer: own, shared: false };
  const other = await readPrinter(otherRole(role));
  return { printer: other, shared: Boolean(other) };
}

export async function getSavedPrinter(role: PrinterRole = 'shipping'): Promise<SavedPrinter | null> {
  return (await getPrinterSetup(role)).printer;
}

// Screens showing the printer's name refresh when it is chosen or removed.
const printerListeners = new Set<() => void>();
export const subscribePrinterChanges = (listener: () => void) => {
  printerListeners.add(listener);
  return () => { printerListeners.delete(listener); };
};
const notifyPrinterChange = () => printerListeners.forEach((listener) => listener());

export async function savePrinter(printer: SavedPrinter, role: PrinterRole = 'shipping'): Promise<void> {
  await AsyncStorage.setItem(SAVED_PRINTER_KEYS[role], JSON.stringify(printer));
  notifyPrinterChange();
}

export async function forgetPrinter(role: PrinterRole = 'shipping'): Promise<void> {
  await AsyncStorage.removeItem(SAVED_PRINTER_KEYS[role]);
  notifyPrinterChange();
  if (Platform.OS === 'web') disconnectWebPrinter();
  else await disconnectPrinter();
}

async function ensureAndroidPermissions(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const apiLevel = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);
  const needed = apiLevel >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(needed);
  const denied = needed.filter((permission) => result[permission] !== PermissionsAndroid.RESULTS.GRANTED);
  if (denied.length > 0) throw new Error('Allow Fyll to use Bluetooth (Nearby devices) in your phone settings to find your printer.');
}

async function waitForBluetoothOn(timeoutMs = 6000): Promise<void> {
  const ble = getManager();
  const state = await ble.state();
  if (state === 'PoweredOn') return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      subscription.remove();
      reject(new Error(state === 'Unauthorized'
        ? 'Fyll needs Bluetooth permission. Turn it on in Settings > Fyll > Bluetooth.'
        : 'Turn on Bluetooth on this device, then try again.'));
    }, timeoutMs);
    const subscription = ble.onStateChange((next) => {
      if (next === 'PoweredOn') {
        clearTimeout(timer);
        subscription.remove();
        resolve();
      }
    }, true);
  });
}

/** Scan nearby Bluetooth devices. Calls onFound for each new device; returns a stop function. */
export async function scanForPrinters(onFound: (printer: FoundPrinter) => void, onError: (message: string) => void): Promise<() => void> {
  await ensureAndroidPermissions();
  await waitForBluetoothOn();
  const ble = getManager();
  const seen = new Set<string>();
  await ble.startDeviceScan(null, { allowDuplicates: false }, (error, device) => {
    if (error) {
      onError(error.message);
      return;
    }
    if (!device || seen.has(device.id)) return;
    const name = device.name ?? device.localName ?? '';
    if (!name) return;
    seen.add(device.id);
    const services = (device.serviceUUIDs ?? []).map((uuid) => uuid.toLowerCase());
    onFound({
      id: device.id,
      name,
      rssi: device.rssi ?? null,
      likelyPrinter: PRINTER_NAME_HINT.test(name) || services.some((uuid) => PRINTER_SERVICE_HINTS.includes(uuid)),
    });
  });
  return () => {
    void ble.stopDeviceScan();
  };
}

let connected: { device: Device; characteristic: Characteristic; chunkSize: number } | null = null;

export async function disconnectPrinter(): Promise<void> {
  if (!connected) return;
  const id = connected.device.id;
  connected = null;
  try {
    await getManager().cancelDeviceConnection(id);
  } catch {
    // Already disconnected.
  }
}

async function connectPrinter(printer: SavedPrinter) {
  const ble = getManager();
  if (connected && connected.device.id === printer.id && (await ble.isDeviceConnected(printer.id).catch(() => false))) {
    return connected;
  }
  await ensureAndroidPermissions();
  await waitForBluetoothOn();
  let device: Device;
  try {
    device = await ble.connectToDevice(printer.id, { timeout: 12000 });
  } catch {
    throw new Error(`Couldn't reach ${printer.name}. Check it is switched on, close the printer's own app, and keep it near this device.`);
  }
  if (Platform.OS === 'android') {
    device = await device.requestMTU(185).catch(() => device);
  }
  device = await withTimeout(device.discoverAllServicesAndCharacteristics(), 15000, `${printer.name} connected but didn't respond. Turn it off and on, then try again.`);

  const writable: Characteristic[] = [];
  for (const service of await device.services()) {
    for (const characteristic of await service.characteristics()) {
      if (characteristic.isWritableWithoutResponse || characteristic.isWritableWithResponse) writable.push(characteristic);
    }
  }
  const characteristic = PREFERRED_WRITE_CHARACTERISTICS
    .map((uuid) => writable.find((candidate) => candidate.uuid.toLowerCase() === uuid))
    .find((candidate): candidate is Characteristic => Boolean(candidate))
    ?? writable[0];
  if (!characteristic) {
    await ble.cancelDeviceConnection(device.id).catch(() => undefined);
    throw new Error(`${printer.name} connected but does not accept print data. It may not be a supported label printer.`);
  }

  const mtu = device.mtu && device.mtu > 23 ? device.mtu : 185;
  connected = { device, characteristic, chunkSize: Math.max(20, Math.min(180, mtu - 3)) };
  device.onDisconnected(() => {
    if (connected?.device.id === device.id) connected = null;
  });
  return connected;
}

/** Rejects if a Bluetooth step takes too long, so printing never hangs forever. */
const withTimeout = <T,>(promise: Promise<T>, ms: number, message: string): Promise<T> => new Promise<T>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(message)), ms);
  promise.then(
    (value) => { clearTimeout(timer); resolve(value); },
    (error) => { clearTimeout(timer); reject(error); },
  );
});

const toBase64 = (bytes: Uint8Array, start: number, end: number): string => {
  let binary = '';
  for (let i = start; i < end; i += 1) binary += String.fromCharCode(bytes[i]);
  return globalThis.btoa(binary);
};

/** Send raw printer commands. onProgress gets 0..1. */
export async function sendToPrinter(printer: SavedPrinter, job: Uint8Array, onProgress?: (fraction: number) => void): Promise<void> {
  const link = await connectPrinter(printer);
  const { characteristic, chunkSize } = link;
  const canSkipResponse = characteristic.isWritableWithoutResponse;
  const ble = getManager();
  let chunkIndex = 0;
  for (let offset = 0; offset < job.length; offset += chunkSize) {
    const end = Math.min(job.length, offset + chunkSize);
    const value = toBase64(job, offset, end);
    chunkIndex += 1;
    // Mostly fire-and-forget for speed, but wait for an acknowledgement every 20 chunks
    // so the printer's small buffer never overflows.
    const withResponse = !canSkipResponse || (chunkIndex % 20 === 0 && characteristic.isWritableWithResponse);
    const write = withResponse
      ? ble.writeCharacteristicWithResponseForDevice(link.device.id, characteristic.serviceUUID, characteristic.uuid, value)
      : ble.writeCharacteristicWithoutResponseForDevice(link.device.id, characteristic.serviceUUID, characteristic.uuid, value);
    try {
      await withTimeout(write, 10000, 'The printer stopped responding. Check it is on and has labels, then try again.');
    } catch (error) {
      await disconnectPrinter();
      throw error;
    }
    if (chunkIndex % 10 === 0) onProgress?.(end / job.length);
  }
  onProgress?.(1);
}
