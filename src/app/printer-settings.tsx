import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Bluetooth, Check, ChevronLeft, Printer, RefreshCw } from 'lucide-react-native';
import { useMutation } from '@tanstack/react-query';
import { useThemeColors } from '@/lib/theme';
import { FYLL_LIME, FYLL_LIME_INK } from '@/components/payments/payments-ui';
import { requestWebPrinter } from '@/lib/printer/web-ble-printer';
import {
  canPrintDirect,
  forgetPrinter,
  getSavedPrinter,
  isDirectPrintSupported,
  savePrinter,
  scanForPrinters,
  type FoundPrinter,
  type SavedPrinter,
} from '@/lib/printer/ble-printer';
import { buildTestLabelHtml, printHtmlDirect } from '@/lib/printer/direct-print';

const heading = { fontFamily: 'BricolageGrotesque_700Bold' } as const;
const button = { fontFamily: 'BricolageGrotesque_600SemiBold' } as const;

export default function PrinterSettingsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const isDark = colors.text.primary === '#FFFFFF';
  const cardBg = isDark ? '#1A1A1A' : '#FFFFFF';
  const border = isDark ? '#2A2A2A' : '#ECECEC';

  const [saved, setSaved] = useState<SavedPrinter | null>(null);
  const [found, setFound] = useState<FoundPrinter[]>([]);
  const [scanning, setScanning] = useState<boolean>(false);
  const [showAll, setShowAll] = useState<boolean>(false);
  const [message, setMessage] = useState<string>('');
  const stopScan = useRef<(() => void) | null>(null);

  useEffect(() => {
    void getSavedPrinter().then(setSaved);
    return () => stopScan.current?.();
  }, []);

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
    await savePrinter(next);
    setSaved(next);
    setMessage(`${printer.name} saved. Print a test label to check it.`);
  };

  const pickOnWeb = useMutation({
    mutationFn: async (showAll: boolean) => {
      const device = await requestWebPrinter({ showAll });
      const next = { id: device.id, name: device.name ?? 'Label printer' };
      await savePrinter(next);
      return next;
    },
    onSuccess: (next) => {
      setSaved(next);
      setMessage(`${next.name} saved. Print a test label to check it.`);
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : 'Could not choose a printer.'),
  });

  const testPrint = useMutation({
    mutationFn: async () => {
      if (!saved) throw new Error('Choose a printer first.');
      stopScan.current?.();
      setScanning(false);
      await printHtmlDirect(buildTestLabelHtml(saved.name), { widthMm: 100, heightMm: 150 });
    },
    onSuccess: () => setMessage('Test label sent. If it printed, you are all set.'),
    onError: (error) => setMessage(error instanceof Error ? error.message : 'Test print failed.'),
  });

  const visible = showAll ? found : found.filter((printer) => printer.likelyPrinter);
  const hiddenCount = found.length - visible.length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: border, backgroundColor: cardBg }}>
            <ChevronLeft size={20} color={colors.text.primary} />
          </Pressable>
          <Text style={{ color: colors.text.primary, fontSize: 22, ...heading }}>Label printer</Text>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
          {!canPrintDirect ? (
            <Text style={{ color: colors.text.secondary, fontSize: 15, lineHeight: 22 }}>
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
                <Text style={{ color: colors.text.secondary, fontSize: 12, fontWeight: '700', letterSpacing: 0.8 }}>YOUR PRINTER</Text>
                <Text style={{ color: colors.text.primary, fontSize: 17, marginTop: 2, ...heading }}>{saved ? saved.name : 'None yet'}</Text>
              </View>
            </View>
            {saved ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  onPress={() => testPrint.mutate()}
                  disabled={testPrint.isPending}
                  style={({ pressed }) => ({ flex: 1, height: 48, borderRadius: 999, backgroundColor: FYLL_LIME, opacity: pressed || testPrint.isPending ? 0.8 : 1, alignItems: 'center', justifyContent: 'center' })}
                >
                  <Text style={{ color: FYLL_LIME_INK, fontSize: 15, ...button }}>{testPrint.isPending ? 'Printing…' : 'Print test label'}</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    await forgetPrinter();
                    setSaved(null);
                    setMessage('Printer removed.');
                  }}
                  style={({ pressed }) => ({ height: 48, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: border, opacity: pressed ? 0.7 : 1, alignItems: 'center', justifyContent: 'center' })}
                >
                  <Text style={{ color: colors.text.primary, fontSize: 15, ...button }}>Forget</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={{ color: colors.text.secondary, fontSize: 14, lineHeight: 20 }}>
                Switch your label printer on, close its own app, and choose it below. Fyll remembers it, so every label prints with one tap.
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

          {message ? <Text style={{ color: colors.text.secondary, fontSize: 14, lineHeight: 20, paddingHorizontal: 4 }}>{message}</Text> : null}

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
                <Text style={{ color: colors.text.secondary, fontSize: 14, lineHeight: 20, paddingHorizontal: 18, paddingBottom: 18 }}>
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
                    <Text style={{ flex: 1, color: colors.text.primary, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{printer.name}</Text>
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

          <Text style={{ color: colors.text.secondary, fontSize: 13, lineHeight: 19, paddingHorizontal: 4 }}>
            Works with 4×6 Bluetooth thermal label printers that use TSPL, such as Xprinter and most TDL models.
            {Platform.OS === 'ios' ? ' If your iPhone asks for Bluetooth access, tap Allow.' : ''}
            {Platform.OS === 'web' && canPrintDirect ? ' Your browser shows the label printers it can find: pick yours (e.g. QR-380A) and tap Pair. Lights, speakers and headphones are hidden.' : ''}
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
