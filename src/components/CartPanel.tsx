import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  BookOpenCheck,
  Check,
  Copy,
  CreditCard,
  Maximize2,
  Minus,
  PauseCircle,
  Plus,
  QrCode,
  Receipt,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildSaleItems,
  calculateCartSummary,
  formatNominalInput,
  formatNumber,
  formatRupiah,
  parseNominalInput,
  resolveItemPricing,
  roundStock,
  validateCheckout,
} from '../core/pos.ts';
import type {
  CartItem,
  Customer,
  HeldCart,
  PaymentMethod,
  PriceMode,
  Product,
  StoreSettings,
} from '../types.ts';
import { ModalDialog } from './ModalDialog.tsx';

interface CartPanelProps {
  cart: CartItem[];
  products: Product[];
  customers: Customer[];
  heldCarts: HeldCart[];
  priceMode: PriceMode;
  discount: number;
  paymentMethod: PaymentMethod;
  cashReceived: string;
  customerName: string;
  customerPhone: string;
  orderNote: string;
  settings: StoreSettings;
  submitting: boolean;
  onUpdateQty: (productId: string, unitMode: 'base' | 'pack', nextQty: number) => void;
  onToggleUnitMode: (productId: string, fromMode: 'base' | 'pack') => void;
  onRemoveLine: (productId: string, unitMode: 'base' | 'pack') => void;
  onClearCart: () => void;
  onHoldCart: () => void;
  onResumeHeld: (held: HeldCart) => void;
  onDeleteHeld: (id: string) => void;
  onChangeDiscount: (val: number) => void;
  onChangePaymentMethod: (method: PaymentMethod) => void;
  onChangeCashReceived: (val: string) => void;
  onSelectCustomerChip: (customer: Customer) => void;
  onChangeCustomerName: (val: string) => void;
  onChangeCustomerPhone: (val: string) => void;
  onChangeOrderNote: (val: string) => void;
  onSubmitPayment: () => void;
  onNotify: (msg: string) => void;
}

export function CartPanel({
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
  onUpdateQty,
  onToggleUnitMode,
  onRemoveLine,
  onClearCart,
  onHoldCart,
  onResumeHeld,
  onDeleteHeld,
  onChangeDiscount,
  onChangePaymentMethod,
  onChangeCashReceived,
  onSelectCustomerChip,
  onChangeCustomerName,
  onChangeCustomerPhone,
  onChangeOrderNote,
  onSubmitPayment,
  onNotify,
}: CartPanelProps) {
  const [deletingKeys, setDeletingKeys] = useState<string[]>([]);
  const [qrisZoomOpen, setQrisZoomOpen] = useState(false);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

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

  const cashNum = parseNominalInput(cashReceived);
  const changeAmount = cashNum - summary.total;

  const validation = useMemo(
    () =>
      validateCheckout({
        cart,
        products,
        priceMode,
        paymentMethod,
        discount,
        cashReceived: cashNum,
        customerName,
        allowWholesale: settings.features.wholesale,
      }),
    [
      cart,
      products,
      priceMode,
      paymentMethod,
      discount,
      cashNum,
      customerName,
      settings.features.wholesale,
    ]
  );

  const handleAnimatedDelete = (productId: string, unitMode: 'base' | 'pack') => {
    const key = `${productId}-${unitMode}`;
    setDeletingKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    window.setTimeout(() => {
      onRemoveLine(productId, unitMode);
      setDeletingKeys((prev) => prev.filter((k) => k !== key));
    }, 200);
  };

  const handleCopyBank = async () => {
    try {
      await navigator.clipboard.writeText(settings.bankInfo);
      onNotify('Info rekening toko disalin.');
    } catch {
      onNotify('Salin manual info rekening yang tampil.');
    }
  };

  return (
    <div className="rounded-[24px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15">
        <div>
          <h2 className="text-sm font-extrabold tracking-tight text-[#0A0A0A] dark:text-[#F7F7F1]">
            Keranjang Belanja
          </h2>
          <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75 tabular-nums">
            {formatNumber(summary.itemCount)} item
            {settings.features.wholesale
              ? ` • Mode ${priceMode === 'wholesale' ? 'Grosir' : 'Eceran'}`
              : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {cart.length > 0 ? (
            <>
              <button
                type="button"
                className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-full bg-[#C7FF2E] text-[#0A0A0A] hover:bg-[#B8F020] text-xs font-extrabold cursor-pointer"
                onClick={onHoldCart}
              >
                <PauseCircle size={14} /> Tahan
              </button>
              <button
                type="button"
                className="inline-flex items-center justify-center min-h-[34px] w-[34px] rounded-full bg-white dark:bg-[#1D2024] text-[#DC2626] dark:text-rose-400 hover:bg-[#FEE2E2] dark:hover:bg-rose-500/15 cursor-pointer"
                aria-label="Kosongkan keranjang"
                onClick={onClearCart}
              >
                <Trash2 size={14} />
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Held Carts Queue */}
      {heldCarts.length > 0 ? (
        <div className="px-3.5 py-2.5 bg-[#C7FF2E]/20 dark:bg-[#C7FF2E]/10 border-b border-[#C9D0D6]/50 dark:border-[#C9D0D6]/15">
          <div className="text-[11px] font-bold text-[#0A0A0A] dark:text-[#C7FF2E] mb-1.5">
            Antrean Ditahan ({heldCarts.length})
          </div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {heldCarts.map((h) => {
              const count = h.items.reduce((s, i) => s + i.qty, 0);
              return (
                <div
                  key={h.id}
                  className="inline-flex items-center rounded-full border border-[#C9D0D6] dark:border-[#C9D0D6]/20 bg-white dark:bg-[#1D2024] text-xs shrink-0"
                >
                  <button
                    type="button"
                    className="px-3 py-1.5 font-semibold text-[#0A0A0A] dark:text-[#F7F7F1] cursor-pointer tabular-nums"
                    onClick={() => onResumeHeld(h)}
                  >
                    {h.label} ({formatNumber(count)})
                  </button>
                  <button
                    type="button"
                    aria-label={`Hapus ${h.label}`}
                    className="pr-2.5 py-1.5 text-[#6F7780] hover:text-rose-500 cursor-pointer"
                    onClick={() => onDeleteHeld(h.id)}
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Cart Items */}
      <div className="p-3 space-y-2.5 max-h-[320px] overflow-y-auto">
        {cart.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
            Ketuk produk atau tembak barcode untuk mulai melayani pembeli.
          </div>
        ) : (
          cart.map((line) => {
            const product = productMap.get(line.productId);
            if (!product) return null;
            const pricing = resolveItemPricing(
              product,
              line.unitMode,
              line.qty,
              priceMode,
              settings.features.wholesale
            );
            const hasPack =
              settings.features.wholesale &&
              product.packSize > 1 &&
              product.packPrice > 0;
            const key = `${line.productId}-${line.unitMode}`;
            const isDeleting = deletingKeys.includes(key);

            return (
              <div
                key={key}
                className={`rounded-[18px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/45 dark:border-[#C9D0D6]/10 p-3 space-y-2 ${
                  isDeleting ? 'cart-item-deleting' : ''
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className="h-10 w-10 rounded-xl object-contain bg-[#F7F7F1] dark:bg-[#141618] p-1 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#0A0A0A] dark:text-[#F7F7F1] leading-snug line-clamp-2">
                        {product.name}
                      </p>
                      <button
                        type="button"
                        aria-label={`Hapus ${product.name}`}
                        className="text-[#6F7780] hover:text-rose-500 p-0.5 cursor-pointer shrink-0"
                        onClick={() =>
                          handleAnimatedDelete(product.id, line.unitMode)
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {hasPack ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#C9D0D6]/45 text-[#0A0A0A] dark:bg-[#C9D0D6]/15 dark:text-[#C9D0D6] text-[11px] font-bold cursor-pointer"
                          onClick={() =>
                            onToggleUnitMode(product.id, line.unitMode)
                          }
                        >
                          {pricing.unitName} ↔{' '}
                          {line.unitMode === 'base'
                            ? product.packUnitName
                            : product.unit}
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#6F7780] dark:text-[#C9D0D6]/75">
                          Satuan: {pricing.unitName}
                        </span>
                      )}
                      {pricing.isWholesaleActive ? (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#C7FF2E] text-[#0A0A0A] text-[10px] font-extrabold">
                          <Tag size={10} /> Grosir
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center rounded-full border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-[#F7F7F1] dark:bg-[#141618]">
                    <button
                      type="button"
                      aria-label={`Kurangi ${product.name}`}
                      className="h-8 w-8 rounded-l-full inline-flex items-center justify-center hover:bg-[#C9D0D6]/40 dark:hover:bg-[#1D2024] cursor-pointer"
                      onClick={() =>
                        onUpdateQty(
                          product.id,
                          line.unitMode,
                          roundStock(line.qty - 1)
                        )
                      }
                    >
                      <Minus size={14} />
                    </button>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      aria-label={`Jumlah ${product.name}`}
                      className="w-11 h-8 text-center text-xs font-bold tabular-nums bg-transparent border-x border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15"
                      value={line.qty}
                      onChange={(e) => {
                        const val = Number.parseFloat(e.target.value);
                        if (!Number.isNaN(val)) {
                          onUpdateQty(product.id, line.unitMode, val);
                        }
                      }}
                    />
                    <button
                      type="button"
                      aria-label={`Tambah ${product.name}`}
                      className="h-8 w-8 rounded-r-full inline-flex items-center justify-center hover:bg-[#C9D0D6]/40 dark:hover:bg-[#1D2024] cursor-pointer"
                      onClick={() =>
                        onUpdateQty(
                          product.id,
                          line.unitMode,
                          roundStock(line.qty + 1)
                        )
                      }
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  <div className="text-right tabular-nums">
                    <div className="text-xs font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1]">
                      {formatRupiah(pricing.subtotal)}
                    </div>
                    {pricing.isWholesaleActive &&
                    pricing.normalSubtotal > pricing.subtotal ? (
                      <div className="text-[10px] text-[#6F7780] line-through">
                        {formatRupiah(pricing.normalSubtotal)}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Inline 1-Click Payment Area */}
      {cart.length > 0 ? (
        <div className="p-3.5 border-t border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 space-y-3">
          {/* Quick Discount + Savings */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#6F7780] dark:text-[#C9D0D6]">
                Diskon Cepat
              </span>
              {summary.totalSavings > 0 ? (
                <span className="text-[11px] font-extrabold text-[#0A0A0A] bg-[#C7FF2E] px-2 py-0.5 rounded-full tabular-nums">
                  Hemat {formatRupiah(summary.totalSavings)}
                </span>
              ) : null}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[0, 1000, 2000, 5000].map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`min-h-[34px] rounded-full text-xs font-bold border tabular-nums cursor-pointer transition-colors ${
                    discount === d
                      ? 'bg-[#0A0A0A] text-[#C7FF2E] border-[#0A0A0A] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] dark:border-[#C7FF2E]'
                      : 'bg-white dark:bg-[#1D2024] border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-[#0A0A0A] dark:text-[#C9D0D6] hover:border-[#6F7780]'
                  }`}
                  onClick={() => onChangeDiscount(d)}
                >
                  {d === 0 ? '0' : `${d / 1000}rb`}
                </button>
              ))}
            </div>
          </div>

          {/* Totals */}
          <div className="rounded-[18px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/45 dark:border-[#C9D0D6]/10 p-3 space-y-1.5 text-xs tabular-nums">
            <div className="flex justify-between text-[#6F7780] dark:text-[#C9D0D6]/75">
              <span>Subtotal</span>
              <span className="font-semibold text-[#0A0A0A] dark:text-[#F7F7F1]">
                {formatRupiah(summary.subtotal)}
              </span>
            </div>
            {summary.discount > 0 ? (
              <div className="flex justify-between text-[#DC2626] dark:text-rose-400">
                <span>Diskon</span>
                <span>-{formatRupiah(summary.discount)}</span>
              </div>
            ) : null}
            <div className="flex justify-between pt-1.5 border-t border-[#C9D0D6]/50 dark:border-[#C9D0D6]/15 text-sm font-extrabold">
              <span className="text-[#0A0A0A] dark:text-[#F7F7F1]">Total Tagihan</span>
              <span className="text-[#0A0A0A] dark:text-[#C7FF2E]">
                {formatRupiah(summary.total)}
              </span>
            </div>
          </div>

          {/* Order Note / Table No (F&B / Custom) */}
          {settings.features.orderNote ? (
            <div className="space-y-1.5">
              <label
                htmlFor="cart-order-note"
                className="block text-xs font-bold text-[#6F7780] dark:text-[#C9D0D6]"
              >
                No. Meja / Catatan Pesanan
              </label>
              <input
                id="cart-order-note"
                type="text"
                className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-xs"
                placeholder="Mis: Meja 4, Ice, Less Sugar..."
                value={orderNote}
                onChange={(e) => onChangeOrderNote(e.target.value)}
              />
              <div className="flex flex-wrap gap-1.5">
                {(['Ice', 'Hot', 'Less Sugar', 'Take Away'] as const).map(
                  (chip) => {
                    const active = orderNote
                      .toLowerCase()
                      .includes(chip.toLowerCase());
                    return (
                      <button
                        key={chip}
                        type="button"
                        className={`min-h-[28px] px-2.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#0A0A0A] text-[#C7FF2E] border-[#0A0A0A] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] dark:border-[#C7FF2E]'
                            : 'bg-white dark:bg-[#1D2024] border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-[#0A0A0A] dark:text-[#C9D0D6]'
                        }`}
                        onClick={() => {
                          const parts = orderNote
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const idx = parts.findIndex(
                            (p) => p.toLowerCase() === chip.toLowerCase()
                          );
                          if (idx >= 0) {
                            parts.splice(idx, 1);
                          } else {
                            parts.push(chip);
                          }
                          onChangeOrderNote(parts.join(', '));
                        }}
                      >
                        {chip}
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          ) : null}

          {/* Payment Methods */}
          <div
            className={`grid gap-1.5 ${
              settings.features.kasbon ? 'grid-cols-4' : 'grid-cols-3'
            }`}
          >
            {(
              [
                ['cash', 'Tunai', Banknote],
                ['qris', 'QRIS', QrCode],
                ['transfer', 'Transfer', CreditCard],
                ['kasbon', 'Kasbon', BookOpenCheck],
              ] as const
            )
              .filter(([key]) => key !== 'kasbon' || settings.features.kasbon)
              .map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-2xl border text-[11px] font-bold cursor-pointer transition-colors ${
                  paymentMethod === key
                    ? 'bg-[#0A0A0A] text-[#C7FF2E] border-[#0A0A0A] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] dark:border-[#C7FF2E]'
                    : 'bg-white dark:bg-[#1D2024] border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-[#6F7780] dark:text-[#C9D0D6]'
                }`}
                onClick={() => onChangePaymentMethod(key)}
              >
                <Icon size={15} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Tunai Controls */}
          {paymentMethod === 'cash' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  className="min-h-[32px] px-3 rounded-full bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] text-xs font-extrabold cursor-pointer"
                  onClick={() => onChangeCashReceived(formatNominalInput(summary.total))}
                >
                  Pas
                </button>
                {[20000, 50000, 100000, 200000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className="min-h-[32px] px-3 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-xs font-bold tabular-nums cursor-pointer"
                    onClick={() => onChangeCashReceived(formatNominalInput(amt))}
                  >
                    {amt / 1000}rb
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <div>
                  <label
                    htmlFor="inline-cash-received"
                    className="block text-[11px] font-bold text-[#6F7780] dark:text-[#C9D0D6]/75 mb-0.5"
                  >
                    Terima (Rp)
                  </label>
                  <input
                    id="inline-cash-received"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm font-bold tabular-nums"
                    value={formatNominalInput(cashReceived)}
                    onChange={(e) =>
                      onChangeCashReceived(formatNominalInput(e.target.value))
                    }
                  />
                </div>
                <div
                  className={`rounded-2xl p-2.5 text-right tabular-nums ${
                    changeAmount >= 0
                      ? 'bg-[#C7FF2E]/30 dark:bg-[#C7FF2E]/15 text-[#0A0A0A] dark:text-[#C7FF2E]'
                      : 'bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-500/15 dark:text-rose-300'
                  }`}
                >
                  <span className="block text-[10px] font-bold uppercase">
                    {changeAmount >= 0 ? 'Kembalian' : 'Kurang'}
                  </span>
                  <strong className="text-sm font-extrabold">
                    {formatRupiah(Math.abs(changeAmount))}
                  </strong>
                </div>
              </div>
            </div>
          ) : null}

          {/* QRIS Controls */}
          {paymentMethod === 'qris' ? (
            <div className="rounded-[18px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/50 dark:border-[#C9D0D6]/10 p-2.5 flex items-center justify-between gap-3">
              {settings.qrisImageUrl ? (
                <>
                  <img
                    src={settings.qrisImageUrl}
                    alt="QRIS Toko"
                    className="h-14 w-14 rounded-xl object-contain border border-[#C9D0D6]/50 bg-white"
                  />
                  <div className="flex-1 text-xs">
                    <strong className="block">QRIS Statis Siap Scan</strong>
                    <span className="text-[#6F7780] dark:text-[#C9D0D6]/75 tabular-nums">
                      Tagihan {formatRupiah(summary.total)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-xs font-extrabold cursor-pointer"
                    onClick={() => setQrisZoomOpen(true)}
                  >
                    <Maximize2 size={14} /> Perbesar
                  </button>
                </>
              ) : (
                <div className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
                  Belum ada foto QRIS statis. Unggah gambar QRIS di tab{' '}
                  <strong>Atur</strong> agar bisa diperbesar untuk pembeli.
                </div>
              )}
            </div>
          ) : null}

          {/* Transfer Controls */}
          {paymentMethod === 'transfer' ? (
            <div className="rounded-[18px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/50 dark:border-[#C9D0D6]/10 p-2.5 flex items-center justify-between gap-2">
              <div className="text-xs min-w-0">
                <strong className="block text-[#0A0A0A] dark:text-[#F7F7F1]">
                  Rekening / E-Wallet Toko
                </strong>
                <span className="block truncate text-[#6F7780] dark:text-[#C9D0D6]/75">
                  {settings.bankInfo || 'Atur nomor rekening di tab Atur.'}
                </span>
              </div>
              {settings.bankInfo ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-full bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] text-xs font-bold shrink-0 cursor-pointer"
                  onClick={() => void handleCopyBank()}
                >
                  <Copy size={13} /> Salin
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Kasbon Controls */}
          {paymentMethod === 'kasbon' ? (
            <div className="space-y-2">
              {customers.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {customers.slice(0, 6).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`min-h-[30px] px-3 rounded-full text-xs font-semibold border cursor-pointer ${
                        customerName === c.name
                          ? 'bg-[#0A0A0A] text-[#C7FF2E] border-[#0A0A0A] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] dark:border-[#C7FF2E]'
                          : 'bg-white dark:bg-[#1D2024] border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15'
                      }`}
                      onClick={() => onSelectCustomerChip(c)}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  className="min-h-[40px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-xs"
                  placeholder="Nama pelanggan *"
                  aria-label="Nama pelanggan kasbon"
                  value={customerName}
                  onChange={(e) => onChangeCustomerName(e.target.value)}
                />
                <input
                  type="tel"
                  inputMode="tel"
                  className="min-h-[40px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-xs tabular-nums"
                  placeholder="No. WA (0812...)"
                  aria-label="Nomor WhatsApp pelanggan"
                  value={customerPhone}
                  onChange={(e) => onChangeCustomerPhone(e.target.value)}
                />
              </div>
            </div>
          ) : null}

          {validation.warnings.length > 0 ? (
            <div className="flex items-start gap-2 rounded-2xl bg-[#C7FF2E]/25 dark:bg-[#C7FF2E]/15 p-2.5 text-[11px] text-[#0A0A0A] dark:text-[#C7FF2E]">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <div>{validation.warnings[0]}</div>
            </div>
          ) : null}

          {!validation.ok && validation.error ? (
            <div
              role="alert"
              className="rounded-2xl bg-[#FEE2E2] dark:bg-rose-500/15 px-3 py-2 text-xs font-semibold text-[#DC2626] dark:text-rose-300"
            >
              {validation.error}
            </div>
          ) : null}

          <button
            type="button"
            disabled={submitting || !validation.ok}
            className="w-full min-h-[50px] rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer transition-colors"
            onClick={onSubmitPayment}
          >
            {submitting ? (
              'Menyimpan...'
            ) : (
              <>
                <Check size={17} strokeWidth={2.5} /> Bayar &amp; Cetak Struk
              </>
            )}
          </button>
        </div>
      ) : null}

      <ModalDialog
        open={qrisZoomOpen}
        title={`Scan QRIS — ${settings.storeName}`}
        onClose={() => setQrisZoomOpen(false)}
        size="sm"
      >
        <div className="text-center space-y-3">
          <div className="rounded-[20px] bg-white p-4 border border-[#C9D0D6]/60 inline-block">
            <img
              src={settings.qrisImageUrl}
              alt="QRIS Toko"
              className="w-64 h-64 object-contain mx-auto"
            />
          </div>
          <div className="tabular-nums">
            <span className="block text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
              Total Pembayaran
            </span>
            <strong className="text-2xl font-extrabold text-[#0A0A0A] dark:text-[#C7FF2E]">
              {formatRupiah(summary.total)}
            </strong>
          </div>
          <button
            type="button"
            className="w-full min-h-[46px] rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            onClick={() => setQrisZoomOpen(false)}
          >
            <Receipt size={16} /> Kembali ke Kasir
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
