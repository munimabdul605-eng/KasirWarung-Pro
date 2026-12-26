import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  History,
  MessageCircle,
  Search,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import {
  buildWhatsAppKasbonUrl,
  formatDateTimeID,
  formatNominalInput,
  formatRupiah,
  parseNominalInput,
} from '../core/pos.ts';
import type { Customer, KasbonEntry, StoreSettings } from '../types.ts';
import { ModalDialog } from './ModalDialog.tsx';

interface KasbonViewProps {
  customers: Customer[];
  kasbonEntries: KasbonEntry[];
  settings: StoreSettings;
  onSaveCustomer: (customer: Customer) => Promise<void>;
  onRecordPayment: (customerId: string, amount: number, note: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function KasbonView({
  customers,
  kasbonEntries,
  settings,
  onSaveCustomer,
  onRecordPayment,
  onNotify,
}: KasbonViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due' | 'paid'>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');

  const [payTarget, setPayTarget] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');

  const [historyTarget, setHistoryTarget] = useState<Customer | null>(null);

  const totalDebt = useMemo(
    () => customers.reduce((sum, c) => sum + Math.max(0, c.debtBalance), 0),
    [customers]
  );
  const activeDebtorsCount = useMemo(
    () => customers.filter((c) => c.debtBalance > 0).length,
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...customers]
      .filter((c) => {
        if (statusFilter === 'due' && c.debtBalance <= 0) return false;
        if (statusFilter === 'paid' && c.debtBalance > 0) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.debtBalance - a.debtBalance);
  }, [customers, search, statusFilter]);

  const customerHistory = useMemo(() => {
    if (!historyTarget) return [];
    return kasbonEntries.filter((k) => k.customerId === historyTarget.id);
  }, [kasbonEntries, historyTarget]);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const now = new Date().toISOString();
    await onSaveCustomer({
      id: `cust-${crypto.randomUUID()}`,
      name,
      phone: newPhone.trim(),
      debtBalance: 0,
      createdAt: now,
      updatedAt: now,
    });
    setNewName('');
    setNewPhone('');
    setAddOpen(false);
    onNotify(`Pelanggan "${name}" disimpan.`);
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amount = parseNominalInput(payAmount);
    if (amount <= 0) {
      setPayError('Masukkan nominal pembayaran lebih dari Rp 0.');
      return;
    }
    try {
      await onRecordPayment(payTarget.id, amount, payNote);
      onNotify(
        `Cicilan ${formatRupiah(Math.min(amount, payTarget.debtBalance))} dari ${payTarget.name} dicatat.`
      );
      setPayTarget(null);
      setPayAmount('');
      setPayNote('');
      setPayError('');
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Gagal mencatat cicilan.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold tracking-tight text-[#0A0A0A] dark:text-[#F7F7F1]">
            Buku Kasbon
          </h1>
          <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
            Catatan piutang &amp; tagihan WhatsApp pelanggan
          </p>
        </div>
        <button
          type="button"
          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-xs font-extrabold cursor-pointer"
          onClick={() => setAddOpen(true)}
        >
          <UserPlus size={15} /> Pelanggan
        </button>
      </div>

      <div className="rounded-[28px] bg-[#0A0A0A] dark:bg-[#141618] border border-[#C9D0D6]/15 text-[#F7F7F1] p-5 flex flex-wrap items-center justify-between gap-3 shadow-[0_14px_30px_rgba(10,10,10,0.18)]">
        <div>
          <span className="block text-xs text-[#C9D0D6]/75">Total Piutang Aktif</span>
          <strong className="mt-0.5 block text-2xl font-extrabold tabular-nums">
            {formatRupiah(totalDebt)}
          </strong>
        </div>
        <span className="px-3.5 py-2 rounded-full bg-[#C7FF2E] text-[#0A0A0A] text-xs font-extrabold tabular-nums">
          {activeDebtorsCount} pelanggan belum lunas
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={17}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6F7780] pointer-events-none"
          />
          <input
            type="search"
            className="w-full min-h-[44px] pl-11 pr-4 rounded-full border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#141618] text-sm placeholder:text-[#6F7780]"
            placeholder="Cari nama atau nomor WA..."
            aria-label="Cari pelanggan"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex rounded-full bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/50 dark:border-[#C9D0D6]/15 p-1">
          {(
            [
              ['all', 'Semua'],
              ['due', 'Belum Lunas'],
              ['paid', 'Lunas'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`min-h-[34px] px-3 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                statusFilter === key
                  ? 'bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A]'
                  : 'text-[#6F7780] dark:text-[#C9D0D6]'
              }`}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filteredCustomers.length === 0 ? (
        <div className="rounded-[24px] bg-white dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 py-10 text-center text-sm text-[#6F7780] dark:text-[#C9D0D6]/75">
          <Users size={32} className="mx-auto mb-2 opacity-60" />
          Belum ada data pelanggan kasbon sesuai filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredCustomers.map((c) => {
            const hasDebt = c.debtBalance > 0;
            return (
              <article
                key={c.id}
                className="rounded-[22px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-extrabold leading-snug text-[#0A0A0A] dark:text-[#F7F7F1]">
                      {c.name}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`whitespace-nowrap shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          hasDebt
                            ? 'bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#1D2024] dark:text-[#C7FF2E]'
                            : 'bg-[#C7FF2E] text-[#0A0A0A]'
                        }`}
                      >
                        {hasDebt ? 'Belum Lunas' : 'Lunas'}
                      </span>
                      <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75 tabular-nums truncate">
                        {c.phone || 'Belum ada nomor WA'}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 rounded-2xl bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/45 dark:border-[#C9D0D6]/10 px-3 py-1.5 text-right tabular-nums">
                    <span className="block text-[10px] text-[#6F7780] whitespace-nowrap">
                      Sisa Kasbon
                    </span>
                    <strong
                      className={`block text-sm sm:text-base font-extrabold whitespace-nowrap ${
                        hasDebt
                          ? 'text-[#DC2626] dark:text-rose-400'
                          : 'text-[#0A0A0A] dark:text-[#C7FF2E]'
                      }`}
                    >
                      {formatRupiah(c.debtBalance)}
                    </strong>
                  </div>
                </div>

                {hasDebt ? (
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      aria-label="Bayar cicilan"
                      className="inline-flex items-center justify-center gap-1 min-h-[38px] px-2 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-xs font-extrabold whitespace-nowrap cursor-pointer"
                      onClick={() => {
                        setPayTarget(c);
                        setPayAmount(formatNominalInput(c.debtBalance));
                        setPayNote('');
                        setPayError('');
                      }}
                    >
                      <Wallet size={14} className="shrink-0" /> Bayar
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center justify-center gap-1 min-h-[38px] px-2 rounded-full bg-[#0A0A0A] text-[#C7FF2E] hover:bg-[#1D2024] dark:bg-[#1D2024] dark:text-[#C7FF2E] dark:border dark:border-[#C9D0D6]/15 text-xs font-bold whitespace-nowrap cursor-pointer"
                      onClick={() =>
                        window.open(
                          buildWhatsAppKasbonUrl(c, settings),
                          '_blank',
                          'noopener,noreferrer'
                        )
                      }
                    >
                      <MessageCircle size={14} className="shrink-0" /> Tagih WA
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center justify-center gap-1 min-h-[38px] px-2 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 text-xs font-bold whitespace-nowrap hover:bg-[#F7F7F1] dark:hover:bg-[#25292E] cursor-pointer"
                      onClick={() => setHistoryTarget(c)}
                    >
                      <History size={14} className="shrink-0" /> Riwayat
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0A0A0A] dark:text-[#C7FF2E]">
                      <CheckCircle2 size={14} /> Saldo Bersih
                    </span>
                    <button
                      type="button"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 text-xs font-bold whitespace-nowrap hover:bg-[#F7F7F1] dark:hover:bg-[#25292E] cursor-pointer"
                      onClick={() => setHistoryTarget(c)}
                    >
                      <History size={14} className="shrink-0" /> Riwayat
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <ModalDialog
        open={addOpen}
        title="Tambah Pelanggan Kasbon"
        onClose={() => setAddOpen(false)}
        size="sm"
      >
        <form onSubmit={handleAddCustomer} className="space-y-3">
          <div>
            <label htmlFor="new-cust-name" className="block text-xs font-bold mb-1">
              Nama Pelanggan / Warung *
            </label>
            <input
              id="new-cust-name"
              type="text"
              required
              autoFocus
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm"
              placeholder="Contoh: Bu Siti"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="new-cust-phone" className="block text-xs font-bold mb-1">
              Nomor WhatsApp
            </label>
            <input
              id="new-cust-phone"
              type="tel"
              inputMode="tel"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
              placeholder="0812xxxxxxxx"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              className="min-h-[40px] px-4 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-sm font-semibold cursor-pointer"
              onClick={() => setAddOpen(false)}
            >
              Batal
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer"
            >
              Simpan
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(payTarget)}
        title={payTarget ? `Bayar Kasbon: ${payTarget.name}` : 'Bayar Kasbon'}
        onClose={() => setPayTarget(null)}
        size="sm"
      >
        {payTarget ? (
          <form onSubmit={handlePaySubmit} className="space-y-3">
            <div className="rounded-[16px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-3 text-xs tabular-nums">
              Sisa utang saat ini:{' '}
              <strong className="text-sm">{formatRupiah(payTarget.debtBalance)}</strong>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="kasbon-pay-amount" className="text-xs font-bold">
                  Nominal Cicilan (Rp) *
                </label>
                <button
                  type="button"
                  className="text-xs font-bold text-[#0A0A0A] dark:text-[#C7FF2E] underline underline-offset-2 cursor-pointer"
                  onClick={() =>
                    setPayAmount(formatNominalInput(payTarget.debtBalance))
                  }
                >
                  Bayar Lunas
                </button>
              </div>
              <input
                id="kasbon-pay-amount"
                type="text"
                inputMode="numeric"
                pattern=".*[1-9].*"
                placeholder="0"
                required
                autoFocus
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm font-bold tabular-nums"
                value={payAmount}
                onChange={(e) => setPayAmount(formatNominalInput(e.target.value))}
              />
            </div>
            <div>
              <label htmlFor="kasbon-pay-note" className="block text-xs font-bold mb-1">
                Catatan (opsional)
              </label>
              <input
                id="kasbon-pay-note"
                type="text"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm"
                placeholder="Mis: Transfer BCA / Tunai"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
              />
            </div>
            {payError ? (
              <div
                role="alert"
                className="rounded-2xl bg-[#FEE2E2] dark:bg-rose-500/15 p-2.5 text-xs font-semibold text-[#DC2626] dark:text-rose-300"
              >
                {payError}
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="min-h-[40px] px-4 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-sm font-semibold cursor-pointer"
                onClick={() => setPayTarget(null)}
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer"
              >
                Catat Pembayaran
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={Boolean(historyTarget)}
        title={historyTarget ? `Riwayat: ${historyTarget.name}` : 'Riwayat Kasbon'}
        onClose={() => setHistoryTarget(null)}
        size="md"
      >
        {historyTarget ? (
          <div className="space-y-2">
            {customerHistory.length === 0 ? (
              <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
                Belum ada catatan transaksi kasbon.
              </p>
            ) : (
              customerHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 py-2 border-b border-[#C9D0D6]/45 dark:border-[#C9D0D6]/15 last:border-0 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          entry.type === 'debt'
                            ? 'bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#1D2024] dark:text-[#C7FF2E]'
                            : entry.type === 'payment'
                              ? 'bg-[#C7FF2E] text-[#0A0A0A]'
                              : 'bg-[#C9D0D6]/45 dark:bg-[#1D2024] text-[#6F7780] dark:text-[#C9D0D6]'
                        }`}
                      >
                        {entry.type === 'debt'
                          ? 'Utang Baru'
                          : entry.type === 'payment'
                            ? 'Cicilan'
                            : 'Batal'}
                      </span>
                      <span className="text-[#6F7780] tabular-nums">
                        {formatDateTimeID(entry.createdAt)}
                      </span>
                    </div>
                    <div className="mt-0.5">{entry.note}</div>
                  </div>
                  <strong className="tabular-nums">
                    {entry.type === 'debt' ? '+' : '-'}
                    {formatRupiah(entry.amount)}
                  </strong>
                </div>
              ))
            )}
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
