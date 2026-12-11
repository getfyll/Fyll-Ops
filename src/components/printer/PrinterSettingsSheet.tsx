// Label printer setup as a pop-up over the current page. Open it from anywhere with
// openPrinterSheet('shipping' | 'product'); <PrinterSettingsSheet /> is mounted once in the root layout.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Bluetooth, Check, Printer, RefreshCw, X } from 'lucide-react-native';
import { create } from 'zustand';
import { useMutation } from '@tanstack/react-query';
import { useThemeColors } from '@/lib/theme';
import { FYLL_LIME, FYLL_LIME_INK } from '@/components/payments/payments-ui';
import { requestWebPrinter } from '@/lib/printer/web-ble-printer';
import {
  canPrintDirect,
  forgetPrinter,
  getPrinterSetup,
  isDirectPrintSupported,
  savePrinter,
  scanForPrinters,
  type FoundPrinter,
  type PrinterRole,
  type SavedPrinter,
} from '@/lib/printer/ble-printer';
import { PRODUCT_TEST_LABEL_SIZE, buildTestLabelHtml, buildTestProductLabelHtml, printHtmlDirect, waitForSheetsToClose } from '@/lib/printer/direct-print';

// Buttons use Bricolage; titles, names and body text use Public Sans.
const heading = { fontFamily: 'PublicSans_700Bold' } as const;
const body = { fontFamily: 'PublicSans_400Regular' } as const;
const button = { fontFamily: 'BricolageGrotesque_600SemiBold' } as const;

interface PrinterSheetState {
  role: PrinterRole | null;
  open: (role: PrinterRole) => void;
  close: () => void;
}

export const usePrinterSheetStore = create<PrinterSheetState>((set) => ({
  role: null,
  open: (role) => set({ role }),
  close: () => set({ role: null }),
}));

export const openPrinterSheet = (role: PrinterRole = 'shipping') => usePrinterSheetStore.getState().open(role);

export function PrinterSettingsSheet() {
  const role = usePrinterSheetStore((s) => s.role);
  const close = usePrinterSheetStore((s) => s.close);
  if (!role) return null;
  return <PrinterSettingsPanel initialRole={role} onClose={close} />;
}

function PrinterSettingsPanel({ initialRole, onClose }: { initialRole: PrinterRole; onClose: () => void }) {
  const [role, setRole] = useState<PrinterRole>(initialRole);
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const isWide = screenWidth >= 700;
  const colors = useThemeColors();
  const isDark = colors.text.primary === '#FFFFFF';
  const cardBg = isDark ? '#1A1A1A' : '#FFFFFF';
  const border = isDark ? '#2A2A2A' : '#ECECEC';

  const [saved, setSaved] = useState<SavedPrinter | null>(null);
  const [shared, setShared] = useState<boolean>(false);
  const [found, setFound] = useState<FoundPrinter[]>([]);
  const [scanning, setScanning] = useState<boolean>(false);
  const [showAll, setShowAll] = useState<boolean>(false);
  const [message, setMessage] = useState<string>('');
  const stopScan = useRef<(() => void) | null>(null);

  useEffect(() => {
    setSaved(null);
    setShared(false);
    void getPrinterSetup(role).then((setup) => {
      setSaved(setup.printer);
      setShared(setup.shared);
    });
  }, [role]);

  useEffect(() => () => stopScan.current?.(), []);

  const startScan = useCallback(async () => {
    stopScan.current?.();
    setFound([]);
    setMessage('');
    setScanning(true);
    try {
      stopScan.current = await scanForPrinters(
        (printer) => setFound((list) => [...list, printer].sort((a, b) => Number(b.likelyPrinter) - Number(a.likelyPrinter) || (b.rssi ?? -200) - (a.rssi ?? -200))),
        (error) => setMessage(error),
      );
      setTimeout(() => {
        stopScan.current?.();
        stopScan.current = null;
        setScanning(false);
      }, 12000);
    } catch (error) {
      setScanning(false);
      setMessage(error instanceof Error ? error.message : 'Could not search for printers.');
    }
  }, []);

  useEffect(() => {
    if (isDirectPrintSupported) void startScan();
  }, [startScan]);

  const choose = async (printer: FoundPrinter) => {
    Haptics.selectionAsync();
    const next = { id: printer.id, name: printer.name };
    await savePrinter(next, role);
    setSaved(next);
    setShared(false);
    setMessage(`${printer.name} saved. Print a test label to check it.`);
  };

  const pickOnWeb = useMutation({
    mutationFn: async (showAll: boolean) => {
      const device = await requestWebPrinter({ showAll });
      const next = { id: device.id, name: device.name ?? 'Label printer' };
      await savePrinter(next, role);
      return next;
    },
    onSuccess: (next) => {
      setSaved(next);
      setShared(false);
      setMessage(`${next.name} saved. Print a test label to check it.`);
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : 'Could not choose a printer.'),
  });

  // Closes this pop-up first (iPhone can't show the printing pop-up on top of it); the printing
  // pop-up then shows progress and any error itself.
  const testPrint = useMutation({
    mutationFn: async () => {
      if (!saved) throw new Error('Choose a printer first.');
      stopScan.current?.();
      setScanning(false);
      const printerName = saved.name;
      const printRole = role;
      onClose();
      await waitForSheetsToClose();
      if (printRole === 'product') await printHtmlDirect(buildTestProductLabelHtml(printerName), PRODUCT_TEST_LABEL_SIZE, 'product');
      else await printHtmlDirect(buildTestLabelHtml(printerName), { widthMm: 100, heightMm: 150 }, 'shipping');
    },
    onError: () => undefined,
  });

  const visible = showAll ? found : found.filter((printer) => printer.likelyPrinter);
  const hiddenCount = found.length - visible.length;

  const sheetBg = isDark ? '#141414' : '#F7F7F5';

  return (
    <Modal visible transparent animationType={isWide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: isDark ? 'rgba(0,0,0,0.62)' : 'rgba(20,20,20,0.38)', justifyContent: isWide ? 'center' : 'flex-end', alignItems: 'center', padding: isWide ? 24 : 0 }}>
        <Pressable
          onPress={() => undefined}
          style={{
            width: '100%',
            maxWidth: isWide ? 520 : undefined,
            maxHeight: isWide ? '88%' : '92%',
            borderRadius: 28,
            borderBottomLeftRadius: isWide ? 28 : 0,
            borderBottomRightRadius: isWide ? 28 : 0,
            backgroundColor: sheetBg,
            borderWidth: 1,
            borderColor: border,
            overflow: 'hidden',
          }}
        >
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 4, gap: 8 }}>
          <Text style={{ flex: 1, color: colors.text.primary, fontSize: 21, ...heading }}>Label printers</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: border, backgroundColor: cardBg }}>
            <X size={16} color={colors.text.primary} />
          </Pressable>
        </View>

        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 20, paddingTop: 12, paddingBottom: isWide ? 22 : Math.max(22, insets.bottom + 10), gap: 14 }} showsVerticalScrollIndicator={false}>
          {/* Shipping and product labels can use different printers (or the same one with a different roll). */}
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, borderRadius: 999, borderWidth: 1, borderColor: border, backgroundColor: cardBg }}>
            {(['shipping', 'product'] as const).map((option) => {
              const active = option === role;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setMessage('');
                    setRole(option);
                  }}
                  style={{ flex: 1, height: 42, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? FYLL_LIME : 'transparent' }}
                >
                  <Text style={{ color: active ? FYLL_LIME_INK : colors.text.secondary, fontSize: 14, ...button }}>
                    {option === 'shipping' ? 'Shipping · 4×6' : 'Product · barcode'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {!canPrintDirect ? (
            <Text style={{ color: colors.text.secondary, fontSize: 15, lineHeight: 22, ...body }}>
              This browser can't reach Bluetooth printers. Open Fyll in Chrome or Edge on a computer or Android phone, or use the Fyll app on iPhone and iPad. Until then, labels download as a PDF.
            </Text>
          ) : null}

          {/* Current printer */}
          <View style={{ borderRadius: 22, borderWidth: 1, borderColor: border, backgroundColor: cardBg, padding: 18, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: saved ? FYLL_LIME : (isDark ? '#2A2A2A' : '#F2F2F2'), alignItems: 'center', justifyContent: 'center' }}>
                <Printer size={22} color={saved ? FYLL_LIME_INK : colors.text.secondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text.secondary, fontSize: 12, fontFamily: 'PublicSans_700Bold', letterSpacing: 0.8 }}>{role === 'product' ? 'PRODUCT LABEL PRINTER' : 'SHIPPING LABEL PRINTER'}</Text>
                <Text style={{ color: colors.text.primary, fontSize: 17, marginTop: 2, ...heading }}>{saved ? saved.name : 'None yet'}</Text>
              </View>
            </View>
            {saved && shared ? (
              <Text style={{ color: colors.text.secondary, fontSize: 14, lineHeight: 20, ...body }}>
                {role === 'product'
                  ? 'Same printer as your shipping labels. Using a separate barcode printer? Choose it below.'
                  : 'Same printer as your product labels. Using a separate shipping printer? Choose it below.'}
              </Text>
            ) : null}
            {saved ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  onPress={() => testPrint.mutate()}
                  disabled={testPrint.isPending}
                  style={({ pressed }) => ({ flex: 1, height: 48, borderRadius: 999, backgroundColor: FYLL_LIME, opacity: pressed || testPrint.isPending ? 0.8 : 1, alignItems: 'center', justifyContent: 'center' })}
                >
                  <Text style={{ color: FYLL_LIME_INK, fontSize: 15, ...button }}>{testPrint.isPending ? 'Printing…' : 'Print test label'}</Text>
                </Pressable>
                {!shared ? (
                <Pressable
                  onPress={async () => {
                    await forgetPrinter(role);
                    const setup = await getPrinterSetup(role);
                    setSaved(setup.printer);
                    setShared(setup.shared);
                    setMessage(setup.printer ? `Removed. This now uses ${setup.printer.name}, the same as your other labels.` : 'Printer removed.');
                  }}
                  style={({ pressed }) => ({ height: 48, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: border, opacity: pressed ? 0.7 : 1, alignItems: 'center', justifyContent: 'center' })}
                >
                  <Text style={{ color: colors.text.primary, fontSize: 15, ...button }}>Forget</Text>
                </Pressable>
                ) : null}
              </View>
            ) : (
              <Text style={{ color: colors.text.secondary, fontSize: 14, lineHeight: 20, ...body }}>
                {role === 'product'
                  ? 'Choose your label printer. Fyll uses it for both shipping and product labels, unless you pick a separate one later.'
                  : 'Switch your label printer on, close its own app, and choose it below. Fyll uses it for shipping and product labels, so every label prints with one tap.'}
              </Text>
            )}
          </View>

          {Platform.OS === 'web' && canPrintDirect ? (
            <Pressable
              onPress={() => pickOnWeb.mutate(false)}
              disabled={pickOnWeb.isPending}
              style={({ pressed }) => ({ height: 52, borderRadius: 999, borderWidth: 1, borderColor: border, backgroundColor: pressed ? (isDark ? '#222' : '#F7F7F7') : cardBg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 })}
            >
              <Bluetooth size={18} color={colors.text.primary} />
              <Text style={{ color: colors.text.primary, fontSize: 15, ...button }}>{saved ? 'Choose a different printer' : 'Find my printer'}</Text>
            </Pressable>
          ) : null}
          {Platform.OS === 'web' && canPrintDirect ? (
            <Pressable onPress={() => pickOnWeb.mutate(true)} disabled={pickOnWeb.isPending} hitSlop={8} style={{ alignSelf: 'center', marginTop: -6 }}>
              <Text style={{ color: colors.text.secondary, fontSize: 13, ...button }}>Printer not in the list? Show all Bluetooth devices</Text>
            </Pressable>
          ) : null}

          {message ? <Text style={{ color: colors.text.secondary, fontSize: 14, lineHeight: 20, paddingHorizontal: 4, ...body }}>{message}</Text> : null}

          {/* Nearby printers */}
          {isDirectPrintSupported ? (
            <View style={{ borderRadius: 22, borderWidth: 1, borderColor: border, backgroundColor: cardBg, overflow: 'hidden' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', padding: 18, paddingBottom: 12 }}>
                <Text style={{ flex: 1, color: colors.text.primary, fontSize: 16, ...heading }}>Nearby printers</Text>
                {scanning ? (
                  <ActivityIndicator size="small" color={colors.text.secondary} />
                ) : (
                  <Pressable onPress={() => void startScan()} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <RefreshCw size={15} color={colors.text.primary} />
                    <Text style={{ color: colors.text.primary, fontSize: 14, ...button }}>Search again</Text>
                  </Pressable>
                )}
              </View>
              {visible.length === 0 ? (
                <Text style={{ color: colors.text.secondary, fontSize: 14, lineHeight: 20, paddingHorizontal: 18, paddingBottom: 18, ...body }}>
                  {scanning ? 'Looking for printers…' : 'No printers found. Check the printer is on and close to this device.'}
                </Text>
              ) : null}
              {visible.map((printer) => {
                const isSaved = saved?.id === printer.id;
                return (
                  <Pressable
                    key={printer.id}
                    onPress={() => void choose(printer)}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 14, borderTopWidth: 1, borderTopColor: border, backgroundColor: pressed ? (isDark ? '#222' : '#F7F7F7') : 'transparent' })}
                  >
                    <Bluetooth size={18} color={colors.text.secondary} />
                    <Text style={{ flex: 1, color: colors.text.primary, fontSize: 15, fontFamily: 'PublicSans_600SemiBold' }} numberOfLines={1}>{printer.name}</Text>
                    {isSaved ? <Check size={18} color={colors.text.primary} strokeWidth={2.6} /> : (
                      <Text style={{ color: colors.text.secondary, fontSize: 13, ...button }}>Use</Text>
                    )}
                  </Pressable>
                );
              })}
              {hiddenCount > 0 ? (
                <Pressable onPress={() => setShowAll((value) => !value)} style={{ paddingHorizontal: 18, paddingVertical: 14, borderTopWidth: 1, borderTopColor: border }}>
                  <Text style={{ color: colors.text.secondary, fontSize: 13, ...button }}>
                    {showAll ? 'Show printers only' : `Not listed? Show all ${found.length} Bluetooth devices`}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <Text style={{ color: colors.text.secondary, fontSize: 13, lineHeight: 19, paddingHorizontal: 4, ...body }}>
            Works with Bluetooth thermal label printers that use TSPL, such as Xprinter and most TDL models.
            {Platform.OS === 'ios' ? ' If your iPhone asks for Bluetooth access, tap Allow.' : ''}
            {Platform.OS === 'web' && canPrintDirect ? ' Your browser shows the label printers it can find: pick yours (e.g. QR-380A) and tap Pair. Lights, speakers and headphones are hidden.' : ''}
          </Text>
        </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
