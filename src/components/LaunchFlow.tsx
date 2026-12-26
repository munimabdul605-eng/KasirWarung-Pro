import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Check,
  Copy,
  KeyRound,
  MessageCircle,
  QrCode,
  ReceiptText,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';
import {
  activateLicenseOnline,
  buildLicenseRequestWaUrl,
  DEV_DEMO_CODE,
  getLicenseServerUrl,
  MAX_LICENSE_DEVICES,
  normalizeLicenseCode,
  replaceLicenseDeviceOnline,
  type LicenseDeviceEntry,
} from '../core/license.ts';
import type { LicenseRecord } from '../types.ts';
import { BarcodeScannerDialog } from './BarcodeScannerDialog.tsx';
import { TeraIconMark, TeraLogotype } from './TeraBrand.tsx';

interface SplashReturningViewProps {
  verified?: boolean;
  message?: string;
}

/** Splash screen Versi 2: tampil singkat setiap membuka ulang atau refresh aplikasi. */
export function SplashReturningView({
  verified = false,
  message = 'Menyiapkan kasir offline...',
}: SplashReturningViewProps) {
  return (
    <main className="relative min-h-dvh overflow-hidden bg-[#F7F7F1] dark:bg-[#0A0A0A] text-[#0A0A0A] dark:text-[#F7F7F1] flex flex-col items-center justify-between px-6 pt-[calc(env(safe-area-inset-top,0px)+48px)] pb-[calc(env(safe-area-inset-bottom,0px)+40px)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[52vh]"
        style={{
          background:
            'radial-gradient(420px 320px at 50% 34%, rgba(199,255,46,0.28), transparent 74%)',
        }}
      />

      <div className="h-6" />

      <div className="relative z-10 flex flex-col items-center text-center gap-4 -translate-y-4">
        <div className="rounded-[26px] shadow-[0_18px_40px_rgba(10,10,10,0.14),0_6px_18px_rgba(199,255,46,0.32)]">
          <TeraIconMark boxed className="h-20 w-20 sm:h-24 sm:w-24" />
        </div>
        <TeraLogotype className="h-10 sm:h-11 w-auto text-[#0A0A0A] dark:text-[#F7F7F1]" />
        <p className="-mt-2 text-xs sm:text-sm font-semibold text-[#6F7780] dark:text-[#C9D0D6]/75">
          Kasir &amp; Pembukuan Offline
        </p>
      </div>

      <div className="relative z-10 flex flex-col items-center gap-3">
        <div className="w-36 h-1.5 rounded-full bg-[#EAECE8] dark:bg-[#1D2024] overflow-hidden p-0.5">
          <div className="h-full rounded-full bg-gradient-to-r from-[#0A0A0A] to-[#C7FF2E] dark:from-[#C7FF2E] dark:to-[#F7F7F1] splash-progress-fill" />
        </div>
        <span className="text-xs font-semibold text-[#6F7780] dark:text-[#C9D0D6]/75">
          {message}
        </span>
        {verified ? (
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white dark:bg-[#141618] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 text-[11px] font-bold shadow-xs">
            <span className="h-2 w-2 rounded-full bg-[#C7FF2E] ring-2 ring-[#0A0A0A] dark:ring-[#F7F7F1]" />
            Lisensi Terverifikasi
          </span>
        ) : null}
      </div>
    </main>
  );
}

interface FirstLaunchGateProps {
  deviceId: string;
  soundEnabled: boolean;
  onActivated: (record: LicenseRecord) => Promise<void>;
}

/** Splash screen Versi 1 (peluncuran perdana) + aktivasi kode Google Sheets. */
export function FirstLaunchGate({
  deviceId,
  soundEnabled,
  onActivated,
}: FirstLaunchGateProps) {
  const [step, setStep] = useState<'welcome' | 'activate'>('welcome');
  const [inputCode, setInputCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [swapState, setSwapState] = useState<{
    devices: LicenseDeviceEntry[];
    swapsRemaining?: number;
  } | null>(null);

  const hasServerUrl = Boolean(getLicenseServerUrl());

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(deviceId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      setCopiedId(false);
    }
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeLicenseCode(inputCode);
    if (!cleaned) {
      setErrorMsg('Masukkan atau scan kode lisensi terlebih dahulu.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setSwapState(null);
    try {
      const res = await activateLicenseOnline(cleaned, deviceId);
      if (!res.ok) {
        setErrorMsg(res.error);
        if (res.code === 'DEVICE_LIMIT_REACHED' && res.devices?.length) {
          setSwapState({
            devices: res.devices,
            swapsRemaining: res.swapsRemaining,
          });
        }
        return;
      }
      await onActivated(res.record);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengaktifkan lisensi.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReplaceDevice = async (oldDeviceId: string) => {
    const cleaned = normalizeLicenseCode(inputCode);
    if (!cleaned) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await replaceLicenseDeviceOnline(cleaned, deviceId, oldDeviceId);
      if (!res.ok) {
        setErrorMsg(res.error);
        if (res.devices?.length) {
          setSwapState({
            devices: res.devices,
            swapsRemaining: res.swapsRemaining,
          });
        }
        return;
      }
      setSwapState(null);
      await onActivated(res.record);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memindahkan perangkat.'
      );
    } finally {
      setBusy(false);
    }
  };

  if (step === 'welcome') {
    return (
      <main className="relative min-h-dvh overflow-hidden bg-[#F7F7F1] dark:bg-[#0A0A0A] text-[#0A0A0A] dark:text-[#F7F7F1] flex flex-col justify-between">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[58vh]"
          style={{
            background:
              'radial-gradient(320px 260px at 22% 16%, rgba(199,255,46,0.52), transparent 72%), radial-gradient(300px 260px at 82% 20%, rgba(212,248,132,0.42), transparent 72%), radial-gradient(360px 250px at 50% 42%, rgba(199,255,46,0.22), transparent 74%)',
          }}
        />

        <div className="relative mx-auto w-full max-w-md h-[48dvh] min-h-[340px] max-h-[460px] pt-[env(safe-area-inset-top,0px)]">
          <div className="relative z-20 pt-9 flex justify-center">
            <TeraLogotype className="h-7 w-auto text-[#0A0A0A] dark:text-[#F7F7F1]" />
          </div>

          <div
            aria-hidden="true"
            className="absolute -top-3 left-7 h-16 w-16 sm:h-[72px] sm:w-[72px] rounded-full bg-gradient-to-br from-[#2D3238] to-[#141618] text-[#F7F7F1] shadow-[0_14px_28px_rgba(10,10,10,0.24)] border border-white/15 flex items-center justify-center -rotate-12"
          >
            <Box size={22} />
          </div>

          <div
            aria-hidden="true"
            className="absolute -top-4 right-10 h-14 w-14 sm:h-16 sm:w-16 rounded-full bg-gradient-to-br from-white to-[#EAECE8] text-[#0A0A0A] shadow-[0_12px_24px_rgba(10,10,10,0.14)] border border-[#0A0A0A]/10 flex items-center justify-center rotate-12"
          >
            <Zap size={20} />
          </div>

          <div
            aria-hidden="true"
            className="absolute top-[25%] left-1/2 -translate-x-1/2 h-24 w-24 sm:h-28 sm:w-28 rounded-full bg-gradient-to-br from-[#DCFF6B] via-[#C7FF2E] to-[#A5DB12] shadow-[0_22px_40px_rgba(10,10,10,0.2),0_8px_18px_rgba(165,219,18,0.3)] border-2 border-white/60 flex items-center justify-center -rotate-6 z-10"
          >
            <div className="h-[78%] w-[78%] rounded-full border border-[#0A0A0A]/15 flex items-center justify-center text-[#0A0A0A]">
              <TeraIconMark className="h-10 w-10 sm:h-11 sm:w-11" />
            </div>
          </div>

          <div
            aria-hidden="true"
            className="absolute top-[48%] left-6 sm:left-8 h-20 w-20 sm:h-24 sm:w-24 rounded-full bg-gradient-to-br from-[#26292E] to-[#0A0A0A] text-[#C7FF2E] shadow-[0_18px_36px_rgba(10,10,10,0.26)] border border-[#C7FF2E]/25 flex items-center justify-center rotate-6"
          >
            <ScanLine size={30} />
          </div>

          <div
            aria-hidden="true"
            className="absolute top-[49%] right-6 sm:right-8 h-20 w-20 sm:h-[88px] sm:w-[88px] rounded-full bg-gradient-to-br from-white to-[#EAECE8] text-[#0A0A0A] shadow-[0_18px_36px_rgba(10,10,10,0.16)] border border-[#0A0A0A]/10 flex items-center justify-center -rotate-12"
          >
            <ReceiptText size={28} />
          </div>

          <div
            aria-hidden="true"
            className="absolute bottom-2 left-1/2 -translate-x-1/2 h-16 w-16 rounded-full bg-white shadow-[0_14px_28px_rgba(10,10,10,0.15)] border border-[#0A0A0A]/10 flex items-center justify-center rotate-6"
          >
            <span className="h-11 w-11 rounded-full bg-[#C7FF2E] text-[#0A0A0A] flex items-center justify-center">
              <ShieldCheck size={22} />
            </span>
          </div>
        </div>

        <div className="relative z-20 mx-auto w-full max-w-md px-6 pb-[calc(env(safe-area-inset-bottom,0px)+34px)] text-center flex flex-col items-center">
          <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight leading-[1.14]">
            Kasir &amp; Pembukuan:
            <br />
            Cepat &amp; Terukur
          </h1>
          <p className="mt-3 text-sm text-[#6F7780] dark:text-[#C9D0D6]/75 leading-relaxed max-w-xs">
            Kelola penjualan, stok grosir, dan kasbon 100% offline langsung dari
            perangkat Anda.
          </p>

          <div
            aria-hidden="true"
            className="mt-6 flex items-center justify-center gap-1.5"
          >
            <span className="w-1 h-2.5 rounded-full bg-[#C9D0D6]" />
            <span className="w-1.5 h-4 rounded-full bg-[#0A0A0A] dark:bg-[#C7FF2E]" />
            <span className="w-1 h-2.5 rounded-full bg-[#C9D0D6]" />
          </div>

          <button
            type="button"
            onClick={() => setStep('activate')}
            className="mt-5 w-full min-h-[54px] rounded-full bg-[#0A0A0A] hover:bg-[#1D2024] dark:bg-[#C7FF2E] dark:hover:bg-[#B8F020] text-[#F7F7F1] dark:text-[#0A0A0A] text-base font-extrabold shadow-[0_14px_30px_rgba(10,10,10,0.22)] inline-flex items-center justify-center gap-2.5 cursor-pointer transition-transform active:scale-[0.99]"
          >
            <span>Mulai</span>
            <span className="h-7 w-7 rounded-full bg-[#C7FF2E] text-[#0A0A0A] dark:bg-[#0A0A0A] dark:text-[#C7FF2E] inline-flex items-center justify-center">
              <ArrowRight size={15} strokeWidth={2.5} />
            </span>
          </button>

          <p className="mt-4 text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
            Sudah punya kode lisensi?{' '}
            <button
              type="button"
              onClick={() => setStep('activate')}
              className="font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1] underline underline-offset-2 cursor-pointer"
            >
              Aktivasi Perangkat
            </button>
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-[#F7F7F1] dark:bg-[#0A0A0A] text-[#0A0A0A] dark:text-[#F7F7F1] px-4 pt-[calc(env(safe-area-inset-top,0px)+18px)] pb-[calc(env(safe-area-inset-bottom,0px)+32px)] flex flex-col justify-center">
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Kembali"
            onClick={() => {
              setErrorMsg('');
              setSwapState(null);
              setStep('welcome');
            }}
            className="h-10 w-10 rounded-full bg-white dark:bg-[#141618] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#1D2024] inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0">
            <TeraLogotype className="h-6 w-auto text-[#0A0A0A] dark:text-[#F7F7F1]" />
            <p className="text-[11px] font-semibold text-[#6F7780] dark:text-[#C9D0D6]/75 mt-0.5">
              Aktivasi Lisensi Jual Putus · Maks. {MAX_LICENSE_DEVICES} HP
            </p>
          </div>
        </div>

        <div className="rounded-[24px] bg-[#0A0A0A] dark:bg-[#141618] border border-[#C9D0D6]/15 text-[#F7F7F1] p-4 sm:p-5 space-y-3.5 shadow-[0_16px_36px_rgba(10,10,10,0.18)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-full bg-[#C9D0D6]/15 text-[#C7FF2E] inline-flex items-center justify-center shrink-0">
              <KeyRound size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <span className="block text-[11px] text-[#C9D0D6]/75">
                ID Perangkat Ini
              </span>
              <strong className="block text-lg font-extrabold tracking-wider tabular-nums truncate">
                {deviceId}
              </strong>
            </div>
          </div>

          <p className="text-xs text-[#C9D0D6]/80 leading-relaxed">
            Masukkan kode lisensi <span className="font-mono text-[#C7FF2E]">TERA-XXXX-XXXX</span>{' '}
            dari admin. Aktivasi awal butuh internet sekali, setelah itu aplikasi berjalan 100% offline.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyId()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-full bg-[#1D2024] border border-[#C9D0D6]/20 hover:bg-[#262A2F] text-[#F7F7F1] text-xs font-bold cursor-pointer"
            >
              {copiedId ? <Check size={14} className="text-[#C7FF2E]" /> : <Copy size={14} />}
              <span>{copiedId ? 'Tersalin' : 'Salin ID'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                window.open(
                  buildLicenseRequestWaUrl(deviceId),
                  '_blank',
                  'noopener,noreferrer'
                )
              }
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-xs font-extrabold cursor-pointer"
            >
              <MessageCircle size={14} />
              <span>Minta Kode WA</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={handleActivateSubmit}
          className="rounded-[24px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="tera-license-input" className="text-xs font-extrabold">
              Kode Lisensi
            </label>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[32px] px-3 rounded-full bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] text-[11px] font-bold cursor-pointer"
            >
              <QrCode size={13} /> Scan QR
            </button>
          </div>

          <input
            id="tera-license-input"
            type="text"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className="w-full min-h-[46px] px-4 rounded-full border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm font-mono font-bold tracking-wider uppercase"
            placeholder="TERA-XXXX-XXXX"
            value={inputCode}
            onChange={(e) => {
              setInputCode(e.target.value.toUpperCase());
              if (errorMsg) setErrorMsg('');
              if (swapState) setSwapState(null);
            }}
          />

          {!hasServerUrl ? (
            <p className="text-[11px] text-[#6F7780] dark:text-[#C9D0D6]/75">
              Mode simulasi lokal (Apps Script belum dihubungkan): coba{' '}
              <button
                type="button"
                onClick={() => {
                  setInputCode(DEV_DEMO_CODE);
                  setErrorMsg('');
                }}
                className="font-mono font-bold text-[#0A0A0A] dark:text-[#C7FF2E] underline underline-offset-2 cursor-pointer"
              >
                {DEV_DEMO_CODE}
              </button>
            </p>
          ) : null}

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-2xl bg-[#FEE2E2] dark:bg-rose-500/15 p-3 text-xs font-semibold text-[#DC2626] dark:text-rose-300"
            >
              {errorMsg}
            </div>
          ) : null}

          {swapState ? (
            <div className="rounded-2xl bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <strong className="font-extrabold">Ganti Perangkat Terdaftar</strong>
                {typeof swapState.swapsRemaining === 'number' ? (
                  <span className="text-[11px] text-[#6F7780]">
                    Sisa kuota pindah: {swapState.swapsRemaining}x
                  </span>
                ) : null}
              </div>
              <div className="space-y-1.5">
                {swapState.devices.map((dev) => (
                  <div
                    key={dev.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#F7F7F1] dark:bg-[#141618] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Smartphone size={14} className="text-[#6F7780] shrink-0" />
                      <div className="min-w-0">
                        <strong className="block truncate">{dev.label}</strong>
                        <span className="block font-mono text-[10px] text-[#6F7780] truncate">
                          {dev.id}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReplaceDevice(dev.id)}
                      className="shrink-0 inline-flex items-center gap-1 min-h-[32px] px-3 rounded-full bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw size={11} /> Ganti
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Menghubungkan...' : 'Aktifkan Tera'}
          </button>
        </form>
      </div>

      <BarcodeScannerDialog
        open={scannerOpen}
        soundEnabled={soundEnabled}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setInputCode(normalizeLicenseCode(code));
          setErrorMsg('');
          setSwapState(null);
          return true;
        }}
      />
    </main>
  );
}
