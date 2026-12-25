import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Ban, FileSpreadsheet, Receipt } from 'lucide-react';
import {
  buildTransactionsCsv,
  computeReportStats,
  formatDateTimeID,
  formatRupiah,
  paymentMethodLabel,
} from '../core/pos.ts';
import type { ResolvedTheme } from '../core/theme.ts';
import type {
  Customer,
  PaymentMethod,
  Product,
  ReportRange,
  SaleTransaction,
  StoreSettings,
} from '../types.ts';
import { ModalDialog } from './ModalDialog.tsx';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend
);

interface ReportsViewProps {
  transactions: SaleTransaction[];
  products: Product[];
  customers: Customer[];
  settings: StoreSettings;
  theme: ResolvedTheme;
  onVoidTransaction: (txId: string) => Promise<void>;
  onOpenReceipt: (tx: SaleTransaction) => void;
  onNotify: (msg: string) => void;
}

function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function ReportsView({
  transactions,
  products,
  customers,
  settings,
  theme,
  onVoidTransaction,
  onOpenReceipt,
  onNotify,
}: ReportsViewProps) {
  const [range, setRange] = useState<ReportRange>('today');
  const [voidTarget, setVoidTarget] = useState<SaleTransaction | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const stats = useMemo(
    () =>
      computeReportStats(
        transactions,
        products,
        customers,
        range,
        new Date(),
        settings.categories
      ),
    [transactions, products, customers, range, settings.categories]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const isDark = theme === 'dark';
    const textColor = isDark ? '#A1A1AA' : '#52525B';
    const gridColor = isDark
      ? 'rgba(255, 255, 255, 0.08)'
      : 'rgba(9, 9, 11, 0.07)';

    const chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: stats.byCategory.map((c) => c.category),
        datasets: [
          {
            label: 'Omzet (Rp)',
            data: stats.byCategory.map((c) => c.revenue),
            backgroundColor: isDark ? '#FAFAFA' : '#09090B',
            borderRadius: 6,
          },
          {
            label: 'Laba (Rp)',
            data: stats.byCategory.map((c) => c.profit),
            backgroundColor: '#16A34A',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: {
              color: textColor,
              boxWidth: 12,
              font: { size: 11, weight: 'bold' },
            },
          },
        },
        scales: {
          x: {
            ticks: { color: textColor, font: { size: 10 } },
            grid: { display: false },
          },
          y: {
            ticks: {
              color: textColor,
              font: { size: 10 },
              callback: (val) =>
                Number(val) >= 1000
                  ? `${Math.round(Number(val) / 1000)}rb`
                  : String(val),
            },
            grid: { color: gridColor },
          },
        },
      },
    });

    return () => {
      chart.destroy();
    };
  }, [stats.byCategory, theme]);

  const handleExportCsv = () => {
    const csv = buildTransactionsCsv(transactions);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`laporan-kasirwarung-${stamp}.csv`, csv);
    onNotify('Laporan transaksi CSV berhasil diunduh.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[#09090B] dark:text-white">
            Laporan Penjualan
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Ringkasan omzet, estimasi laba per kategori, dan riwayat struk
          </p>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full bg-[#09090B] hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 text-white text-xs font-bold cursor-pointer"
          onClick={handleExportCsv}
        >
          <FileSpreadsheet size={15} /> Ekspor CSV
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['today', 'Hari Ini'],
            ['7d', '7 Hari'],
            ['30d', '30 Hari'],
            ['all', 'Semua'],
          ] as Array<[ReportRange, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`min-h-[36px] px-4 rounded-full text-xs font-bold cursor-pointer transition-colors ${
              range === key
                ? 'bg-[#09090B] text-white dark:bg-white dark:text-[#09090B]'
                : 'bg-[#F4F5F7] dark:bg-[#16161A] text-zinc-600 dark:text-zinc-300'
            }`}
            onClick={() => setRange(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-[22px] bg-[#F4F5F7] dark:bg-[#16161A] p-4">
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            Total Omzet
          </span>
          <strong className="mt-1 block text-lg font-extrabold text-[#09090B] dark:text-white tabular-nums">
            {formatRupiah(stats.revenue)}
          </strong>
        </div>
        <div className="rounded-[22px] bg-[#F4F5F7] dark:bg-[#16161A] p-4">
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            Estimasi Laba
          </span>
          <strong className="mt-1 block text-lg font-extrabold text-[#15803D] dark:text-emerald-400 tabular-nums">
            {formatRupiah(stats.profit)}
          </strong>
        </div>
        <div className="rounded-[22px] bg-[#F4F5F7] dark:bg-[#16161A] p-4">
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            Jumlah Transaksi
          </span>
          <strong className="mt-1 block text-lg font-extrabold text-[#09090B] dark:text-white tabular-nums">
            {stats.txCount} struk
          </strong>
        </div>
        <div className="rounded-[22px] bg-[#F4F5F7] dark:bg-[#16161A] p-4">
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            Piutang Kasbon
          </span>
          <strong className="mt-1 block text-lg font-extrabold text-[#B45309] dark:text-amber-400 tabular-nums">
            {formatRupiah(stats.totalActiveDebt)}
          </strong>
        </div>
      </div>

      {/* Chart + Payment Methods */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-7 rounded-[24px] bg-[#F4F5F7] dark:bg-[#16161A] p-4">
          <h2 className="text-sm font-extrabold mb-3 text-[#09090B] dark:text-white">
            Omzet vs Laba per Kategori
          </h2>
          <div className="h-56 rounded-[18px] bg-white dark:bg-[#1F1F24] p-3">
            <canvas ref={canvasRef} />
          </div>
        </div>

        <div className="lg:col-span-5 rounded-[24px] bg-[#F4F5F7] dark:bg-[#16161A] p-4 space-y-3">
          <h2 className="text-sm font-extrabold text-[#09090B] dark:text-white">
            Metode Pembayaran
          </h2>
          <div className="rounded-[18px] bg-white dark:bg-[#1F1F24] p-3.5 space-y-3">
            {(['cash', 'qris', 'transfer', 'kasbon'] as PaymentMethod[]).map((m) => {
              const row = stats.byMethod[m];
              const pct =
                stats.revenue > 0
                  ? Math.round((row.total / stats.revenue) * 100)
                  : 0;
              return (
                <div key={m} className="space-y-1 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                      {paymentMethodLabel(m)} ({row.count}x)
                    </span>
                    <strong>{formatRupiah(row.total)}</strong>
                  </div>
                  <div className="h-2 rounded-full bg-[#F4F5F7] dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#09090B] dark:bg-white"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Clickable Transaction History */}
      <div className="rounded-[24px] bg-[#F4F5F7] dark:bg-[#16161A] p-4 space-y-2.5">
        <h2 className="text-sm font-extrabold text-[#09090B] dark:text-white">
          Riwayat Transaksi
        </h2>
        {transactions.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
            Belum ada transaksi tercatat.
          </p>
        ) : (
          <div className="space-y-2">
            {transactions.slice(0, 60).map((tx) => (
              <div
                key={tx.id}
                className="rounded-[18px] bg-white dark:bg-[#1F1F24] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
              >
                <button
                  type="button"
                  className="flex-1 min-w-[200px] text-left cursor-pointer group"
                  onClick={() => onOpenReceipt(tx)}
                >
                  <div className="flex items-center gap-2">
                    <strong className="text-xs font-extrabold text-[#09090B] dark:text-white group-hover:underline tabular-nums">
                      {tx.receiptNo}
                    </strong>
                    <span className="px-2 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-white/10 text-[10px] font-bold">
                      {paymentMethodLabel(tx.paymentMethod)}
                    </span>
                    {tx.voidedAt ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-500/20 dark:text-rose-300 text-[10px] font-bold">
                        VOID
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                    {formatDateTimeID(tx.createdAt)}
                    {tx.customerName ? ` • ${tx.customerName}` : ''}
                  </p>
                </button>

                <div className="flex items-center gap-2 tabular-nums">
                  <strong className="text-sm font-extrabold text-[#09090B] dark:text-white">
                    {formatRupiah(tx.total)}
                  </strong>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-full bg-[#F4F5F7] dark:bg-[#16161A] text-[#09090B] dark:text-white text-xs font-bold cursor-pointer"
                    onClick={() => onOpenReceipt(tx)}
                  >
                    <Receipt size={13} /> Struk
                  </button>
                  {!tx.voidedAt ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-full bg-[#FEE2E2]/80 text-[#DC2626] dark:bg-rose-500/15 dark:text-rose-300 text-xs font-bold cursor-pointer"
                      onClick={() => setVoidTarget(tx)}
                    >
                      <Ban size={13} /> Void
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ModalDialog
        open={Boolean(voidTarget)}
        title="Batalkan Transaksi (Void)?"
        onClose={() => setVoidTarget(null)}
        size="sm"
      >
        {voidTarget ? (
          <div className="space-y-4">
            <p className="text-sm">
              Batalkan struk <strong>{voidTarget.receiptNo}</strong> senilai{' '}
              <strong className="tabular-nums">{formatRupiah(voidTarget.total)}</strong>?
              Stok barang dikembalikan otomatis
              {voidTarget.paymentMethod === 'kasbon'
                ? ' dan saldo kasbon dikurangi'
                : ''}
              .
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                className="min-h-[40px] px-4 rounded-full bg-[#F4F5F7] dark:bg-[#1F1F24] text-sm font-semibold cursor-pointer"
                onClick={() => setVoidTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="min-h-[40px] px-5 rounded-full bg-[#DC2626] hover:bg-rose-700 text-white text-sm font-bold cursor-pointer"
                onClick={async () => {
                  await onVoidTransaction(voidTarget.id);
                  onNotify(`Transaksi ${voidTarget.receiptNo} dibatalkan.`);
                  setVoidTarget(null);
                }}
              >
                Ya, Batalkan
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
