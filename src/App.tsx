import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  BookOpenCheck,
  Check,
  Moon,
  Package,
  Settings,
  ShoppingCart,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BarcodeScannerDialog } from './components/BarcodeScannerDialog.tsx';
import { KasbonView } from './components/KasbonView.tsx';
import { FirstLaunchGate, SplashReturningView } from './components/LaunchFlow.tsx';
import { PosView } from './components/PosView.tsx';
import { ProductsView } from './components/ProductsView.tsx';
import { ReceiptDialog, ReceiptPaper } from './components/ReceiptDialog.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { TeraIconMark } from './components/TeraBrand.tsx';
import {
  deactivateLicenseOnline,
  isLocalLicenseValidForDevice,
  verifyLicenseOnline,
} from './core/license.ts';
import { getNativeDeviceId, printReceiptHtml } from './core/nativeBridge.ts';
import { roundStock } from './core/pos.ts';
import {
  getResolvedTheme,
  initThemeSync,
  toggleTheme,
  type ResolvedTheme,
} from './core/theme.ts';
import { DEFAULT_SETTINGS } from './data/seed.ts';
import {
  adjustProductStock,
  clearStoreData,
  commitSale,
  deleteHeldCart,
  deleteProduct,
  exportBackupData,
  initAndLoadStore,
  recordKasbonPayment,
  resetDemoData,
  restoreBackupData,
  saveHeldCart,
  saveSettings,
  toggleProductFavorite,
  upsertCustomer,
  upsertProduct,
  voidSale,
  type ClearDataScope,
} from './db.ts';
import type {
  BackupPayload,
  CartItem,
  Customer,
  HeldCart,
  KasbonEntry,
  LicenseRecord,
  PriceMode,
  Product,
  SaleTransaction,
  StoreSettings,
} from './types.ts';

type AppTab = 'kasir' | 'produk' | 'kasbon' | 'laporan' | 'atur';

const NAV_TABS: ReadonlyArray<{
  id: AppTab;
  label: string;
  icon: typeof ShoppingCart;
}> = [
  { id: 'kasir', label: 'Kasir', icon: ShoppingCart },
  { id: 'produk', label: 'Produk', icon: Package },
  { id: 'kasbon', label: 'Kasbon', icon: BookOpenCheck },
  { id: 'laporan', label: 'Laporan', icon: BarChart3 },
  { id: 'atur', label: 'Atur', icon: Settings },
];

export function App() {
  const [tab, setTab] = useState<AppTab>('kasir');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [theme, setTheme] = useState<ResolvedTheme>(() => getResolvedTheme());

  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<SaleTransaction[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [kasbonEntries, setKasbonEntries] = useState<KasbonEntry[]>([]);
  const [heldCarts, setHeldCarts] = useState<HeldCart[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [licenseState, setLicenseState] = useState<{
    checked: boolean;
    record: LicenseRecord | null;
  }>({ checked: false, record: null });
  const [splashDone, setSplashDone] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [priceMode, setPriceMode] = useState<PriceMode>('retail');
  const [globalScannerOpen, setGlobalScannerOpen] = useState(false);
  const [prefillBarcode, setPrefillBarcode] = useState('');

  const [activeReceipt, setActiveReceipt] = useState<{
    tx: SaleTransaction;
    phone?: string;
  } | null>(null);
  const [printPayload, setPrintPayload] = useState<{
    tx: SaleTransaction;
    width: 58 | 80;
  } | null>(null);
  const [toast, setToast] = useState('');
  const subViewBackRef = useRef<(() => boolean) | null>(null);
  const lastBackPressRef = useRef(0);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    const win = window as unknown as {
      __kwHandleAndroidBack?: () => 'handled' | 'exit';
    };
    win.__kwHandleAndroidBack = () => {
      const openDialogs = Array.from(
        document.querySelectorAll<HTMLDialogElement>('dialog[open]')
      );
      const topDialog = openDialogs[openDialogs.length - 1];
      if (topDialog) {
        topDialog.close();
        return 'handled';
      }

      if (subViewBackRef.current?.()) {
        return 'handled';
      }

      if (tab !== 'kasir') {
        setTab('kasir');
        return 'handled';
      }

      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        return 'exit';
      }
      lastBackPressRef.current = now;
      notify('Tekan kembali sekali lagi untuk keluar.');
      return 'handled';
    };

    return () => {
      delete win.__kwHandleAndroidBack;
    };
  }, [tab, notify]);

  useEffect(() => {
    return initThemeSync(setTheme);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const reloadAll = useCallback(async () => {
    try {
      const snap = await initAndLoadStore();
      let effectiveSettings = snap.settings;
      const nativeId = await getNativeDeviceId();
      if (nativeId && nativeId !== effectiveSettings.deviceId) {
        effectiveSettings = { ...effectiveSettings, deviceId: nativeId };
        await saveSettings(effectiveSettings);
      }
      const localRecord = isLocalLicenseValidForDevice(
        effectiveSettings.license,
        effectiveSettings.deviceId
      )
        ? effectiveSettings.license ?? null
        : null;
      setProducts(snap.products);
      setTransactions(snap.transactions);
      setCustomers(snap.customers);
      setKasbonEntries(snap.kasbonEntries);
      setHeldCarts(snap.heldCarts);
      setSettings(effectiveSettings);
      setLicenseState({
        checked: true,
        record: localRecord,
      });
      setLoadError('');
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Gagal memuat database lokal.'
      );
      setLicenseState({ checked: true, record: null });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  useEffect(() => {
    if (!licenseState.checked || !licenseState.record || splashDone) return;
    const timer = window.setTimeout(() => setSplashDone(true), 650);
    return () => window.clearTimeout(timer);
  }, [licenseState.checked, licenseState.record, splashDone]);

  // Silent background verification against Google Sheet when online
  useEffect(() => {
    const rec = licenseState.record;
    if (!rec || typeof navigator !== 'undefined' && !navigator.onLine) return;
    let cancelled = false;
    void verifyLicenseOnline(rec).then(async (res) => {
      if (cancelled) return;
      if (res.ok) {
        const nextSettings = { ...settings, license: res.record };
        setSettings(nextSettings);
        setLicenseState({ checked: true, record: res.record });
        await saveSettings(nextSettings);
      } else if (res.revoked) {
        const cleared = { ...settings, license: null };
        await saveSettings(cleared);
        setSettings(cleared);
        setLicenseState({ checked: true, record: null });
        notify(res.reason || 'Lisensi dinonaktifkan atau dipindahkan.');
      }
    });
    return () => {
      cancelled = true;
    };
    // Run only when license code or device binding changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [licenseState.record?.code, licenseState.record?.deviceId]);

  useEffect(() => {
    if (tab === 'kasbon' && !settings.features.kasbon) {
      setTab('kasir');
    }
  }, [tab, settings.features.kasbon]);

  useEffect(() => {
    if (!settings.features.wholesale && priceMode !== 'retail') {
      setPriceMode('retail');
    }
  }, [settings.features.wholesale, priceMode]);

  const visibleNavTabs = NAV_TABS.filter(
    (t) => t.id !== 'kasbon' || settings.features.kasbon
  );

  const handleGlobalBarcodeDetected = useCallback(
    (code: string): boolean => {
      const clean = code.trim().toLowerCase();
      const match = products.find((p) => p.barcode.toLowerCase() === clean);
      if (!match) {
        return false;
      }
      setCart((prev) => {
        const idx = prev.findIndex(
          (item) => item.productId === match.id && item.unitMode === 'base'
        );
        if (idx === -1) {
          return [...prev, { productId: match.id, unitMode: 'base', qty: 1 }];
        }
        return prev.map((item, i) =>
          i === idx ? { ...item, qty: roundStock(item.qty + 1) } : item
        );
      });
      setTab('kasir');
      notify(`${match.name} ditambahkan ke keranjang.`);
      return true;
    },
    [notify, products]
  );

  const handleToggleSound = async () => {
    const next = { ...settings, soundEnabled: !settings.soundEnabled };
    setSettings(next);
    await saveSettings(next);
    notify(next.soundEnabled ? 'Suara beep kasir aktif.' : 'Suara beep dimatikan.');
  };

  const handlePrintReceipt = useCallback(
    (tx: SaleTransaction, width: 58 | 80) => {
      setPrintPayload({ tx, width });
      window.setTimeout(() => {
        void printReceiptHtml(`Struk-${tx.receiptNo}`, width).then((res) => {
          if (!res.ok && res.message) {
            notify(res.message);
          }
        });
      }, 120);
    },
    [notify]
  );

  if (loading || !licenseState.checked) {
    return <SplashReturningView message="Menyiapkan database kasir offline..." />;
  }

  if (loadError) {
    return (
      <main className="min-h-dvh bg-[#F7F7F1] dark:bg-[#0A0A0A] grid place-items-center p-6">
        <div className="rounded-[24px] border border-[#DC2626]/20 bg-white dark:bg-[#141618] p-6 text-center max-w-xs w-full space-y-3">
          <strong className="block text-base font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1]">
            Gagal Membuka Penyimpanan Offline
          </strong>
          <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">{loadError}</p>
          <button
            type="button"
            className="min-h-[42px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-bold cursor-pointer"
            onClick={() => void reloadAll()}
          >
            Coba Lagi
          </button>
        </div>
      </main>
    );
  }

  if (!licenseState.record) {
    return (
      <FirstLaunchGate
        deviceId={settings.deviceId}
        soundEnabled={settings.soundEnabled}
        onActivated={async (record) => {
          await saveSettings({ ...settings, license: record });
          setLicenseState({ checked: true, record });
          setSplashDone(true);
          await reloadAll();
          notify('Lisensi Tera aktif!');
        }}
      />
    );
  }

  if (!splashDone) {
    return <SplashReturningView verified />;
  }

  return (
    <div className="min-h-dvh bg-[#F7F7F1] dark:bg-[#0A0A0A] pb-[calc(88px+env(safe-area-inset-bottom,0px)+4.75rem)] lg:pb-10">
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[calc(env(safe-area-inset-top,0px)+68px)] left-1/2 -translate-x-1/2 z-50 rounded-full bg-[#0A0A0A] dark:bg-[#1D2024] border border-[#C9D0D6]/15 text-[#F7F7F1] pl-2.5 pr-4 py-1.5 text-xs font-bold shadow-[0_12px_28px_rgba(0,0,0,0.28)] max-w-[92vw] inline-flex items-center gap-2"
        >
          <span className="h-5 w-5 rounded-full bg-[#C7FF2E] text-[#0A0A0A] inline-flex items-center justify-center shrink-0">
            <Check size={12} strokeWidth={3} />
          </span>
          <span className="truncate">{toast}</span>
        </div>
      ) : null}

      {/* Minimalist Top Bar (Reference Style) */}
      <header
        className={`sticky top-0 z-30 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md ${
          tab === 'kasir'
            ? 'bg-[#F7F7F1]/95 dark:bg-[#141618]/95'
            : 'bg-[#F7F7F1]/90 dark:bg-[#0A0A0A]/90'
        }`}
      >
        <div className="max-w-7xl mx-auto h-16 px-3.5 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-10 w-10 rounded-full bg-[#C7FF2E] text-[#0A0A0A] inline-flex items-center justify-center shrink-0">
              <TeraIconMark className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <strong className="block text-sm sm:text-[15px] font-extrabold tracking-tight text-[#0A0A0A] dark:text-[#F7F7F1] truncate">
                {settings.storeName}
              </strong>
              <span className="block text-[11px] text-[#6F7780] dark:text-[#C9D0D6]/75 truncate">
                Warung &amp; Grosir •{' '}
                {settings.storeAddress || 'Kasir Offline'}
              </span>
            </div>
          </div>

          {/* Desktop Nav Pill */}
          <nav
            aria-label="Navigasi Utama"
            className="hidden md:flex items-center gap-1 rounded-full bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/50 dark:border-[#C9D0D6]/15 p-1"
          >
            {visibleNavTabs.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-4 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#C7FF2E] text-[#0A0A0A]'
                      : 'text-[#6F7780] dark:text-[#C9D0D6]/80 hover:text-[#0A0A0A] dark:hover:text-[#F7F7F1]'
                  }`}
                >
                  <Icon size={15} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Actions: Sound Beep, Theme Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label={
                settings.soundEnabled
                  ? 'Matikan suara beep kasir'
                  : 'Aktifkan suara beep kasir'
              }
              className="h-10 w-10 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#262A2F] text-[#0A0A0A] dark:text-[#F7F7F1] inline-flex items-center justify-center cursor-pointer transition-colors"
              onClick={() => void handleToggleSound()}
            >
              {settings.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            <button
              type="button"
              aria-label={
                theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'
              }
              className="h-10 w-10 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#262A2F] text-[#0A0A0A] dark:text-[#F7F7F1] inline-flex items-center justify-center cursor-pointer transition-colors"
              onClick={() => setTheme(toggleTheme())}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-4 py-3.5">
        {tab === 'kasir' ? (
          <PosView
            products={products}
            customers={customers}
            transactions={transactions}
            heldCarts={heldCarts}
            settings={settings}
            cart={cart}
            priceMode={priceMode}
            onChangeCart={setCart}
            onChangePriceMode={setPriceMode}
            onToggleFavorite={async (id) => {
              await toggleProductFavorite(id);
              await reloadAll();
            }}
            onCommitSale={async (sale, updatedProducts, kasbonEntry, updatedCustomer) => {
              await commitSale(sale, updatedProducts, kasbonEntry, updatedCustomer);
              await reloadAll();
            }}
            onSaveHeldCart={async (held) => {
              await saveHeldCart(held);
              await reloadAll();
            }}
            onDeleteHeldCart={async (id) => {
              await deleteHeldCart(id);
              await reloadAll();
            }}
            onOpenScanner={() => setGlobalScannerOpen(true)}
            onSaleSuccess={(sale, phone) => setActiveReceipt({ tx: sale, phone })}
            onNotify={notify}
          />
        ) : null}

        {tab === 'produk' ? (
          <ProductsView
            products={products}
            settings={settings}
            prefillBarcode={prefillBarcode}
            onClearPrefillBarcode={() => setPrefillBarcode('')}
            onSaveProduct={async (product) => {
              await upsertProduct(product);
              await reloadAll();
            }}
            onDeleteProduct={async (id) => {
              await deleteProduct(id);
              await reloadAll();
            }}
            onAdjustStock={async (id, delta) => {
              await adjustProductStock(id, delta);
              await reloadAll();
            }}
            onNotify={notify}
          />
        ) : null}

        {tab === 'kasbon' ? (
          <KasbonView
            customers={customers}
            kasbonEntries={kasbonEntries}
            settings={settings}
            onSaveCustomer={async (cust) => {
              await upsertCustomer(cust);
              await reloadAll();
            }}
            onRecordPayment={async (customerId, amount, note) => {
              await recordKasbonPayment(customerId, amount, note);
              await reloadAll();
            }}
            onNotify={notify}
          />
        ) : null}

        {tab === 'laporan' ? (
          <ReportsView
            transactions={transactions}
            products={products}
            customers={customers}
            settings={settings}
            theme={theme}
            onVoidTransaction={async (txId) => {
              await voidSale(txId);
              await reloadAll();
            }}
            onOpenReceipt={(tx) => setActiveReceipt({ tx })}
            onNotify={notify}
          />
        ) : null}

        {tab === 'atur' ? (
          <SettingsView
            settings={settings}
            licenseInfo={licenseState.record}
            onSaveSettings={async (next) => {
              await saveSettings(next);
              await reloadAll();
            }}
            onExportBackup={exportBackupData}
            onRestoreBackup={async (payload: BackupPayload) => {
              await restoreBackupData(payload);
              await reloadAll();
            }}
            onClearData={async (scope: ClearDataScope) => {
              await clearStoreData(scope);
              setCart([]);
              setActiveReceipt(null);
              await reloadAll();
            }}
            onResetDemo={async () => {
              await resetDemoData();
              setCart([]);
              setActiveReceipt(null);
              await reloadAll();
            }}
            onDeactivateLicense={async () => {
              const rec = licenseState.record;
              if (rec) {
                await deactivateLicenseOnline(rec.code, rec.deviceId);
              }
              const cleared = { ...settings, license: null };
              await saveSettings(cleared);
              setSettings(cleared);
              setLicenseState({ checked: true, record: null });
              notify('Lisensi dilepas dari perangkat ini.');
            }}
            onNotify={notify}
            registerBackHandler={(fn) => {
              subViewBackRef.current = fn;
            }}
          />
        ) : null}
      </main>

      {/* Mobile Floating Pill Bottom Bar (Reference Style) */}
      <nav
        aria-label="Menu Bawah"
        className="md:hidden fixed bottom-[calc(env(safe-area-inset-bottom,0px)+14px)] left-1/2 -translate-x-1/2 z-30 rounded-full bg-white/95 dark:bg-[#141618]/95 backdrop-blur-md border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 shadow-[0_12px_32px_rgba(10,10,10,0.14)] px-2 py-1.5 flex items-center gap-1.5 max-w-[94vw]"
      >
        {visibleNavTabs.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              aria-label={label}
              onClick={() => setTab(id)}
              className={`cursor-pointer shrink-0 transition-all ${
                active
                  ? 'bg-[#C7FF2E] text-[#0A0A0A] rounded-full px-4 min-h-[42px] inline-flex items-center gap-2 text-xs font-extrabold'
                  : 'h-[42px] w-[42px] rounded-full inline-flex items-center justify-center text-[#6F7780] dark:text-[#C9D0D6]/75 hover:bg-[#EAECE8] dark:hover:bg-[#1D2024]'
              }`}
            >
              <Icon size={active ? 17 : 18} strokeWidth={active ? 2.2 : 1.85} />
              {active ? <span>{label}</span> : <span className="sr-only">{label}</span>}
            </button>
          );
        })}
      </nav>

      <BarcodeScannerDialog
        open={globalScannerOpen}
        soundEnabled={settings.soundEnabled}
        allowRegisterMissing
        onClose={() => setGlobalScannerOpen(false)}
        onDetected={handleGlobalBarcodeDetected}
        onRegisterUnregistered={(code) => {
          setPrefillBarcode(code);
          setTab('produk');
        }}
      />

      <ReceiptDialog
        open={Boolean(activeReceipt)}
        transaction={activeReceipt?.tx ?? null}
        settings={settings}
        defaultPhone={activeReceipt?.phone}
        onClose={() => setActiveReceipt(null)}
        onPrint={handlePrintReceipt}
        onNotify={notify}
      />

      {createPortal(
        <div
          id="print-receipt-area"
          className={
            printPayload?.width === 80
              ? 'print-receipt print-receipt--80'
              : 'print-receipt print-receipt--58'
          }
          aria-hidden="true"
        >
          {printPayload ? (
            <ReceiptPaper
              transaction={printPayload.tx}
              settings={settings}
              mode="print"
            />
          ) : null}
        </div>,
        document.body
      )}
    </div>
  );
}

export default App;
