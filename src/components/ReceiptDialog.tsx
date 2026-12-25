import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bluetooth,
  CheckCircle2,
  Copy,
  FileText,
  MessageCircle,
  MoreHorizontal,
  Printer,
  Share2,
  Store,
  User,
} from 'lucide-react';
import {
  clearSavedBluetoothPrinter,
  getSavedBluetoothPrinter,
  listPairedBluetoothPrinters,
  printViaBluetoothEscPos,
  saveBluetoothPrinter,
  type BluetoothPrinterDevice,
} from '../core/escpos.ts';
import { isAndroidNative, shareTextNative } from '../core/nativeBridge.ts';
import {
  buildWhatsAppReceiptUrl,
  formatDateTimeID,
  formatNumber,
  formatReceiptText,
  formatRupiah,
  paymentMethodLabel,
} from '../core/pos.ts';
import type { SaleTransaction, StoreSettings } from '../types.ts';
import { ModalDialog } from './ModalDialog.tsx';

interface ReceiptPaperProps {
  transaction: SaleTransaction;
  settings: StoreSettings;
  mode?: 'preview' | 'print';
}

export function ReceiptPaper({
  transaction,
  settings,
  mode = 'preview',
}: ReceiptPaperProps) {
  const isPrint = mode === 'print';
  const isVoid = Boolean(transaction.voidedAt);
  const showLogo = settings.showLogoOnReceipt && Boolean(settings.storeLogoUrl);

  const mutedText = isPrint
    ? 'text-neutral-600'
    : 'text-zinc-500 dark:text-zinc-400';
  const strongText = isPrint
    ? 'text-black'
    : 'text-[#111113] dark:text-zinc-100';
  const dividerBorder = isPrint
    ? 'border-black/15'
    : 'border-black/[0.06] dark:border-white/[0.08]';

  return (
    <div
      className={
        isPrint
          ? 'bg-white text-black font-sans space-y-2.5 text-[11px] leading-snug'
          : 'space-y-3 text-[#111113] dark:text-zinc-100'
      }
    >
      {/* 1. Kop Identitas Warung */}
      <div className={`text-center pb-3 border-b ${dividerBorder} ${isPrint ? '' : 'pr-5'}`}>
        {showLogo ? (
          <img
            src={settings.storeLogoUrl}
            alt={`Logo ${settings.storeName}`}
            className={
              isPrint
                ? 'h-10 max-w-[110px] object-contain mx-auto mb-1 grayscale contrast-125'
                : 'h-11 max-w-[120px] object-contain mx-auto mb-1.5'
            }
          />
        ) : null}
        <h3
          className={
            isPrint
              ? 'text-xs font-extrabold tracking-tight text-black'
              : 'text-sm font-extrabold tracking-tight text-[#111113] dark:text-white'
          }
        >
          {settings.storeName.toUpperCase()}
        </h3>
        {settings.storeAddress.trim() ? (
          <p className={`text-[11px] mt-0.5 leading-snug ${mutedText}`}>
            {settings.storeAddress}
          </p>
        ) : null}
        {settings.storePhone.trim() ? (
          <p className={`text-[11px] tabular-nums ${mutedText}`}>
            Telp: {settings.storePhone}
          </p>
        ) : null}
      </div>

      {/* 2. Metadata Block */}
      <div
        className={`space-y-1 pb-3 border-b ${dividerBorder} tabular-nums ${
          isPrint ? 'text-[10px]' : 'text-xs'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={mutedText}>No:</span>
          <strong className={`font-mono font-bold ${strongText}`}>
            {transaction.receiptNo}
          </strong>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={mutedText}>Tgl:</span>
          <strong className={`font-semibold ${strongText}`}>
            {formatDateTimeID(transaction.createdAt)}
          </strong>
        </div>
        {transaction.customerName ? (
          <div className="flex items-center justify-between gap-2">
            <span className={mutedText}>Plg:</span>
            <strong className={`font-semibold ${strongText}`}>
              {transaction.customerName}
            </strong>
          </div>
        ) : null}
        {isVoid ? (
          <div
            className={`pt-1 text-center font-extrabold tracking-wide ${
              isPrint ? 'text-black' : 'text-[#DC2626] dark:text-rose-400'
            }`}
          >
            *** DIBATALKAN / VOID ***
          </div>
        ) : null}
      </div>

      {/* 3. Item List */}
      <div
        className={`divide-y ${
          isPrint
            ? 'divide-black/10'
            : 'divide-black/[0.04] dark:divide-white/[0.06]'
        }`}
      >
        {transaction.items.map((item, idx) => (
          <div
            key={`${item.productId}-${idx}`}
            className={`py-1.5 space-y-0.5 ${
              isPrint ? 'text-[10px]' : 'text-xs'
            }`}
          >
            <div className={`font-semibold leading-snug ${strongText}`}>
              {item.productName}
              {item.isWholesaleActive ? ' (Grosir)' : ''}
            </div>
            <div className="flex items-baseline justify-between gap-2 tabular-nums">
              <span className={mutedText}>
                {formatNumber(item.qty)} {item.unitName} x{' '}
                {formatRupiah(item.unitPrice)}
              </span>
              <strong className={`font-bold shrink-0 ${strongText}`}>
                {formatRupiah(item.subtotal)}
              </strong>
            </div>
          </div>
        ))}
      </div>

      {/* 4. Summary Totals Block */}
      <div
        className={`border-t ${dividerBorder} pt-2.5 space-y-1 tabular-nums ${
          isPrint ? 'text-[10px]' : 'text-xs'
        }`}
      >
        <div className={`flex justify-between ${mutedText}`}>
          <span>Subtotal</span>
          <span className={`font-semibold ${strongText}`}>
            {formatRupiah(transaction.subtotal)}
          </span>
        </div>
        {transaction.wholesaleSavings > 0 ? (
          <div
            className={`flex justify-between ${
              isPrint ? 'text-black' : 'text-[#15803D] dark:text-emerald-400'
            }`}
          >
            <span>Hemat Grosir</span>
            <span className="font-semibold">
              {formatRupiah(transaction.wholesaleSavings)}
            </span>
          </div>
        ) : null}
        {transaction.discount > 0 ? (
          <div
            className={`flex justify-between ${
              isPrint ? 'text-black' : 'text-[#DC2626] dark:text-rose-400'
            }`}
          >
            <span>Diskon</span>
            <span className="font-semibold">
              -{formatRupiah(transaction.discount)}
            </span>
          </div>
        ) : null}
        <div
          className={`flex justify-between font-extrabold pt-1 border-t ${dividerBorder} ${
            isPrint ? 'text-xs text-black' : 'text-sm text-[#111113] dark:text-white'
          }`}
        >
          <span>TOTAL</span>
          <span>{formatRupiah(transaction.total)}</span>
        </div>
        <div className={`flex justify-between ${mutedText}`}>
          <span>Bayar</span>
          <span className={`font-semibold ${strongText}`}>
            {paymentMethodLabel(transaction.paymentMethod)}
          </span>
        </div>
        {transaction.paymentMethod === 'cash' ? (
          <>
            <div className={`flex justify-between ${mutedText}`}>
              <span>Tunai</span>
              <span className={`font-semibold ${strongText}`}>
                {formatRupiah(transaction.cashReceived)}
              </span>
            </div>
            <div className={`flex justify-between ${mutedText}`}>
              <span>Kembali</span>
              <span
                className={`font-semibold ${
                  isPrint ? 'text-black' : 'text-[#15803D] dark:text-emerald-400'
                }`}
              >
                {formatRupiah(transaction.changeAmount)}
              </span>
            </div>
          </>
        ) : null}
        {transaction.note?.trim() ? (
          <div className={`pt-0.5 text-[10px] ${mutedText}`}>
            Catatan:{' '}
            <span className={`font-medium ${strongText}`}>
              {transaction.note.trim()}
            </span>
          </div>
        ) : null}
      </div>

      {/* 5. Footer */}
      <div
        className={`pt-2.5 border-t border-dashed ${dividerBorder} text-center space-y-0.5 text-[10px] ${mutedText}`}
      >
        {settings.receiptFooter.trim() ? (
          <div>{settings.receiptFooter}</div>
        ) : null}
        <div className="font-medium">KasirWarung Pro</div>
      </div>
    </div>
  );
}

interface ReceiptDialogProps {
  open: boolean;
  transaction: SaleTransaction | null;
  settings: StoreSettings;
  defaultPhone?: string;
  onClose: () => void;
  onPrint: (transaction: SaleTransaction, width: 58 | 80) => void;
  onNotify: (msg: string) => void;
}

export function ReceiptDialog({
  open,
  transaction,
  settings,
  defaultPhone = '',
  onClose,
  onPrint,
  onNotify,
}: ReceiptDialogProps) {
  const [waPhone, setWaPhone] = useState(defaultPhone);
  const [btBusy, setBtBusy] = useState(false);
  const [btDevices, setBtDevices] = useState<BluetoothPrinterDevice[] | null>(
    null
  );
  const [savedPrinter, setSavedPrinter] = useState<BluetoothPrinterDevice | null>(
    () => getSavedBluetoothPrinter()
  );
  const [moreOpen, setMoreOpen] = useState(false);
  const [showRawThermal, setShowRawThermal] = useState(false);

  useEffect(() => {
    setWaPhone(defaultPhone || transaction?.customerPhone || '');
    setBtDevices(null);
    setSavedPrinter(getSavedBluetoothPrinter());
    setMoreOpen(false);
    setShowRawThermal(false);
  }, [defaultPhone, transaction?.id, transaction?.customerPhone]);

  if (!transaction) return null;

  const androidNative = isAndroidNative();
  const receiptText = formatReceiptText(transaction, settings);
  const targetPhone = waPhone || transaction.customerPhone || '';

  const isVoid = Boolean(transaction.voidedAt);
  const isKasbon = transaction.paymentMethod === 'kasbon' && !isVoid;
  const statusLabel = isVoid ? 'VOID' : isKasbon ? 'Kasbon' : 'Lunas';
  const statusClass = isVoid
    ? 'bg-[#DC2626] text-white'
    : isKasbon
      ? 'bg-[#F59E0B] text-white'
      : 'bg-[#16A34A] text-white';

  const showMiniLogo =
    settings.showLogoOnReceipt && Boolean(settings.storeLogoUrl);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      onNotify('Teks struk disalin. Siap ditempel ke RawBT / printer Bluetooth.');
    } catch {
      onNotify('Gagal menyalin otomatis. Silakan salin manual dari pratinjau.');
    }
  };

  const handleBluetoothPrint = async () => {
    setBtBusy(true);
    try {
      if (!isAndroidNative()) {
        const res = await printViaBluetoothEscPos(transaction, settings);
        onNotify(res.message);
        return;
      }

      const devices = await listPairedBluetoothPrinters();
      if (devices.length === 0) {
        onNotify(
          'Belum ada perangkat Bluetooth terhubung. Pair printer di Pengaturan Bluetooth HP.'
        );
        return;
      }

      const saved = getSavedBluetoothPrinter();
      const matched = saved
        ? devices.find((d) => d.address === saved.address)
        : undefined;

      if (matched) {
        const res = await printViaBluetoothEscPos(
          transaction,
          settings,
          matched.address
        );
        onNotify(res.message);
        return;
      }

      if (devices.length === 1) {
        saveBluetoothPrinter(devices[0]);
        setSavedPrinter(devices[0]);
        const res = await printViaBluetoothEscPos(
          transaction,
          settings,
          devices[0].address
        );
        onNotify(res.message);
        return;
      }

      setBtDevices(devices);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Gagal membaca daftar printer Bluetooth.'
      );
    } finally {
      setBtBusy(false);
    }
  };

  const handlePickBluetoothDevice = async (device: BluetoothPrinterDevice) => {
    saveBluetoothPrinter(device);
    setSavedPrinter(device);
    setBtDevices(null);
    setBtBusy(true);
    try {
      const res = await printViaBluetoothEscPos(
        transaction,
        settings,
        device.address
      );
      onNotify(res.message);
    } finally {
      setBtBusy(false);
    }
  };

  const handleChangeBluetoothPrinter = async () => {
    clearSavedBluetoothPrinter();
    setSavedPrinter(null);
    setBtBusy(true);
    try {
      const devices = await listPairedBluetoothPrinters();
      if (devices.length === 0) {
        onNotify('Tidak ada perangkat Bluetooth yang ter-pair.');
        return;
      }
      setBtDevices(devices);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Gagal membaca daftar printer Bluetooth.'
      );
    } finally {
      setBtBusy(false);
    }
  };

  const handleShareReceipt = async () => {
    const ok = await shareTextNative(`Struk ${transaction.receiptNo}`, receiptText);
    if (!ok) {
      await handleCopy();
    }
  };

  return (
    <ModalDialog
      open={open}
      title={`Struk ${transaction.receiptNo}`}
      onClose={onClose}
      size="sm"
      frameless
    >
      <div className="bg-[#EAE9E4] dark:bg-[#111113] p-3.5 sm:p-4 space-y-3">
        {/* Top Floating Pill Header (Invoice.jpg Reference) */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Tutup struk"
            className="h-10 w-10 rounded-full bg-white dark:bg-[#1E1E22] shadow-xs text-[#111113] dark:text-white inline-flex items-center justify-center hover:bg-zinc-50 dark:hover:bg-[#26262C] cursor-pointer shrink-0"
            onClick={onClose}
          >
            <ArrowLeft size={17} />
          </button>

          <span className="rounded-full bg-white dark:bg-[#1E1E22] px-4 py-2 shadow-xs text-xs font-bold font-mono text-[#111113] dark:text-white truncate max-w-[190px]">
            {transaction.receiptNo}
          </span>

          <button
            type="button"
            aria-label="Kirim struk ke WhatsApp"
            className="h-10 w-10 rounded-full bg-white dark:bg-[#1E1E22] shadow-xs text-[#111113] dark:text-white inline-flex items-center justify-center hover:bg-zinc-50 dark:hover:bg-[#26262C] cursor-pointer shrink-0"
            onClick={() =>
              window.open(
                buildWhatsAppReceiptUrl(transaction, settings, targetPhone),
                '_blank',
                'noopener,noreferrer'
              )
            }
          >
            <MessageCircle size={17} />
          </button>
        </div>

        {/* Physical Paper Sheet with Folded Top-Right Corner & Store Kop */}
        <div className="relative invoice-paper bg-white dark:bg-[#1A1A1E] rounded-tl-[20px] rounded-bl-[20px] px-4 pt-4 pb-8 shadow-[0_6px_24px_rgba(0,0,0,0.06)]">
          {/* Folded Corner Flap */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 h-7 w-7 rounded-bl-[6px] bg-[#E3E2DC] dark:bg-[#2A2A32] shadow-[-2px_2px_6px_rgba(0,0,0,0.06)]"
          />

          <ReceiptPaper
            transaction={transaction}
            settings={settings}
            mode="preview"
          />
        </div>

        {/* Overlapping Floating Bottom Summary & Primary Print Card */}
        <div className="-mt-6 relative z-10 rounded-[26px] bg-white dark:bg-[#1C1C21] p-4 shadow-[0_-8px_28px_rgba(0,0,0,0.08)] border border-black/[0.04] dark:border-white/[0.08] space-y-3.5 text-[#111113] dark:text-white">
          <div className="w-8 h-1 rounded-full bg-zinc-200 dark:bg-white/15 mx-auto" />

          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold tracking-tight leading-none">
                Struk
              </h2>
              <span className="mt-1 block text-xs font-mono text-zinc-400">
                {transaction.receiptNo}
              </span>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1 shrink-0 ${statusClass}`}
            >
              <CheckCircle2 size={12} />
              <span>{statusLabel}</span>
            </span>
          </div>

          {/* Dari -> Untuk Strip */}
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400 px-0.5">
              <span>Dari</span>
              <span>Untuk</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="flex-1 min-w-0 rounded-full bg-[#F5F5F4] dark:bg-[#26262C] px-2.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold">
                {showMiniLogo ? (
                  <img
                    src={settings.storeLogoUrl}
                    alt={settings.storeName}
                    className="h-5 w-5 rounded-full object-contain bg-white p-0.5 shrink-0"
                  />
                ) : (
                  <span className="h-5 w-5 rounded-full bg-[#F97316] text-white inline-flex items-center justify-center shrink-0">
                    <Store size={11} />
                  </span>
                )}
                <span className="truncate">{settings.storeName}</span>
              </span>

              <span className="h-6 w-6 rounded-full bg-[#F5F5F4] dark:bg-[#26262C] text-zinc-500 dark:text-zinc-300 inline-flex items-center justify-center shrink-0">
                <ArrowRight size={12} />
              </span>

              <span className="flex-1 min-w-0 rounded-full bg-[#F5F5F4] dark:bg-[#26262C] px-2.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold">
                <span className="h-5 w-5 rounded-full bg-[#111113] dark:bg-white text-white dark:text-[#111113] inline-flex items-center justify-center shrink-0">
                  <User size={11} />
                </span>
                <span className="truncate">
                  {transaction.customerName || 'Pelanggan Umum'}
                </span>
              </span>
            </div>
          </div>

          {/* Big Total + Payment Info */}
          <div className="flex items-end justify-between gap-2 pt-0.5">
            <div className="tabular-nums">
              <span className="text-base font-medium text-zinc-400 mr-1">Rp</span>
              <strong className="text-2xl font-extrabold tracking-tight">
                {formatNumber(transaction.total)}
              </strong>
            </div>
            <div className="text-right text-xs">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Pembayaran
              </span>
              <strong className="block font-bold">
                {paymentMethodLabel(transaction.paymentMethod)}
              </strong>
              <span className="block text-[11px] font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {transaction.paymentMethod === 'cash'
                  ? `Kembali ${formatRupiah(transaction.changeAmount)}`
                  : statusLabel}
              </span>
            </div>
          </div>

          {/* Primary Action Bar (Cetak Struk Pill + More Drawer Button) */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={androidNative && btBusy}
              className="flex-1 min-h-[48px] px-5 rounded-full bg-[#1C1C1F] hover:bg-black dark:bg-white dark:text-[#111113] dark:hover:bg-zinc-200 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
              onClick={() =>
                androidNative
                  ? void handleBluetoothPrint()
                  : onPrint(transaction, settings.printerWidth)
              }
            >
              <Printer size={16} />
              <span>{androidNative && btBusy ? 'Mencetak...' : 'Cetak Struk'}</span>
            </button>

            <button
              type="button"
              aria-label="Opsi struk lainnya"
              aria-expanded={moreOpen}
              className={`h-12 w-12 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                moreOpen
                  ? 'bg-[#1C1C1F] text-white dark:bg-white dark:text-[#111113]'
                  : 'bg-[#F2F2F0] dark:bg-[#26262C] hover:bg-zinc-200 dark:hover:bg-white/15 text-[#111113] dark:text-white'
              }`}
              onClick={() => setMoreOpen((v) => !v)}
            >
              <MoreHorizontal size={18} />
            </button>
          </div>

          {androidNative && savedPrinter && !btDevices ? (
            <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 px-1">
              <span className="truncate">Printer: {savedPrinter.name}</span>
              <button
                type="button"
                className="font-bold text-[#111113] dark:text-white underline cursor-pointer shrink-0 ml-2"
                onClick={() => void handleChangeBluetoothPrinter()}
              >
                Ganti
              </button>
            </div>
          ) : null}

          {btDevices ? (
            <div className="rounded-2xl bg-[#F5F5F4] dark:bg-[#26262C] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Pilih Printer Bluetooth
                </span>
                <button
                  type="button"
                  className="text-[11px] text-zinc-400 hover:text-zinc-600 cursor-pointer"
                  onClick={() => setBtDevices(null)}
                >
                  Tutup
                </button>
              </div>
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {btDevices.map((dev) => (
                  <button
                    key={dev.address}
                    type="button"
                    disabled={btBusy}
                    onClick={() => void handlePickBluetoothDevice(dev)}
                    className="w-full flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#1C1C21] px-3 py-2 text-left text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-[#303038] cursor-pointer"
                  >
                    <span className="truncate">{dev.name}</span>
                    <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                      {dev.address}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Expandable Options Tray (WhatsApp, PDF/USB or ESC/POS BT, Bagikan, RawBT, Thermal Text Preview) */}
          {moreOpen ? (
            <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
              <div className="flex gap-2">
                <input
                  id="wa-receipt-phone"
                  type="tel"
                  inputMode="tel"
                  aria-label="No. WhatsApp Pembeli"
                  className="flex-1 min-h-[40px] px-3.5 rounded-full border border-black/[0.08] dark:border-white/10 bg-[#F5F5F4] dark:bg-[#26262C] text-xs tabular-nums"
                  placeholder="No. WA pembeli (0812...)"
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                />
                <button
                  type="button"
                  className="min-h-[40px] px-4 rounded-full bg-[#E6F9EE] text-[#15803D] hover:bg-emerald-200/70 dark:bg-emerald-500/20 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  onClick={() =>
                    window.open(
                      buildWhatsAppReceiptUrl(transaction, settings, targetPhone),
                      '_blank',
                      'noopener,noreferrer'
                    )
                  }
                >
                  <MessageCircle size={14} /> Kirim WA
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {androidNative ? (
                  <button
                    type="button"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-full bg-[#F5F5F4] dark:bg-[#26262C] hover:bg-zinc-200/80 dark:hover:bg-white/15 text-xs font-semibold cursor-pointer"
                    onClick={() => onPrint(transaction, settings.printerWidth)}
                  >
                    <Printer size={14} /> PDF / USB
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={btBusy}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-full bg-[#F5F5F4] dark:bg-[#26262C] hover:bg-zinc-200/80 dark:hover:bg-white/15 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    onClick={() => void handleBluetoothPrint()}
                  >
                    <Bluetooth size={14} /> {btBusy ? 'Cetak...' : 'ESC/POS BT'}
                  </button>
                )}

                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-full bg-[#F5F5F4] dark:bg-[#26262C] hover:bg-zinc-200/80 dark:hover:bg-white/15 text-xs font-semibold cursor-pointer"
                  onClick={() => void handleShareReceipt()}
                >
                  <Share2 size={14} /> Bagikan
                </button>

                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-full bg-[#F5F5F4] dark:bg-[#26262C] hover:bg-zinc-200/80 dark:hover:bg-white/15 text-xs font-semibold cursor-pointer"
                  onClick={() => void handleCopy()}
                >
                  <Copy size={14} /> RawBT
                </button>
              </div>

              <button
                type="button"
                className="w-full min-h-[38px] px-3 rounded-full border border-black/[0.08] dark:border-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F5F5F4] dark:hover:bg-[#26262C] cursor-pointer"
                onClick={() => setShowRawThermal((v) => !v)}
              >
                <FileText size={14} />
                {showRawThermal
                  ? 'Sembunyikan Teks Thermal'
                  : `Lihat Teks Thermal (${settings.printerWidth}mm)`}
              </button>

              {showRawThermal ? (
                <pre
                  className={`mx-auto p-3 rounded-2xl bg-[#F5F5F4] dark:bg-[#111113] text-[#111113] dark:text-zinc-100 border border-dashed border-zinc-300 dark:border-white/15 font-mono text-[11px] leading-snug overflow-x-auto whitespace-pre tabular-nums ${
                    settings.printerWidth === 80 ? 'max-w-[50ch]' : 'max-w-[34ch]'
                  }`}
                >
                  {receiptText}
                </pre>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </ModalDialog>
  );
}
