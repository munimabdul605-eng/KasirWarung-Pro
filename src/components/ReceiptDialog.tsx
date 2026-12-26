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
import { TeraLogotype } from './TeraBrand.tsx';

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
        <div className="pt-1 flex justify-center">
          {isPrint ? (
            <img
              src="./tera-logotype-print.png"
              alt="Tera"
              className="h-[18px] w-auto mx-auto"
            />
          ) : (
            <TeraLogotype className="h-[18px] w-auto text-[#0A0A0A] dark:text-[#F7F7F1]" />
          )}
        </div>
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
      ? 'bg-[#6F7780] text-white'
      : 'bg-[#C7FF2E] text-[#0A0A0A]';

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
      <div className="bg-[#C9D0D6]/35 dark:bg-[#0A0A0A] flex flex-col max-h-[92dvh] min-h-0 overflow-hidden overscroll-contain">
        {/* Top Floating Pill Header (Invoice.jpg Reference) */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 sm:px-4 pt-3.5 sm:pt-4 pb-2.5">
          <button
            type="button"
            aria-label="Tutup struk"
            className="h-10 w-10 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 shadow-xs text-[#0A0A0A] dark:text-[#F7F7F1] inline-flex items-center justify-center hover:bg-[#EAECE8] dark:hover:bg-[#25292E] cursor-pointer shrink-0"
            onClick={onClose}
          >
            <ArrowLeft size={17} />
          </button>

          <span className="rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 px-4 py-2 shadow-xs text-xs font-bold font-mono text-[#0A0A0A] dark:text-[#F7F7F1] truncate max-w-[190px]">
            {transaction.receiptNo}
          </span>

          <button
            type="button"
            aria-label="Kirim struk ke WhatsApp"
            className="h-10 w-10 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 shadow-xs text-[#0A0A0A] dark:text-[#C7FF2E] inline-flex items-center justify-center hover:bg-[#EAECE8] dark:hover:bg-[#25292E] cursor-pointer shrink-0"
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

        {/* Physical Paper Sheet with Folded Top-Right Corner & Store Kop (Scrollable Middle Zone) */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 sm:px-4 pb-5">
          <div className="relative invoice-paper bg-white dark:bg-[#141618] rounded-tl-[20px] rounded-bl-[20px] px-4 pt-4 pb-6 shadow-[0_6px_24px_rgba(10,10,10,0.06)]">
            {/* Folded Corner Flap */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 h-7 w-7 rounded-bl-[6px] bg-[#C9D0D6] dark:bg-[#1D2024] shadow-[-2px_2px_6px_rgba(10,10,10,0.08)]"
            />

            <ReceiptPaper
              transaction={transaction}
              settings={settings}
              mode="preview"
            />
          </div>
        </div>

        {/* Overlapping Floating Bottom Summary & Primary Print Card (Pinned Bottom Zone) */}
        <div className="shrink-0 mx-3.5 sm:mx-4 mb-3.5 sm:mb-4 -mt-4 relative z-10 max-h-[58dvh] overflow-y-auto overscroll-contain rounded-[26px] bg-[#F7F7F1] dark:bg-[#141618] p-4 shadow-[0_-8px_28px_rgba(10,10,10,0.12)] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 space-y-3.5 text-[#0A0A0A] dark:text-[#F7F7F1]">
          <div className="w-8 h-1 rounded-full bg-[#C9D0D6] dark:bg-[#6F7780]/50 mx-auto" />

          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold tracking-tight leading-none">
                Struk
              </h2>
              <span className="mt-1 block text-xs font-mono text-[#6F7780] dark:text-[#C9D0D6]/75">
                {transaction.receiptNo}
              </span>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-extrabold inline-flex items-center gap-1 shrink-0 ${statusClass}`}
            >
              <CheckCircle2 size={12} />
              <span>{statusLabel}</span>
            </span>
          </div>

          {/* Dari -> Untuk Strip */}
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-[#6F7780] px-0.5">
              <span>Dari</span>
              <span>Untuk</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="flex-1 min-w-0 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/45 dark:border-[#C9D0D6]/10 px-2.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold">
                {showMiniLogo ? (
                  <img
                    src={settings.storeLogoUrl}
                    alt={settings.storeName}
                    className="h-5 w-5 rounded-full object-contain bg-white p-0.5 shrink-0"
                  />
                ) : (
                  <span className="h-5 w-5 rounded-full bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] inline-flex items-center justify-center shrink-0">
                    <Store size={11} />
                  </span>
                )}
                <span className="truncate">{settings.storeName}</span>
              </span>

              <span className="h-6 w-6 rounded-full bg-white dark:bg-[#1D2024] text-[#6F7780] dark:text-[#C9D0D6] inline-flex items-center justify-center shrink-0">
                <ArrowRight size={12} />
              </span>

              <span className="flex-1 min-w-0 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/45 dark:border-[#C9D0D6]/10 px-2.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold">
                <span className="h-5 w-5 rounded-full bg-[#6F7780] text-white dark:bg-[#C9D0D6]/20 dark:text-[#C9D0D6] inline-flex items-center justify-center shrink-0">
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
              <span className="text-base font-medium text-[#6F7780] mr-1">Rp</span>
              <strong className="text-2xl font-extrabold tracking-tight">
                {formatNumber(transaction.total)}
              </strong>
            </div>
            <div className="text-right text-xs">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[#6F7780]">
                Pembayaran
              </span>
              <strong className="block font-bold">
                {paymentMethodLabel(transaction.paymentMethod)}
              </strong>
              <span className="block text-[11px] font-semibold text-[#6F7780] dark:text-[#C7FF2E] tabular-nums">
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
              className="flex-1 min-h-[48px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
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
                  ? 'bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A]'
                  : 'bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#25292E] text-[#0A0A0A] dark:text-[#F7F7F1]'
              }`}
              onClick={() => setMoreOpen((v) => !v)}
            >
              <MoreHorizontal size={18} />
            </button>
          </div>

          {androidNative && savedPrinter && !btDevices ? (
            <div className="flex items-center justify-between text-[11px] text-[#6F7780] dark:text-[#C9D0D6]/75 px-1">
              <span className="truncate">Printer: {savedPrinter.name}</span>
              <button
                type="button"
                className="font-bold text-[#0A0A0A] dark:text-[#C7FF2E] underline cursor-pointer shrink-0 ml-2"
                onClick={() => void handleChangeBluetoothPrinter()}
              >
                Ganti
              </button>
            </div>
          ) : null}

          {btDevices ? (
            <div className="rounded-2xl bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-bold text-[#0A0A0A] dark:text-[#F7F7F1]">
                  Pilih Printer Bluetooth
                </span>
                <button
                  type="button"
                  className="text-[11px] text-[#6F7780] hover:text-[#0A0A0A] dark:hover:text-[#F7F7F1] cursor-pointer"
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
                    className="w-full flex items-center justify-between gap-2 rounded-xl bg-[#F7F7F1] dark:bg-[#141618] px-3 py-2 text-left text-xs font-semibold hover:bg-[#C7FF2E]/30 dark:hover:bg-[#C7FF2E]/15 cursor-pointer"
                  >
                    <span className="truncate">{dev.name}</span>
                    <span className="text-[10px] font-mono text-[#6F7780] shrink-0">
                      {dev.address}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Expandable Options Tray (WhatsApp, PDF/USB or ESC/POS BT, Bagikan, RawBT, Thermal Text Preview) */}
          {moreOpen ? (
            <div className="pt-2 border-t border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 space-y-2.5">
              <div className="flex gap-2">
                <input
                  id="wa-receipt-phone"
                  type="tel"
                  inputMode="tel"
                  aria-label="No. WhatsApp Pembeli"
                  className="flex-1 min-h-[40px] px-3.5 rounded-full border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-xs tabular-nums"
                  placeholder="No. WA pembeli (0812...)"
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                />
                <button
                  type="button"
                  className="min-h-[40px] px-4 rounded-full bg-[#C7FF2E] text-[#0A0A0A] hover:bg-[#B8F020] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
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
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#25292E] text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer"
                    onClick={() => onPrint(transaction, settings.printerWidth)}
                  >
                    <Printer size={14} className="shrink-0" /> PDF / USB
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={btBusy}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#25292E] text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                    onClick={() => void handleBluetoothPrint()}
                  >
                    <Bluetooth size={14} className="shrink-0" /> {btBusy ? 'Cetak...' : 'ESC/POS BT'}
                  </button>
                )}

                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#25292E] text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer"
                  onClick={() => void handleShareReceipt()}
                >
                  <Share2 size={14} className="shrink-0" /> Bagikan
                </button>

                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#25292E] text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer"
                  onClick={() => void handleCopy()}
                >
                  <Copy size={14} className="shrink-0" /> RawBT
                </button>
              </div>

              <button
                type="button"
                className="w-full min-h-[38px] px-3 rounded-full border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-white dark:hover:bg-[#1D2024] cursor-pointer"
                onClick={() => setShowRawThermal((v) => !v)}
              >
                <FileText size={14} />
                {showRawThermal
                  ? 'Sembunyikan Teks Thermal'
                  : `Lihat Teks Thermal (${settings.printerWidth}mm)`}
              </button>

              {showRawThermal ? (
                <pre
                  className={`mx-auto p-3 rounded-2xl bg-white dark:bg-[#0A0A0A] text-[#0A0A0A] dark:text-[#F7F7F1] border border-dashed border-[#C9D0D6] dark:border-[#6F7780]/40 font-mono text-[11px] leading-snug overflow-x-auto whitespace-pre tabular-nums ${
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
