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
    const textColor = isDark ? '#CBD5E1' : '#475569';
    const gridColor = isDark
      ? 'rgba(255, 255, 255, 0.08)'
      : 'rgba(15, 23, 42, 0.08)';

    const chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: stats.byCategory.map((c) => c.category),
        datasets: [
          {
            label: 'Omzet (Rp)',
            data: stats.byCategory.map((c) => c.revenue),
            backgroundColor: isDark ? '#3B82F6' : '#2563EB',
            borderRadius: 6,
          },
          {
            label: 'Laba (Rp)',
            data: stats.byCategory.map((c) => c.profit),
            backgroundColor: '#10B981',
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
          <h1 className="text-xl font-extrabold tracking-tight">Laporan Penjualan</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ringkasan omzet, estimasi laba per kategori, dan riwayat struk
          </p>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold cursor-pointer"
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
            className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold border cursor-pointer ${
              range === key
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                : 'bg-white dark:bg-[#151A22] border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-300'
            }`}
            onClick={() => setRange(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] p-3.5 shadow-xs">
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            Total Omzet
          </span>
          <strong className="mt-1 block text-lg font-extrabold tabular-nums">
            {formatRupiah(stats.revenue)}
          </strong>
        </div>
        <div className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] p-3.5 shadow-xs">
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            Estimasi Laba
          </span>
          <strong className="mt-1 block text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {formatRupiah(stats.profit)}
          </strong>
        </div>
        <div className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] p-3.5 shadow-xs">
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            Jumlah Transaksi
          </span>
          <strong className="mt-1 block text-lg font-extrabold tabular-nums">
            {stats.txCount} struk
          </strong>
        </div>
        <div className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] p-3.5 shadow-xs">
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            Piutang Kasbon
          </span>
          <strong className="mt-1 block text-lg font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
            {formatRupiah(stats.totalActiveDebt)}
          </strong>
        </div>
      </div>

      {/* Chart + Payment Methods */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-7 rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] p-4 shadow-xs">
          <h2 className="text-sm font-extrabold mb-3">
            Omzet vs Laba per Kategori
          </h2>
          <div className="h-56">
            <canvas ref={canvasRef} />
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] p-4 shadow-xs space-y-3">
          <h2 className="text-sm font-extrabold">Metode Pembayaran</h2>
          <div className="space-y-2.5">
            {(['cash', 'qris', 'transfer', 'kasbon'] as PaymentMethod[]).map((m) => {
              const row = stats.byMethod[m];
              const pct =
                stats.revenue > 0
                  ? Math.round((row.total / stats.revenue) * 100)
                  : 0;
              return (
                <div key={m} className="space-y-1 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="font-semibold">
                      {paymentMethodLabel(m)} ({row.count}x)
                    </span>
                    <strong>{formatRupiah(row.total)}</strong>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#1D4ED8] dark:bg-blue-400"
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
      <div className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#151A22] p-4 shadow-xs space-y-2">
        <h2 className="text-sm font-extrabold">Riwayat Transaksi</h2>
        {transactions.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            Belum ada transaksi tercatat.
          </p>
        ) : (
          <div className="divide-y divide-slate-900/10 dark:divide-white/10">
            {transactions.slice(0, 60).map((tx) => (
              <div
                key={tx.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <button
                  type="button"
                  className="flex-1 min-w-[200px] text-left cursor-pointer group"
                  onClick={() => onOpenReceipt(tx)}
                >
                  <div className="flex items-center gap-2">
                    <strong className="text-xs font-extrabold group-hover:text-[#1D4ED8] dark:group-hover:text-blue-300 tabular-nums">
                      {tx.receiptNo}
                    </strong>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 text-[10px] font-bold">
                      {paymentMethodLabel(tx.paymentMethod)}
                    </span>
                    {tx.voidedAt ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[10px] font-bold">
                        VOID
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatDateTimeID(tx.createdAt)}
                    {tx.customerName ? ` • ${tx.customerName}` : ''}
                  </p>
                </button>

                <div className="flex items-center gap-2 tabular-nums">
                  <strong className="text-sm font-extrabold">
                    {formatRupiah(tx.total)}
                  </strong>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg bg-[#EFF6FF] dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 text-xs font-bold cursor-pointer"
                    onClick={() => onOpenReceipt(tx)}
                  >
                    <Receipt size={13} /> Struk
                  </button>
                  {!tx.voidedAt ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer"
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
                className="min-h-[40px] px-4 rounded-xl border border-slate-900/15 dark:border-white/15 text-sm font-semibold cursor-pointer"
                onClick={() => setVoidTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold cursor-pointer"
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
