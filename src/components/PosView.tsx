import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Cigarette,
  Coffee,
  Cookie,
  Croissant,
  CupSoda,
  Droplets,
  Flame,
  Heart,
  IceCreamCone,
  LayoutGrid,
  List,
  Milk,
  Package,
  PenTool,
  Pill,
  Plus,
  Search,
  ShoppingBag,
  ShoppingBasket,
  Soup,
  Sparkles,
  Tag,
  UtensilsCrossed,
} from 'lucide-react';
import { playBeep } from '../core/audio.ts';
import {
  buildSaleItems,
  calculateCartSummary,
  deductStockForSale,
  formatNumber,
  formatRupiah,
  generateReceiptNo,
  isInReportRange,
  resolveItemPricing,
  roundMoney,
  roundStock,
  validateCheckout,
} from '../core/pos.ts';
import type {
  CartItem,
  Customer,
  HeldCart,
  KasbonEntry,
  PaymentMethod,
  PriceMode,
  Product,
  ProductCategory,
  SaleTransaction,
  StoreSettings,
} from '../types.ts';
import { CartPanel } from './CartPanel.tsx';
import { ModalDialog } from './ModalDialog.tsx';

interface PosViewProps {
  products: Product[];
  customers: Customer[];
  transactions: SaleTransaction[];
  heldCarts: HeldCart[];
  settings: StoreSettings;
  cart: CartItem[];
  priceMode: PriceMode;
  onChangeCart: (next: CartItem[] | ((prev: CartItem[]) => CartItem[])) => void;
  onChangePriceMode: (mode: PriceMode) => void;
  onToggleFavorite: (productId: string) => Promise<void>;
  onCommitSale: (
    sale: SaleTransaction,
    updatedProducts: Product[],
    kasbonEntry?: KasbonEntry,
    updatedCustomer?: Customer
  ) => Promise<void>;
  onSaveHeldCart: (held: HeldCart) => Promise<void>;
  onDeleteHeldCart: (id: string) => Promise<void>;
  onOpenScanner: () => void;
  onSaleSuccess: (sale: SaleTransaction, customerPhone?: string) => void;
  onNotify: (msg: string) => void;
}

interface CategoryStyle {
  icon: typeof LayoutGrid;
  idle: string;
  active: string;
}

const DEFAULT_CATEGORY_STYLE: CategoryStyle = {
  icon: Package,
  idle: 'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-400/20',
  active: 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm shadow-blue-900/20',
};

const CATEGORY_ICON_RULES: ReadonlyArray<readonly [RegExp, CategoryStyle]> = [
  [
    /^semua$/i,
    {
      icon: LayoutGrid,
      idle: 'bg-slate-100 text-slate-800 border-slate-200/80 dark:bg-white/10 dark:text-slate-100 dark:border-white/10',
      active: 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm shadow-blue-900/20',
    },
  ],
  [
    /non[- ]?kopi|boba|teh|jus|minum|drink|soda|sirup/i,
    {
      icon: CupSoda,
      idle: 'bg-sky-50 text-sky-700 border-sky-200/70 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-400/20',
      active: 'bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-900/20',
    },
  ],
  [
    /kopi|coffee|espresso|latte|cappuccino|americano/i,
    {
      icon: Coffee,
      idle: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/20',
      active: 'bg-amber-700 text-white border-amber-700 shadow-sm shadow-amber-900/20',
    },
  ],
  [
    /es krim|ice cream|gelato/i,
    {
      icon: IceCreamCone,
      idle: 'bg-pink-50 text-pink-700 border-pink-200/70 dark:bg-pink-500/15 dark:text-pink-300 dark:border-pink-400/20',
      active: 'bg-pink-600 text-white border-pink-600 shadow-sm shadow-pink-900/20',
    },
  ],
  [
    /pastry|roti|bakery|kue|donat/i,
    {
      icon: Croissant,
      idle: 'bg-yellow-50 text-amber-800 border-amber-200/70 dark:bg-yellow-500/15 dark:text-yellow-300 dark:border-yellow-400/20',
      active: 'bg-amber-600 text-white border-amber-600 shadow-sm shadow-amber-900/20',
    },
  ],
  [
    /snack|camilan|keripik|biskuit/i,
    {
      icon: Cookie,
      idle: 'bg-yellow-50 text-amber-800 border-amber-200/70 dark:bg-yellow-500/15 dark:text-yellow-300 dark:border-yellow-400/20',
      active: 'bg-amber-600 text-white border-amber-600 shadow-sm shadow-amber-900/20',
    },
  ],
  [
    /susu|milk|dairy|yogurt/i,
    {
      icon: Milk,
      idle: 'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-400/20',
      active: 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-900/20',
    },
  ],
  [
    /mie|instan|soup|soto|bakso|ramen/i,
    {
      icon: Soup,
      idle: 'bg-red-50 text-red-700 border-red-200/70 dark:bg-red-500/15 dark:text-red-300 dark:border-red-400/20',
      active: 'bg-red-600 text-white border-red-600 shadow-sm shadow-red-900/20',
    },
  ],
  [
    /makan|nasi|food|lauk|ayam|goreng/i,
    {
      icon: UtensilsCrossed,
      idle: 'bg-orange-50 text-orange-700 border-orange-200/70 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-400/20',
      active: 'bg-orange-600 text-white border-orange-600 shadow-sm shadow-orange-900/20',
    },
  ],
  [
    /add-?on|topping|extra|tambahan/i,
    {
      icon: Sparkles,
      idle: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200/70 dark:bg-fuchsia-500/15 dark:text-fuchsia-300 dark:border-fuchsia-400/20',
      active: 'bg-fuchsia-600 text-white border-fuchsia-600 shadow-sm shadow-fuchsia-900/20',
    },
  ],
  [
    /rokok|tembakau|kretek|vape/i,
    {
      icon: Cigarette,
      idle: 'bg-zinc-100 text-zinc-700 border-zinc-200/80 dark:bg-zinc-500/20 dark:text-zinc-200 dark:border-zinc-400/20',
      active: 'bg-zinc-800 text-white border-zinc-800 dark:bg-zinc-200 dark:text-zinc-950 shadow-sm',
    },
  ],
  [
    /gas|lpg|elpiji|listrik|token/i,
    {
      icon: Flame,
      idle: 'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/20',
      active: 'bg-rose-600 text-white border-rose-600 shadow-sm shadow-rose-900/20',
    },
  ],
  [
    /sabun|deterjen|\brt\b|kebersihan|harian|sh?ampo|cuci|mandi/i,
    {
      icon: Droplets,
      idle: 'bg-blue-50 text-blue-700 border-blue-200/70 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/20',
      active: 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-900/20',
    },
  ],
  [
    /sembako|beras|minyak|gula|telur|bumbu|kecap|dapur|utama/i,
    {
      icon: ShoppingBasket,
      idle: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/20',
      active: 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-900/20',
    },
  ],
  [
    /atk|tulis|buku|kertas|pulpen|aksesoris/i,
    {
      icon: PenTool,
      idle: 'bg-violet-50 text-violet-700 border-violet-200/70 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-400/20',
      active: 'bg-violet-600 text-white border-violet-600 shadow-sm shadow-violet-900/20',
    },
  ],
  [
    /obat|vitamin|kesehatan/i,
    {
      icon: Pill,
      idle: 'bg-cyan-50 text-cyan-700 border-cyan-200/70 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-400/20',
      active: 'bg-cyan-600 text-white border-cyan-600 shadow-sm shadow-cyan-900/20',
    },
  ],
];

function getCategoryStyle(category: string): CategoryStyle {
  const clean = category.trim();
  for (const [pattern, style] of CATEGORY_ICON_RULES) {
    if (pattern.test(clean)) return style;
  }
  return DEFAULT_CATEGORY_STYLE;
}

export function PosView({
  products,
  customers,
  transactions,
  heldCarts,
  settings,
  cart,
  priceMode,
  onChangeCart,
  onChangePriceMode,
  onToggleFavorite,
  onCommitSale,
  onSaveHeldCart,
  onDeleteHeldCart,
  onOpenScanner,
  onSaleSuccess,
  onNotify,
}: PosViewProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | ProductCategory>('Semua');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Payment state
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [cashReceived, setCashReceived] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const categories = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    const addCat = (c: string) => {
      const clean = c.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      out.push(clean);
    };
    for (const c of settings.categories) addCat(c);
    return out;
  }, [settings.categories]);

  useEffect(() => {
    if (selectedCategory !== 'Semua' && !categories.includes(selectedCategory)) {
      setSelectedCategory('Semua');
    }
  }, [selectedCategory, categories]);

  useEffect(() => {
    if (!settings.features.kasbon && paymentMethod === 'kasbon') {
      setPaymentMethod('cash');
    }
  }, [settings.features.kasbon, paymentMethod]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const todayStats = useMemo(() => {
    let omzet = 0;
    let count = 0;
    for (const tx of transactions) {
      if (tx.voidedAt) continue;
      if (!isInReportRange(tx.createdAt, 'today')) continue;
      omzet += tx.total;
      count += 1;
    }
    return { omzet, count };
  }, [transactions]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (favoritesOnly && !p.isFavorite) return false;
      if (selectedCategory !== 'Semua' && p.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, selectedCategory, favoritesOnly]);

  const saleItems = useMemo(
    () =>
      buildSaleItems(
        cart,
        productMap,
        priceMode,
        settings.features.wholesale
      ),
    [cart, productMap, priceMode, settings.features.wholesale]
  );

  const summary = useMemo(
    () => calculateCartSummary(saleItems, discount),
    [saleItems, discount]
  );

  const cartQtyByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      map.set(line.productId, roundStock((map.get(line.productId) ?? 0) + line.qty));
    }
    return map;
  }, [cart]);

  const addProductToCart = (product: Product, unitMode: 'base' | 'pack' = 'base') => {
    onChangeCart((prev) => {
      const idx = prev.findIndex(
        (item) => item.productId === product.id && item.unitMode === unitMode
      );
      if (idx === -1) {
        return [...prev, { productId: product.id, unitMode, qty: 1 }];
      }
      return prev.map((item, i) =>
        i === idx ? { ...item, qty: roundStock(item.qty + 1) } : item
      );
    });
    playBeep('scan', settings.soundEnabled);
  };

  const updateCartQty = (
    productId: string,
    unitMode: 'base' | 'pack',
    nextQty: number
  ) => {
    if (!Number.isFinite(nextQty) || nextQty <= 0) {
      removeCartLine(productId, unitMode);
      return;
    }
    onChangeCart((prev) =>
      prev.map((item) =>
        item.productId === productId && item.unitMode === unitMode
          ? { ...item, qty: roundStock(nextQty) }
          : item
      )
    );
  };

  const removeCartLine = (productId: string, unitMode: 'base' | 'pack') => {
    onChangeCart((prev) =>
      prev.filter(
        (item) => !(item.productId === productId && item.unitMode === unitMode)
      )
    );
  };

  const toggleCartUnitMode = (productId: string, fromMode: 'base' | 'pack') => {
    const targetMode: 'base' | 'pack' = fromMode === 'base' ? 'pack' : 'base';
    onChangeCart((prev) => {
      const source = prev.find(
        (item) => item.productId === productId && item.unitMode === fromMode
      );
      if (!source) return prev;
      const existing = prev.find(
        (item) => item.productId === productId && item.unitMode === targetMode
      );
      if (existing) {
        return prev
          .filter(
            (item) => !(item.productId === productId && item.unitMode === fromMode)
          )
          .map((item) =>
            item.productId === productId && item.unitMode === targetMode
              ? { ...item, qty: roundStock(item.qty + source.qty) }
              : item
          );
      }
      return prev.map((item) =>
        item.productId === productId && item.unitMode === fromMode
          ? { ...item, unitMode: targetMode }
          : item
      );
    });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const clean = search.trim().toLowerCase();
    if (!clean) return;
    const match = products.find((p) => p.barcode.toLowerCase() === clean);
    if (match) {
      e.preventDefault();
      addProductToCart(match, 'base');
      setSearch('');
      onNotify(`${match.name} masuk keranjang.`);
    }
  };

  const handleHoldCart = async () => {
    if (!cart.length) return;
    const held: HeldCart = {
      id: `hold-${crypto.randomUUID()}`,
      label: `Antrean #${heldCarts.length + 1}`,
      createdAt: new Date().toISOString(),
      items: cart,
      priceMode,
      discount,
      note: orderNote.trim() || undefined,
    };
    await onSaveHeldCart(held);
    onChangeCart([]);
    setDiscount(0);
    setOrderNote('');
    onNotify(`${held.label} disimpan.`);
  };

  const handleResumeHeld = async (held: HeldCart) => {
    onChangeCart(held.items);
    onChangePriceMode(held.priceMode);
    setDiscount(held.discount);
    setOrderNote(held.note ?? '');
    await onDeleteHeldCart(held.id);
    onNotify(`Melanjutkan ${held.label}.`);
  };

  const handleSubmitPayment = async () => {
    const cashNum = Math.max(0, roundMoney(Number(cashReceived) || 0));
    const check = validateCheckout({
      cart,
      products,
      priceMode,
      paymentMethod,
      discount,
      cashReceived: cashNum,
      customerName,
      allowWholesale: settings.features.wholesale,
    });
    if (!check.ok) {
      playBeep('error', settings.soundEnabled);
      onNotify(check.error ?? 'Periksa data pembayaran.');
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date();
      const nowIso = now.toISOString();
      const receiptNo = generateReceiptNo(transactions, now);

      let matchedCustomer =
        paymentMethod === 'kasbon'
          ? customers.find(
              (c) => c.name.toLowerCase() === customerName.trim().toLowerCase()
            )
          : undefined;

      if (paymentMethod === 'kasbon' && !matchedCustomer) {
        matchedCustomer = {
          id: `cust-${crypto.randomUUID()}`,
          name: customerName.trim(),
          phone: customerPhone.trim(),
          debtBalance: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      }

      const sale: SaleTransaction = {
        id: `tx-${crypto.randomUUID()}`,
        receiptNo,
        createdAt: nowIso,
        items: saleItems,
        subtotal: summary.subtotal,
        wholesaleSavings: summary.wholesaleSavings,
        discount: summary.discount,
        total: summary.total,
        totalProfit: summary.totalProfit,
        paymentMethod,
        cashReceived: paymentMethod === 'cash' ? cashNum : summary.total,
        changeAmount:
          paymentMethod === 'cash' ? Math.max(0, cashNum - summary.total) : 0,
        customerId: matchedCustomer?.id,
        customerName: matchedCustomer?.name,
        customerPhone:
          customerPhone.trim() || matchedCustomer?.phone || undefined,
        note: orderNote.trim() || undefined,
      };

      const updatedProducts = deductStockForSale(products, saleItems, nowIso);
      let kasbonEntry: KasbonEntry | undefined;
      let updatedCustomer: Customer | undefined;

      if (paymentMethod === 'kasbon' && matchedCustomer) {
        updatedCustomer = {
          ...matchedCustomer,
          phone: customerPhone.trim() || matchedCustomer.phone,
          debtBalance: roundMoney(matchedCustomer.debtBalance + sale.total),
          updatedAt: nowIso,
        };
        kasbonEntry = {
          id: `kasbon-debt-${crypto.randomUUID()}`,
          customerId: matchedCustomer.id,
          type: 'debt',
          amount: sale.total,
          receiptNo: sale.receiptNo,
          note: `Belanja kasbon ${sale.receiptNo}`,
          createdAt: nowIso,
        };
      }

      await onCommitSale(sale, updatedProducts, kasbonEntry, updatedCustomer);
      playBeep('success', settings.soundEnabled);

      onChangeCart([]);
      setDiscount(0);
      setCashReceived('');
      setCustomerName('');
      setCustomerPhone('');
      setOrderNote('');
      setPaymentMethod('cash');
      setMobileCartOpen(false);
      onSaleSuccess(sale, updatedCustomer?.phone);
    } catch (err) {
      playBeep('error', settings.soundEnabled);
      onNotify(
        err instanceof Error ? err.message : 'Gagal menyimpan transaksi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const cartPanelProps = {
    cart,
    products,
    customers,
    heldCarts,
    priceMode,
    discount,
    paymentMethod,
    cashReceived,
    customerName,
    customerPhone,
    orderNote,
    settings,
    submitting,
    onUpdateQty: updateCartQty,
    onToggleUnitMode: toggleCartUnitMode,
    onRemoveLine: removeCartLine,
    onClearCart: () => {
      onChangeCart([]);
      setDiscount(0);
      setOrderNote('');
    },
    onHoldCart: () => void handleHoldCart(),
    onResumeHeld: (h: HeldCart) => void handleResumeHeld(h),
    onDeleteHeld: (id: string) => void onDeleteHeldCart(id),
    onChangeDiscount: setDiscount,
    onChangePaymentMethod: (method: PaymentMethod) => {
      setPaymentMethod(method);
      if (method === 'cash' && !cashReceived) {
        setCashReceived(String(summary.total));
      }
    },
    onChangeCashReceived: setCashReceived,
    onSelectCustomerChip: (c: Customer) => {
      setCustomerName(c.name);
      setCustomerPhone(c.phone);
    },
    onChangeCustomerName: setCustomerName,
    onChangeCustomerPhone: setCustomerPhone,
    onChangeOrderNote: setOrderNote,
    onSubmitPayment: () => void handleSubmitPayment(),
    onNotify,
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left: Catalog Column */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-3">
        {/* Compact Hero Utility Strip */}
        <div className="rounded-2xl bg-[#0F172A] dark:bg-[#151A22] border border-slate-900/10 dark:border-white/10 text-white py-3.5 px-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-4 min-w-0">
            <div>
              <span className="block text-[11px] font-semibold text-slate-300">
                Omzet Hari Ini ({todayStats.count} transaksi)
              </span>
              <strong className="text-lg font-extrabold tracking-tight tabular-nums">
                {formatRupiah(todayStats.omzet)}
              </strong>
            </div>
            {settings.features.wholesale ? (
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 text-xs font-semibold text-slate-200">
                <Tag size={12} /> Mode{' '}
                {priceMode === 'wholesale' ? 'Harga Grosir' : 'Harga Eceran'}
              </span>
            ) : null}
          </div>
          {settings.features.barcode ? (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-extrabold text-xs cursor-pointer"
              onClick={onOpenScanner}
            >
              <Camera size={15} /> Scan Cepat
            </button>
          ) : null}
        </div>

        {/* Search + USB Barcode Input */}
        <div className="relative">
          <Search
            size={18}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="search"
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] text-sm shadow-xs"
            placeholder={
              settings.features.barcode
                ? 'Cari barang atau tembak barcode scanner USB + Enter...'
                : 'Cari menu atau barang...'
            }
            aria-label="Cari barang atau barcode"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={handleSearchKeyDown}
          />
        </div>

        {/* Category Strip Card */}
        <div className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] px-3 py-2.5 shadow-xs">
          <div className="flex gap-3 overflow-x-auto no-scrollbar">
            {(['Semua', ...categories] as const).map((cat) => {
              const active = selectedCategory === cat;
              const style = getCategoryStyle(cat);
              const CategoryIcon = style.icon;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className="flex flex-col items-center gap-1 shrink-0 min-w-[60px] cursor-pointer group"
                >
                  <span
                    className={`h-11 w-11 rounded-2xl flex items-center justify-center transition-all border ${
                      active ? style.active : style.idle
                    }`}
                  >
                    <CategoryIcon
                      size={20}
                      strokeWidth={2.15}
                      fill="currentColor"
                      fillOpacity={0.18}
                    />
                  </span>
                  <span
                    className={`text-[11px] leading-tight whitespace-nowrap ${
                      active
                        ? 'font-extrabold text-[#1D4ED8] dark:text-blue-300'
                        : 'font-semibold text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Catalog Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-pressed={favoritesOnly}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                favoritesOnly
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
                  : 'bg-white dark:bg-[#151A22] border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
              onClick={() => setFavoritesOnly((v) => !v)}
            >
              <Heart size={14} className={favoritesOnly ? 'fill-current' : ''} /> Favorit
            </button>

            <div className="inline-flex rounded-xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] p-0.5">
              <button
                type="button"
                aria-label="Tampilan Grid"
                className={`h-8 w-8 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
                onClick={() => setViewMode('grid')}
              >
                <LayoutGrid size={15} />
              </button>
              <button
                type="button"
                aria-label="Tampilan List"
                className={`h-8 w-8 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
                onClick={() => setViewMode('list')}
              >
                <List size={15} />
              </button>
            </div>
          </div>

          {settings.features.wholesale ? (
            <div className="inline-flex rounded-xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] p-0.5">
              <button
                type="button"
                className={`min-h-[32px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                  priceMode === 'retail'
                    ? 'bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
                onClick={() => onChangePriceMode('retail')}
              >
                Eceran
              </button>
              <button
                type="button"
                className={`min-h-[32px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                  priceMode === 'wholesale'
                    ? 'bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
                onClick={() => onChangePriceMode('wholesale')}
              >
                Grosir
              </button>
            </div>
          ) : null}
        </div>

        {/* Product Grid / List */}
        {filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-900/15 dark:border-white/15 bg-white dark:bg-[#151A22] py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            <ShoppingBag size={32} className="mx-auto mb-2 opacity-60" />
            Tidak ada produk yang cocok dengan filter ini.
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {filteredProducts.map((product) => {
              const inCartQty = cartQtyByProduct.get(product.id) ?? 0;
              const previewPricing = resolveItemPricing(
                product,
                'base',
                Math.max(1, inCartQty || 1),
                priceMode,
                settings.features.wholesale
              );
              const isOut = product.stock <= 0;
              const isLow = product.stock > 0 && product.stock <= 10;

              return (
                <article
                  key={product.id}
                  className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] shadow-xs overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-[4/3] product-stage p-2.5">
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="w-full h-full object-contain"
                      loading="lazy"
                    />
                    <span
                      className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                        isOut
                          ? 'bg-rose-500/90 text-white'
                          : isLow
                            ? 'bg-amber-500/90 text-slate-950'
                            : 'bg-white/90 dark:bg-slate-900/80 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {formatNumber(product.stock)} {product.unit}
                    </span>

                    <button
                      type="button"
                      aria-label={
                        product.isFavorite
                          ? `Hapus ${product.name} dari favorit`
                          : `Tandai ${product.name} favorit`
                      }
                      className="absolute top-2 right-2 h-8 w-8 rounded-full bg-white/90 dark:bg-slate-900/80 border border-slate-900/10 flex items-center justify-center cursor-pointer"
                      onClick={() => void onToggleFavorite(product.id)}
                    >
                      <Heart
                        size={14}
                        className={
                          product.isFavorite
                            ? 'text-rose-500 fill-rose-500'
                            : 'text-slate-400'
                        }
                      />
                    </button>
                  </div>

                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <h3 className="text-xs sm:text-sm font-bold leading-snug line-clamp-2">
                        {product.name}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {settings.features.wholesale
                          ? product.packSize > 1
                            ? `${product.packUnitName} (${product.packSize} ${product.unit}) • Min ${product.wholesaleMin} grosir`
                            : `Min ${product.wholesaleMin} ${product.unit} grosir`
                          : product.category}
                      </p>
                    </div>

                    <div className="flex items-end justify-between gap-2 pt-1">
                      <div className="tabular-nums min-w-0">
                        <div className="text-sm font-extrabold text-slate-950 dark:text-white">
                          {formatRupiah(previewPricing.unitPrice)}
                        </div>
                        {previewPricing.isWholesaleActive &&
                        previewPricing.normalUnitPrice > previewPricing.unitPrice ? (
                          <div className="text-[11px] text-slate-400 line-through">
                            {formatRupiah(previewPricing.normalUnitPrice)}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-400">
                            /{product.unit}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        aria-label={`Tambah ${product.name} ke keranjang`}
                        className="min-h-[38px] min-w-[38px] px-2.5 rounded-full bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white font-extrabold text-xs inline-flex items-center justify-center gap-1 shadow-xs cursor-pointer shrink-0 tabular-nums"
                        onClick={() => addProductToCart(product, 'base')}
                      >
                        <Plus size={15} />
                        {inCartQty > 0 ? <span>{formatNumber(inCartQty)}</span> : null}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredProducts.map((product) => {
              const inCartQty = cartQtyByProduct.get(product.id) ?? 0;
              const previewPricing = resolveItemPricing(
                product,
                'base',
                Math.max(1, inCartQty || 1),
                priceMode,
                settings.features.wholesale
              );
              return (
                <article
                  key={product.id}
                  className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] p-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-14 w-16 rounded-xl product-stage p-1.5 shrink-0">
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold truncate">{product.name}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        Stok {formatNumber(product.stock)} {product.unit}
                        {settings.features.wholesale && product.packPrice > 0
                          ? ` • ${product.packUnitName} ${formatRupiah(product.packPrice)}`
                          : ` • ${product.category}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-extrabold text-slate-950 dark:text-white">
                        {formatRupiah(previewPricing.unitPrice)}
                      </div>
                      {previewPricing.isWholesaleActive ? (
                        <div className="text-[11px] text-slate-400 line-through">
                          {formatRupiah(previewPricing.normalUnitPrice)}
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="min-h-[40px] min-w-[40px] px-3 rounded-full bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white font-extrabold text-xs inline-flex items-center justify-center gap-1 cursor-pointer tabular-nums"
                      onClick={() => addProductToCart(product, 'base')}
                    >
                      <Plus size={15} />
                      {inCartQty > 0 ? formatNumber(inCartQty) : null}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop Sticky Cart Panel */}
      <aside className="hidden lg:block lg:col-span-5 xl:col-span-4 sticky top-[72px]">
        <CartPanel {...cartPanelProps} />
      </aside>

      {/* Mobile Floating Cart Dock */}
      {cart.length > 0 || heldCarts.length > 0 ? (
        <div className="lg:hidden fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom,0px)+8px)] z-20 px-3 pointer-events-none">
          <button
            type="button"
            className="pointer-events-auto w-full min-h-[52px] px-4 rounded-2xl bg-[#0F172A] dark:bg-[#151A22] border border-white/10 text-white flex items-center justify-between shadow-lg shadow-slate-950/30 cursor-pointer"
            onClick={() => setMobileCartOpen(true)}
          >
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-xs font-semibold text-slate-300">
                {formatNumber(summary.itemCount)} item
                {heldCarts.length > 0 ? ` • ${heldCarts.length} ditahan` : ''}
              </span>
              <strong className="text-base font-extrabold">
                {formatRupiah(summary.total)}
              </strong>
            </div>
            <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-[#10B981] text-slate-950">
              Bayar
            </span>
          </button>
        </div>
      ) : null}

      {/* Mobile Bottom Sheet Cart */}
      <ModalDialog
        open={mobileCartOpen}
        title="Keranjang &amp; Pembayaran"
        onClose={() => setMobileCartOpen(false)}
        variant="sheet"
      >
        <CartPanel {...cartPanelProps} />
      </ModalDialog>
    </div>
  );
}
