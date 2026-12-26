import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowRight,
  Box,
  ReceiptText,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';
import {
  activateLicenseOnline,
  DEV_DEMO_CODE,
  getLicenseServerUrl,
  MAX_LICENSE_DEVICES,
  normalizeLicenseCode,
  replaceLicenseDeviceOnline,
  type LicenseDeviceEntry,
} from '../core/license.ts';
import type { LicenseRecord } from '../types.ts';
import { ModalDialog } from './ModalDialog.tsx';
import { TeraIconMark, TeraLogotype } from './TeraBrand.tsx';

interface HeroMedallionProps {
  className: string;
  floatDur: string;
  floatDelay: string;
  floatY: string;
  animateEntry?: boolean;
  streakBackground?: string;
  dropFrom?: string;
  dropDelay?: string;
  dropDur?: string;
  children: ReactNode;
}

function HeroMedallion({
  className,
  floatDur,
  floatDelay,
  floatY,
  animateEntry = false,
  streakBackground,
  dropFrom = '-220px',
  dropDelay = '55ms',
  dropDur = '560ms',
  children,
}: HeroMedallionProps) {
  const floatNode = (
    <div
      className="tera-float"
      style={
        {
          '--float-dur': floatDur,
          '--float-delay': floatDelay,
          '--float-y': floatY,
        } as CSSProperties
      }
    >
      {children}
    </div>
  );

  if (!animateEntry) {
    return (
      <div aria-hidden="true" className={className}>
        {floatNode}
      </div>
    );
  }

  return (
    <div aria-hidden="true" className={className}>
      <div
        className="tera-drop-item"
        style={
          {
            '--drop-from': dropFrom,
            '--drop-delay': dropDelay,
            '--drop-dur': dropDur,
          } as CSSProperties
        }
      >
        <span
          aria-hidden="true"
          className="tera-drop-blur pointer-events-none absolute -inset-y-8 inset-x-1 rounded-full"
          style={{ background: streakBackground }}
        />
        <div className="tera-drop-sharp">{floatNode}</div>
      </div>
    </div>
  );
}

function TeraHeroStage({
  animateEntry = false,
  showTopLogotype = true,
}: {
  animateEntry?: boolean;
  showTopLogotype?: boolean;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[58vh]"
        style={{
          background:
            'radial-gradient(320px 260px at 22% 16%, rgba(199,255,46,0.52), transparent 72%), radial-gradient(300px 260px at 82% 20%, rgba(212,248,132,0.42), transparent 72%), radial-gradient(360px 250px at 50% 42%, rgba(199,255,46,0.22), transparent 74%)',
        }}
      />

      <div className="pt-[calc(env(safe-area-inset-top,0px)+14px)]">
        <div className="relative mx-auto w-full max-w-md h-[50dvh] min-h-[360px] max-h-[460px]">
          {showTopLogotype ? (
            <div className="relative z-20 pt-3 flex justify-center">
              <TeraLogotype className="h-7 w-auto text-[#F7F7F1]" />
            </div>
          ) : null}

          <HeroMedallion
            className="absolute top-4 left-5"
            floatDur="4.2s"
            floatDelay="0s"
            floatY="-8px"
            animateEntry={animateEntry}
            streakBackground="linear-gradient(180deg, transparent 0%, rgba(201,208,214,0.45) 55%, rgba(45,50,56,0.85) 75%, transparent 100%)"
            dropFrom="-140px"
            dropDelay="0ms"
            dropDur="500ms"
          >
            <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-full bg-gradient-to-br from-[#2D3238] to-[#141618] text-[#F7F7F1] shadow-[0_14px_28px_rgba(10,10,10,0.34)] border border-white/15 flex items-center justify-center -rotate-12">
              <Box size={20} />
            </div>
          </HeroMedallion>

          <HeroMedallion
            className="absolute top-3 right-6"
            floatDur="4.7s"
            floatDelay="-1.4s"
            floatY="-7px"
            animateEntry={animateEntry}
            streakBackground="linear-gradient(180deg, transparent 0%, rgba(247,247,241,0.85) 55%, rgba(234,236,232,0.4) 82%, transparent 100%)"
            dropFrom="-140px"
            dropDelay="35ms"
            dropDur="500ms"
          >
            <div className="h-13 w-13 sm:h-15 sm:w-15 rounded-full bg-gradient-to-br from-white to-[#EAECE8] text-[#0A0A0A] shadow-[0_12px_24px_rgba(10,10,10,0.22)] border border-[#0A0A0A]/10 flex items-center justify-center rotate-12">
              <Zap size={19} />
            </div>
          </HeroMedallion>

          <HeroMedallion
            className="absolute top-[25%] left-1/2 -translate-x-1/2 z-10"
            floatDur="5.2s"
            floatDelay="-0.6s"
            floatY="-10px"
            animateEntry={animateEntry}
            streakBackground="linear-gradient(180deg, transparent 0%, rgba(199,255,46,0.92) 55%, rgba(165,219,18,0.45) 82%, transparent 100%)"
            dropFrom="-220px"
            dropDelay="55ms"
            dropDur="560ms"
          >
            <div className="h-24 w-24 sm:h-28 sm:w-28 rounded-full bg-gradient-to-br from-[#DCFF6B] via-[#C7FF2E] to-[#A5DB12] shadow-[0_22px_40px_rgba(10,10,10,0.32),0_8px_18px_rgba(165,219,18,0.3)] border-2 border-white/60 flex items-center justify-center -rotate-6">
              <div className="h-[78%] w-[78%] rounded-full border border-[#0A0A0A]/15 flex items-center justify-center text-[#0A0A0A]">
                <TeraIconMark className="h-10 w-10 sm:h-11 sm:w-11" />
              </div>
            </div>
          </HeroMedallion>

          <HeroMedallion
            className="absolute top-[51%] left-6 sm:left-8"
            floatDur="4.5s"
            floatDelay="-2.2s"
            floatY="-8px"
            animateEntry={animateEntry}
            streakBackground="linear-gradient(180deg, transparent 0%, rgba(199,255,46,0.5) 50%, rgba(38,41,46,0.8) 78%, transparent 100%)"
            dropFrom="-260px"
            dropDelay="85ms"
            dropDur="560ms"
          >
            <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-full bg-gradient-to-br from-[#26292E] to-[#0A0A0A] text-[#C7FF2E] shadow-[0_18px_36px_rgba(10,10,10,0.36)] border border-[#C7FF2E]/25 flex items-center justify-center rotate-6">
              <ScanLine size={30} />
            </div>
          </HeroMedallion>

          <HeroMedallion
            className="absolute top-[52%] right-6 sm:right-8"
            floatDur="5.5s"
            floatDelay="-1.1s"
            floatY="-9px"
            animateEntry={animateEntry}
            streakBackground="linear-gradient(180deg, transparent 0%, rgba(247,247,241,0.88) 55%, rgba(234,236,232,0.45) 82%, transparent 100%)"
            dropFrom="-260px"
            dropDelay="115ms"
            dropDur="560ms"
          >
            <div className="h-20 w-20 sm:h-[88px] sm:w-[88px] rounded-full bg-gradient-to-br from-white to-[#EAECE8] text-[#0A0A0A] shadow-[0_18px_36px_rgba(10,10,10,0.24)] border border-[#0A0A0A]/10 flex items-center justify-center -rotate-12">
              <ReceiptText size={28} />
            </div>
          </HeroMedallion>

          <HeroMedallion
            className="absolute bottom-2 left-1/2 -translate-x-1/2"
            floatDur="4.9s"
            floatDelay="-2.8s"
            floatY="-7px"
            animateEntry={animateEntry}
            streakBackground="linear-gradient(180deg, transparent 0%, rgba(247,247,241,0.8) 48%, rgba(199,255,46,0.75) 75%, transparent 100%)"
            dropFrom="-280px"
            dropDelay="145ms"
            dropDur="560ms"
          >
            <div className="h-16 w-16 rounded-full bg-white shadow-[0_14px_28px_rgba(10,10,10,0.24)] border border-[#0A0A0A]/10 flex items-center justify-center rotate-6">
              <span className="h-11 w-11 rounded-full bg-[#C7FF2E] text-[#0A0A0A] flex items-center justify-center">
                <ShieldCheck size={22} />
              </span>
            </div>
          </HeroMedallion>
        </div>
      </div>
    </>
  );
}

interface SplashReturningViewProps {
  verified?: boolean;
  message?: string;
}

/** Splash screen Versi 2 (mode gelap): seluruh ikon ngambang + kloning QR putih & logotype turun berurutan GPU-composited. */
export function SplashReturningView({
  verified = false,
  message = 'Menyiapkan kasir offline...',
}: SplashReturningViewProps) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let id2 = 0;
    const id1 = window.requestAnimationFrame(() => {
      id2 = window.requestAnimationFrame(() => {
        setReady(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(id1);
      if (id2) window.cancelAnimationFrame(id2);
    };
  }, []);

  return (
    <main
      className={`dark relative min-h-dvh overflow-hidden bg-[#0A0A0A] text-[#F7F7F1] flex flex-col justify-between ${
        ready ? 'tera-splash-ready' : ''
      }`}
    >
      <TeraHeroStage animateEntry showTopLogotype={false} />

      <div className="relative z-20 mx-auto w-full max-w-md px-6 pb-[calc(env(safe-area-inset-bottom,0px)+42px)] text-center flex flex-col items-center gap-4">
        <div className="flex items-center justify-center pl-4">
          {/* 1. Kloning ilustrasi QR/barcode putih turun lebih dulu */}
          <div
            className="tera-drop-item"
            style={
              {
                '--drop-from': '-340px',
                '--drop-delay': '170ms',
                '--drop-dur': '580ms',
              } as CSSProperties
            }
          >
            <span
              aria-hidden="true"
              className="tera-drop-blur pointer-events-none absolute -inset-y-7 inset-x-0"
              style={{
                background:
                  'repeating-linear-gradient(90deg, rgba(247,247,241,0.9) 0 3px, transparent 3px 6px)',
                maskImage:
                  'linear-gradient(180deg, transparent 0%, black 40%, black 70%, transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(180deg, transparent 0%, black 40%, black 70%, transparent 100%)',
              }}
            />
            <div className="tera-drop-sharp">
              <TeraIconMark className="h-7 w-7 text-[#F7F7F1]" />
            </div>
          </div>

          {/* 2. Kloning logotype tera turun berurutan menyusul di samping ilustrasi QR */}
          <div
            className="tera-drop-item -ml-4"
            style={
              {
                '--drop-from': '-440px',
                '--drop-delay': '300ms',
                '--drop-dur': '580ms',
              } as CSSProperties
            }
          >
            <span
              aria-hidden="true"
              className="tera-drop-blur pointer-events-none absolute -inset-y-7 inset-x-5 rounded-full"
              style={{
                background:
                  'linear-gradient(180deg, transparent 0%, rgba(247,247,241,0.75) 50%, rgba(247,247,241,0.2) 85%, transparent 100%)',
              }}
            />
            <div className="tera-drop-sharp">
              <TeraLogotype className="h-10 w-auto text-[#F7F7F1]" />
            </div>
          </div>
        </div>

        <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight leading-[1.15] text-[#F7F7F1]">
          Kasir &amp; Pembukuan
          <br />
          Cepat &amp; Terukur
        </h1>

        <span role="status" className="visually-hidden">
          {verified ? 'Lisensi Terverifikasi' : message}
        </span>
      </div>
    </main>
  );
}

interface FirstLaunchGateProps {
  deviceId: string;
  onActivated: (record: LicenseRecord) => Promise<void>;
}

/** Splash screen Versi 1 (mode gelap) + bottom-sheet aktivasi kode Google Sheets. */
export function FirstLaunchGate({ deviceId, onActivated }: FirstLaunchGateProps) {
  const [activateOpen, setActivateOpen] = useState(false);
  const [inputCode, setInputCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [swapState, setSwapState] = useState<{
    devices: LicenseDeviceEntry[];
    swapsRemaining?: number;
  } | null>(null);

  const hasServerUrl = Boolean(getLicenseServerUrl());

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeLicenseCode(inputCode);
    if (!cleaned) {
      setErrorMsg('Masukkan kode lisensi terlebih dahulu.');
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

  return (
    <main className="dark relative min-h-dvh overflow-hidden bg-[#0A0A0A] text-[#F7F7F1] flex flex-col justify-between">
      <TeraHeroStage />

      <div className="relative z-20 mx-auto w-full max-w-md px-6 pb-[calc(env(safe-area-inset-bottom,0px)+38px)] text-center flex flex-col items-center gap-6">
        <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight leading-[1.15] text-[#F7F7F1]">
          Kasir &amp; Pembukuan
          <br />
          Cepat &amp; Terukur
        </h1>

        <button
          type="button"
          onClick={() => {
            setErrorMsg('');
            setSwapState(null);
            setActivateOpen(true);
          }}
          className="w-full min-h-[54px] rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-base font-extrabold shadow-[0_14px_30px_rgba(199,255,46,0.22)] inline-flex items-center justify-center gap-2.5 cursor-pointer transition-transform active:scale-[0.99]"
        >
          <span>Aktifkan Tera</span>
          <span className="h-7 w-7 rounded-full bg-[#0A0A0A] text-[#C7FF2E] inline-flex items-center justify-center">
            <ArrowRight size={15} strokeWidth={2.5} />
          </span>
        </button>
      </div>

      <ModalDialog
        open={activateOpen}
        title="Aktivasi Lisensi"
        variant="bottom-sheet"
        onClose={() => {
          if (!busy) {
            setActivateOpen(false);
            setErrorMsg('');
            setSwapState(null);
          }
        }}
      >
        <form onSubmit={handleActivateSubmit} className="space-y-4">
          <p className="text-xs text-center text-[#C9D0D6]/75">
            Masukkan kode lisensi Anda (maks. {MAX_LICENSE_DEVICES} HP).
          </p>

          <input
            id="tera-license-input"
            aria-label="Kode Lisensi"
            type="text"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className="w-full min-h-[48px] px-4 rounded-full bg-[#1D2024] border border-[#C9D0D6]/20 text-sm text-center font-mono font-bold tracking-wider uppercase text-[#F7F7F1] placeholder:text-[#C9D0D6]/40 focus:outline-none focus:border-[#C7FF2E]"
            placeholder="TERA-XXXX-XXXX"
            value={inputCode}
            onChange={(e) => {
              setInputCode(e.target.value.toUpperCase());
              if (errorMsg) setErrorMsg('');
              if (swapState) setSwapState(null);
            }}
          />

          {!hasServerUrl ? (
            <p className="text-[11px] text-center text-[#C9D0D6]/70">
              Mode simulasi lokal: coba{' '}
              <button
                type="button"
                onClick={() => {
                  setInputCode(DEV_DEMO_CODE);
                  setErrorMsg('');
                }}
                className="font-mono font-bold text-[#C7FF2E] underline underline-offset-2 cursor-pointer"
              >
                {DEV_DEMO_CODE}
              </button>
            </p>
          ) : null}

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-2xl bg-rose-500/15 border border-rose-500/25 p-3 text-xs font-semibold text-rose-300 text-center"
            >
              {errorMsg}
            </div>
          ) : null}

          {swapState ? (
            <div className="rounded-2xl bg-[#1D2024] border border-[#C9D0D6]/15 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <strong className="font-extrabold text-[#F7F7F1]">
                  Ganti Perangkat Terdaftar
                </strong>
                {typeof swapState.swapsRemaining === 'number' ? (
                  <span className="text-[11px] text-[#C9D0D6]/70">
                    Sisa kuota pindah: {swapState.swapsRemaining}x
                  </span>
                ) : null}
              </div>
              <div className="space-y-1.5">
                {swapState.devices.map((dev) => (
                  <div
                    key={dev.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#141618] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Smartphone size={14} className="text-[#C9D0D6]/70 shrink-0" />
                      <div className="min-w-0">
                        <strong className="block truncate text-[#F7F7F1]">
                          {dev.label}
                        </strong>
                        <span className="block font-mono text-[10px] text-[#C9D0D6]/60 truncate">
                          {dev.id}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReplaceDevice(dev.id)}
                      className="shrink-0 inline-flex items-center gap-1 min-h-[32px] px-3 rounded-full bg-[#C7FF2E] text-[#0A0A0A] text-[11px] font-bold cursor-pointer disabled:opacity-50"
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
            className="w-full min-h-[50px] rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Menghubungkan...' : 'Aktifkan Tera'}
          </button>

          <div className="pt-2 flex justify-center">
            <TeraLogotype className="h-5 w-auto text-[#F7F7F1]/55" />
          </div>
        </form>
      </ModalDialog>
    </main>
  );
}
