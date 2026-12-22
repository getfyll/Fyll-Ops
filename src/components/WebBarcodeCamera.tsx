import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';

// Web only. expo-camera's web scanner reads QR codes only, so product labels (Code 128) were never found.
// Uses the browser's own BarcodeDetector where it exists (Chrome on Android), else ZXing loaded from the CDN
// (Safari on iPhone), the same way expo-camera loads its QR reader.
const ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
const ZXING_INTEGRITY = 'sha384-BzBxP10ZE72aitqj5UMmUsbKFliP/DZqA8Wq+BNNhlIJDGoEd1tpkMYXOg9+n6sB';
const DETECTOR_FORMATS = ['code_128', 'ean_13', 'ean_8', 'code_39', 'upc_a', 'upc_e', 'qr_code'];

type ZXingGlobal = {
  BrowserMultiFormatReader: new (hints?: Map<number, unknown>, timeBetweenScansMillis?: number) => {
    decodeFromConstraints: (constraints: MediaStreamConstraints, video: HTMLVideoElement, callback: (result: { getText: () => string } | undefined) => void) => Promise<void>;
    reset: () => void;
  };
  DecodeHintType: Record<string, number>;
  BarcodeFormat: Record<string, number>;
};

let zxingPromise: Promise<ZXingGlobal> | null = null;
const loadZXing = (): Promise<ZXingGlobal> => {
  const existing = (window as unknown as { ZXing?: ZXingGlobal }).ZXing;
  if (existing) return Promise.resolve(existing);
  zxingPromise ??= new Promise<ZXingGlobal>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = ZXING_URL;
    script.integrity = ZXING_INTEGRITY;
    script.crossOrigin = 'anonymous';
    script.async = true;
    script.onload = () => {
      const loaded = (window as unknown as { ZXing?: ZXingGlobal }).ZXing;
      if (loaded) resolve(loaded);
      else reject(new Error('Barcode reader did not load.'));
    };
    script.onerror = () => {
      zxingPromise = null;
      reject(new Error('Barcode reader did not load.'));
    };
    document.head.appendChild(script);
  });
  return zxingPromise;
};

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
const getNativeDetector = async (): Promise<Detector | null> => {
  const Native = (window as unknown as { BarcodeDetector?: { new (options: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
  if (!Native) return null;
  try {
    const supported = (await Native.getSupportedFormats?.()) ?? [];
    if (!supported.includes('code_128')) return null;
    return new Native({ formats: DETECTOR_FORMATS.filter((format) => supported.includes(format)) });
  } catch {
    return null;
  }
};

const BACK_CAMERA: MediaStreamConstraints = {
  audio: false,
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
};

export function WebBarcodeCamera({ active, torch, onScanned, onError }: {
  active: boolean;
  torch: boolean;
  onScanned: (data: string) => void;
  onError?: (message: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const activeRef = useRef<boolean>(active);
  const onScannedRef = useRef(onScanned);
  activeRef.current = active;
  onScannedRef.current = onScanned;

  const report = (value: string | undefined) => {
    const data = value?.trim();
    if (data && activeRef.current) onScannedRef.current(data);
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopReader: (() => void) | undefined;

    const start = async () => {
      try {
        const detector = await getNativeDetector();
        if (stopped) return;
        if (detector) {
          const stream = await navigator.mediaDevices.getUserMedia(BACK_CAMERA);
          if (stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
          video.srcObject = stream;
          await video.play().catch(() => {});
          const tick = async () => {
            if (stopped) return;
            if (activeRef.current && video.readyState >= 2) {
              try {
                const [found] = await detector.detect(video);
                report(found?.rawValue);
              } catch {
                // A frame that could not be read: try the next one.
              }
            }
            timer = setTimeout(tick, 150);
          };
          void tick();
          return;
        }

        const ZXing = await loadZXing();
        if (stopped) return;
        const hints = new Map<number, unknown>();
        const f = ZXing.BarcodeFormat;
        hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [f.CODE_128, f.EAN_13, f.EAN_8, f.CODE_39, f.UPC_A, f.UPC_E, f.QR_CODE]);
        hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
        const reader = new ZXing.BrowserMultiFormatReader(hints, 150);
        stopReader = () => reader.reset();
        await reader.decodeFromConstraints(BACK_CAMERA, video, (result) => report(result?.getText()));
      } catch (error) {
        if (!stopped) onError?.(error instanceof Error ? error.message : 'Could not start the camera.');
      }
    };
    void start();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stopReader?.();
      const stream = video.srcObject as MediaStream | null;
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Torch works on some Android phones; elsewhere the browser ignores it.
  useEffect(() => {
    const track = (videoRef.current?.srcObject as MediaStream | null)?.getVideoTracks()[0];
    track?.applyConstraints({ advanced: [{ torch } as MediaTrackConstraintSet] }).catch(() => {});
  }, [torch]);

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      {React.createElement('video', {
        ref: videoRef,
        autoPlay: true,
        muted: true,
        playsInline: true,
        style: { width: '100%', height: '100%', objectFit: 'cover' },
      })}
    </View>
  );
}
