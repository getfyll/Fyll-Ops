// Renders queued label pages in a WebView, captures each as a picture, converts it to printer dots
// and sends it to the Bluetooth printer, while showing a small "Printing…" sheet.
// On the web (Chrome / Edge) the page is drawn on a canvas instead and sent over Web Bluetooth.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { captureRef } from 'react-native-view-shot';
import * as Haptics from 'expo-haptics';
import { Printer, X } from 'lucide-react-native';
import { useDirectPrintStore } from '@/lib/printer/direct-print';
import { pngToMonoBitmap } from '@/lib/printer/raster';
import { buildTsplBitmapJob } from '@/lib/printer/tspl';
import { savePrinter, sendToPrinter } from '@/lib/printer/ble-printer';
import { getKnownWebPrinter, requestWebPrinter, sendToWebPrinter, type WebBleDevice } from '@/lib/printer/web-ble-printer';
import { renderLabelPagesForPrinter } from '@/lib/printer/web-render';
import { useThemeColors } from '@/lib/theme';
import { FYLL_LIME, FYLL_LIME_INK } from '@/components/payments/payments-ui';

const CSS_PX_PER_MM = 96 / 25.4;

// Runs inside the WebView: tidy the page for capture, report how many label pages there are,
// and expose showPage(i) so we can capture one label at a time.
const BRIDGE_JS = `
(function () {
  var style = document.createElement('style');
  style.innerHTML = 'html,body{background:#fff!important;margin:0!important;padding:0!important;overflow:hidden!important}' +
    '.page{margin:0!important;box-shadow:none!important}';
  document.head.appendChild(style);
  window.__fyllShowPage = function (index) {
    var pages = document.querySelectorAll('.page');
    for (var i = 0; i < pages.length; i++) pages[i].style.display = i === index ? 'block' : 'none';
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'shown', index: index }));
    }); });
  };
  function ready() {
    var count = Math.max(1, document.querySelectorAll('.page').length);
    var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    fonts.then(function () {
      setTimeout(function () { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ready', count: count })); }, 250);
    });
  }
  if (document.readyState === 'complete') ready(); else window.addEventListener('load', ready);
})();
true;
`;

type Phase = 'preparing' | 'connect' | 'printing' | 'done' | 'error';

export function DirectPrintHost() {
  const job = useDirectPrintStore((s) => s.job);
  const setJob = useDirectPrintStore((s) => s.setJob);
  const colors = useThemeColors();
  const { width: screenWidth } = useWindowDimensions();
  const webRef = useRef<WebView>(null);
  const captureViewRef = useRef<View>(null);
  const shownResolver = useRef<((index: number) => void) | null>(null);
  const cancelled = useRef<boolean>(false);
  const [pageCount, setPageCount] = useState<number>(0);
  const [pageIndex, setPageIndex] = useState<number>(0);
  const [progress, setProgress] = useState<number>(0);
  const [phase, setPhase] = useState<Phase>('preparing');
  const [errorText, setErrorText] = useState<string>('');
  const [previewUrl, setPreviewUrl] = useState<string>('');

  useEffect(() => {
    if (!job) return;
    cancelled.current = false;
    setPageCount(0);
    setPageIndex(0);
    setProgress(0);
    setPhase('preparing');
    setErrorText('');
    setPreviewUrl('');
  }, [job]);

  const finish = useCallback((error?: Error) => {
    const current = useDirectPrintStore.getState().job;
    if (!current) return;
    if (error) current.reject(error);
    else current.resolve();
    setJob(null);
  }, [setJob]);

  const runJob = useCallback(async (count: number) => {
    const current = useDirectPrintStore.getState().job;
    if (!current) return;
    setPageCount(count);
    try {
      for (let i = 0; i < count; i += 1) {
        if (cancelled.current) throw new Error('Printing cancelled.');
        setPageIndex(i);
        setPhase('preparing');
        await new Promise<number>((resolve) => {
          shownResolver.current = resolve;
          webRef.current?.injectJavaScript(`window.__fyllShowPage(${i}); true;`);
        });
        const base64 = await captureRef(captureViewRef, { format: 'png', quality: 1, result: 'base64' });
        const bitmap = pngToMonoBitmap(base64, current.widthMm, current.heightMm);
        const data = buildTsplBitmapJob(bitmap, current.widthMm, current.heightMm);
        setPhase('printing');
        await sendToPrinter(current.printer, data, (fraction) => setProgress((i + fraction) / count));
      }
      setPhase('done');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTimeout(() => finish(), 700);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Printing failed.';
      setErrorText(message);
      setPhase('error');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  }, [finish]);

  const failWith = useCallback((error: unknown) => {
    setErrorText(error instanceof Error ? error.message : 'Printing failed.');
    setPhase('error');
  }, []);

  // Web: Chrome / Edge with Web Bluetooth.
  const runWebJob = useCallback(async (device?: WebBleDevice) => {
    const current = useDirectPrintStore.getState().job;
    if (!current) return;
    try {
      setPhase('preparing');
      const target = device ?? await getKnownWebPrinter(current.printer.id);
      if (!target) {
        // The browser needs a tap before it will reconnect to a Bluetooth device.
        setPhase('connect');
        return;
      }
      const pages = await renderLabelPagesForPrinter(current.html, current.widthMm, current.heightMm);
      setPageCount(pages.length);
      for (let i = 0; i < pages.length; i += 1) {
        if (cancelled.current) throw new Error('Printing cancelled.');
        setPageIndex(i);
        setPreviewUrl(pages[i].previewUrl);
        setPhase('printing');
        const data = buildTsplBitmapJob(pages[i].bitmap, current.widthMm, current.heightMm);
        await sendToWebPrinter(target, data, (fraction) => setProgress((i + fraction) / pages.length));
      }
      setPhase('done');
      setTimeout(() => finish(), 900);
    } catch (error) {
      failWith(error);
    }
  }, [finish, failWith]);

  useEffect(() => {
    if (Platform.OS === 'web' && job) void runWebJob();
  }, [job, runWebJob]);

  const connectOnWeb = async () => {
    try {
      const device = await requestWebPrinter();
      const role = useDirectPrintStore.getState().job?.role ?? 'shipping';
      await savePrinter({ id: device.id, name: device.name ?? 'Label printer' }, role);
      void runWebJob(device);
    } catch (error) {
      failWith(error);
    }
  };

  // Watchdog (app): if the label page never reports ready, show an error instead of hanging.
  const gotReady = useRef<boolean>(false);
  useEffect(() => {
    if (!job || Platform.OS === 'web') return;
    gotReady.current = false;
    const timer = setTimeout(() => {
      if (!gotReady.current && useDirectPrintStore.getState().job?.id === job.id) {
        failWith(new Error("Couldn't prepare the label. Close this and try again."));
      }
    }, 20000);
    return () => clearTimeout(timer);
  }, [job, failWith]);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    let message: { type?: string; count?: number; index?: number } = {};
    try {
      message = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (message.type === 'ready') {
      if (gotReady.current) return;
      gotReady.current = true;
      void runJob(message.count ?? 1);
    }
    if (message.type === 'shown') {
      // Give WebKit a moment to paint before we take the picture.
      setTimeout(() => shownResolver.current?.(message.index ?? 0), 120);
    }
  }, [runJob]);

  if (!job) return null;
  const isWeb = Platform.OS === 'web';

  const labelWidth = job.widthMm * CSS_PX_PER_MM;
  const labelHeight = job.heightMm * CSS_PX_PER_MM;
  const previewScale = Math.min(1, (screenWidth - 64) / labelWidth, 300 / labelHeight);
  const isDark = colors.text.primary === '#FFFFFF';
  const sheetBg = isDark ? '#1A1A1A' : '#FFFFFF';
  const title = phase === 'error'
    ? 'Could not print'
    : phase === 'connect'
      ? 'Connect your printer'
    : phase === 'done'
      ? 'Printed'
      : pageCount > 1 ? `Printing label ${pageIndex + 1} of ${pageCount}` : 'Printing label';

  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => undefined}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <View style={{ width: '100%', maxWidth: 420, borderRadius: 28, backgroundColor: sheetBg, padding: 22, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: 10 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: FYLL_LIME, alignItems: 'center', justifyContent: 'center' }}>
              <Printer size={20} color={FYLL_LIME_INK} strokeWidth={2.4} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text.primary, fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold' }}>{title}</Text>
              <Text style={{ color: colors.text.secondary, fontSize: 13, marginTop: 2 }} numberOfLines={1}>{job.printer.name}</Text>
            </View>
          </View>

          {/* The label being printed. It must stay on screen at full opacity for the capture to work. */}
          <View style={{ width: labelWidth * previewScale, height: labelHeight * previewScale, marginTop: 18, overflow: 'hidden', borderRadius: 6, backgroundColor: '#fff', borderWidth: isWeb ? 1 : 0, borderColor: isDark ? '#333' : '#E5E5E5', alignItems: isWeb ? 'center' : undefined, justifyContent: isWeb ? 'center' : undefined }}>
            {isWeb ? (
              previewUrl ? (
                <Image source={{ uri: previewUrl }} style={{ width: labelWidth * previewScale, height: labelHeight * previewScale }} resizeMode="contain" />
              ) : (
                <Printer size={34} color="#BDBDBD" />
              )
            ) : (
            <View style={{ width: labelWidth, height: labelHeight, transform: [{ scale: previewScale }], transformOrigin: 'top left' }}>
              <View ref={captureViewRef} collapsable={false} style={{ width: labelWidth, height: labelHeight, backgroundColor: '#fff' }}>
                <WebView
                  key={job.id}
                  ref={webRef}
                  originWhitelist={['*']}
                  source={{ html: job.html }}
                  injectedJavaScript={BRIDGE_JS}
                  onMessage={onMessage}
                  scrollEnabled={false}
                  javaScriptEnabled
                  style={{ width: labelWidth, height: labelHeight, backgroundColor: '#fff' }}
                />
              </View>
            </View>
            )}
          </View>

          {phase === 'connect' ? (
            <View style={{ alignSelf: 'stretch', marginTop: 16, gap: 12 }}>
              <Text style={{ color: colors.text.secondary, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>
                Your browser needs one tap to reach the printer. Tap below and choose {job.printer.name}.
              </Text>
              <Pressable
                onPress={() => void connectOnWeb()}
                style={({ pressed }) => ({ height: 48, borderRadius: 999, backgroundColor: FYLL_LIME, opacity: pressed ? 0.85 : 1, alignItems: 'center', justifyContent: 'center' })}
              >
                <Text style={{ color: FYLL_LIME_INK, fontSize: 15, fontFamily: 'BricolageGrotesque_600SemiBold' }}>Connect and print</Text>
              </Pressable>
            </View>
          ) : phase === 'error' ? (
            <Text style={{ color: '#DC2626', fontSize: 14, lineHeight: 20, marginTop: 16, textAlign: 'center' }}>{errorText}</Text>
          ) : (
            <View style={{ alignSelf: 'stretch', marginTop: 18 }}>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: isDark ? '#2A2A2A' : '#EEEEEE', overflow: 'hidden' }}>
                <View style={{ width: `${Math.round(progress * 100)}%`, height: 8, borderRadius: 4, backgroundColor: FYLL_LIME }} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10 }}>
                {phase !== 'done' ? <ActivityIndicator size="small" color={colors.text.secondary} /> : null}
                <Text style={{ color: colors.text.secondary, fontSize: 13 }}>
                  {phase === 'preparing' ? 'Preparing label…' : phase === 'printing' ? 'Sending to printer…' : 'Done'}
                </Text>
              </View>
            </View>
          )}

          <Pressable
            onPress={() => {
              cancelled.current = true;
              if (phase === 'done') finish();
              else finish(new Error(phase === 'error' ? errorText : 'Printing cancelled.'));
            }}
            style={{ marginTop: 18, height: 46, alignSelf: 'stretch', borderRadius: 999, borderWidth: 1, borderColor: isDark ? '#333' : '#E5E5E5', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
          >
            <X size={16} color={colors.text.primary} />
            <Text style={{ color: colors.text.primary, fontSize: 14, fontFamily: 'BricolageGrotesque_600SemiBold' }}>{phase === 'error' || phase === 'done' ? 'Close' : 'Cancel'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
