import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  ImagePlus,
  Keyboard,
  PlusCircle,
  Repeat,
  Zap,
} from 'lucide-react';
import { playBeep } from '../core/audio.ts';
import { ModalDialog } from './ModalDialog.tsx';

interface BarcodeScannerDialogProps {
  open: boolean;
  soundEnabled: boolean;
  allowRegisterMissing?: boolean;
  onClose: () => void;
  onDetected: (code: string) => boolean | void;
  onRegisterUnregistered?: (code: string) => void;
}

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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastScanRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });

  const [cameraActive, setCameraActive] = useState(false);
  const [continuousMode, setContinuousMode] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [statusText, setStatusText] = useState(
    'Klik Aktifkan Kamera atau tembak barcode lewat scanner USB / input manual.'
  );
  const [unregisteredCode, setUnregisteredCode] = useState('');

  const continuousRef = useRef(continuousMode);
  continuousRef.current = continuousMode;
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    if (!inst) return;
    scannerRef.current = null;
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
    setCameraActive(false);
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

  const startCamera = useCallback(async () => {
    setUnregisteredCode('');
    setStatusText('Meminta izin kamera belakang...');
    try {
      await stopCamera();
      const scanner = new Html5Qrcode(readerId, { verbose: false });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 240, height: 140 },
        },
        (decodedText) => {
          handleDecoded(decodedText);
        },
        () => {
          // Per-frame non-match ignored
        }
      );
      setCameraActive(true);
      setStatusText('Kamera aktif. Arahkan garis ke barcode atau QR barang.');
    } catch {
      scannerRef.current = null;
      setCameraActive(false);
      setStatusText(
        'Kamera tidak dapat dibuka (izin ditolak / tidak tersedia). Gunakan Scan Foto atau input manual.'
      );
    }
  }, [handleDecoded, readerId, stopCamera]);

  useEffect(() => {
    if (!open) {
      void stopCamera();
      setManualCode('');
      setUnregisteredCode('');
      return;
    }
    setStatusText('Klik Aktifkan Kamera atau gunakan input manual / USB scanner.');
    return () => {
      void stopCamera();
    };
  }, [open, stopCamera]);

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

  return (
    <ModalDialog
      open={open}
      title="Scan Barcode &amp; QR Kamera"
      onClose={() => {
        void stopCamera().then(() => onClose());
      }}
      size="md"
    >
      <div className="space-y-3.5">
        <div className="relative overflow-hidden rounded-[22px] bg-[#09090B] min-h-[210px] border border-white/10">
          <div id={readerId} className="w-full min-h-[210px]" />
          {cameraActive ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 top-0 h-0.5 bg-emerald-400 shadow-[0_0_12px_#22C55E] scan-laser-line"
            />
          ) : (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-zinc-400 p-4 text-center">
              <Camera size={28} />
              <p className="text-xs max-w-xs">{statusText}</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`inline-flex items-center gap-2 min-h-[42px] px-4 rounded-full text-sm font-semibold cursor-pointer ${
              cameraActive
                ? 'bg-[#DC2626] text-white hover:bg-rose-700'
                : 'bg-[#09090B] text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200'
            }`}
            onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
          >
            {cameraActive ? <CameraOff size={16} /> : <Camera size={16} />}
            {cameraActive ? 'Matikan Kamera' : 'Aktifkan Kamera'}
          </button>

          <button
            type="button"
            className="inline-flex items-center gap-2 min-h-[42px] px-3.5 rounded-full text-sm font-semibold bg-[#F4F5F7] dark:bg-[#1F1F24] hover:bg-zinc-200/80 dark:hover:bg-white/10 cursor-pointer"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={16} /> Scan dari Foto
          </button>

          <button
            type="button"
            aria-pressed={continuousMode}
            className={`inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-full text-sm font-semibold border cursor-pointer ${
              continuousMode
                ? 'bg-[#09090B] text-white border-[#09090B] dark:bg-white dark:text-[#09090B] dark:border-white'
                : 'border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#1F1F24] text-zinc-600 dark:text-zinc-300'
            }`}
            onClick={() => setContinuousMode((v) => !v)}
          >
            <Repeat size={15} /> Scan Beruntun
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="visually-hidden"
            onChange={handleGalleryScan}
          />
        </div>

        <p className="text-xs text-zinc-600 dark:text-zinc-400">{statusText}</p>

        {unregisteredCode && onRegisterUnregistered ? (
          <div className="flex items-center justify-between gap-3 rounded-[18px] bg-[#FEF3C7] dark:bg-amber-500/15 p-3">
            <div className="text-xs">
              <strong className="block text-[#B45309] dark:text-amber-300">
                Barcode belum terdaftar
              </strong>
              <span className="tabular-nums text-zinc-700 dark:text-zinc-300">
                Kode: {unregisteredCode}
              </span>
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-[#09090B] hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] text-white text-xs font-bold cursor-pointer"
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
            className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-200"
          >
            <Keyboard size={14} /> Input Manual / Scanner USB &amp; Bluetooth
          </label>
          <div className="flex gap-2">
            <input
              id="manual-barcode-input"
              type="text"
              className="flex-1 min-h-[44px] px-4 rounded-full border border-black/[0.08] dark:border-white/10 bg-[#F4F5F7] dark:bg-[#1F1F24] text-sm tabular-nums"
              placeholder="Tempel atau ketik barcode, tekan Enter..."
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              autoFocus
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-full bg-[#09090B] hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 text-white text-sm font-bold cursor-pointer"
            >
              Pakai
            </button>
          </div>
        </form>

        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            <Zap size={13} /> Tes Cepat Barcode Bawaan:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TEST_CODES.map((item) => (
              <button
                key={item.code}
                type="button"
                className="min-h-[34px] px-3 rounded-full bg-[#F4F5F7] dark:bg-[#1F1F24] text-xs font-semibold hover:bg-zinc-200/80 dark:hover:bg-white/10 cursor-pointer"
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
