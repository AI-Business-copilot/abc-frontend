import { useEffect, useRef, useState } from 'react';
import {
  readBarcodesFromImageData,
  readBarcodesFromImageFile,
  setZXingModuleOverrides,
} from 'zxing-wasm/reader';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';
import { Spinner } from '../../../../components/ui/spinner';
import { Icon } from '../../../products/ui-icon';

// The WASM reader is served from the public folder, so the browser does not fetch it from a CDN.
setZXingModuleOverrides({
  locateFile: (path: string, prefix: string) => {
    if (path.endsWith('.wasm')) {
      return '/zxing_reader.wasm';
    }
    return prefix + path;
  },
});

/**
 * The formats a lot label can carry.
 *
 * The lot label holds a QR code (`LI-<year>-<sequence>`), so `QR-Code` has to be in the list.
 * The barcode formats are kept because a shop may print the code as a barcode instead.
 */
const SCAN_FORMATS = ['QRCode', 'Code128', 'EAN-13'] as const;

interface LotBarcodeScannerModalProps {
  onClose: () => void;
  /**
   * Called with the code that was read. The lookup is left to the caller, so the network call
   * stays out of this component.
   */
  onScan: (code: string) => void;
}

/**
 * Scans the label of a lot item.
 *
 * The label holds the code of one lot item, which is exactly what an audit row points at. So a
 * scan names the product, the SKU and the lot in one go, with nothing to pick by hand.
 */
export function LotBarcodeScannerModal({ onClose, onScan }: LotBarcodeScannerModalProps) {
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isDetected, setIsDetected] = useState(false);
  /** True while the uploaded photo is being read. */
  const [isUploading, setIsUploading] = useState(false);
  /** The message shown when the uploaded photo carries no readable code. */
  const [uploadError, setUploadError] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isScanningRef = useRef(true);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });

  /** Releases the camera. The track is stopped, so the camera light goes off at once. */
  const stopCamera = () => {
    isScanningRef.current = false;
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((track) => {
          track.stop();
          track.enabled = false;
        });
      } catch {
        // ignore
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const handleCode = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;

    // A cooldown, so one label in front of the camera is not reported over and over.
    const now = Date.now();
    if (code === lastScanRef.current.code && now - lastScanRef.current.time < 1200) return;
    lastScanRef.current = { code, time: now };

    setIsDetected(true);
    stopCamera();
    onScan(code);
  };

  /**
   * Reads the code off an uploaded photo.
   *
   * The camera is stopped first, so the photo is the only source of the code and the two do not
   * fight over it. The photo is decoded in the browser and the code is reported straight away,
   * so the lookup starts without the user doing anything else.
   */
  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setUploadError('');
    setIsUploading(true);
    stopCamera();

    try {
      const results = await readBarcodesFromImageFile(file, {
        tryHarder: true,
        tryRotate: true,
        tryInvert: true,
        tryDownscale: true,
        maxNumberOfSymbols: 1,
        formats: [...SCAN_FORMATS],
      });
      if (results && results.length > 0 && results[0].isValid && results[0].text) {
        handleCode(results[0].text.trim());
      } else {
        setUploadError(
          'Không nhận diện được mã lô trong ảnh này. Hãy chụp ảnh rõ hơn hoặc nhập mã bên dưới.',
        );
      }
    } catch {
      setUploadError('Không thể đọc mã từ file ảnh này. Hãy thử ảnh khác hoặc nhập mã bên dưới.');
    } finally {
      setIsUploading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const startCamera = async () => {
      setIsLoading(true);
      setCameraError('');
      isScanningRef.current = true;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        let isBusy = false;

        scanIntervalRef.current = setInterval(async () => {
          const video = videoRef.current;
          if (!video || video.readyState < 2 || !isScanningRef.current || isBusy) return;
          const width = video.videoWidth;
          const height = video.videoHeight;
          if (!width || !height || !ctx) return;

          isBusy = true;
          try {
            if (canvas.width !== width || canvas.height !== height) {
              canvas.width = width;
              canvas.height = height;
            }
            ctx.drawImage(video, 0, 0, width, height);
            const imageData = ctx.getImageData(0, 0, width, height);
            const results = await readBarcodesFromImageData(imageData, {
              maxNumberOfSymbols: 1,
              formats: [...SCAN_FORMATS],
            });
            if (results && results.length > 0 && results[0].isValid) {
              handleCode(results[0].text?.trim() ?? '');
            }
          } catch {
            // A frame that cannot be read is skipped.
          } finally {
            isBusy = false;
          }
        }, 120);
      } catch {
        if (!cancelled) {
          setCameraError(
            'Không thể truy cập camera. Vui lòng cấp quyền camera trong trình duyệt hoặc nhập mã bên dưới.',
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void startCamera();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleKeyDown);
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  return (
    <div
      onClick={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#0f4c3a] text-white">
              <Icon name="qr_code_scanner" className="text-[20px]" />
            </span>
            <div>
              <h2 className="text-[15px] font-bold text-gray-900">Quét mã lô</h2>
              <p className="text-[11.5px] text-gray-500">
                Nhãn lô chứa mã của lô hàng, ví dụ LI-2026-00001
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-700"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="relative h-56 w-full overflow-hidden rounded-xl bg-black">
            <video ref={videoRef} className="h-full w-full object-cover" playsInline muted />
            <div className="pointer-events-none absolute inset-0 grid place-items-center p-4">
              <div
                className={[
                  'h-32 w-64 rounded-xl border-2 transition-colors',
                  isDetected ? 'border-green-400 bg-green-500/20' : 'border-red-500 bg-red-500/10',
                ].join(' ')}
              />
            </div>
            {isLoading && (
              <div className="absolute inset-0 grid place-items-center bg-black/70">
                <Spinner className="h-6 w-6 text-white" />
              </div>
            )}
            {cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 p-4 text-center">
                <Icon name="videocam_off" className="text-[32px] text-red-400" />
                <p className="text-[12px] text-red-300">{cameraError}</p>
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <Input
              type="text"
              value={manualCode}
              onChange={(event) => setManualCode(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && manualCode.trim()) {
                  handleCode(manualCode);
                  setManualCode('');
                }
              }}
              placeholder="Hoặc nhập mã lô (VD: LI-2026-00001)"
              className="flex-1"
            />
            <Button
              type="button"
              disabled={!manualCode.trim()}
              onClick={() => {
                handleCode(manualCode);
                setManualCode('');
              }}
            >
              Tra cứu
            </Button>
          </div>

          {/* A photo of the label: the code is read in the browser and looked up right away. */}
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
            <p className="text-[11.5px] text-gray-600">
              Hoặc tải lên ảnh tem lô đã chụp. Mã trong ảnh được đọc ngay và tra cứu luôn.
            </p>
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-[12.5px] font-semibold text-gray-700 hover:bg-gray-100">
              <Icon name="upload_file" className="text-[16px]" />
              {isUploading ? 'Đang đọc mã trong ảnh...' : 'Chọn ảnh tem lô'}
              <input
                type="file"
                accept="image/*"
                disabled={isUploading}
                className="hidden"
                onChange={(event) => void handleFileUpload(event.target.files)}
              />
            </label>
            {isUploading && (
              <div className="mt-2 flex items-center gap-2 text-[11.5px] text-gray-500">
                <Spinner className="h-4 w-4" />
                Đang giải mã ảnh...
              </div>
            )}
            {uploadError && (
              <p className="mt-2 rounded-md bg-amber-50 border border-amber-200 px-2 py-1 text-[11.5px] text-amber-800">
                {uploadError}
              </p>
            )}
          </div>

          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={handleClose}>
              Đóng
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
