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
        <div className="relative overflow-hidden rounded-[22px] bg-[#0A0A0A] min-h-[210px] border border-[#C9D0D6]/20">
          <div id={readerId} className="w-full min-h-[210px]" />
          {cameraActive ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 top-0 h-0.5 bg-[#C7FF2E] shadow-[0_0_12px_#C7FF2E] scan-laser-line"
            />
          ) : (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-[#C9D0D6]/75 p-4 text-center">
              <Camera size={28} />
              <p className="text-xs max-w-xs">{statusText}</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`inline-flex items-center gap-2 min-h-[42px] px-4 rounded-full text-sm font-bold cursor-pointer ${
              cameraActive
                ? 'bg-[#DC2626] text-white hover:bg-rose-700'
                : 'bg-[#C7FF2E] text-[#0A0A0A] hover:bg-[#B8F020]'
            }`}
            onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
          >
            {cameraActive ? <CameraOff size={16} /> : <Camera size={16} />}
            {cameraActive ? 'Matikan Kamera' : 'Aktifkan Kamera'}
          </button>

          <button
            type="button"
            className="inline-flex items-center gap-2 min-h-[42px] px-3.5 rounded-full text-sm font-semibold bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#25292E] cursor-pointer"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={16} /> Scan dari Foto
          </button>

          <button
            type="button"
            aria-pressed={continuousMode}
            className={`inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-full text-sm font-semibold border cursor-pointer ${
              continuousMode
                ? 'bg-[#0A0A0A] text-[#C7FF2E] border-[#0A0A0A] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] dark:border-[#C7FF2E]'
                : 'border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-[#6F7780] dark:text-[#C9D0D6]'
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

        <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">{statusText}</p>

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
              className="flex-1 min-h-[44px] px-4 rounded-full border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
              placeholder="Tempel atau ketik barcode, tekan Enter..."
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              autoFocus
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer"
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
