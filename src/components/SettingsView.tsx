import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Copy,
  Database,
  Download,
  ImagePlus,
  KeyRound,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Save,
  Store,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { compressImageFile } from '../core/imageCompress.ts';
import { formatLicenseSummary } from '../core/license.ts';
import { saveOrDownloadTextFile } from '../core/nativeBridge.ts';
import {
  formatDateTimeID,
  parseBankAccounts,
  serializeBankAccounts,
  validateBackupPayload,
  type BankAccountEntry,
} from '../core/pos.ts';
import { WARUNG_FEATURES } from '../data/seed.ts';
import type { ClearDataScope } from '../db.ts';
import {
  PRODUCT_CATEGORIES,
  type BackupPayload,
  type LicenseRecord,
  type StoreSettings,
} from '../types.ts';
import { ModalDialog } from './ModalDialog.tsx';

type SettingsSection = 'identitas' | 'pembayaran' | 'struk' | 'kategori' | 'data';

const SECTION_TITLES: Record<SettingsSection, string> = {
  identitas: 'Identitas Toko',
  pembayaran: 'Pembayaran & QRIS',
  struk: 'Struk & Printer',
  kategori: 'Kategori Produk',
  data: 'Data & Perangkat',
};

interface SettingsViewProps {
  settings: StoreSettings;
  licenseInfo?: LicenseRecord | null;
  onSaveSettings: (next: StoreSettings) => Promise<void>;
  onExportBackup: () => Promise<BackupPayload>;
  onRestoreBackup: (payload: BackupPayload) => Promise<void>;
  onClearData: (scope: ClearDataScope) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onDeactivateLicense?: () => Promise<void>;
  onNotify: (msg: string) => void;
  registerBackHandler?: (fn: (() => boolean) | null) => void;
}

type DataConfirmAction = 'operations' | 'all' | 'demo' | 'deactivate';

const DATA_CONFIRM_COPY: Record<
  DataConfirmAction,
  { title: string; body: string; cta: string; toast: string }
> = {
  operations: {
    title: 'Hapus Transaksi & Kasbon?',
    body: 'Semua riwayat penjualan, laporan, catatan kasbon, dan antrean akan dihapus. Daftar produk dan profil toko tetap aman.',
    cta: 'Ya, Bersihkan',
    toast: 'Transaksi & kasbon dibersihkan.',
  },
  all: {
    title: 'Kosongkan Semua Data?',
    body: 'Seluruh produk, transaksi, kasbon, dan antrean akan dikosongkan ke 0 untuk serah terima ke klien. Pengaturan toko tetap aman.',
    cta: 'Ya, Kosongkan',
    toast: 'Semua data dikosongkan. Siap mulai dari nol.',
  },
  demo: {
    title: 'Muat Ulang Data Demo?',
    body: 'Seluruh data saat ini akan diganti dengan 14 produk contoh dan pelanggan kasbon demo.',
    cta: 'Ya, Muat Demo',
    toast: 'Data demo dimuat ulang.',
  },
  deactivate: {
    title: 'Lepas Lisensi Perangkat Ini?',
    body: 'Slot perangkat ini akan dilepas dari kode lisensi agar bisa dipakai di HP lain. Data produk & transaksi lokal tidak dihapus.',
    cta: 'Ya, Lepas Lisensi',
    toast: 'Lisensi dilepas dari perangkat ini.',
  },
};

export function SettingsView({
  settings,
  licenseInfo,
  onSaveSettings,
  onExportBackup,
  onRestoreBackup,
  onClearData,
  onResetDemo,
  onDeactivateLicense,
  onNotify,
  registerBackHandler,
}: SettingsViewProps) {
  const [activeSection, setActiveSection] = useState<SettingsSection | null>(null);
  const [form, setForm] = useState<StoreSettings>(settings);
  const [bankAccounts, setBankAccounts] = useState<BankAccountEntry[]>(() =>
    parseBankAccounts(settings.bankInfo)
  );
  const [newCategory, setNewCategory] = useState('');
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [confirmAction, setConfirmAction] = useState<DataConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const qrisInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm(settings);
    setBankAccounts(parseBankAccounts(settings.bankInfo));
  }, [settings]);

  useEffect(() => {
    if (!registerBackHandler) return;
    registerBackHandler(() => {
      if (activeSection !== null) {
        setForm(settings);
        setBankAccounts(parseBankAccounts(settings.bankInfo));
        setNewCategory('');
        setActiveSection(null);
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [registerBackHandler, activeSection, settings]);

  const openSection = (section: SettingsSection) => {
    setForm(settings);
    setBankAccounts(parseBankAccounts(settings.bankInfo));
    setNewCategory('');
    setActiveSection(section);
    window.scrollTo({ top: 0 });
  };

  const closeSection = () => {
    setForm(settings);
    setBankAccounts(parseBankAccounts(settings.bankInfo));
    setNewCategory('');
    setActiveSection(null);
  };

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

  const handleSectionSave = async (e: React.FormEvent, message: string) => {
    e.preventDefault();
    await persistBusinessSettings(form, message);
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

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 320, 0.85);
      await persistBusinessSettings(
        { ...form, storeLogoUrl: compressed, showLogoOnReceipt: true },
        'Logo toko disimpan & diaktifkan di struk.'
      );
    } catch {
      onNotify('Gagal memproses gambar logo.');
    }
  };

  const handleToggleReceiptLogo = () => {
    if (!form.showLogoOnReceipt && !form.storeLogoUrl) {
      onNotify('Unggah logo terlebih dahulu.');
      return;
    }
    const nextEnabled = !form.showLogoOnReceipt;
    void persistBusinessSettings(
      { ...form, showLogoOnReceipt: nextEnabled },
      nextEnabled ? 'Logo ditampilkan di struk.' : 'Logo disembunyikan dari struk.'
    );
  };

  const handleQrisUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 480, 0.85);
      await persistBusinessSettings(
        {
          ...form,
          bankInfo: serializeBankAccounts(bankAccounts),
          qrisImageUrl: compressed,
        },
        'Foto QRIS disimpan.'
      );
    } catch {
      onNotify('Gagal memproses gambar QRIS.');
    }
  };

  const handleCopyDeviceId = async () => {
    try {
      await navigator.clipboard.writeText(settings.deviceId);
      onNotify(`ID Perangkat ${settings.deviceId} disalin.`);
    } catch {
      onNotify(`ID Perangkat: ${settings.deviceId}`);
    }
  };

  const handleExportJson = async () => {
    const payload = await onExportBackup();
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await saveOrDownloadTextFile(
      `backup-tera-${stamp}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    onNotify(res.message);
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

  const menuSections: Array<{
    id: SettingsSection;
    title: string;
    summary: string;
    icon: typeof Store;
  }> = [
    {
      id: 'identitas',
      title: 'Identitas Toko',
      summary:
        settings.storeLogoUrl && settings.showLogoOnReceipt
          ? `${settings.storeName} · Logo aktif`
          : settings.storeName,
      icon: Store,
    },
    {
      id: 'pembayaran',
      title: 'Pembayaran & QRIS',
      summary: [
        settings.qrisImageUrl ? 'QRIS aktif' : 'QRIS belum diatur',
        (() => {
          const count = parseBankAccounts(settings.bankInfo).length;
          return count > 0 ? `${count} rekening/e-wallet` : '';
        })(),
      ]
        .filter(Boolean)
        .join(' · '),
      icon: QrCode,
    },
    {
      id: 'struk',
      title: 'Struk & Printer',
      summary: `Kertas ${settings.printerWidth} mm`,
      icon: Printer,
    },
    {
      id: 'kategori',
      title: 'Kategori Produk',
      summary: `${settings.categories.length} kategori`,
      icon: Tags,
    },
    {
      id: 'data',
      title: 'Data & Perangkat',
      summary: 'Cadangan JSON, bersihkan & reset',
      icon: Database,
    },
  ];

  return (
    <div className="space-y-4 max-w-2xl">
      {activeSection === null ? (
        <>
          <h1 className="text-xl font-extrabold tracking-tight text-[#0A0A0A] dark:text-[#F7F7F1]">
            Pengaturan
          </h1>

          <div className="rounded-[24px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-2 space-y-1.5">
            {menuSections.map(({ id, title, summary, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => openSection(id)}
                className="w-full flex items-center gap-3.5 rounded-[18px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/40 dark:border-[#C9D0D6]/10 hover:bg-[#F7F7F1] dark:hover:bg-[#25292E] active:scale-[0.99] px-3.5 py-3 text-left transition cursor-pointer"
              >
                <span className="h-10 w-10 rounded-full bg-[#F7F7F1] dark:bg-[#141618] text-[#0A0A0A] dark:text-[#C7FF2E] inline-flex items-center justify-center shrink-0">
                  <Icon size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <strong className="block text-sm font-bold text-[#0A0A0A] dark:text-[#F7F7F1] truncate">
                    {title}
                  </strong>
                  <span className="block text-xs text-[#6F7780] dark:text-[#C9D0D6]/75 truncate">
                    {summary}
                  </span>
                </div>
                <ChevronRight size={17} className="text-[#6F7780] shrink-0" />
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Kembali ke menu pengaturan"
              onClick={closeSection}
              className="h-10 w-10 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#25292E] text-[#0A0A0A] dark:text-[#F7F7F1] inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <ArrowLeft size={18} />
            </button>
            <h1 className="text-lg font-extrabold tracking-tight text-[#0A0A0A] dark:text-[#F7F7F1]">
              {SECTION_TITLES[activeSection]}
            </h1>
          </div>

          {activeSection === 'identitas' ? (
            <form
              onSubmit={(e) => void handleSectionSave(e, 'Identitas toko disimpan.')}
              className="rounded-[24px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-4 sm:p-5 space-y-4"
            >
              <div className="rounded-[18px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/45 dark:border-[#C9D0D6]/10 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {form.storeLogoUrl ? (
                      <img
                        src={form.storeLogoUrl}
                        alt="Logo Toko"
                        className="h-14 w-14 rounded-2xl object-contain bg-white p-1 border border-[#C9D0D6]/50 shrink-0"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-2xl bg-[#F7F7F1] dark:bg-[#141618] flex items-center justify-center text-[#6F7780] shrink-0">
                        <Store size={20} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <strong className="block text-sm font-bold text-[#0A0A0A] dark:text-[#F7F7F1]">
                        Logo Toko
                      </strong>
                      <span className="block text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
                        {form.storeLogoUrl ? 'Tersimpan' : 'Belum diunggah'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-full bg-[#F7F7F1] dark:bg-[#141618] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 text-xs font-bold cursor-pointer"
                      onClick={() => logoInputRef.current?.click()}
                    >
                      <ImagePlus size={14} /> {form.storeLogoUrl ? 'Ganti' : 'Unggah'}
                    </button>
                    {form.storeLogoUrl ? (
                      <button
                        type="button"
                        aria-label="Hapus logo toko"
                        className="inline-flex items-center justify-center h-9 w-9 rounded-full bg-[#FEE2E2]/80 text-[#DC2626] dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
                        onClick={() =>
                          void persistBusinessSettings(
                            { ...form, storeLogoUrl: '', showLogoOnReceipt: false },
                            'Logo toko dihapus.'
                          )
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#C9D0D6]/50 dark:border-[#C9D0D6]/15">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-xs font-bold text-[#0A0A0A] dark:text-[#F7F7F1]">
                      Tampilkan di struk
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={form.showLogoOnReceipt}
                      onChange={handleToggleReceiptLogo}
                      className="peer visually-hidden"
                    />
                    <span
                      aria-hidden="true"
                      className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full bg-[#C9D0D6] dark:bg-[#6F7780]/50 peer-checked:bg-[#C7FF2E] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#0A0A0A] dark:peer-focus-visible:outline-[#C7FF2E] transition-colors"
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full transition-transform ${
                          form.showLogoOnReceipt
                            ? 'translate-x-6 bg-[#0A0A0A]'
                            : 'translate-x-1 bg-white'
                        }`}
                      />
                    </span>
                  </label>
                </div>

                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  className="visually-hidden"
                  onChange={handleLogoUpload}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="set-store-name" className="block text-xs font-bold mb-1">
                    Nama Toko *
                  </label>
                  <input
                    id="set-store-name"
                    type="text"
                    required
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm"
                    value={form.storeName}
                    onChange={(e) => setForm((s) => ({ ...s, storeName: e.target.value }))}
                  />
                </div>
                <div>
                  <label htmlFor="set-store-phone" className="block text-xs font-bold mb-1">
                    Nomor Telepon / WA
                  </label>
                  <input
                    id="set-store-phone"
                    type="tel"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
                    value={form.storePhone}
                    onChange={(e) => setForm((s) => ({ ...s, storePhone: e.target.value }))}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="set-store-addr" className="block text-xs font-bold mb-1">
                  Alamat
                </label>
                <input
                  id="set-store-addr"
                  type="text"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm"
                  value={form.storeAddress}
                  onChange={(e) => setForm((s) => ({ ...s, storeAddress: e.target.value }))}
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer"
                >
                  <Save size={15} /> Simpan
                </button>
              </div>
            </form>
          ) : null}

          {activeSection === 'pembayaran' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void persistBusinessSettings(
                  { ...form, bankInfo: serializeBankAccounts(bankAccounts) },
                  'Pengaturan pembayaran disimpan.'
                );
              }}
              className="rounded-[24px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-4 sm:p-5 space-y-4"
            >
              <div className="rounded-[18px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/45 dark:border-[#C9D0D6]/10 p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {form.qrisImageUrl ? (
                    <img
                      src={form.qrisImageUrl}
                      alt="QRIS Statis"
                      className="h-16 w-16 rounded-2xl object-contain bg-white border border-[#C9D0D6]/50 shrink-0"
                    />
                  ) : (
                    <div className="h-16 w-16 rounded-2xl bg-[#F7F7F1] dark:bg-[#141618] flex items-center justify-center text-[#6F7780] shrink-0">
                      <QrCode size={22} />
                    </div>
                  )}
                  <div className="min-w-0">
                    <strong className="block text-sm font-bold text-[#0A0A0A] dark:text-[#F7F7F1]">
                      QRIS Statis
                    </strong>
                    <span className="block text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
                      {form.qrisImageUrl ? 'Aktif' : 'Belum diunggah'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-full bg-[#F7F7F1] dark:bg-[#141618] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 text-xs font-bold cursor-pointer"
                    onClick={() => qrisInputRef.current?.click()}
                  >
                    <ImagePlus size={14} /> {form.qrisImageUrl ? 'Ganti' : 'Unggah'}
                  </button>
                  {form.qrisImageUrl ? (
                    <button
                      type="button"
                      aria-label="Hapus foto QRIS"
                      className="inline-flex items-center justify-center h-9 w-9 rounded-full bg-[#FEE2E2]/80 text-[#DC2626] dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
                      onClick={() =>
                        void persistBusinessSettings(
                          {
                            ...form,
                            bankInfo: serializeBankAccounts(bankAccounts),
                            qrisImageUrl: '',
                          },
                          'Foto QRIS dihapus.'
                        )
                      }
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

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0A0A0A] dark:text-[#F7F7F1]">
                    Rekening / E-Wallet
                  </span>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 min-h-[32px] px-3 rounded-full bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] text-xs font-extrabold cursor-pointer"
                    onClick={() =>
                      setBankAccounts((prev) => [
                        ...prev,
                        { provider: '', accountNumber: '', accountHolder: '' },
                      ])
                    }
                  >
                    <Plus size={14} /> Tambah
                  </button>
                </div>

                {bankAccounts.length === 0 ? (
                  <div className="rounded-[18px] bg-white/70 dark:bg-[#1D2024]/70 border border-dashed border-[#C9D0D6] dark:border-[#C9D0D6]/20 p-4 text-center text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
                    Belum ada rekening atau e-wallet. Ketuk &ldquo;+ Tambah&rdquo; untuk menambahkan.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {bankAccounts.map((acc, idx) => (
                      <div
                        key={idx}
                        className="rounded-[18px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/50 dark:border-[#C9D0D6]/10 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#6F7780] dark:text-[#C9D0D6]/75">
                            Opsi {idx + 1}
                          </span>
                          <button
                            type="button"
                            aria-label={`Hapus opsi ${idx + 1}`}
                            className="inline-flex items-center justify-center h-8 w-8 rounded-full bg-[#FEE2E2]/80 text-[#DC2626] dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
                            onClick={() =>
                              setBankAccounts((prev) => prev.filter((_, i) => i !== idx))
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label
                              htmlFor={`bank-provider-${idx}`}
                              className="block text-[11px] font-bold text-[#6F7780] dark:text-[#C9D0D6]/80 mb-0.5"
                            >
                              Nama Bank / E-Wallet
                            </label>
                            <input
                              id={`bank-provider-${idx}`}
                              type="text"
                              className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-[#F7F7F1] dark:bg-[#141618] text-sm font-semibold"
                              placeholder="BCA, BRI, DANA, GoPay..."
                              value={acc.provider}
                              onChange={(e) =>
                                setBankAccounts((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, provider: e.target.value } : item
                                  )
                                )
                              }
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`bank-number-${idx}`}
                              className="block text-[11px] font-bold text-[#6F7780] dark:text-[#C9D0D6]/80 mb-0.5"
                            >
                              Nomor Rekening / HP
                            </label>
                            <input
                              id={`bank-number-${idx}`}
                              type="text"
                              className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-[#F7F7F1] dark:bg-[#141618] text-sm font-semibold tabular-nums"
                              placeholder="1234567890 / 0812..."
                              value={acc.accountNumber}
                              onChange={(e) =>
                                setBankAccounts((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, accountNumber: e.target.value } : item
                                  )
                                )
                              }
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`bank-holder-${idx}`}
                            className="block text-[11px] font-bold text-[#6F7780] dark:text-[#C9D0D6]/80 mb-0.5"
                          >
                            Atas Nama (opsional)
                          </label>
                          <input
                            id={`bank-holder-${idx}`}
                            type="text"
                            className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-[#F7F7F1] dark:bg-[#141618] text-sm"
                            placeholder="Nama pemilik rekening / toko"
                            value={acc.accountHolder}
                            onChange={(e) =>
                              setBankAccounts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, accountHolder: e.target.value } : item
                                )
                              )
                            }
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer"
                >
                  <Save size={15} /> Simpan
                </button>
              </div>
            </form>
          ) : null}

          {activeSection === 'struk' ? (
            <form
              onSubmit={(e) => void handleSectionSave(e, 'Pengaturan struk disimpan.')}
              className="rounded-[24px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-4 sm:p-5 space-y-4"
            >
              <div>
                <span className="block text-xs font-bold mb-2">
                  Lebar Kertas Thermal
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {([
                    { width: 58 as const, detail: '32 karakter' },
                    { width: 80 as const, detail: '48 karakter' },
                  ] as const).map(({ width, detail }) => {
                    const active = form.printerWidth === width;
                    return (
                      <button
                        key={width}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setForm((s) => ({ ...s, printerWidth: width }))}
                        className={`rounded-2xl p-3 text-left border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0A0A0A] text-[#C7FF2E] border-[#0A0A0A] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] dark:border-[#C7FF2E]'
                            : 'bg-white dark:bg-[#1D2024] border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 text-[#0A0A0A] dark:text-[#F7F7F1]'
                        }`}
                      >
                        <strong className="block text-sm font-extrabold tabular-nums">
                          {width} mm
                        </strong>
                        <span
                          className={`block text-xs ${
                            active
                              ? 'text-[#C9D0D6] dark:text-[#0A0A0A]/75'
                              : 'text-[#6F7780] dark:text-[#C9D0D6]/75'
                          }`}
                        >
                          {detail}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="set-footer" className="block text-xs font-bold mb-1">
                  Catatan Kaki Struk
                </label>
                <input
                  id="set-footer"
                  type="text"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm"
                  placeholder="Terima kasih telah berbelanja"
                  value={form.receiptFooter}
                  onChange={(e) =>
                    setForm((s) => ({ ...s, receiptFooter: e.target.value }))
                  }
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer"
                >
                  <Save size={15} /> Simpan
                </button>
              </div>
            </form>
          ) : null}

          {activeSection === 'kategori' ? (
            <div className="rounded-[24px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-4 sm:p-5 space-y-3">
              <span className="block text-xs font-bold text-[#0A0A0A] dark:text-[#F7F7F1]">
                Daftar Kategori ({form.categories.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {form.categories.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 text-xs font-semibold"
                  >
                    <span>{cat}</span>
                    <button
                      type="button"
                      aria-label={`Hapus kategori ${cat}`}
                      className="text-[#6F7780] hover:text-rose-500 cursor-pointer"
                      onClick={() => handleRemoveCategory(cat)}
                    >
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  className="flex-1 min-h-[42px] px-4 rounded-full border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-xs"
                  placeholder="Nama kategori baru"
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
                  className="inline-flex items-center gap-1 min-h-[42px] px-4 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-xs font-extrabold cursor-pointer"
                  onClick={handleAddCategory}
                >
                  <Plus size={14} /> Tambah
                </button>
              </div>
            </div>
          ) : null}

          {activeSection === 'data' ? (
            <div className="space-y-3">
              <div className="rounded-[24px] bg-[#0A0A0A] dark:bg-[#141618] border border-[#C9D0D6]/15 text-[#F7F7F1] p-4 sm:p-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-full bg-[#C9D0D6]/15 text-[#C7FF2E] flex items-center justify-center shrink-0">
                    <KeyRound size={18} />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[11px] text-[#C9D0D6]/75">
                      ID Perangkat
                    </span>
                    <strong className="block text-base font-extrabold tracking-wider tabular-nums truncate">
                      {settings.deviceId}
                    </strong>
                    {licenseInfo ? (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-full bg-[#C7FF2E]/15 text-[#C7FF2E] px-2.5 py-0.5 text-[10px] font-bold">
                          {formatLicenseSummary(licenseInfo)}
                        </span>
                        <span className="font-mono text-[10px] text-[#C9D0D6]/75">
                          {licenseInfo.code}
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 shrink-0">
                  <button
                    type="button"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3.5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-xs font-extrabold cursor-pointer"
                    onClick={() => void handleCopyDeviceId()}
                  >
                    <Copy size={13} /> Salin
                  </button>
                  {licenseInfo && onDeactivateLicense ? (
                    <button
                      type="button"
                      className="inline-flex items-center justify-center min-h-[30px] px-3 rounded-full bg-[#1D2024] border border-[#C9D0D6]/20 hover:bg-[#262A2F] text-[#F7F7F1] text-[10px] font-bold cursor-pointer"
                      onClick={() => setConfirmAction('deactivate')}
                    >
                      Lepas Lisensi
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="rounded-[24px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-4 sm:p-5 space-y-3">
                <div>
                  <h2 className="text-sm font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1]">
                    Cadangan Data
                  </h2>
                  <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75 mt-0.5">
                    Ekspor atau pulihkan data lokal dalam format JSON.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-xs font-extrabold cursor-pointer"
                    onClick={() => void handleExportJson()}
                  >
                    <Download size={14} /> Unduh JSON
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-[#0A0A0A] dark:text-[#F7F7F1] text-xs font-bold cursor-pointer"
                    onClick={() => backupInputRef.current?.click()}
                  >
                    <Upload size={14} /> Pulihkan JSON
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

              <div className="rounded-[24px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-4 sm:p-5 space-y-3">
                <div>
                  <h2 className="text-sm font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1]">
                    Bersihkan &amp; Reset Data
                  </h2>
                  <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75 mt-0.5">
                    Pilih tingkat pembersihan sebelum serah terima ke klien atau simulasi ulang.
                  </p>
                </div>

                <div className="divide-y divide-[#C9D0D6]/55 dark:divide-[#C9D0D6]/15 rounded-[18px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/45 dark:border-[#C9D0D6]/10 px-3.5">
                  <div className="py-3 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <strong className="block text-xs font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1]">
                        Hapus Transaksi &amp; Kasbon
                      </strong>
                      <span className="block text-[11px] text-[#6F7780] dark:text-[#C9D0D6]/75">
                        Hapus riwayat penjualan, laporan, kasbon &amp; antrean. Produk &amp; profil toko tetap aman.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="shrink-0 inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-full bg-white dark:bg-[#141618] border border-[#DC2626]/35 text-[#DC2626] dark:text-rose-300 hover:bg-[#FEE2E2]/40 text-xs font-bold cursor-pointer"
                      onClick={() => setConfirmAction('operations')}
                    >
                      <Trash2 size={13} /> Bersihkan
                    </button>
                  </div>

                  <div className="py-3 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <strong className="block text-xs font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1]">
                        Kosongkan Semua (Mulai dari Nol)
                      </strong>
                      <span className="block text-[11px] text-[#6F7780] dark:text-[#C9D0D6]/75">
                        Hapus semua produk, transaksi, kasbon &amp; antrean untuk serah terima ke klien. Pengaturan toko tetap aman.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="shrink-0 inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-full bg-[#DC2626] hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      onClick={() => setConfirmAction('all')}
                    >
                      <Trash2 size={13} /> Kosongkan
                    </button>
                  </div>

                  <div className="py-3 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <strong className="block text-xs font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1]">
                        Muat Data Demo
                      </strong>
                      <span className="block text-[11px] text-[#6F7780] dark:text-[#C9D0D6]/75">
                        Ganti data saat ini dengan 14 produk &amp; contoh kasbon untuk simulasi.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="shrink-0 inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-full bg-white dark:bg-[#141618] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-[#0A0A0A] dark:text-[#F7F7F1] text-xs font-bold cursor-pointer"
                      onClick={() => setConfirmAction('demo')}
                    >
                      <RotateCcw size={13} /> Muat Demo
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}

      <ModalDialog
        open={Boolean(pendingRestore)}
        title="Pulihkan Cadangan Data?"
        onClose={() => setPendingRestore(null)}
        size="sm"
      >
        {pendingRestore ? (
          <div className="space-y-4">
            <p className="text-sm">
              Pulihkan data dari cadangan tanggal{' '}
              <strong>{formatDateTimeID(pendingRestore.exportedAt)}</strong>? Data saat
              ini akan diganti dengan {pendingRestore.products.length} produk dan{' '}
              {pendingRestore.transactions.length} transaksi.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                className="min-h-[40px] px-4 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-sm font-semibold cursor-pointer"
                onClick={() => setPendingRestore(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="min-h-[40px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer"
                onClick={async () => {
                  await onRestoreBackup(pendingRestore);
                  setPendingRestore(null);
                  onNotify('Data berhasil dipulihkan.');
                }}
              >
                Pulihkan
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={Boolean(confirmAction)}
        title={confirmAction ? DATA_CONFIRM_COPY[confirmAction].title : 'Konfirmasi'}
        onClose={() => {
          if (!confirmBusy) setConfirmAction(null);
        }}
        size="sm"
      >
        {confirmAction ? (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed">
              {DATA_CONFIRM_COPY[confirmAction].body}
            </p>
            <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75">
              Tips: Unduh cadangan JSON terlebih dahulu jika data masih diperlukan.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                disabled={confirmBusy}
                className="min-h-[40px] px-4 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-sm font-semibold cursor-pointer disabled:opacity-50"
                onClick={() => setConfirmAction(null)}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                className="min-h-[40px] px-5 rounded-full bg-[#DC2626] hover:bg-rose-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                onClick={async () => {
                  const action = confirmAction;
                  setConfirmBusy(true);
                  try {
                    if (action === 'demo') {
                      await onResetDemo();
                    } else if (action === 'deactivate') {
                      await onDeactivateLicense?.();
                    } else {
                      await onClearData(action);
                    }
                    setConfirmAction(null);
                    onNotify(DATA_CONFIRM_COPY[action].toast);
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
              >
                {confirmBusy ? 'Memproses...' : DATA_CONFIRM_COPY[confirmAction].cta}
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
