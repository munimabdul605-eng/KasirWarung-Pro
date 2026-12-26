import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  ImagePlus,
  Keyboard,
  Loader2,
  PlusCircle,
  Repeat,
  Zap,
} from 'lucide-react';
import { playBeep } from '../core/audio.ts';
import { computeScannerBox } from '../core/pos.ts';
import { ModalDialog } from './ModalDialog.tsx';

interface BarcodeScannerDialogProps {
  open: boolean;
  soundEnabled: boolean;
  allowRegisterMissing?: boolean;
  onClose: () => void;
  onDetected: (code: string) => boolean | void;
  onRegisterUnregistered?: (code: string) => void;
}

type CameraState = 'idle' | 'starting' | 'active' | 'error';

const QUICK_TEST_CODES = [
  { label: 'Indomie', code: '089686010947' },
  { label: 'Aqua', code: '8886008101053' },
  { label: 'Minyak', code: '8992628020152' },
  { label: 'Beras', code: '8991001000011' },
];

export function BarcodeScannerDialog({
  open,
  soundEnabled,
  allowRegisterMissing = false,
  onClose,
  onDetected,
  onRegisterUnregistered,
}: BarcodeScannerDialogProps) {
  const readerId = useId().replace(/:/g, '_');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastScanRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const sessionRef = useRef(0);

  const [cameraState, setCameraState] = useState<CameraState>('idle');
  const [scanBox, setScanBox] = useState<{ width: number; height: number } | null>(
    null
  );
  const [continuousMode, setContinuousMode] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [statusText, setStatusText] = useState('Membuka kamera belakang...');
  const [unregisteredCode, setUnregisteredCode] = useState('');

  const continuousRef = useRef(continuousMode);
  continuousRef.current = continuousMode;
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const stopCamera = useCallback(async () => {
    sessionRef.current += 1;
    const inst = scannerRef.current;
    scannerRef.current = null;
    setScanBox(null);
    setCameraState('idle');
    if (!inst) return;
    try {
      await inst.stop();
    } catch {
      // Ignore if already stopped
    }
    try {
      inst.clear();
    } catch {
      // Ignore cleanup error
    }
  }, []);

  const handleDecoded = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;

      const now = Date.now();
      if (
        lastScanRef.current.code === code &&
        now - lastScanRef.current.ts < 1500
      ) {
        return;
      }
      lastScanRef.current = { code, ts: now };

      const matched = onDetected(code);
      if (matched === false && allowRegisterMissing) {
        playBeep('error', soundRef.current);
        setUnregisteredCode(code);
        setStatusText(`Barcode "${code}" belum terdaftar di katalog.`);
        return;
      }

      playBeep('scan', soundRef.current);
      setUnregisteredCode('');
      setStatusText(`Berhasil scan: ${code}`);

      if (!continuousRef.current) {
        void stopCamera().then(() => onClose());
      }
    },
    [allowRegisterMissing, onClose, onDetected, stopCamera]
  );

  const waitForReaderWidth = useCallback(
    async (seq: number): Promise<boolean> => {
      for (let frame = 0; frame < 30; frame += 1) {
        if (sessionRef.current !== seq) return false;
        const el = document.getElementById(readerId);
        if (el && el.clientWidth > 0) return true;
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        });
      }
      return sessionRef.current === seq;
    },
    [readerId]
  );

  const startCamera = useCallback(async () => {
    await stopCamera();
    const seq = ++sessionRef.current;
    setUnregisteredCode('');
    setScanBox(null);
    setCameraState('starting');
    setStatusText('Membuka kamera belakang...');

    const ready = await waitForReaderWidth(seq);
    if (!ready || sessionRef.current !== seq) return;

    try {
      const scanner = new Html5Qrcode(readerId, { verbose: false });
      await scanner.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: (vw, vh) => {
            const dims = computeScannerBox(
              vw,
              vh,
              viewportRef.current?.clientHeight || 220
            );
            setScanBox((prev) =>
              prev && prev.width === dims.width && prev.height === dims.height
                ? prev
                : dims
            );
            return dims;
          },
        },
        (decodedText) => {
          handleDecoded(decodedText);
        },
        () => {
          // Per-frame non-match ignored
        }
      );

      if (sessionRef.current !== seq) {
        try {
          await scanner.stop();
        } catch {
          // Ignore stale stop
        }
        try {
          scanner.clear();
        } catch {
          // Ignore stale clear
        }
        return;
      }

      scannerRef.current = scanner;
      setCameraState('active');
      setStatusText('Arahkan barcode atau QR ke dalam kotak hijau.');
    } catch {
      if (sessionRef.current !== seq) return;
      scannerRef.current = null;
      setScanBox(null);
      setCameraState('error');
      setStatusText(
        'Kamera tidak dapat dibuka (izin ditolak / tidak tersedia). Gunakan foto atau input manual.'
      );
    }
  }, [handleDecoded, readerId, stopCamera, waitForReaderWidth]);

  useEffect(() => {
    if (!open) {
      void stopCamera();
      setManualCode('');
      setUnregisteredCode('');
      return;
    }
    void startCamera();
    return () => {
      void stopCamera();
    };
  }, [open, startCamera, stopCamera]);

  const handleGalleryScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await stopCamera();
      const scanner = new Html5Qrcode(readerId, { verbose: false });
      const result = await scanner.scanFile(file, false);
      try {
        scanner.clear();
      } catch {
        // Ignore clear
      }
      handleDecoded(result);
    } catch {
      playBeep('error', soundRef.current);
      setCameraState('error');
      setStatusText('Barcode tidak terbaca dari foto tersebut.');
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    const code = manualCode.trim();
    setManualCode('');
    handleDecoded(code);
  };

  const isCameraOn = cameraState === 'active' || cameraState === 'starting';

  return (
    <ModalDialog
      open={open}
      title="Scan Barcode &amp; QR Kamera"
      onClose={() => {
        void stopCamera().then(() => onClose());
      }}
      size="md"
    >
      <div className="space-y-3">
        <div
          ref={viewportRef}
          className="relative overflow-hidden rounded-[22px] bg-[#0A0A0A] h-[220px] sm:h-[240px] flex items-center justify-center border border-[#C9D0D6]/20"
        >
          <div id={readerId} className="kw-qr-reader w-full shrink-0" />

          {cameraState === 'active' && scanBox ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10"
              style={
                {
                  width: `${scanBox.width}px`,
                  height: `${scanBox.height}px`,
                  '--scan-travel': `${Math.max(12, scanBox.height - 14)}px`,
                } as CSSProperties
              }
            >
              <span className="absolute top-0 left-0 h-6 w-6 rounded-tl-xl border-t-[3px] border-l-[3px] border-[#C7FF2E]" />
              <span className="absolute top-0 right-0 h-6 w-6 rounded-tr-xl border-t-[3px] border-r-[3px] border-[#C7FF2E]" />
              <span className="absolute bottom-0 left-0 h-6 w-6 rounded-bl-xl border-b-[3px] border-l-[3px] border-[#C7FF2E]" />
              <span className="absolute bottom-0 right-0 h-6 w-6 rounded-br-xl border-b-[3px] border-r-[3px] border-[#C7FF2E]" />
              <div className="absolute inset-x-2.5 top-0 h-[2px] rounded-full bg-[#C7FF2E] shadow-[0_0_10px_#C7FF2E,0_0_2px_#FFFFFF] scan-laser-line" />
            </div>
          ) : null}

          {cameraState !== 'active' ? (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#0A0A0A]/90 text-[#C9D0D6]/85 p-4 text-center">
              {cameraState === 'starting' ? (
                <Loader2 size={26} className="animate-spin text-[#C7FF2E]" />
              ) : cameraState === 'error' ? (
                <CameraOff size={26} className="text-[#C9D0D6]/75" />
              ) : (
                <Camera size={26} className="text-[#C9D0D6]/75" />
              )}
              <p className="text-xs max-w-xs leading-relaxed">{statusText}</p>
              {cameraState !== 'starting' ? (
                <button
                  type="button"
                  className="mt-0.5 inline-flex items-center gap-1.5 min-h-[36px] px-4 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-xs font-extrabold cursor-pointer"
                  onClick={() => void startCamera()}
                >
                  <Camera size={14} />
                  {cameraState === 'error' ? 'Coba Lagi' : 'Aktifkan Kamera'}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-full text-xs font-bold cursor-pointer ${
              isCameraOn
                ? 'bg-[#DC2626] text-white hover:bg-rose-700'
                : 'bg-[#C7FF2E] text-[#0A0A0A] hover:bg-[#B8F020]'
            }`}
            onClick={() => (isCameraOn ? void stopCamera() : void startCamera())}
          >
            {isCameraOn ? <CameraOff size={14} /> : <Camera size={14} />}
            <span>{isCameraOn ? 'Matikan' : 'Kamera'}</span>
          </button>

          <button
            type="button"
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-full text-xs font-semibold bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#25292E] cursor-pointer"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={14} />
            <span>Dari Foto</span>
          </button>

          <button
            type="button"
            aria-pressed={continuousMode}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-full text-xs font-semibold border cursor-pointer ${
              continuousMode
                ? 'bg-[#0A0A0A] text-[#C7FF2E] border-[#0A0A0A] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] dark:border-[#C7FF2E]'
                : 'border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-[#6F7780] dark:text-[#C9D0D6]'
            }`}
            onClick={() => setContinuousMode((v) => !v)}
          >
            <Repeat size={14} />
            <span>Beruntun</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="visually-hidden"
            onChange={handleGalleryScan}
          />
        </div>

        {cameraState === 'active' ? (
          <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
            {statusText}
          </p>
        ) : null}

        {unregisteredCode && onRegisterUnregistered ? (
          <div className="flex items-center justify-between gap-3 rounded-[18px] bg-[#C7FF2E]/25 dark:bg-[#C7FF2E]/15 border border-[#C7FF2E]/50 p-3">
            <div className="text-xs">
              <strong className="block text-[#0A0A0A] dark:text-[#C7FF2E]">
                Barcode belum terdaftar
              </strong>
              <span className="tabular-nums text-[#6F7780] dark:text-[#C9D0D6]">
                Kode: {unregisteredCode}
              </span>
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-xs font-extrabold cursor-pointer"
              onClick={() => {
                const code = unregisteredCode;
                void stopCamera().then(() => {
                  onClose();
                  onRegisterUnregistered(code);
                });
              }}
            >
              <PlusCircle size={15} /> Daftar Sekarang
            </button>
          </div>
        ) : null}

        <form onSubmit={handleManualSubmit} className="space-y-1.5">
          <label
            htmlFor="manual-barcode-input"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A0A0A] dark:text-[#F7F7F1]"
          >
            <Keyboard size={14} /> Input Manual / Scanner USB &amp; Bluetooth
          </label>
          <div className="flex gap-2">
            <input
              id="manual-barcode-input"
              type="text"
              className="flex-1 min-h-[42px] px-4 rounded-full border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
              placeholder="Tempel atau ketik barcode, tekan Enter..."
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
            />
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer"
            >
              Pakai
            </button>
          </div>
        </form>

        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#6F7780] dark:text-[#C9D0D6]/75">
            <Zap size={13} /> Tes Cepat Barcode Bawaan:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TEST_CODES.map((item) => (
              <button
                key={item.code}
                type="button"
                className="min-h-[34px] px-3 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 text-xs font-semibold hover:bg-[#EAECE8] dark:hover:bg-[#25292E] cursor-pointer"
                onClick={() => handleDecoded(item.code)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
