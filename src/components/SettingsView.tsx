import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  ImagePlus,
  KeyRound,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { compressImageFile } from '../core/imageCompress.ts';
import { formatDateTimeID, validateBackupPayload } from '../core/pos.ts';
import { WARUNG_FEATURES } from '../data/seed.ts';
import {
  PRODUCT_CATEGORIES,
  type BackupPayload,
  type StoreSettings,
} from '../types.ts';
import { ModalDialog } from './ModalDialog.tsx';

interface SettingsViewProps {
  settings: StoreSettings;
  onSaveSettings: (next: StoreSettings) => Promise<void>;
  onExportBackup: () => Promise<BackupPayload>;
  onRestoreBackup: (payload: BackupPayload) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onNotify: (msg: string) => void;
}

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function SettingsView({
  settings,
  onSaveSettings,
  onExportBackup,
  onRestoreBackup,
  onResetDemo,
  onNotify,
}: SettingsViewProps) {
  const [form, setForm] = useState<StoreSettings>(settings);
  const [newCategory, setNewCategory] = useState('');
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const qrisInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const sanitizeForSave = (candidate: StoreSettings): StoreSettings => {
    const cleanCategories = candidate.categories
      .map((c) => c.trim())
      .filter(Boolean);
    return {
      ...candidate,
      storeName: candidate.storeName.trim() || 'Warung Berkah Jaya',
      storeAddress: candidate.storeAddress.trim(),
      storePhone: candidate.storePhone.trim(),
      bankInfo: candidate.bankInfo.trim(),
      receiptFooter: candidate.receiptFooter.trim(),
      printerWidth: candidate.printerWidth === 80 ? 80 : 58,
      businessType: 'warung',
      features: { ...WARUNG_FEATURES },
      categories:
        cleanCategories.length > 0
          ? cleanCategories
          : [...PRODUCT_CATEGORIES],
    };
  };

  const persistBusinessSettings = async (
    next: StoreSettings,
    message: string
  ) => {
    const sanitized = sanitizeForSave(next);
    setForm(sanitized);
    await onSaveSettings(sanitized);
    onNotify(message);
  };

  const handleAddCategory = () => {
    const clean = newCategory.trim();
    if (!clean) return;
    if (
      form.categories.some((c) => c.toLowerCase() === clean.toLowerCase())
    ) {
      onNotify(`Kategori "${clean}" sudah ada.`);
      return;
    }
    setNewCategory('');
    void persistBusinessSettings(
      { ...form, categories: [...form.categories, clean] },
      `Kategori "${clean}" ditambahkan.`
    );
  };

  const handleRemoveCategory = (cat: string) => {
    if (form.categories.length <= 1) {
      onNotify('Minimal harus ada 1 kategori produk.');
      return;
    }
    void persistBusinessSettings(
      { ...form, categories: form.categories.filter((c) => c !== cat) },
      `Kategori "${cat}" dihapus.`
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistBusinessSettings(
      form,
      'Pengaturan usaha, kategori & QRIS disimpan.'
    );
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 320, 0.85);
      await persistBusinessSettings(
        { ...form, storeLogoUrl: compressed, showLogoOnReceipt: true },
        'Logo warung disimpan & diaktifkan pada struk.'
      );
    } catch {
      onNotify('Gagal memproses gambar logo.');
    }
  };

  const handleToggleReceiptLogo = () => {
    if (!form.showLogoOnReceipt && !form.storeLogoUrl) {
      onNotify('Unggah logo warung terlebih dahulu.');
      return;
    }
    const nextEnabled = !form.showLogoOnReceipt;
    void persistBusinessSettings(
      { ...form, showLogoOnReceipt: nextEnabled },
      nextEnabled ? 'Logo ditampilkan di kop struk.' : 'Logo kop struk disembunyikan.'
    );
  };

  const handleQrisUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 480, 0.85);
      setForm((s) => ({ ...s, qrisImageUrl: compressed }));
      onNotify('Gambar QRIS dimuat. Klik Simpan Pengaturan untuk menyimpan.');
    } catch {
      onNotify('Gagal memproses gambar QRIS.');
    }
  };

  const handleCopyDeviceId = async () => {
    try {
      await navigator.clipboard.writeText(settings.deviceId);
      onNotify(`ID Perangkat ${settings.deviceId} disalin.`);
    } catch {
      onNotify(`ID Perangkat Anda: ${settings.deviceId}`);
    }
  };

  const handleExportJson = async () => {
    const payload = await onExportBackup();
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJson(`backup-kasirwarung-${stamp}.json`, payload);
    onNotify('Cadangan penuh JSON berhasil diunduh.');
  };

  const handlePickBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!validateBackupPayload(parsed)) {
        onNotify('Format file cadangan JSON tidak cocok.');
        return;
      }
      setPendingRestore(parsed);
    } catch {
      onNotify('Gagal membaca file JSON.');
    }
  };

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-[#09090B] dark:text-white">
          Pengaturan &amp; Cadangan
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Profil usaha, QRIS statis, ID lisensi offline, dan cadangan data lokal
        </p>
      </div>

      {/* Offline License / Device ID */}
      <div className="rounded-[24px] bg-[#09090B] dark:bg-[#16161A] dark:border dark:border-white/10 text-white p-5 flex flex-wrap items-center justify-between gap-3 shadow-[0_14px_30px_rgba(9,9,11,0.14)]">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-white/10 flex items-center justify-center">
            <KeyRound size={19} className="text-white" />
          </div>
          <div>
            <span className="block text-[11px] text-zinc-400">
              ID Perangkat Lisensi Offline
            </span>
            <strong className="text-lg font-extrabold tracking-wider tabular-nums">
              {settings.deviceId}
            </strong>
          </div>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-full bg-white hover:bg-zinc-100 text-[#09090B] text-xs font-extrabold cursor-pointer"
          onClick={() => void handleCopyDeviceId()}
        >
          <Copy size={14} /> Salin ID Perangkat
        </button>
      </div>

      {/* Store Settings Form */}
      <form
        onSubmit={handleSave}
        className="rounded-[24px] bg-[#F4F5F7] dark:bg-[#16161A] p-4 sm:p-5 space-y-4"
      >
        {/* Locked Warung/Grosir Category Settings */}
        <div className="space-y-3 pb-4 border-b border-black/[0.06] dark:border-white/10">
          <div>
            <h2 className="text-sm font-extrabold text-[#09090B] dark:text-white">
              Kategori Produk Warung &amp; Grosir
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Mode Kasir Warung &amp; Grosir (eceran, grosir/pack, scan barcode &amp; buku kasbon aktif).
            </p>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-bold">
              Kategori Produk ({form.categories.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {form.categories.map((cat) => (
                <span
                  key={cat}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white dark:bg-[#1F1F24] text-xs font-semibold"
                >
                  <span>{cat}</span>
                  <button
                    type="button"
                    aria-label={`Hapus kategori ${cat}`}
                    className="text-zinc-400 hover:text-rose-500 cursor-pointer"
                    onClick={() => handleRemoveCategory(cat)}
                  >
                    <X size={13} />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                className="flex-1 min-h-[40px] px-4 rounded-full border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#1F1F24] text-xs"
                placeholder="Tambah kategori baru (mis: Pastry, Kopi Susu)..."
                aria-label="Tambah kategori produk baru"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCategory();
                  }
                }}
              />
              <button
                type="button"
                className="inline-flex items-center gap-1 min-h-[40px] px-4 rounded-full bg-[#09090B] text-white dark:bg-white dark:text-[#09090B] text-xs font-bold cursor-pointer"
                onClick={handleAddCategory}
              >
                <Plus size={14} /> Tambah
              </button>
            </div>
          </div>
        </div>

        <h2 className="text-sm font-extrabold text-[#09090B] dark:text-white">
          Identitas Toko, Transfer &amp; Struk
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="set-store-name" className="block text-xs font-bold mb-1">
              Nama Warung / Toko *
            </label>
            <input
              id="set-store-name"
              type="text"
              required
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#1F1F24] text-sm"
              value={form.storeName}
              onChange={(e) => setForm((s) => ({ ...s, storeName: e.target.value }))}
            />
          </div>
          <div>
            <label htmlFor="set-store-phone" className="block text-xs font-bold mb-1">
              Nomor WA / Telepon Toko
            </label>
            <input
              id="set-store-phone"
              type="tel"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#1F1F24] text-sm tabular-nums"
              value={form.storePhone}
              onChange={(e) => setForm((s) => ({ ...s, storePhone: e.target.value }))}
            />
          </div>
        </div>

        <div>
          <label htmlFor="set-store-addr" className="block text-xs font-bold mb-1">
            Alamat Toko / Usaha
          </label>
          <input
            id="set-store-addr"
            type="text"
            className="w-full min-h-[42px] px-3.5 rounded-xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#1F1F24] text-sm"
            value={form.storeAddress}
            onChange={(e) => setForm((s) => ({ ...s, storeAddress: e.target.value }))}
          />
        </div>

        <div>
          <label htmlFor="set-bank-info" className="block text-xs font-bold mb-1">
            Info Rekening / E-Wallet Transfer
          </label>
          <input
            id="set-bank-info"
            type="text"
            className="w-full min-h-[42px] px-3.5 rounded-xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#1F1F24] text-sm"
            placeholder="Mis: BCA 1234567890 a.n. Warung Berkah • DANA 0812..."
            value={form.bankInfo}
            onChange={(e) => setForm((s) => ({ ...s, bankInfo: e.target.value }))}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="set-footer" className="block text-xs font-bold mb-1">
              Catatan Kaki Struk
            </label>
            <input
              id="set-footer"
              type="text"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#1F1F24] text-sm"
              value={form.receiptFooter}
              onChange={(e) =>
                setForm((s) => ({ ...s, receiptFooter: e.target.value }))
              }
            />
          </div>
          <div>
            <label htmlFor="set-printer-width" className="block text-xs font-bold mb-1">
              Ukuran Kertas Thermal
            </label>
            <select
              id="set-printer-width"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#1F1F24] text-sm"
              value={form.printerWidth}
              onChange={(e) =>
                setForm((s) => ({
                  ...s,
                  printerWidth: Number(e.target.value) === 80 ? 80 : 58,
                }))
              }
            >
              <option value={58}>58 mm (32 karakter)</option>
              <option value={80}>80 mm (48 karakter)</option>
            </select>
          </div>
        </div>

        {/* Store Logo Kop Upload & Toggle */}
        <div className="rounded-[18px] bg-white dark:bg-[#1F1F24] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {form.storeLogoUrl ? (
              <img
                src={form.storeLogoUrl}
                alt="Logo Kop Warung"
                className="h-16 w-16 rounded-xl object-contain bg-white p-1 border border-black/[0.06] shrink-0"
              />
            ) : (
              <div className="h-16 w-16 rounded-xl bg-[#F4F5F7] dark:bg-[#16161A] flex items-center justify-center text-xs text-zinc-400 shrink-0">
                Logo
              </div>
            )}
            <div className="text-xs min-w-0">
              <strong className="block">Logo Kop Struk</strong>
              <span className="text-zinc-500 dark:text-zinc-400">
                Tampil di kop atas preview &amp; cetak struk bersama nama, alamat, dan nomor warung.
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-[#F4F5F7] dark:bg-[#16161A] text-xs font-bold cursor-pointer"
              onClick={() => logoInputRef.current?.click()}
            >
              <ImagePlus size={14} /> Unggah Logo
            </button>
            <button
              type="button"
              aria-pressed={form.showLogoOnReceipt}
              className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                form.showLogoOnReceipt
                  ? 'bg-[#09090B] text-white dark:bg-white dark:text-[#09090B]'
                  : 'bg-[#F4F5F7] dark:bg-[#16161A] text-zinc-600 dark:text-zinc-300'
              }`}
              onClick={handleToggleReceiptLogo}
            >
              {form.showLogoOnReceipt ? '✓ Aktif di Struk' : 'Nonaktif'}
            </button>
            {form.storeLogoUrl ? (
              <button
                type="button"
                aria-label="Hapus logo warung"
                className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-full bg-[#FEE2E2]/80 text-[#DC2626] dark:bg-rose-500/15 dark:text-rose-300 text-xs font-bold cursor-pointer"
                onClick={() =>
                  void persistBusinessSettings(
                    { ...form, storeLogoUrl: '', showLogoOnReceipt: false },
                    'Logo warung dihapus.'
                  )
                }
              >
                <Trash2 size={14} />
              </button>
            ) : null}
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              className="visually-hidden"
              onChange={handleLogoUpload}
            />
          </div>
        </div>

        {/* Static QRIS Upload */}
        <div className="rounded-[18px] bg-white dark:bg-[#1F1F24] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {form.qrisImageUrl ? (
              <img
                src={form.qrisImageUrl}
                alt="QRIS Statis Warung"
                className="h-16 w-16 rounded-xl object-contain bg-white border border-black/[0.06]"
              />
            ) : (
              <div className="h-16 w-16 rounded-xl bg-[#F4F5F7] dark:bg-[#16161A] flex items-center justify-center text-xs text-zinc-400">
                QRIS
              </div>
            )}
            <div className="text-xs">
              <strong className="block">Foto QRIS Statis</strong>
              <span className="text-zinc-500 dark:text-zinc-400">
                Ditampilkan otomatis saat kasir memilih metode bayar QRIS.
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-[#F4F5F7] dark:bg-[#16161A] text-xs font-bold cursor-pointer"
              onClick={() => qrisInputRef.current?.click()}
            >
              <ImagePlus size={14} /> Unggah QRIS
            </button>
            {form.qrisImageUrl ? (
              <button
                type="button"
                className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-full bg-[#FEE2E2]/80 text-[#DC2626] dark:bg-rose-500/15 dark:text-rose-300 text-xs font-bold cursor-pointer"
                onClick={() => setForm((s) => ({ ...s, qrisImageUrl: '' }))}
              >
                <Trash2 size={14} />
              </button>
            ) : null}
            <input
              ref={qrisInputRef}
              type="file"
              accept="image/*"
              className="visually-hidden"
              onChange={handleQrisUpload}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-full bg-[#09090B] hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 text-white text-sm font-bold cursor-pointer"
          >
            <Save size={16} /> Simpan Pengaturan
          </button>
        </div>
      </form>

      {/* Backup & Reset */}
      <div className="rounded-[24px] bg-[#F4F5F7] dark:bg-[#16161A] p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-extrabold text-[#09090B] dark:text-white">
          Cadangan &amp; Pulihkan Data Offline
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Seluruh data transaksi, stok, dan kasbon tersimpan di HP ini. Unduh cadangan
          JSON secara rutin agar aman saat ganti perangkat.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full bg-[#09090B] hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 text-white text-xs font-bold cursor-pointer"
            onClick={() => void handleExportJson()}
          >
            <Download size={15} /> Unduh Cadangan JSON
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full bg-white dark:bg-[#1F1F24] text-[#09090B] dark:text-white text-xs font-bold cursor-pointer"
            onClick={() => backupInputRef.current?.click()}
          >
            <Upload size={15} /> Pulihkan Cadangan JSON
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full bg-[#FEE2E2]/80 text-[#DC2626] dark:bg-rose-500/15 dark:text-rose-300 text-xs font-bold cursor-pointer"
            onClick={() => setResetOpen(true)}
          >
            <RotateCcw size={15} /> Reset Data Demo
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            onChange={handlePickBackup}
          />
        </div>
      </div>

      <ModalDialog
        open={Boolean(pendingRestore)}
        title="Pulihkan Cadangan Data?"
        onClose={() => setPendingRestore(null)}
        size="sm"
      >
        {pendingRestore ? (
          <div className="space-y-4">
            <p className="text-sm">
              Pulihkan data dari file tanggal{' '}
              <strong>{formatDateTimeID(pendingRestore.exportedAt)}</strong>? Data saat
              ini akan diganti dengan {pendingRestore.products.length} produk dan{' '}
              {pendingRestore.transactions.length} transaksi.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                className="min-h-[40px] px-4 rounded-full bg-[#F4F5F7] dark:bg-[#1F1F24] text-sm font-semibold cursor-pointer"
                onClick={() => setPendingRestore(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="min-h-[40px] px-5 rounded-full bg-[#09090B] text-white dark:bg-white dark:text-[#09090B] text-sm font-bold cursor-pointer"
                onClick={async () => {
                  await onRestoreBackup(pendingRestore);
                  setPendingRestore(null);
                  onNotify('Data berhasil dipulihkan dari file cadangan.');
                }}
              >
                Pulihkan Sekarang
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={resetOpen}
        title="Reset ke Data Demo?"
        onClose={() => setResetOpen(false)}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm">
            Seluruh transaksi, kasbon, dan perubahan produk saat ini akan dihapus dan
            dikembalikan ke 14 barang contoh warung Indonesia.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              autoFocus
              className="min-h-[40px] px-4 rounded-full bg-[#F4F5F7] dark:bg-[#1F1F24] text-sm font-semibold cursor-pointer"
              onClick={() => setResetOpen(false)}
            >
              Batal
            </button>
            <button
              type="button"
              className="min-h-[40px] px-5 rounded-full bg-[#DC2626] hover:bg-rose-700 text-white text-sm font-bold cursor-pointer"
              onClick={async () => {
                await onResetDemo();
                setResetOpen(false);
                onNotify('Data demo berhasil di-reset.');
              }}
            >
              Ya, Reset Demo
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
