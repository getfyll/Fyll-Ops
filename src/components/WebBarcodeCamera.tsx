import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';

// Web only. expo-camera's web scanner reads QR codes only, so product labels (Code 128) were never found.
// Uses the browser's own BarcodeDetector where it exists (Chrome on Android), else ZXing loaded from the CDN
// (Safari on iPhone), the same way expo-camera loads its QR reader.
//
// Small labels need detail: the reader wants about 2 camera pixels per thin bar. So ask for full HD, and read
// only the middle of the picture (inside the scan frame), enlarged, rather than the whole frame at its size.
const ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
const ZXING_INTEGRITY = 'sha384-BzBxP10ZE72aitqj5UMmUsbKFliP/DZqA8Wq+BNNhlIJDGoEd1tpkMYXOg9+n6sB';
const DETECTOR_FORMATS = ['code_128', 'ean_13', 'ean_8', 'code_39', 'upc_a', 'upc_e', 'qr_code'];
const SCAN_EVERY_MS = 120;
// The part of the picture to read: the middle 84% across and 36% down, like the scan frame on screen.
const CROP_WIDTH = 0.84;
const CROP_HEIGHT = 0.36;
// Enlarge the crop up to 2x before reading (thin bars survive better), but keep it under this width so big
// webcam frames stay quick to read. Never shrink it.
const READ_WIDTH = 1800;

type ZXingResult = { getText: () => string };
type ZXingGlobal = {
  MultiFormatReader: new () => { setHints: (hints: Map<number, unknown>) => void; decodeWithState: (bitmap: unknown) => ZXingResult; reset: () => void };
  BinaryBitmap: new (binarizer: unknown) => unknown;
  HybridBinarizer: new (source: unknown) => unknown;
  GlobalHistogramBinarizer: new (source: unknown) => unknown;
  HTMLCanvasElementLuminanceSource: new (canvas: HTMLCanvasElement) => unknown;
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

type Detector = { detect: (source: HTMLVideoElement | HTMLCanvasElement) => Promise<{ rawValue: string }[]> };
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
  video: {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1920 },
    height: { ideal: 1080 },
  },
};

// Copies the middle of the video frame into the canvas, enlarged. Returns false until the video has a frame.
const drawCentre = (video: HTMLVideoElement, canvas: HTMLCanvasElement): boolean => {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return false;
  const sw = Math.round(vw * CROP_WIDTH);
  const sh = Math.round(vh * CROP_HEIGHT);
  const scale = Math.min(2, Math.max(1, READ_WIDTH / sw));
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
  if (canvas.width !== dw) canvas.width = dw;
  if (canvas.height !== dh) canvas.height = dh;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(video, Math.round((vw - sw) / 2), Math.round((vh - sh) / 2), sw, sh, 0, 0, dw, dh);
  return true;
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

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canvas = document.createElement('canvas');

    const report = (value: string | undefined) => {
      const data = value?.trim();
      if (data && activeRef.current) onScannedRef.current(data);
    };

    const start = async () => {
      try {
        const [stream, detector] = await Promise.all([
          navigator.mediaDevices.getUserMedia(BACK_CAMERA),
          getNativeDetector(),
        ]);
        if (stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
        video.srcObject = stream;
        await video.play().catch(() => {});
        // Keep refocusing as the label moves closer (Chrome on Android; browsers without it ignore this).
        stream.getVideoTracks()[0]
          ?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
          .catch(() => {});

        // One read of the current frame; returns the code or undefined.
        let readFrame: (frame: number) => Promise<string | undefined>;
        if (detector) {
          readFrame = async (frame) => {
            // The browser's reader copes with the full frame; every other frame, also try the enlarged middle.
            const [found] = await detector.detect(video);
            if (found?.rawValue || frame % 2 === 1 || !drawCentre(video, canvas)) return found?.rawValue;
            const [centre] = await detector.detect(canvas);
            return centre?.rawValue;
          };
        } else {
          const ZXing = await loadZXing();
          if (stopped) return;
          const f = ZXing.BarcodeFormat;
          const hints = new Map<number, unknown>();
          hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [f.CODE_128, f.EAN_13, f.EAN_8, f.CODE_39, f.UPC_A, f.UPC_E, f.QR_CODE]);
          hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
          const reader = new ZXing.MultiFormatReader();
          reader.setHints(hints);
          readFrame = async (frame) => {
            if (!drawCentre(video, canvas)) return undefined;
            const source = new ZXing.HTMLCanvasElementLuminanceSource(canvas);
            // Two ways to tell black from white: one copes with uneven light, the other with blur. Alternate.
            const Binarizer = frame % 2 === 0 ? ZXing.HybridBinarizer : ZXing.GlobalHistogramBinarizer;
            try {
              return reader.decodeWithState(new ZXing.BinaryBitmap(new Binarizer(source))).getText();
            } catch {
              return undefined; // no barcode in this frame
            } finally {
              reader.reset();
            }
          };
        }

        let frame = 0;
        const tick = async () => {
          if (stopped) return;
          if (activeRef.current && video.readyState >= 2) {
            try {
              report(await readFrame(frame));
            } catch {
              // A frame that could not be read: try the next one.
            }
            frame += 1;
          }
          timer = setTimeout(tick, SCAN_EVERY_MS);
        };
        void tick();
      } catch (error) {
        if (!stopped) onError?.(error instanceof Error ? error.message : 'Could not start the camera.');
      }
    };
    void start();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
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
