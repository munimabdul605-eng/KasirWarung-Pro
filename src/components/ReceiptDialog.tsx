import { useState } from 'react';
import { Bluetooth, Copy, MessageCircle, Printer } from 'lucide-react';
import { printViaBluetoothEscPos } from '../core/escpos.ts';
import { buildWhatsAppReceiptUrl, formatReceiptText } from '../core/pos.ts';
import type { SaleTransaction, StoreSettings } from '../types.ts';
import { ModalDialog } from './ModalDialog.tsx';

interface ReceiptDialogProps {
  open: boolean;
  transaction: SaleTransaction | null;
  settings: StoreSettings;
  defaultPhone?: string;
  onClose: () => void;
  onPrint: (receiptText: string, width: 58 | 80) => void;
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

  if (!transaction) return null;

  const receiptText = formatReceiptText(transaction, settings);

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
      const res = await printViaBluetoothEscPos(transaction, settings);
      onNotify(res.message);
    } finally {
      setBtBusy(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title={`Struk ${transaction.receiptNo}`}
      onClose={onClose}
      size="sm"
    >
      <div className="space-y-3.5">
        <pre
          className={`mx-auto p-3.5 rounded-[18px] bg-[#F4F5F7] dark:bg-[#1F1F24] text-[#09090B] dark:text-zinc-100 border border-black/[0.06] dark:border-white/10 font-mono text-xs leading-snug overflow-x-auto whitespace-pre tabular-nums ${
            settings.printerWidth === 80 ? 'max-w-[50ch]' : 'max-w-[34ch]'
          }`}
        >
          {receiptText}
        </pre>

        <div className="space-y-1">
          <label
            htmlFor="wa-receipt-phone"
            className="block text-xs font-bold text-zinc-700 dark:text-zinc-200"
          >
            No. WhatsApp Pembeli (opsional)
          </label>
          <input
            id="wa-receipt-phone"
            type="tel"
            inputMode="tel"
            className="w-full min-h-[42px] px-4 rounded-full border border-black/[0.08] dark:border-white/10 bg-[#F4F5F7] dark:bg-[#1F1F24] text-sm tabular-nums"
            placeholder="0812xxxxxxxx"
            value={waPhone || transaction.customerPhone || ''}
            onChange={(e) => setWaPhone(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-full bg-[#E6F9EE] text-[#15803D] hover:bg-emerald-200/70 dark:bg-emerald-500/20 dark:text-emerald-300 text-sm font-bold cursor-pointer"
            onClick={() => {
              const targetPhone = waPhone || transaction.customerPhone || '';
              window.open(
                buildWhatsAppReceiptUrl(transaction, settings, targetPhone),
                '_blank',
                'noopener,noreferrer'
              );
            }}
          >
            <MessageCircle size={16} /> Kirim WA
          </button>

          <button
            type="button"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-full bg-[#09090B] hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 text-white text-sm font-bold cursor-pointer"
            onClick={() => onPrint(receiptText, settings.printerWidth)}
          >
            <Printer size={16} /> Cetak Struk
          </button>

          <button
            type="button"
            disabled={btBusy}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-full bg-[#F4F5F7] dark:bg-[#1F1F24] hover:bg-zinc-200/80 dark:hover:bg-white/10 text-sm font-semibold cursor-pointer disabled:opacity-50"
            onClick={() => void handleBluetoothPrint()}
          >
            <Bluetooth size={16} /> {btBusy ? 'Menghubungkan...' : 'ESC/POS BT'}
          </button>

          <button
            type="button"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-full bg-[#F4F5F7] dark:bg-[#1F1F24] hover:bg-zinc-200/80 dark:hover:bg-white/10 text-sm font-semibold cursor-pointer"
            onClick={() => void handleCopy()}
          >
            <Copy size={16} /> Salin RawBT
          </button>
        </div>

        <button
          type="button"
          className="w-full min-h-[42px] rounded-full border border-black/[0.08] dark:border-white/10 text-sm font-semibold hover:bg-[#F4F5F7] dark:hover:bg-white/5 cursor-pointer"
          onClick={onClose}
        >
          Tutup
        </button>
      </div>
    </ModalDialog>
  );
}
