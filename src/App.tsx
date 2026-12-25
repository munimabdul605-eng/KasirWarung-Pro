import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  BookOpenCheck,
  Moon,
  Package,
  Settings,
  ShoppingCart,
  Store,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BarcodeScannerDialog } from './components/BarcodeScannerDialog.tsx';
import { KasbonView } from './components/KasbonView.tsx';
import { PosView } from './components/PosView.tsx';
import { ProductsView } from './components/ProductsView.tsx';
import { ReceiptDialog } from './components/ReceiptDialog.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { roundStock } from './core/pos.ts';
import {
  getResolvedTheme,
  initThemeSync,
  toggleTheme,
  type ResolvedTheme,
} from './core/theme.ts';
import { BUSINESS_PRESETS, DEFAULT_SETTINGS } from './data/seed.ts';
import {
  adjustProductStock,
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
} from './db.ts';
import type {
  BackupPayload,
  CartItem,
  Customer,
  HeldCart,
  KasbonEntry,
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

  const [cart, setCart] = useState<CartItem[]>([]);
  const [priceMode, setPriceMode] = useState<PriceMode>('retail');
  const didInitPriceModeRef = useRef(false);
  const [globalScannerOpen, setGlobalScannerOpen] = useState(false);
  const [prefillBarcode, setPrefillBarcode] = useState('');

  const [activeReceipt, setActiveReceipt] = useState<{
    tx: SaleTransaction;
    phone?: string;
  } | null>(null);
  const [printPayload, setPrintPayload] = useState<{
    text: string;
    width: 58 | 80;
  } | null>(null);
  const [toast, setToast] = useState('');

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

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
      setProducts(snap.products);
      setTransactions(snap.transactions);
      setCustomers(snap.customers);
      setKasbonEntries(snap.kasbonEntries);
      setHeldCarts(snap.heldCarts);
      setSettings(snap.settings);
      if (!didInitPriceModeRef.current) {
        didInitPriceModeRef.current = true;
        if (
          snap.settings.features.wholesale &&
          snap.settings.businessType === 'grosir'
        ) {
          setPriceMode('wholesale');
        }
      }
      setLoadError('');
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Gagal memuat database lokal.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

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

  const handlePrintReceipt = useCallback((text: string, width: 58 | 80) => {
    setPrintPayload({ text, width });
    window.setTimeout(() => {
      window.print();
    }, 60);
  }, []);

  if (loading) {
    return (
      <main className="min-h-dvh grid place-items-center p-6">
        <div className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#161F25] p-6 text-center max-w-xs w-full shadow-sm">
          <strong className="block text-base font-extrabold">KasirWarung Pro</strong>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Menyiapkan database kasir offline...
          </p>
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="min-h-dvh grid place-items-center p-6">
        <div className="rounded-2xl border border-rose-500/30 bg-white dark:bg-[#161F25] p-6 text-center max-w-xs w-full space-y-3">
          <strong className="block text-base font-extrabold">
            Gagal Membuka Penyimpanan Offline
          </strong>
          <p className="text-xs text-slate-500 dark:text-slate-400">{loadError}</p>
          <button
            type="button"
            className="min-h-[40px] px-4 rounded-xl bg-[#0F766E] text-white text-sm font-bold cursor-pointer"
            onClick={() => void reloadAll()}
          >
            Coba Lagi
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-dvh pb-[calc(64px+env(safe-area-inset-bottom,0px)+4.75rem)] lg:pb-8">
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[calc(env(safe-area-inset-top,0px)+64px)] left-1/2 -translate-x-1/2 z-50 rounded-full bg-slate-900 dark:bg-teal-500 text-white dark:text-slate-950 px-4 py-2 text-xs font-bold shadow-lg max-w-[92vw] text-center"
        >
          {toast}
        </div>
      ) : null}

      {/* Slim 56px Top Bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-900/10 dark:border-white/10 bg-white/95 dark:bg-[#161F25]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[#0F766E] text-white inline-flex items-center justify-center shrink-0">
              <Store size={17} />
            </span>
            <div className="min-w-0">
              <strong className="block text-sm font-extrabold truncate">
                {settings.storeName}
              </strong>
              <span className="hidden sm:block text-[10px] text-slate-500 dark:text-slate-400">
                {BUSINESS_PRESETS[settings.businessType].label} • Offline Ready
              </span>
            </div>
          </div>

          {/* Desktop Nav */}
          <nav
            aria-label="Navigasi Utama"
            className="hidden md:flex items-center gap-1"
          >
            {visibleNavTabs.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                    active
                      ? 'bg-[#E6F6F4] dark:bg-teal-500/20 text-[#0F766E] dark:text-teal-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon size={15} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Actions: Sound Beep, Theme Toggle */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-label={
                settings.soundEnabled
                  ? 'Matikan suara beep kasir'
                  : 'Aktifkan suara beep kasir'
              }
              className="h-9 w-9 rounded-xl border border-slate-900/10 dark:border-white/10 inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              onClick={() => void handleToggleSound()}
            >
              {settings.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            <button
              type="button"
              aria-label={
                theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'
              }
              className="h-9 w-9 rounded-xl border border-slate-900/10 dark:border-white/10 inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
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
            onSaveSettings={async (next) => {
              await saveSettings(next);
              await reloadAll();
              if (!next.features.wholesale) {
                setPriceMode('retail');
              } else if (next.businessType === 'grosir') {
                setPriceMode('wholesale');
              }
            }}
            onExportBackup={exportBackupData}
            onRestoreBackup={async (payload: BackupPayload) => {
              await restoreBackupData(payload);
              await reloadAll();
            }}
            onResetDemo={async () => {
              await resetDemoData();
              setCart([]);
              await reloadAll();
            }}
            onNotify={notify}
          />
        ) : null}
      </main>

      {/* Mobile Bottom Bar */}
      <nav
        aria-label="Menu Bawah"
        className={`md:hidden fixed inset-x-0 bottom-0 z-30 h-[calc(64px+env(safe-area-inset-bottom,0px))] pb-[env(safe-area-inset-bottom,0px)] border-t border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#161F25] grid ${
          settings.features.kasbon ? 'grid-cols-5' : 'grid-cols-4'
        }`}
      >
        {visibleNavTabs.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] cursor-pointer ${
                active
                  ? 'font-extrabold text-[#0F766E] dark:text-teal-300'
                  : 'font-semibold text-slate-500 dark:text-slate-400'
              }`}
            >
              {active ? (
                <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-[#0F766E] dark:bg-teal-400" />
              ) : null}
              <Icon size={18} />
              <span>{label}</span>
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
          <pre>{printPayload?.text ?? ''}</pre>
        </div>,
        document.body
      )}
    </div>
  );
}

export default App;
