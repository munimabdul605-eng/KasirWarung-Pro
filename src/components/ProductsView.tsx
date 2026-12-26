import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  ChevronDown,
  Edit3,
  Globe,
  ImagePlus,
  Package,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { bindAccessibleValidation } from '../core/formValidation.ts';
import { compressImageFile } from '../core/imageCompress.ts';
import {
  formatNominalInput,
  formatNumber,
  formatRupiah,
  mergeBarcodeLookupResults,
  parseNominalInput,
  parseOpenFoodFactsProduct,
  roundStock,
} from '../core/pos.ts';
import type { Product, ProductCategory, StoreSettings } from '../types.ts';
import { BarcodeScannerDialog } from './BarcodeScannerDialog.tsx';
import { ModalDialog } from './ModalDialog.tsx';

const OPEN_FACTS_BASES = [
  'https://world.openfoodfacts.org',
  'https://world.openproductsfacts.org',
  'https://world.openbeautyfacts.org',
] as const;

const OPEN_FACTS_FIELDS =
  'product_name_id,product_name,brands,image_front_url,image_url,image_front_small_url,image_small_url';

async function fetchOfficialProductByBarcode(
  code: string
): Promise<{ name?: string; imageUrl?: string } | null> {
  const settled = await Promise.allSettled(
    OPEN_FACTS_BASES.map(async (base) => {
      const res = await fetch(
        `${base}/api/v2/product/${encodeURIComponent(code)}.json?fields=${OPEN_FACTS_FIELDS}`
      );
      if (res.status === 404) return {};
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as unknown;
    })
  );

  const fulfilled = settled.filter(
    (r): r is PromiseFulfilledResult<unknown> => r.status === 'fulfilled'
  );
  if (fulfilled.length === 0) {
    return null;
  }

  const parsed = mergeBarcodeLookupResults(
    fulfilled.map((r) => parseOpenFoodFactsProduct(r.value))
  );

  let resolvedPhoto = parsed.imageUrl;
  if (parsed.imageUrl) {
    const fullUrl = parsed.imageUrl.replace(/\.(?:200|400)\.jpg$/i, '.full.jpg');
    const candidates =
      fullUrl !== parsed.imageUrl
        ? [fullUrl, parsed.imageUrl]
        : [parsed.imageUrl];
    for (const candidateUrl of candidates) {
      try {
        const imgRes = await fetch(candidateUrl);
        if (!imgRes.ok) continue;
        const blob = await imgRes.blob();
        resolvedPhoto = await compressImageFile(blob, 720, 0.9);
        break;
      } catch {
        // Try next candidate or keep official HTTPS URL
      }
    }
  }

  return { name: parsed.name, imageUrl: resolvedPhoto };
}

interface ProductsViewProps {
  products: Product[];
  settings: StoreSettings;
  prefillBarcode: string;
  onClearPrefillBarcode: () => void;
  onSaveProduct: (product: Product) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onAdjustStock: (productId: string, delta: number) => Promise<void>;
  onNotify: (msg: string) => void;
}

interface ProductFormState {
  id: string;
  barcode: string;
  name: string;
  category: ProductCategory;
  unit: string;
  packUnitName: string;
  packSize: string;
  costPrice: string;
  retailPrice: string;
  wholesalePrice: string;
  wholesaleMin: string;
  packPrice: string;
  stock: string;
  minStock: string;
  imageUrl: string;
  isFavorite: boolean;
}

function emptyProductForm(
  barcode = '',
  defaultCategory: ProductCategory = 'Sembako'
): ProductFormState {
  return {
    id: '',
    barcode,
    name: '',
    category: defaultCategory,
    unit: 'pcs',
    packUnitName: 'Dus',
    packSize: '12',
    costPrice: '',
    retailPrice: '',
    wholesalePrice: '',
    wholesaleMin: '5',
    packPrice: '',
    stock: '0',
    minStock: '10',
    imageUrl: './assets/products/beras.png',
    isFavorite: false,
  };
}

function productToForm(p: Product): ProductFormState {
  return {
    id: p.id,
    barcode: p.barcode,
    name: p.name,
    category: p.category,
    unit: p.unit,
    packUnitName: p.packUnitName,
    packSize: String(p.packSize),
    costPrice: formatNominalInput(p.costPrice),
    retailPrice: formatNominalInput(p.retailPrice),
    wholesalePrice: formatNominalInput(p.wholesalePrice),
    wholesaleMin: String(p.wholesaleMin),
    packPrice: formatNominalInput(p.packPrice),
    stock: String(p.stock),
    minStock: String(p.minStock),
    imageUrl: p.imageUrl,
    isFavorite: p.isFavorite,
  };
}

export function ProductsView({
  products,
  settings,
  prefillBarcode,
  onClearPrefillBarcode,
  onSaveProduct,
  onDeleteProduct,
  onAdjustStock,
  onNotify,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [wholesaleOpen, setWholesaleOpen] = useState(false);
  const [form, setForm] = useState<ProductFormState>(() =>
    emptyProductForm('', settings.categories[0] || 'Sembako')
  );
  const [scannerOpen, setScannerOpen] = useState(false);
  const [checkingBarcode, setCheckingBarcode] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const cameraPhotoInputRef = useRef<HTMLInputElement>(null);
  const lookupSeqRef = useRef(0);

  const handleLookupBarcode = useCallback(
    async (codeOverride?: string, excludeId?: string) => {
      const code = (codeOverride ?? form.barcode).trim();
      const currentId = excludeId ?? form.id;
      if (!code) {
        onNotify('Masukkan barcode terlebih dahulu.');
        return;
      }

      const localMatch = products.find(
        (p) =>
          p.barcode.toLowerCase() === code.toLowerCase() && p.id !== currentId
      );
      if (localMatch) {
        setForm((f) => ({
          ...f,
          name: f.name || localMatch.name,
          category: localMatch.category,
          unit: localMatch.unit,
          imageUrl: localMatch.imageUrl || f.imageUrl,
        }));
        onNotify(
          `Barcode cocok dengan produk lokal: ${localMatch.name} (info & foto diambil).`
        );
        return;
      }

      const seq = ++lookupSeqRef.current;
      setCheckingBarcode(true);
      try {
        const parsed = await fetchOfficialProductByBarcode(code);

        if (seq !== lookupSeqRef.current) return;

        if (parsed === null) {
          onNotify(
            'Sedang offline atau server lookup sibuk. Silakan isi nama & foto manual.'
          );
          return;
        }

        if (parsed.name || parsed.imageUrl) {
          setForm((f) => ({
            ...f,
            name: parsed.name || f.name,
            imageUrl: parsed.imageUrl || f.imageUrl,
          }));
          if (parsed.name && parsed.imageUrl) {
            onNotify(`Produk ditemukan: ${parsed.name} (nama & foto).`);
          } else if (parsed.name) {
            onNotify(`Produk ditemukan: ${parsed.name}.`);
          } else {
            onNotify('Foto produk ditemukan.');
          }
        } else {
          onNotify(
            'Barcode belum ditemukan di database online. Isi nama & foto manual.'
          );
        }
      } finally {
        if (seq === lookupSeqRef.current) {
          setCheckingBarcode(false);
        }
      }
    },
    [form.barcode, form.id, onNotify, products]
  );

  useEffect(() => {
    if (!prefillBarcode) return;
    const code = prefillBarcode;
    setForm(emptyProductForm(code, settings.categories[0] || 'Sembako'));
    setFormOpen(true);
    onClearPrefillBarcode();
    void handleLookupBarcode(code, '');
  }, [
    prefillBarcode,
    onClearPrefillBarcode,
    handleLookupBarcode,
    settings.categories,
  ]);

  useEffect(() => {
    if (!formOpen) return;
    setWholesaleOpen(
      Boolean(
        form.id &&
          (parseNominalInput(form.wholesalePrice) > 0 ||
            parseNominalInput(form.packPrice) > 0)
      )
    );
    // Initialize collapsible section only when opening modal or switching edited product
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOpen, form.id]);

  useEffect(() => {
    if (!formOpen) {
      lookupSeqRef.current += 1;
      setCheckingBarcode(false);
      return;
    }
    return bindAccessibleValidation(formRef.current);
  }, [formOpen]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (lowStockOnly && p.stock > 10) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, lowStockOnly]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.9);
      setForm((f) => ({ ...f, imageUrl: compressed }));
      onNotify('Foto produk kualitas tinggi dikompresi & siap disimpan.');
    } catch {
      onNotify('Gagal memproses file gambar.');
    }
  };

  const handleSubmitForm = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!e.currentTarget.checkValidity()) {
      e.currentTarget.reportValidity();
      return;
    }

    const product: Product = {
      id: form.id || `prod-${crypto.randomUUID()}`,
      barcode: form.barcode.trim(),
      name: form.name.trim(),
      category: form.category,
      unit: form.unit.trim() || 'pcs',
      packUnitName: form.packUnitName.trim() || 'Dus',
      packSize: Math.max(1, roundStock(Number(form.packSize) || 1)),
      costPrice: parseNominalInput(form.costPrice),
      retailPrice: Math.max(1, parseNominalInput(form.retailPrice)),
      wholesalePrice: parseNominalInput(form.wholesalePrice),
      wholesaleMin: Math.max(1, roundStock(Number(form.wholesaleMin) || 1)),
      packPrice: parseNominalInput(form.packPrice),
      stock: roundStock(Number(form.stock) || 0),
      minStock: Math.max(0, roundStock(Number(form.minStock) || 10)),
      imageUrl: form.imageUrl || './assets/products/beras.png',
      isFavorite: form.isFavorite,
      updatedAt: new Date().toISOString(),
    };

    setSaving(true);
    try {
      await onSaveProduct(product);
      setFormOpen(false);
      onNotify(
        form.id
          ? `Produk "${product.name}" diperbarui.`
          : `Produk "${product.name}" ditambahkan.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSyncOfficialPhotos = async () => {
    const targets = products.filter((p) => p.barcode.trim().length > 0);
    if (targets.length === 0) {
      onNotify('Belum ada produk ber-barcode untuk disinkronkan.');
      return;
    }

    let updated = 0;
    let offlineCount = 0;
    try {
      for (let i = 0; i < targets.length; i++) {
        const item = targets[i];
        setSyncProgress({ current: i + 1, total: targets.length });
        const result = await fetchOfficialProductByBarcode(item.barcode.trim());
        if (result === null) {
          offlineCount++;
          continue;
        }
        if (result.imageUrl) {
          await onSaveProduct({
            ...item,
            imageUrl: result.imageUrl,
            updatedAt: new Date().toISOString(),
          });
          updated++;
        }
      }

      if (updated > 0) {
        onNotify(`Sinkron selesai: ${updated} foto resmi diambil dari database.`);
      } else if (offlineCount === targets.length) {
        onNotify('Sedang offline atau server database sibuk.');
      } else {
        onNotify('Tidak ada foto resmi baru yang ditemukan di database.');
      }
    } finally {
      setSyncProgress(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[#0A0A0A] dark:text-[#F7F7F1]">
            Produk &amp; Stok
          </h1>
          <p className="text-xs text-[#6F7780] dark:text-[#C9D0D6]/75 tabular-nums">
            {products.length} barang terdaftar • Foto terkompresi lokal
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {settings.features.barcode ? (
            <button
              type="button"
              disabled={Boolean(syncProgress)}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full bg-white dark:bg-[#141618] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#1D2024] text-[#0A0A0A] dark:text-[#F7F7F1] text-xs font-bold cursor-pointer disabled:opacity-60 tabular-nums"
              onClick={() => void handleSyncOfficialPhotos()}
            >
              <RefreshCw
                size={15}
                className={syncProgress ? 'animate-spin' : ''}
              />
              {syncProgress
                ? `Sinkron ${syncProgress.current}/${syncProgress.total}...`
                : 'Sinkron Foto Resmi'}
            </button>
          ) : null}
          <button
            type="button"
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer"
            onClick={() => {
              setForm(emptyProductForm('', settings.categories[0] || 'Sembako'));
              setFormOpen(true);
            }}
          >
            <Plus size={17} /> Tambah Barang
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            size={17}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6F7780] pointer-events-none"
          />
          <input
            type="search"
            className="w-full min-h-[44px] pl-11 pr-4 rounded-full border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#141618] text-sm placeholder:text-[#6F7780]"
            placeholder="Cari nama atau barcode barang..."
            aria-label="Cari produk"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button
          type="button"
          aria-pressed={lowStockOnly}
          className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full text-xs font-bold cursor-pointer transition-colors ${
            lowStockOnly
              ? 'bg-[#C7FF2E] text-[#0A0A0A]'
              : 'bg-white dark:bg-[#141618] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-[#6F7780] dark:text-[#C9D0D6]'
          }`}
          onClick={() => setLowStockOnly((v) => !v)}
        >
          <AlertTriangle size={15} /> Stok Menipis (&le;10)
        </button>
      </div>

      {filteredProducts.length === 0 ? (
        <div className="rounded-[24px] bg-white dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 py-10 text-center text-sm text-[#6F7780] dark:text-[#C9D0D6]/75">
          <Package size={32} className="mx-auto mb-2 opacity-60" />
          Tidak ada produk sesuai filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredProducts.map((p) => {
            const isLow = p.stock <= 10;
            return (
              <article
                key={p.id}
                className="rounded-[22px] bg-[#EAECE8] dark:bg-[#141618] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 p-3.5 space-y-3"
              >
                <div className="flex items-start gap-3">
                  <div className="h-16 w-20 rounded-[14px] product-stage p-1.5 shrink-0 border border-[#C9D0D6]/40 dark:border-[#C9D0D6]/10">
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block px-2 py-0.5 rounded-full bg-[#C9D0D6]/55 text-[#0A0A0A] dark:bg-[#C9D0D6]/15 dark:text-[#C9D0D6] text-[10px] font-bold">
                          {p.category}
                        </span>
                        <h2 className="mt-1 text-sm font-extrabold text-[#0A0A0A] dark:text-[#F7F7F1] leading-snug">
                          {p.name}
                        </h2>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${
                          p.stock <= 0
                            ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-500/20 dark:text-rose-300'
                            : isLow
                              ? 'bg-[#C7FF2E] text-[#0A0A0A]'
                              : 'bg-white dark:bg-[#1D2024] text-[#0A0A0A] dark:text-[#C9D0D6]'
                        }`}
                      >
                        {formatNumber(p.stock)} {p.unit}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6F7780] dark:text-[#C9D0D6]/75 tabular-nums mt-0.5">
                      Barcode: {p.barcode || '-'}
                    </p>
                  </div>
                </div>

                <div
                  className={`rounded-[16px] bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/40 dark:border-[#C9D0D6]/10 p-2.5 grid gap-2 text-xs tabular-nums ${
                    settings.features.wholesale ? 'grid-cols-4' : 'grid-cols-2'
                  }`}
                >
                  <div>
                    <span className="block text-[10px] text-[#6F7780]">Modal</span>
                    <span className="font-semibold">{formatRupiah(p.costPrice)}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#6F7780]">
                      {settings.features.wholesale ? 'Ecer' : 'Harga Jual'}
                    </span>
                    <strong className="text-[#0A0A0A] dark:text-[#F7F7F1]">
                      {formatRupiah(p.retailPrice)}
                    </strong>
                  </div>
                  {settings.features.wholesale ? (
                    <>
                      <div>
                        <span className="block text-[10px] text-[#6F7780]">
                          Grosir (&ge;{p.wholesaleMin})
                        </span>
                        <span className="font-bold">{formatRupiah(p.wholesalePrice)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[#6F7780]">
                          {p.packUnitName} ({p.packSize})
                        </span>
                        <span className="font-bold">{formatRupiah(p.packPrice)}</span>
                      </div>
                    </>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="min-h-[36px] px-3.5 rounded-full bg-[#0A0A0A] hover:bg-[#1D2024] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:hover:bg-[#B8F020] dark:text-[#0A0A0A] text-xs font-extrabold cursor-pointer tabular-nums"
                    onClick={() =>
                      void onAdjustStock(p.id, 10).then(() =>
                        onNotify(`Stok ${p.name} ditambah +10 ${p.unit}.`)
                      )
                    }
                  >
                    +10 Stok
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 min-h-[36px] px-3.5 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 text-xs font-bold hover:bg-[#F7F7F1] dark:hover:bg-[#25292E] cursor-pointer"
                    onClick={() => {
                      setForm(productToForm(p));
                      setFormOpen(true);
                    }}
                  >
                    <Edit3 size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 min-h-[36px] px-3.5 rounded-full bg-[#FEE2E2]/80 text-[#DC2626] dark:bg-rose-500/15 dark:text-rose-300 text-xs font-bold hover:bg-[#FEE2E2] cursor-pointer"
                    onClick={() => setDeleteTarget(p)}
                  >
                    <Trash2 size={13} /> Hapus
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add/Edit Modal */}
      <ModalDialog
        open={formOpen}
        title={form.id ? 'Edit Barang' : 'Tambah Barang Baru'}
        onClose={() => setFormOpen(false)}
        preventLightDismiss
        size="lg"
        bodyScrollable={false}
      >
        <form
          ref={formRef}
          onSubmit={handleSubmitForm}
          noValidate
          className="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 sm:p-5 space-y-2.5">
            <div className="flex items-center gap-3">
              <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-[16px] product-stage p-1.5 border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 shrink-0">
                <img
                  src={form.imageUrl}
                  alt="Preview produk"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="grid grid-cols-2 gap-1.5 sm:inline-grid sm:gap-2">
                  <button
                    type="button"
                    aria-label="Ambil foto dengan kamera"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 sm:px-3.5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-xs font-extrabold whitespace-nowrap cursor-pointer"
                    onClick={() => cameraPhotoInputRef.current?.click()}
                  >
                    <Camera size={14} className="shrink-0" /> <span>Kamera</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Unggah foto dari galeri"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 sm:px-3.5 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 hover:bg-[#EAECE8] dark:hover:bg-[#25292E] text-xs font-bold whitespace-nowrap cursor-pointer"
                    onClick={() => photoInputRef.current?.click()}
                  >
                    <ImagePlus size={14} className="shrink-0" /> <span>Galeri</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#6F7780] dark:text-[#C9D0D6]/75">
                  Foto kualitas tinggi tersimpan lokal (maks. 720px).
                </p>
                <input
                  ref={cameraPhotoInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="visually-hidden"
                  onChange={handlePhotoUpload}
                />
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="visually-hidden"
                  onChange={handlePhotoUpload}
                />
              </div>
            </div>

            {settings.features.barcode ? (
              <div>
                <label htmlFor="prod-barcode" className="block text-xs font-bold mb-1">
                  Barcode (opsional)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="prod-barcode"
                    type="text"
                    className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
                    placeholder="899..."
                    value={form.barcode}
                    onChange={(e) => setForm((f) => ({ ...f, barcode: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-full bg-[#0A0A0A] text-[#C7FF2E] dark:bg-[#C7FF2E] dark:text-[#0A0A0A] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    onClick={() => setScannerOpen(true)}
                  >
                    <Camera size={14} className="shrink-0" /> Scan
                  </button>
                  <button
                    type="button"
                    disabled={checkingBarcode}
                    aria-label="Cek barcode online"
                    className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    onClick={() => void handleLookupBarcode()}
                  >
                    <Globe size={14} className="shrink-0" />{' '}
                    {checkingBarcode ? '...' : 'Cek'}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="prod-name" className="block text-xs font-bold mb-1">
                  Nama Barang *
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  minLength={2}
                  data-error="prod-name-err"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm"
                  placeholder="Contoh: Beras Ramos 1kg"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                />
                <div id="prod-name-err" className="error-msg">
                  <AlertCircle size={13} /> Nama barang minimal 2 karakter.
                </div>
              </div>

              <div>
                <label htmlFor="prod-cat" className="block text-xs font-bold mb-1">
                  Kategori
                </label>
                <select
                  id="prod-cat"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm"
                  value={form.category}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      category: e.target.value as ProductCategory,
                    }))
                  }
                >
                  {Array.from(new Set([...settings.categories, form.category]))
                    .filter(Boolean)
                    .map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label htmlFor="prod-unit" className="block text-xs font-bold mb-1">
                  Satuan *
                </label>
                <input
                  id="prod-unit"
                  type="text"
                  required
                  data-error="prod-unit-err"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm"
                  value={form.unit}
                  onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                />
                <div id="prod-unit-err" className="error-msg">
                  <AlertCircle size={13} /> Isi satuan dasar.
                </div>
              </div>

              <div>
                <label htmlFor="prod-cost" className="block text-xs font-bold mb-1">
                  Harga Modal *
                </label>
                <input
                  id="prod-cost"
                  type="text"
                  inputMode="numeric"
                  required
                  placeholder="0"
                  data-error="prod-cost-err"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
                  value={form.costPrice}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      costPrice: formatNominalInput(e.target.value),
                    }))
                  }
                />
                <div id="prod-cost-err" className="error-msg">
                  <AlertCircle size={13} /> Minimal 0.
                </div>
              </div>

              <div>
                <label htmlFor="prod-retail" className="block text-xs font-bold mb-1">
                  Harga Ecer *
                </label>
                <input
                  id="prod-retail"
                  type="text"
                  inputMode="numeric"
                  required
                  pattern=".*[1-9].*"
                  placeholder="0"
                  data-error="prod-retail-err"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
                  value={form.retailPrice}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      retailPrice: formatNominalInput(e.target.value),
                    }))
                  }
                />
                <div id="prod-retail-err" className="error-msg">
                  <AlertCircle size={13} /> Harus &gt; 0.
                </div>
              </div>

              <div>
                <label htmlFor="prod-stock" className="block text-xs font-bold mb-1">
                  Stok *
                </label>
                <input
                  id="prod-stock"
                  type="number"
                  required
                  step="any"
                  data-error="prod-stock-err"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
                  value={form.stock}
                  onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                />
                <div id="prod-stock-err" className="error-msg">
                  <AlertCircle size={13} /> Masukkan angka stok.
                </div>
              </div>
            </div>

            {settings.features.wholesale ? (
              <div className="rounded-2xl border border-[#C9D0D6]/55 dark:border-[#C9D0D6]/15 bg-white/60 dark:bg-[#1D2024]/50 overflow-hidden">
                <button
                  type="button"
                  aria-expanded={wholesaleOpen}
                  onClick={() => setWholesaleOpen((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-bold text-[#0A0A0A] dark:text-[#F7F7F1] cursor-pointer"
                >
                  <span>
                    Harga Grosir &amp; Pack{' '}
                    <span className="font-normal text-[#6F7780] dark:text-[#C9D0D6]/70">
                      (opsional)
                    </span>
                  </span>
                  <ChevronDown
                    size={15}
                    className={`shrink-0 text-[#6F7780] transition-transform ${
                      wholesaleOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {wholesaleOpen ? (
                  <div className="px-3 pb-3 pt-1 space-y-2 border-t border-[#C9D0D6]/40 dark:border-[#C9D0D6]/10">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="prod-ws-price" className="block text-xs font-bold mb-1">
                          Harga Grosir
                        </label>
                        <input
                          id="prod-ws-price"
                          type="text"
                          inputMode="numeric"
                          placeholder="0"
                          className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
                          value={form.wholesalePrice}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              wholesalePrice: formatNominalInput(e.target.value),
                            }))
                          }
                        />
                      </div>
                      <div>
                        <label htmlFor="prod-ws-min" className="block text-xs font-bold mb-1">
                          Min. Grosir
                        </label>
                        <input
                          id="prod-ws-min"
                          type="number"
                          min="1"
                          step="any"
                          className="w-full min-h-[38px] px-3 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
                          value={form.wholesaleMin}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, wholesaleMin: e.target.value }))
                          }
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label htmlFor="prod-pack-name" className="block text-xs font-bold mb-1">
                          Satuan Pack
                        </label>
                        <input
                          id="prod-pack-name"
                          type="text"
                          placeholder="Dus / Renteng"
                          className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm"
                          value={form.packUnitName}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, packUnitName: e.target.value }))
                          }
                        />
                      </div>
                      <div>
                        <label htmlFor="prod-pack-size" className="block text-xs font-bold mb-1">
                          Isi / Pack
                        </label>
                        <input
                          id="prod-pack-size"
                          type="number"
                          min="1"
                          step="any"
                          className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
                          value={form.packSize}
                          onChange={(e) => setForm((f) => ({ ...f, packSize: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label htmlFor="prod-pack-price" className="block text-xs font-bold mb-1">
                          Harga Pack
                        </label>
                        <input
                          id="prod-pack-price"
                          type="text"
                          inputMode="numeric"
                          placeholder="0"
                          className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#C9D0D6]/70 dark:border-[#C9D0D6]/15 bg-white dark:bg-[#1D2024] text-sm tabular-nums"
                          value={form.packPrice}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              packPrice: formatNominalInput(e.target.value),
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="shrink-0 flex justify-end gap-2 px-4 py-3 sm:px-5 border-t border-[#C9D0D6]/50 dark:border-[#C9D0D6]/15 bg-[#F7F7F1] dark:bg-[#141618]">
            <button
              type="button"
              className="min-h-[40px] px-4 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-sm font-semibold cursor-pointer"
              onClick={() => setFormOpen(false)}
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-5 rounded-full bg-[#C7FF2E] hover:bg-[#B8F020] text-[#0A0A0A] text-sm font-extrabold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Barang'}
            </button>
          </div>
        </form>
      </ModalDialog>

      <BarcodeScannerDialog
        open={scannerOpen}
        soundEnabled={settings.soundEnabled}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setForm((f) => ({ ...f, barcode: code }));
          void handleLookupBarcode(code, form.id);
          return true;
        }}
      />

      <ModalDialog
        open={Boolean(deleteTarget)}
        title="Hapus Barang?"
        onClose={() => setDeleteTarget(null)}
        size="sm"
      >
        {deleteTarget ? (
          <div className="space-y-4">
            <p className="text-sm">
              Yakin ingin menghapus <strong>{deleteTarget.name}</strong>? Riwayat
              transaksi sebelumnya tetap aman tersimpan.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                className="min-h-[42px] px-4 rounded-full bg-white dark:bg-[#1D2024] border border-[#C9D0D6]/65 dark:border-[#C9D0D6]/15 text-sm font-semibold cursor-pointer"
                onClick={() => setDeleteTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="min-h-[42px] px-5 rounded-full bg-[#DC2626] hover:bg-rose-700 text-white text-sm font-bold cursor-pointer"
                onClick={async () => {
                  const name = deleteTarget.name;
                  await onDeleteProduct(deleteTarget.id);
                  setDeleteTarget(null);
                  onNotify(`Produk "${name}" dihapus.`);
                }}
              >
                Hapus Barang
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
