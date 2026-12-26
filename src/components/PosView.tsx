import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Camera,
  ChevronRight,
  Cigarette,
  Coffee,
  Cookie,
  Croissant,
  CupSoda,
  Droplets,
  Eye,
  EyeOff,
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
  SlidersHorizontal,
  Soup,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import { playBeep } from '../core/audio.ts';
import {
  buildSaleItems,
  calculateCartSummary,
  deductStockForSale,
  formatNominalInput,
  formatNumber,
  formatRupiah,
  generateReceiptNo,
  isInReportRange,
  parseNominalInput,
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

const CATEGORY_ICON_RULES: ReadonlyArray<readonly [RegExp, typeof LayoutGrid]> = [
  [/^semua$/i, LayoutGrid],
  [/non[- ]?kopi|boba|teh|jus|minum|drink|soda|sirup/i, CupSoda],
  [/kopi|coffee|espresso|latte|cappuccino|americano/i, Coffee],
  [/es krim|ice cream|gelato/i, IceCreamCone],
  [/pastry|roti|bakery|kue|donat/i, Croissant],
  [/snack|camilan|keripik|biskuit/i, Cookie],
  [/susu|milk|dairy|yogurt/i, Milk],
  [/mie|instan|soup|soto|bakso|ramen/i, Soup],
  [/makan|nasi|food|lauk|ayam|goreng/i, UtensilsCrossed],
  [/add-?on|topping|extra|tambahan/i, Sparkles],
  [/rokok|tembakau|kretek|vape/i, Cigarette],
  [/gas|lpg|elpiji|listrik|token/i, Flame],
  [/sabun|deterjen|\brt\b|kebersihan|harian|sh?ampo|cuci|mandi/i, Droplets],
  [/sembako|beras|minyak|gula|telur|bumbu|kecap|dapur|utama/i, ShoppingBasket],
  [/atk|tulis|buku|kertas|pulpen|aksesoris/i, PenTool],
  [/obat|vitamin|kesehatan/i, Pill],
];

function getCategoryIcon(category: string): typeof LayoutGrid {
  const clean = category.trim();
  for (const [pattern, icon] of CATEGORY_ICON_RULES) {
    if (pattern.test(clean)) return icon;
  }
  return Package;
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
  const [hideRevenue, setHideRevenue] = useState(false);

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
    const cashNum = parseNominalInput(cashReceived);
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
    onChangePaymentMethod: (method: PaymentMethod) => {
      setPaymentMethod(method);
      if (method === 'cash' && !cashReceived) {
        setCashReceived(formatNominalInput(summary.total));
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
      {/* Left: Catalog Column (Beranda 3-Layer Curved Stack) */}
      <div className="lg:col-span-7 xl:col-span-8 -mx-3 sm:-mx-4 -mt-3.5 lg:mx-0 lg:mt-0 bg-[#0A0A0A] lg:rounded-[32px] lg:border lg:border-[#C9D0D6]/20 lg:overflow-hidden">
        {/* Band 1: Top Alabaster Curved Sheet */}
        <section className="bg-[#F7F7F1] dark:bg-[#141618] rounded-b-[30px] px-3.5 sm:px-5 pt-2.5 lg:pt-5 pb-4 space-y-3.5">
          {/* Omzet / Balance Header */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#6F7780] dark:text-[#C9D0D6]/75">
                Omzet Hari Ini
              </span>

              {settings.features.wholesale ? (
                <button
                  type="button"
                  className="rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] px-3 py-1 text-xs font-extrabold inline-flex items-center gap-0.5 shrink-0 cursor-pointer transition-colors"
                  onClick={() =>
                    onChangePriceMode(
                      priceMode === 'wholesale' ? 'retail' : 'wholesale'
                    )
                  }
                >
                  <span>{priceMode === 'wholesale' ? 'Grosir' : 'Eceran'}</span>
                  <ChevronRight size={13} />
                </button>
              ) : (
                <span className="rounded-full bg-[#C7FF2E] text-[#0A0A0A] px-3 py-1 text-xs font-extrabold tabular-nums shrink-0">
                  {todayStats.count} Transaksi
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <strong className="tracking-tight text-[#0A0A0A] dark:text-[#F7F7F1] tabular-nums">
                <span className="text-lg sm:text-xl font-medium text-[#6F7780] dark:text-[#C9D0D6]/70 mr-1">
                  Rp
                </span>
                <span className="text-3xl sm:text-[38px] font-bold leading-none">
                  {hideRevenue ? '••••••' : formatNumber(todayStats.omzet)}
                </span>
              </strong>
              <button
                type="button"
                aria-label={hideRevenue ? 'Tampilkan omzet' : 'Sembunyikan omzet'}
                className="h-8 w-8 rounded-full text-[#6F7780] hover:text-[#0A0A0A] dark:text-[#C9D0D6]/75 dark:hover:text-[#F7F7F1] hover:bg-[#C9D0D6]/35 dark:hover:bg-[#1D2024] inline-flex items-center justify-center cursor-pointer transition-colors"
                onClick={() => setHideRevenue((v) => !v)}
              >
                {hideRevenue ? <Eye size={16} /> : <EyeOff size={16} />}
              </button>
            </div>
          </div>

          {/* 3-Tile Quick Action Row */}
          <div className="grid grid-cols-[1.15fr_1.15fr_0.75fr] gap-2.5">
            {settings.features.barcode ? (
              <button
                type="button"
                className="rounded-[20px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/10 hover:bg-[#EAECE8]/60 dark:hover:bg-[#25292E] p-3 text-left flex flex-col justify-between min-h-[82px] cursor-pointer transition-colors"
                onClick={onOpenScanner}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6F7780] dark:text-[#C9D0D6]/75">
                  <span className="h-6 w-6 rounded-lg bg-[#C7FF2E] text-[#0A0A0A] inline-flex items-center justify-center shrink-0">
                    <Camera size={13} />
                  </span>
                  <span className="truncate">Scan</span>
                </span>
                <strong className="text-[13px] font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1] truncate">
                  Scan Cepat
                </strong>
              </button>
            ) : (
              <button
                type="button"
                className="rounded-[20px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/10 hover:bg-[#EAECE8]/60 dark:hover:bg-[#25292E] p-3 text-left flex flex-col justify-between min-h-[82px] cursor-pointer transition-colors"
                onClick={() => setFavoritesOnly((v) => !v)}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6F7780] dark:text-[#C9D0D6]/75">
                  <span className="h-6 w-6 rounded-lg bg-[#C7FF2E] text-[#0A0A0A] inline-flex items-center justify-center shrink-0">
                    <Heart
                      size={13}
                      className={favoritesOnly ? 'fill-current' : ''}
                    />
                  </span>
                  <span className="truncate">Favorit</span>
                </span>
                <strong className="text-[13px] font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1] truncate">
                  {favoritesOnly ? 'Semua Menu' : 'Menu Favorit'}
                </strong>
              </button>
            )}

            <button
              type="button"
              className="rounded-[20px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/10 hover:bg-[#EAECE8]/60 dark:hover:bg-[#25292E] p-3 text-left flex flex-col justify-between min-h-[82px] cursor-pointer transition-colors"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileCartOpen(true);
                } else if (cart.length === 0) {
                  onNotify('Pilih produk untuk mulai transaksi.');
                }
              }}
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6F7780] dark:text-[#C9D0D6]/75">
                <span className="h-6 w-6 rounded-lg bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C9D0D6]/15 dark:text-[#C7FF2E] inline-flex items-center justify-center shrink-0">
                  <ShoppingBag size={13} />
                </span>
                <span className="truncate">Keranjang</span>
              </span>
              <strong className="text-[13px] sm:text-sm font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1] tabular-nums truncate">
                {summary.itemCount > 0 ? formatRupiah(summary.total) : '0 item'}
              </strong>
            </button>

            <button
              type="button"
              className="rounded-[20px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/10 hover:bg-[#EAECE8]/60 dark:hover:bg-[#25292E] p-3 text-left flex flex-col justify-between min-h-[82px] cursor-pointer transition-colors"
              onClick={() => {
                if (heldCarts.length > 0 || cart.length > 0) {
                  if (window.innerWidth < 1024) {
                    setMobileCartOpen(true);
                  } else {
                    onNotify(
                      `${heldCarts.length} antrean ditahan & ${todayStats.count} transaksi hari ini.`
                    );
                  }
                } else {
                  onNotify(`Hari ini: ${todayStats.count} transaksi.`);
                }
              }}
            >
              <span className="text-xs font-medium text-[#6F7780] dark:text-[#C9D0D6]/75 truncate">
                {heldCarts.length > 0 ? 'Antrean' : 'Struk'}
              </span>
              <span className="flex items-center justify-between gap-1">
                <strong className="text-sm font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1] tabular-nums">
                  {heldCarts.length > 0 ? heldCarts.length : todayStats.count}
                </strong>
                <ArrowRight
                  size={15}
                  className="text-[#0A0A0A] dark:text-[#C7FF2E] shrink-0"
                />
              </span>
            </button>
          </div>

          {/* Pill Search Bar */}
          <div className="relative flex items-center">
            <Search
              size={17}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6F7780] pointer-events-none"
            />
            <input
              type="search"
              className="w-full min-h-[44px] pl-10 pr-12 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/75 dark:border-[#C9D0D6]/15 text-sm placeholder:text-[#6F7780]"
              placeholder={
                settings.features.barcode
                  ? 'Cari barang atau tembak barcode USB + Enter...'
                  : 'Cari menu atau barang...'
              }
              aria-label="Cari barang atau barcode"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
            <button
              type="button"
              aria-label={
                favoritesOnly ? 'Tampilkan semua produk' : 'Filter produk favorit'
              }
              aria-pressed={favoritesOnly}
              className="absolute right-1.5 h-8 w-8 rounded-full bg-[#0A0A0A] dark:bg-[#C7FF2E] text-[#C7FF2E] dark:text-[#0A0A0A] inline-flex items-center justify-center cursor-pointer transition-transform active:scale-95"
              onClick={() => setFavoritesOnly((v) => !v)}
            >
              <SlidersHorizontal size={14} />
              {favoritesOnly ? (
                <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#C7FF2E] dark:bg-[#0A0A0A] ring-2 ring-[#F7F7F1] dark:ring-[#1D2024]" />
              ) : null}
            </button>
          </div>
        </section>

        {/* Band 2: Obsidian Black Recessed Middle Category Bar */}
        <div className="px-3.5 sm:px-5 py-3.5">
          <div
            aria-label="Kategori Produk"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar"
          >
            {(['Semua', ...categories] as const).map((cat) => {
              const active = selectedCategory === cat;
              const CategoryIcon = getCategoryIcon(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-full min-h-[40px] inline-flex items-center gap-2 text-xs shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#C7FF2E] text-[#0A0A0A] border border-[#C7FF2E] px-4 font-extrabold shadow-[0_2px_12px_rgba(199,255,46,0.28)]'
                      : 'bg-[#141618] hover:bg-[#1D2024] border border-[#6F7780]/40 text-[#C9D0D6] px-3.5 font-medium'
                  }`}
                >
                  <CategoryIcon size={15} strokeWidth={2} />
                  <span className="whitespace-nowrap">{cat}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Band 3: Bottom Alabaster Curved Product Sheet */}
        <section className="bg-[#F7F7F1] dark:bg-[#141618] rounded-t-[30px] px-3.5 sm:px-5 pt-3 pb-4 lg:pb-5 space-y-3">
          <div className="w-9 h-1 rounded-full bg-[#C9D0D6] dark:bg-[#6F7780]/50 mx-auto" />

          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-extrabold tracking-tight text-[#0A0A0A] dark:text-[#F7F7F1] tabular-nums">
              Daftar Produk ({filteredProducts.length})
            </h2>
            {selectedCategory !== 'Semua' || favoritesOnly ? (
              <button
                type="button"
                className="rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 px-3 py-1 text-xs font-semibold text-[#6F7780] dark:text-[#C9D0D6] inline-flex items-center gap-0.5 cursor-pointer hover:text-[#0A0A0A] dark:hover:text-[#F7F7F1]"
                onClick={() => {
                  setSelectedCategory('Semua');
                  setFavoritesOnly(false);
                }}
              >
                <span>Lihat semua</span>
                <ChevronRight size={13} />
              </button>
            ) : null}
          </div>

          {/* Filter Pills Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-pressed={favoritesOnly}
                className={`inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                  favoritesOnly
                    ? 'bg-[#C7FF2E] text-[#0A0A0A]'
                    : 'bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 text-[#6F7780] dark:text-[#C9D0D6]'
                }`}
                onClick={() => setFavoritesOnly((v) => !v)}
              >
                <Heart
                  size={13}
                  className={favoritesOnly ? 'fill-current' : ''}
                />
                Favorit
              </button>

              <div className="inline-flex rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 p-0.5">
                <button
                  type="button"
                  aria-label="Tampilan Grid"
                  className={`h-8 w-8 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A]'
                      : 'text-[#6F7780] dark:text-[#C9D0D6]/75'
                  }`}
                  onClick={() => setViewMode('grid')}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Tampilan List"
                  className={`h-8 w-8 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                    viewMode === 'list'
                      ? 'bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A]'
                      : 'text-[#6F7780] dark:text-[#C9D0D6]/75'
                  }`}
                  onClick={() => setViewMode('list')}
                >
                  <List size={14} />
                </button>
              </div>
            </div>

            {settings.features.wholesale ? (
              <div className="inline-flex rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 p-0.5">
                <button
                  type="button"
                  className={`min-h-[32px] px-3 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                    priceMode === 'retail'
                      ? 'bg-[#0A0A0A] text-[#F7F7F1] dark:bg-[#C7FF2E] dark:text-[#0A0A0A]'
                      : 'text-[#6F7780] dark:text-[#C9D0D6]/80'
                  }`}
                  onClick={() => onChangePriceMode('retail')}
                >
                  Eceran
                </button>
                <button
                  type="button"
                  className={`min-h-[32px] px-3 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                    priceMode === 'wholesale'
                      ? 'bg-[#0A0A0A] text-[#F7F7F1] dark:bg-[#C7FF2E] dark:text-[#0A0A0A]'
                      : 'text-[#6F7780] dark:text-[#C9D0D6]/80'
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
            <div className="rounded-[24px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/50 dark:border-[#C9D0D6]/10 py-10 text-center text-sm text-[#6F7780] dark:text-[#C9D0D6]/75">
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
                    className="rounded-[22px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/50 dark:border-[#C9D0D6]/10 p-2.5 flex flex-col gap-2.5"
                  >
                    <div className="relative aspect-[4/3] rounded-[16px] product-stage p-2.5 overflow-hidden border border-[#C9D0D6]/35 dark:border-[#C9D0D6]/10">
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        className="w-full h-full object-contain"
                        loading="lazy"
                      />
                      <span
                        className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                          isOut
                            ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-500/20 dark:text-rose-300'
                            : isLow
                              ? 'bg-[#C7FF2E] text-[#0A0A0A]'
                              : 'bg-[#F7F7F1]/95 dark:bg-[#0A0A0A]/85 text-[#0A0A0A] dark:text-[#C9D0D6]'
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
                        className="absolute top-2 right-2 h-7 w-7 rounded-full bg-[#F7F7F1]/95 dark:bg-[#0A0A0A]/85 flex items-center justify-center cursor-pointer"
                        onClick={() => void onToggleFavorite(product.id)}
                      >
                        <Heart
                          size={13}
                          className={
                            product.isFavorite
                              ? 'text-[#0A0A0A] fill-[#C7FF2E] dark:text-[#C7FF2E] dark:fill-[#C7FF2E]'
                              : 'text-[#6F7780]'
                          }
                        />
                      </button>
                    </div>

                    <div className="px-0.5 pb-0.5 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-[13px] font-bold text-[#0A0A0A] dark:text-[#F7F7F1] leading-snug line-clamp-2">
                          {product.name}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-[#6F7780] dark:text-[#C9D0D6]/70 truncate">
                          {settings.features.wholesale
                            ? product.packSize > 1
                              ? `${product.packUnitName} (${product.packSize} ${product.unit}) • Min ${product.wholesaleMin} grosir`
                              : `Min ${product.wholesaleMin} ${product.unit} grosir`
                            : product.category}
                        </p>
                      </div>

                      <div className="flex items-end justify-between gap-2 pt-0.5">
                        <div className="tabular-nums min-w-0">
                          <div className="text-sm font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1]">
                            {formatRupiah(previewPricing.unitPrice)}
                          </div>
                          {previewPricing.isWholesaleActive &&
                          previewPricing.normalUnitPrice > previewPricing.unitPrice ? (
                            <div className="text-[11px] text-[#6F7780] line-through">
                              {formatRupiah(previewPricing.normalUnitPrice)}
                            </div>
                          ) : (
                            <div className="text-[10px] text-[#6F7780]">
                              /{product.unit}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          aria-label={`Tambah ${product.name} ke keranjang`}
                          className="min-h-[36px] min-w-[36px] px-2.5 rounded-full bg-[#0A0A0A] hover:bg-[#1D2024] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:hover:bg-[#B8F020] dark:text-[#0A0A0A] font-extrabold text-xs inline-flex items-center justify-center gap-1 cursor-pointer shrink-0 tabular-nums transition-colors"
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
            <div className="space-y-2.5">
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
                    className="rounded-[20px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/50 dark:border-[#C9D0D6]/10 p-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-14 w-16 rounded-[14px] product-stage p-1.5 shrink-0 border border-[#C9D0D6]/35 dark:border-[#C9D0D6]/10">
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#0A0A0A] dark:text-[#F7F7F1] truncate">
                          {product.name}
                        </h3>
                        <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75 tabular-nums">
                          Stok {formatNumber(product.stock)} {product.unit}
                          {settings.features.wholesale && product.packPrice > 0
                            ? ` • ${product.packUnitName} ${formatRupiah(product.packPrice)}`
                            : ` • ${product.category}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-right tabular-nums">
                        <div className="text-sm font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1]">
                          {formatRupiah(previewPricing.unitPrice)}
                        </div>
                        {previewPricing.isWholesaleActive ? (
                          <div className="text-[11px] text-[#6F7780] line-through">
                            {formatRupiah(previewPricing.normalUnitPrice)}
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="min-h-[38px] min-w-[38px] px-3 rounded-full bg-[#0A0A0A] hover:bg-[#1D2024] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:hover:bg-[#B8F020] dark:text-[#0A0A0A] font-extrabold text-xs inline-flex items-center justify-center gap-1 cursor-pointer tabular-nums transition-colors"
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
        </section>
      </div>

      {/* Desktop Sticky Cart Panel */}
      <aside className="hidden lg:block lg:col-span-5 xl:col-span-4 sticky top-[calc(env(safe-area-inset-top,0px)+76px)]">
        <CartPanel {...cartPanelProps} />
      </aside>

      {/* Mobile Floating Cart Dock (Positioned Above Floating Bottom Nav Pill) */}
      {cart.length > 0 || heldCarts.length > 0 ? (
        <div className="lg:hidden fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+78px)] z-20 px-4 pointer-events-none">
          <button
            type="button"
            className="pointer-events-auto w-full min-h-[50px] px-4 rounded-full bg-[#0A0A0A] dark:bg-[#C7FF2E] text-[#F7F7F1] dark:text-[#0A0A0A] border border-[#C9D0D6]/20 dark:border-[#C7FF2E] flex items-center justify-between shadow-[0_12px_28px_rgba(10,10,10,0.28)] cursor-pointer"
            onClick={() => setMobileCartOpen(true)}
          >
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-xs font-semibold text-[#C9D0D6] dark:text-[#0A0A0A]/75">
                {formatNumber(summary.itemCount)} item
                {heldCarts.length > 0 ? ` • ${heldCarts.length} ditahan` : ''}
              </span>
              <strong className="text-base font-extrabold">
                {formatRupiah(summary.total)}
              </strong>
            </div>
            <span className="text-xs font-extrabold px-3.5 py-1.5 rounded-full bg-[#C7FF2E] text-[#0A0A0A] dark:bg-[#0A0A0A] dark:text-[#C7FF2E]">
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
        bodyScrollable={false}
      >
        <CartPanel {...cartPanelProps} inSheet />
      </ModalDialog>
    </div>
  );
}
