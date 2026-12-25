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
  Store,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BarcodeScannerDialog } from './components/BarcodeScannerDialog.tsx';
import { KasbonView } from './components/KasbonView.tsx';
import { PosView } from './components/PosView.tsx';
import { ProductsView } from './components/ProductsView.tsx';
import { ReceiptDialog, ReceiptPaper } from './components/ReceiptDialog.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { printReceiptHtml } from './core/nativeBridge.ts';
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
      setProducts(snap.products);
      setTransactions(snap.transactions);
      setCustomers(snap.customers);
      setKasbonEntries(snap.kasbonEntries);
      setHeldCarts(snap.heldCarts);
      setSettings(snap.settings);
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

  if (loading) {
    return (
      <main className="min-h-dvh bg-white dark:bg-[#09090B] grid place-items-center p-6">
        <div className="rounded-[24px] bg-[#F4F5F7] dark:bg-[#16161A] p-6 text-center max-w-xs w-full shadow-xs">
          <strong className="block text-base font-extrabold text-[#09090B] dark:text-white">
            KasirWarung Pro
          </strong>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Menyiapkan database kasir offline...
          </p>
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="min-h-dvh bg-white dark:bg-[#09090B] grid place-items-center p-6">
        <div className="rounded-[24px] border border-[#DC2626]/20 bg-[#F4F5F7] dark:bg-[#16161A] p-6 text-center max-w-xs w-full space-y-3">
          <strong className="block text-base font-extrabold text-[#09090B] dark:text-white">
            Gagal Membuka Penyimpanan Offline
          </strong>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{loadError}</p>
          <button
            type="button"
            className="min-h-[42px] px-5 rounded-full bg-[#09090B] hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 text-white text-sm font-bold cursor-pointer"
            onClick={() => void reloadAll()}
          >
            Coba Lagi
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-dvh bg-white dark:bg-[#09090B] pb-[calc(88px+env(safe-area-inset-bottom,0px)+4.75rem)] lg:pb-10">
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[calc(env(safe-area-inset-top,0px)+68px)] left-1/2 -translate-x-1/2 z-50 rounded-full bg-[#1C1C1F] dark:bg-white text-white dark:text-[#111113] pl-2.5 pr-4 py-1.5 text-xs font-bold shadow-[0_12px_28px_rgba(0,0,0,0.22)] max-w-[92vw] inline-flex items-center gap-2"
        >
          <span className="h-5 w-5 rounded-full bg-[#E9FF70] text-[#111113] inline-flex items-center justify-center shrink-0">
            <Check size={12} strokeWidth={3} />
          </span>
          <span className="truncate">{toast}</span>
        </div>
      ) : null}

      {/* Minimalist Top Bar (Reference Style) */}
      <header
        className={`sticky top-0 z-30 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md ${
          tab === 'kasir'
            ? 'bg-white/95 dark:bg-[#141417]/95'
            : 'bg-white/90 dark:bg-[#09090B]/90'
        }`}
      >
        <div className="max-w-7xl mx-auto h-16 px-3.5 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-10 w-10 rounded-full bg-[#09090B] dark:bg-white text-white dark:text-[#09090B] inline-flex items-center justify-center shrink-0">
              <Store size={17} />
            </span>
            <div className="min-w-0">
              <strong className="block text-sm sm:text-[15px] font-extrabold tracking-tight text-[#09090B] dark:text-white truncate">
                {settings.storeName}
              </strong>
              <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Warung &amp; Grosir •{' '}
                {settings.storeAddress || 'Kasir Offline'}
              </span>
            </div>
          </div>

          {/* Desktop Nav Pill */}
          <nav
            aria-label="Navigasi Utama"
            className="hidden md:flex items-center gap-1 rounded-full bg-[#F4F5F7] dark:bg-[#16161A] p-1"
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
                      ? 'bg-[#09090B] text-white dark:bg-white dark:text-[#09090B]'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white'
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
              className="h-10 w-10 rounded-full bg-[#F4F5F7] dark:bg-[#16161A] hover:bg-zinc-200/80 dark:hover:bg-white/10 text-[#09090B] dark:text-zinc-100 inline-flex items-center justify-center cursor-pointer transition-colors"
              onClick={() => void handleToggleSound()}
            >
              {settings.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            <button
              type="button"
              aria-label={
                theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'
              }
              className="h-10 w-10 rounded-full bg-[#F4F5F7] dark:bg-[#16161A] hover:bg-zinc-200/80 dark:hover:bg-white/10 text-[#09090B] dark:text-zinc-100 inline-flex items-center justify-center cursor-pointer transition-colors"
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
            registerBackHandler={(fn) => {
              subViewBackRef.current = fn;
            }}
          />
        ) : null}
      </main>

      {/* Mobile Floating Pill Bottom Bar (Reference Style) */}
      <nav
        aria-label="Menu Bawah"
        className="md:hidden fixed bottom-[calc(env(safe-area-inset-bottom,0px)+14px)] left-1/2 -translate-x-1/2 z-30 rounded-full bg-white/95 dark:bg-[#18181B]/95 backdrop-blur-md border border-black/[0.06] dark:border-white/[0.10] shadow-[0_12px_32px_rgba(0,0,0,0.12)] px-2 py-1.5 flex items-center gap-1.5 max-w-[94vw]"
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
                  ? 'bg-[#09090B] text-white dark:bg-white dark:text-[#09090B] rounded-full px-4 min-h-[42px] inline-flex items-center gap-2 text-xs font-bold'
                  : 'h-[42px] w-[42px] rounded-full inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-[#F4F5F7] dark:hover:bg-white/10'
              }`}
            >
              <Icon size={active ? 17 : 18} strokeWidth={active ? 2.15 : 1.85} />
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
