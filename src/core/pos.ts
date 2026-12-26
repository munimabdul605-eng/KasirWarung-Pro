import { TERA_LOGOTYPE_ESCPOS_RASTER } from './teraLogotypeEscPos.ts';
import {
  PRODUCT_CATEGORIES,
  type BackupPayload,
  type CartItem,
  type Customer,
  type PaymentMethod,
  type PriceMode,
  type Product,
  type ProductCategory,
  type ReportRange,
  type SaleItem,
  type SaleTransaction,
  type StoreSettings,
} from '../types.ts';

export interface ResolvedPricing {
  unitName: string;
  unitMode: 'base' | 'pack';
  multiplier: number;
  unitPrice: number;
  normalUnitPrice: number;
  costPrice: number;
  subtotal: number;
  normalSubtotal: number;
  savings: number;
  profit: number;
  isWholesaleActive: boolean;
}

export interface CartSummary {
  subtotal: number;
  wholesaleSavings: number;
  discount: number;
  totalSavings: number;
  total: number;
  totalProfit: number;
  itemCount: number;
}

export interface CheckoutValidationInput {
  cart: CartItem[];
  products: Product[];
  priceMode: PriceMode;
  paymentMethod: PaymentMethod;
  discount: number;
  cashReceived: number;
  customerName?: string;
  allowWholesale?: boolean;
}

export interface CheckoutValidationResult {
  ok: boolean;
  error?: string;
  warnings: string[];
}

export interface TopProductStat {
  productId: string;
  productName: string;
  qtyBase: number;
  revenue: number;
  profit: number;
}

export interface CategoryReportStat {
  category: ProductCategory;
  revenue: number;
  profit: number;
}

export interface ReportStats {
  revenue: number;
  profit: number;
  txCount: number;
  avgBasket: number;
  totalActiveDebt: number;
  byMethod: Record<PaymentMethod, { count: number; total: number }>;
  byCategory: CategoryReportStat[];
  topProducts: TopProductStat[];
  lowStockProducts: Product[];
}

export function roundStock(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function roundMoney(n: number): number {
  return Math.round(n);
}

/** Format a numeric string or number with Indonesian dot thousand separators (e.g. "15000" -> "15.000"). */
export function formatNominalInput(raw: string | number): string {
  const digits = String(raw).replace(/\D+/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Parse a dot-formatted nominal string (e.g. "15.000") back to an integer Rupiah amount. */
export function parseNominalInput(raw: string | number): number {
  const digits = String(raw).replace(/\D+/g, '');
  if (!digits) return 0;
  return roundMoney(Number(digits) || 0);
}

export function generateDeviceId(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'KW-';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function resolveItemPricing(
  product: Product,
  unitMode: 'base' | 'pack',
  qty: number,
  priceMode: PriceMode,
  allowWholesale = true
): ResolvedPricing {
  const safeQty = Math.max(0, Number.isFinite(qty) ? qty : 0);

  if (
    allowWholesale &&
    unitMode === 'pack' &&
    product.packSize > 1 &&
    product.packPrice > 0
  ) {
    const unitPrice = roundMoney(product.packPrice);
    const normalUnitPrice = roundMoney(product.retailPrice * product.packSize);
    const costPrice = roundMoney(product.costPrice * product.packSize);
    const subtotal = roundMoney(unitPrice * safeQty);
    const normalSubtotal = roundMoney(normalUnitPrice * safeQty);
    const totalCost = roundMoney(costPrice * safeQty);
    return {
      unitName: product.packUnitName || 'Dus',
      unitMode: 'pack',
      multiplier: product.packSize,
      unitPrice,
      normalUnitPrice,
      costPrice,
      subtotal,
      normalSubtotal,
      savings: Math.max(0, normalSubtotal - subtotal),
      profit: subtotal - totalCost,
      isWholesaleActive: unitPrice < normalUnitPrice,
    };
  }

  const wholesaleActive =
    allowWholesale &&
    (priceMode === 'wholesale' ||
      (product.wholesaleMin > 0 && safeQty >= product.wholesaleMin)) &&
    product.wholesalePrice > 0 &&
    product.wholesalePrice < product.retailPrice;

  const normalUnitPrice = roundMoney(product.retailPrice);
  const unitPrice = wholesaleActive
    ? roundMoney(product.wholesalePrice)
    : normalUnitPrice;
  const costPrice = roundMoney(product.costPrice);
  const subtotal = roundMoney(unitPrice * safeQty);
  const normalSubtotal = roundMoney(normalUnitPrice * safeQty);
  const totalCost = roundMoney(costPrice * safeQty);

  return {
    unitName: product.unit,
    unitMode: 'base',
    multiplier: 1,
    unitPrice,
    normalUnitPrice,
    costPrice,
    subtotal,
    normalSubtotal,
    savings: Math.max(0, normalSubtotal - subtotal),
    profit: subtotal - totalCost,
    isWholesaleActive: wholesaleActive,
  };
}

export function buildSaleItems(
  cart: CartItem[],
  productMap: Map<string, Product>,
  priceMode: PriceMode,
  allowWholesale = true
): SaleItem[] {
  const items: SaleItem[] = [];
  for (const line of cart) {
    const product = productMap.get(line.productId);
    if (!product || line.qty <= 0) continue;
    const pricing = resolveItemPricing(
      product,
      line.unitMode,
      line.qty,
      priceMode,
      allowWholesale
    );
    items.push({
      productId: product.id,
      productName: product.name,
      unitName: pricing.unitName,
      unitMode: pricing.unitMode,
      multiplier: pricing.multiplier,
      qty: roundStock(line.qty),
      unitPrice: pricing.unitPrice,
      normalUnitPrice: pricing.normalUnitPrice,
      costPrice: pricing.costPrice,
      subtotal: pricing.subtotal,
      normalSubtotal: pricing.normalSubtotal,
      savings: pricing.savings,
      profit: pricing.profit,
      isWholesaleActive: pricing.isWholesaleActive,
    });
  }
  return items;
}

export function calculateCartSummary(
  saleItems: SaleItem[],
  discount: number
): CartSummary {
  const subtotal = saleItems.reduce((sum, item) => sum + item.subtotal, 0);
  const wholesaleSavings = saleItems.reduce((sum, item) => sum + item.savings, 0);
  const rawProfit = saleItems.reduce((sum, item) => sum + item.profit, 0);
  const safeDiscount = Math.max(
    0,
    Math.min(roundMoney(Number.isFinite(discount) ? discount : 0), subtotal)
  );
  const total = Math.max(0, subtotal - safeDiscount);
  const totalProfit = rawProfit - safeDiscount;
  const itemCount = saleItems.reduce((sum, item) => sum + item.qty, 0);

  return {
    subtotal,
    wholesaleSavings,
    discount: safeDiscount,
    totalSavings: wholesaleSavings + safeDiscount,
    total,
    totalProfit,
    itemCount: roundStock(itemCount),
  };
}

export function validateCheckout(
  input: CheckoutValidationInput
): CheckoutValidationResult {
  if (!input.cart.length) {
    return { ok: false, error: 'Keranjang masih kosong.', warnings: [] };
  }

  const allowWholesale = input.allowWholesale ?? true;
  const productMap = new Map(input.products.map((p) => [p.id, p]));
  const requestedBaseQty = new Map<string, number>();

  for (const line of input.cart) {
    if (!Number.isFinite(line.qty) || line.qty <= 0) {
      return { ok: false, error: 'Jumlah barang harus lebih dari 0.', warnings: [] };
    }
    const product = productMap.get(line.productId);
    if (!product) {
      return { ok: false, error: 'Ada barang di keranjang yang sudah dihapus.', warnings: [] };
    }
    const pricing = resolveItemPricing(
      product,
      line.unitMode,
      line.qty,
      input.priceMode,
      allowWholesale
    );
    const addBase = roundStock(line.qty * pricing.multiplier);
    requestedBaseQty.set(
      product.id,
      roundStock((requestedBaseQty.get(product.id) ?? 0) + addBase)
    );
  }

  const warnings: string[] = [];
  for (const [productId, needed] of requestedBaseQty.entries()) {
    const product = productMap.get(productId);
    if (product && needed > product.stock) {
      warnings.push(
        `Stok ${product.name} tersisa ${formatNumber(product.stock)} ${product.unit}, dibeli ${formatNumber(needed)} ${product.unit}.`
      );
    }
  }

  const saleItems = buildSaleItems(
    input.cart,
    productMap,
    input.priceMode,
    allowWholesale
  );
  const summary = calculateCartSummary(saleItems, input.discount);

  if (input.paymentMethod === 'cash') {
    const cash = Number.isFinite(input.cashReceived) ? roundMoney(input.cashReceived) : 0;
    if (cash < summary.total) {
      return {
        ok: false,
        error: `Uang tunai kurang ${formatRupiah(summary.total - cash)}.`,
        warnings,
      };
    }
  }

  if (input.paymentMethod === 'kasbon' && !input.customerName?.trim()) {
    return {
      ok: false,
      error: 'Isi nama pelanggan untuk transaksi Kasbon.',
      warnings,
    };
  }

  return { ok: true, warnings };
}

export function deductStockForSale(
  products: Product[],
  items: SaleItem[],
  updatedAt = new Date().toISOString()
): Product[] {
  const deductions = new Map<string, number>();
  for (const item of items) {
    const prev = deductions.get(item.productId) ?? 0;
    deductions.set(item.productId, roundStock(prev + item.qty * item.multiplier));
  }

  return products.map((product) => {
    const used = deductions.get(product.id);
    if (!used) return product;
    return {
      ...product,
      stock: roundStock(product.stock - used),
      updatedAt,
    };
  });
}

export function restoreStockForVoid(
  products: Product[],
  items: SaleItem[],
  updatedAt = new Date().toISOString()
): Product[] {
  const restorations = new Map<string, number>();
  for (const item of items) {
    const prev = restorations.get(item.productId) ?? 0;
    restorations.set(item.productId, roundStock(prev + item.qty * item.multiplier));
  }

  return products.map((product) => {
    const restored = restorations.get(product.id);
    if (!restored) return product;
    return {
      ...product,
      stock: roundStock(product.stock + restored),
      updatedAt,
    };
  });
}

export function generateReceiptNo(
  existingTransactions: SaleTransaction[],
  date = new Date()
): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const prefix = `KW-${y}${m}${d}-`;

  let maxSeq = 0;
  for (const tx of existingTransactions) {
    if (tx.receiptNo.startsWith(prefix)) {
      const seq = Number.parseInt(tx.receiptNo.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function formatRupiah(amount: number): string {
  const val = roundMoney(Number.isFinite(amount) ? amount : 0);
  const abs = Math.abs(val);
  const formatted = new Intl.NumberFormat('id-ID').format(abs);
  return val < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function formatNumber(n: number): string {
  const safe = Number.isFinite(n) ? roundStock(n) : 0;
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 3,
  }).format(safe);
}

export function formatDateTimeID(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function sanitizeIndoPhone(phone: string): string {
  const digits = phone.replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export function paymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'Tunai';
    case 'qris':
      return 'QRIS';
    case 'transfer':
      return 'Transfer';
    case 'kasbon':
      return 'Kasbon';
  }
}

function padPair(left: string, right: string, width: number): string {
  if (left.length + right.length + 1 <= width) {
    return left + ' '.repeat(width - left.length - right.length) + right;
  }
  const maxLeft = Math.max(4, width - right.length - 1);
  return `${left.slice(0, maxLeft)} ${right}`;
}

function centerLine(text: string, width: number): string {
  const clean = text.trim().slice(0, width);
  const pad = Math.max(0, Math.floor((width - clean.length) / 2));
  return ' '.repeat(pad) + clean;
}

export function formatReceiptText(
  tx: SaleTransaction,
  settings: StoreSettings,
  includeTextBrand = true
): string {
  const width = settings.printerWidth === 80 ? 48 : 32;
  const sep = '-'.repeat(width);
  const lines: string[] = [];

  lines.push(centerLine(settings.storeName.toUpperCase(), width));
  if (settings.storeAddress.trim()) {
    lines.push(centerLine(settings.storeAddress, width));
  }
  if (settings.storePhone.trim()) {
    lines.push(centerLine(`Telp: ${settings.storePhone}`, width));
  }
  lines.push(sep);
  lines.push(padPair('No:', tx.receiptNo, width));
  lines.push(padPair('Tgl:', formatDateTimeID(tx.createdAt), width));
  if (tx.customerName) {
    lines.push(padPair('Plg:', tx.customerName, width));
  }
  if (tx.voidedAt) {
    lines.push(centerLine('*** DIBATALKAN / VOID ***', width));
  }
  lines.push(sep);

  for (const item of tx.items) {
    const title = item.isWholesaleActive
      ? `${item.productName} (Grosir)`
      : item.productName;
    lines.push(title.slice(0, width));
    const qtyDetail = `  ${formatNumber(item.qty)} ${item.unitName} x ${formatRupiah(item.unitPrice)}`;
    lines.push(padPair(qtyDetail, formatRupiah(item.subtotal), width));
  }

  lines.push(sep);
  lines.push(padPair('Subtotal', formatRupiah(tx.subtotal), width));
  if (tx.wholesaleSavings > 0) {
    lines.push(padPair('Hemat Grosir', formatRupiah(tx.wholesaleSavings), width));
  }
  if (tx.discount > 0) {
    lines.push(padPair('Diskon', `-${formatRupiah(tx.discount)}`, width));
  }
  lines.push(padPair('TOTAL', formatRupiah(tx.total), width));
  lines.push(padPair('Bayar', paymentMethodLabel(tx.paymentMethod), width));

  if (tx.paymentMethod === 'cash') {
    lines.push(padPair('Tunai', formatRupiah(tx.cashReceived), width));
    lines.push(padPair('Kembali', formatRupiah(tx.changeAmount), width));
  }
  if (tx.note?.trim()) {
    lines.push(`Catatan: ${tx.note.trim()}`.slice(0, width));
  }

  lines.push(sep);
  if (settings.receiptFooter.trim()) {
    lines.push(centerLine(settings.receiptFooter, width));
  }
  if (includeTextBrand) {
    lines.push(centerLine('Tera', width));
  }

  return lines.join('\n');
}

/** Konversi piksel RGBA ke perintah raster 1-bit ESC/POS (GS v 0) rata tengah dengan komposit putih & dithering. */
export function encodeRgbaToEscPosRaster(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  threshold = 170
): Uint8Array {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const widthBytes = Math.ceil(safeW / 8);

  const gray = new Float32Array(safeW * safeH);
  for (let i = 0; i < safeW * safeH; i++) {
    const idx = i * 4;
    const alpha = (rgba[idx + 3] ?? 0) / 255;
    const lum =
      0.299 * (rgba[idx] ?? 255) +
      0.587 * (rgba[idx + 1] ?? 255) +
      0.114 * (rgba[idx + 2] ?? 255);
    gray[i] = 255 * (1 - alpha) + lum * alpha;
  }

  const bitmap = new Uint8Array(widthBytes * safeH);
  for (let y = 0; y < safeH; y++) {
    for (let x = 0; x < safeW; x++) {
      const idx = y * safeW + x;
      const oldVal = gray[idx];
      const isBlack = oldVal < threshold;
      const newVal = isBlack ? 0 : 255;
      const err = oldVal - newVal;

      if (isBlack) {
        bitmap[y * widthBytes + (x >> 3)] |= 1 << (7 - (x & 7));
      }

      if (x + 1 < safeW) gray[idx + 1] += err * (7 / 16);
      if (y + 1 < safeH) {
        if (x > 0) gray[(y + 1) * safeW + (x - 1)] += err * (3 / 16);
        gray[(y + 1) * safeW + x] += err * (5 / 16);
        if (x + 1 < safeW) gray[(y + 1) * safeW + (x + 1)] += err * (1 / 16);
      }
    }
  }

  const header = [
    0x1b, 0x61, 0x01,
    0x1d, 0x76, 0x30, 0x00,
    widthBytes & 0xff,
    (widthBytes >> 8) & 0xff,
    safeH & 0xff,
    (safeH >> 8) & 0xff,
  ];
  const trailer = [0x0a, 0x1b, 0x61, 0x00];
  const out = new Uint8Array(header.length + bitmap.length + trailer.length);
  out.set(header, 0);
  out.set(bitmap, header.length);
  out.set(trailer, header.length + bitmap.length);
  return out;
}

export function buildEscPosBytes(
  tx: SaleTransaction,
  settings: StoreSettings,
  headerLogoRaster?: Uint8Array | null
): Uint8Array {
  const receipt = formatReceiptText(tx, settings, false) + '\n';
  const encoder = new TextEncoder();
  const body = encoder.encode(receipt);
  const feed = encoder.encode('\n\n\n');
  const logoBytes =
    headerLogoRaster && headerLogoRaster.length > 0 ? headerLogoRaster : null;
  // ESC @ (init), optional store logo raster, body UTF-8/ASCII, GS v 0 Tera logotype raster, feed & GS V 66 0 (partial cut)
  const init = new Uint8Array([0x1b, 0x40]);
  const cut = new Uint8Array([0x1d, 0x56, 0x42, 0x00]);
  const out = new Uint8Array(
    init.length +
      (logoBytes ? logoBytes.length : 0) +
      body.length +
      TERA_LOGOTYPE_ESCPOS_RASTER.length +
      feed.length +
      cut.length
  );
  let offset = 0;
  out.set(init, offset);
  offset += init.length;
  if (logoBytes) {
    out.set(logoBytes, offset);
    offset += logoBytes.length;
  }
  out.set(body, offset);
  offset += body.length;
  out.set(TERA_LOGOTYPE_ESCPOS_RASTER, offset);
  offset += TERA_LOGOTYPE_ESCPOS_RASTER.length;
  out.set(feed, offset);
  offset += feed.length;
  out.set(cut, offset);
  return out;
}

export function buildWhatsAppReceiptUrl(
  tx: SaleTransaction,
  settings: StoreSettings,
  phone?: string
): string {
  const itemLines = tx.items
    .map(
      (i) =>
        `- ${i.productName} (${formatNumber(i.qty)} ${i.unitName}${i.isWholesaleActive ? ' Grosir' : ''}) = ${formatRupiah(i.subtotal)}`
    )
    .join('\n');

  const parts = [
    `*${settings.storeName}*`,
    `Struk: ${tx.receiptNo}`,
    `Tanggal: ${formatDateTimeID(tx.createdAt)}`,
    '---',
    itemLines,
    '---',
    tx.wholesaleSavings > 0
      ? `Hemat Grosir: ${formatRupiah(tx.wholesaleSavings)}`
      : '',
    tx.discount > 0 ? `Diskon: -${formatRupiah(tx.discount)}` : '',
    `*Total: ${formatRupiah(tx.total)}*`,
    `Pembayaran: ${paymentMethodLabel(tx.paymentMethod)}`,
    tx.paymentMethod === 'cash'
      ? `Tunai: ${formatRupiah(tx.cashReceived)} | Kembali: ${formatRupiah(tx.changeAmount)}`
      : '',
    tx.customerName ? `Pelanggan: ${tx.customerName}` : '',
    settings.receiptFooter ? `\n${settings.receiptFooter}` : '',
  ].filter(Boolean);

  const sanitized = phone ? sanitizeIndoPhone(phone) : '';
  const text = encodeURIComponent(parts.join('\n'));
  return sanitized
    ? `https://wa.me/${sanitized}?text=${text}`
    : `https://wa.me/?text=${text}`;
}

export function buildWhatsAppKasbonUrl(
  customer: Customer,
  settings: StoreSettings
): string {
  const sanitized = sanitizeIndoPhone(customer.phone);
  const message = [
    `Halo ${customer.name},`,
    `Kami dari *${settings.storeName}* menginformasikan total catatan kasbon Anda saat ini sebesar *${formatRupiah(customer.debtBalance)}*.`,
    settings.bankInfo ? `Transfer bisa ke: ${settings.bankInfo}` : '',
    'Terima kasih atas kepercayaannya berbelanja di warung kami.',
  ]
    .filter(Boolean)
    .join('\n');
  const text = encodeURIComponent(message);
  return sanitized
    ? `https://wa.me/${sanitized}?text=${text}`
    : `https://wa.me/?text=${text}`;
}

export function isInReportRange(
  isoDate: string,
  range: ReportRange,
  now = new Date()
): boolean {
  if (range === 'all') return true;
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return false;

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  if (range === 'today') {
    return ts >= startOfToday && ts <= now.getTime() + 86_400_000;
  }
  const days = range === '7d' ? 6 : 29;
  const start = startOfToday - days * 86_400_000;
  return ts >= start;
}

export function computeReportStats(
  transactions: SaleTransaction[],
  products: Product[],
  customers: Customer[],
  range: ReportRange,
  now = new Date(),
  configuredCategories?: readonly string[]
): ReportStats {
  const byMethod: Record<PaymentMethod, { count: number; total: number }> = {
    cash: { count: 0, total: 0 },
    qris: { count: 0, total: 0 },
    transfer: { count: 0, total: 0 },
    kasbon: { count: 0, total: 0 },
  };

  const categoryOrder: string[] = [];
  const seenCats = new Set<string>();
  const registerCat = (cat: string) => {
    const clean = cat.trim();
    if (!clean || seenCats.has(clean)) return;
    seenCats.add(clean);
    categoryOrder.push(clean);
  };

  const baseCats =
    configuredCategories && configuredCategories.length > 0
      ? configuredCategories
      : PRODUCT_CATEGORIES;
  for (const cat of baseCats) registerCat(cat);

  const categoryTotals = new Map<ProductCategory, { revenue: number; profit: number }>();
  for (const cat of categoryOrder) {
    categoryTotals.set(cat, { revenue: 0, profit: 0 });
  }
  const productCategoryMap = new Map(products.map((p) => [p.id, p.category]));
  const fallbackCategory = categoryOrder[categoryOrder.length - 1] ?? 'Lainnya';

  let revenue = 0;
  let profit = 0;
  let txCount = 0;
  const topProductMap = new Map<string, TopProductStat>();

  for (const tx of transactions) {
    if (tx.voidedAt) continue;
    if (!isInReportRange(tx.createdAt, range, now)) continue;

    txCount += 1;
    revenue += tx.total;
    profit += tx.totalProfit;
    byMethod[tx.paymentMethod].count += 1;
    byMethod[tx.paymentMethod].total += tx.total;

    for (const item of tx.items) {
      const prev = topProductMap.get(item.productId) ?? {
        productId: item.productId,
        productName: item.productName,
        qtyBase: 0,
        revenue: 0,
        profit: 0,
      };
      prev.qtyBase = roundStock(prev.qtyBase + item.qty * item.multiplier);
      prev.revenue += item.subtotal;
      prev.profit += item.profit;
      topProductMap.set(item.productId, prev);

      const cat = productCategoryMap.get(item.productId) ?? fallbackCategory;
      registerCat(cat);
      const catBucket = categoryTotals.get(cat) ?? { revenue: 0, profit: 0 };
      catBucket.revenue += item.subtotal;
      catBucket.profit += item.profit;
      categoryTotals.set(cat, catBucket);
    }
  }

  const byCategory: CategoryReportStat[] = categoryOrder.map((cat) => {
    const val = categoryTotals.get(cat) ?? { revenue: 0, profit: 0 };
    return {
      category: cat,
      revenue: val.revenue,
      profit: val.profit,
    };
  });

  const topProducts = [...topProductMap.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const lowStockProducts = [...products]
    .filter((p) => p.stock <= Math.max(10, p.minStock))
    .sort((a, b) => a.stock - b.stock);

  const totalActiveDebt = customers.reduce(
    (sum, c) => sum + Math.max(0, c.debtBalance),
    0
  );

  return {
    revenue,
    profit,
    txCount,
    avgBasket: txCount > 0 ? roundMoney(revenue / txCount) : 0,
    totalActiveDebt,
    byMethod,
    byCategory,
    topProducts,
    lowStockProducts,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTransactionsCsv(transactions: SaleTransaction[]): string {
  const headers = [
    'No Struk',
    'Tanggal',
    'Metode Bayar',
    'Pelanggan',
    'Subtotal',
    'Hemat Grosir',
    'Diskon',
    'Total',
    'Laba',
    'Status',
    'Detail Barang',
  ];

  const rows = transactions.map((tx) => {
    const itemsSummary = tx.items
      .map((i) => `${i.productName} (${formatNumber(i.qty)} ${i.unitName})`)
      .join('; ');
    return [
      tx.receiptNo,
      formatDateTimeID(tx.createdAt),
      paymentMethodLabel(tx.paymentMethod),
      tx.customerName ?? '-',
      tx.subtotal,
      tx.wholesaleSavings,
      tx.discount,
      tx.total,
      tx.totalProfit,
      tx.voidedAt ? 'Dibatalkan' : 'Selesai',
      itemsSummary,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function validateBackupPayload(raw: unknown): raw is BackupPayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 2) return false;
  if (typeof obj.exportedAt !== 'string') return false;

  const settings = obj.settings as Record<string, unknown> | undefined;
  if (
    !settings ||
    typeof settings !== 'object' ||
    typeof settings.storeName !== 'string' ||
    typeof settings.deviceId !== 'string' ||
    (settings.printerWidth !== 58 && settings.printerWidth !== 80)
  ) {
    return false;
  }

  if (
    !Array.isArray(obj.products) ||
    !Array.isArray(obj.transactions) ||
    !Array.isArray(obj.customers) ||
    !Array.isArray(obj.kasbonEntries) ||
    !Array.isArray(obj.heldCarts)
  ) {
    return false;
  }

  for (const p of obj.products) {
    if (!p || typeof p !== 'object') return false;
    const prod = p as Record<string, unknown>;
    if (
      typeof prod.id !== 'string' ||
      typeof prod.name !== 'string' ||
      typeof prod.unit !== 'string' ||
      typeof prod.retailPrice !== 'number' ||
      typeof prod.costPrice !== 'number' ||
      typeof prod.stock !== 'number'
    ) {
      return false;
    }
  }

  for (const tx of obj.transactions) {
    if (!tx || typeof tx !== 'object') return false;
    const t = tx as Record<string, unknown>;
    if (
      typeof t.id !== 'string' ||
      typeof t.receiptNo !== 'string' ||
      typeof t.total !== 'number' ||
      !Array.isArray(t.items)
    ) {
      return false;
    }
  }

  for (const c of obj.customers) {
    if (!c || typeof c !== 'object') return false;
    const cust = c as Record<string, unknown>;
    if (
      typeof cust.id !== 'string' ||
      typeof cust.name !== 'string' ||
      typeof cust.debtBalance !== 'number'
    ) {
      return false;
    }
  }

  return true;
}

const CORPORATE_BRAND_RE =
  /^(?:pt|cv|ud|pd|fa|perum|koperasi)\.?\s|\b(?:tbk|persero|ltd|llc|inc|corp|corporation|sdn\.?\s*bhd|gmbh|group|industri|indonesia)\b/i;

export function parseOpenFoodFactsProduct(payload: unknown): {
  name?: string;
  imageUrl?: string;
} {
  if (!payload || typeof payload !== 'object') return {};
  const data = payload as {
    status?: unknown;
    product?: Record<string, unknown>;
  };
  if (data.status !== 1 || !data.product || typeof data.product !== 'object') {
    return {};
  }

  const rawNameSource =
    typeof data.product.product_name_id === 'string' &&
    data.product.product_name_id.trim()
      ? data.product.product_name_id
      : typeof data.product.product_name === 'string'
        ? data.product.product_name
        : '';
  const rawName = rawNameSource
    .trim()
    .replace(/^(?:pt|cv|ud|pd)\.?\s+[^,-–—|:]+[-–—,|:]\s*/i, '')
    .trim();

  const cleanBrands =
    typeof data.product.brands === 'string'
      ? data.product.brands
          .split(/[,;]/)
          .map((b) => b.trim())
          .filter((b) => b.length > 0 && !CORPORATE_BRAND_RE.test(b))
      : [];

  let name: string | undefined;
  if (rawName) {
    const lowerRaw = rawName.toLowerCase();
    const hasBrand = cleanBrands.some((b) => lowerRaw.includes(b.toLowerCase()));
    if (hasBrand || cleanBrands.length === 0) {
      name = rawName;
    } else {
      name = `${cleanBrands[0]} ${rawName}`;
    }
  } else if (cleanBrands.length > 0) {
    name = cleanBrands[0];
  }

  const imageFields = [
    data.product.image_front_url,
    data.product.image_url,
    data.product.image_front_small_url,
    data.product.image_small_url,
  ];

  const officialHostRe =
    /^([a-z0-9-]+\.)?open(?:food|products|beauty)facts\.org$/i;

  let imageUrl: string | undefined;
  for (const candidate of imageFields) {
    if (typeof candidate !== 'string') continue;
    const trimmed = candidate.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' && officialHostRe.test(parsed.hostname)) {
        imageUrl = parsed.toString();
        break;
      }
    } catch {
      // Ignore malformed URLs
    }
  }

  return { name, imageUrl };
}

export function mergeBarcodeLookupResults(
  results: ReadonlyArray<{ name?: string; imageUrl?: string }>
): { name?: string; imageUrl?: string } {
  let name: string | undefined;
  let imageUrl: string | undefined;
  for (const item of results) {
    if (!name && item.name?.trim()) {
      name = item.name.trim();
    }
    if (!imageUrl && item.imageUrl?.trim()) {
      imageUrl = item.imageUrl.trim();
    }
    if (name && imageUrl) break;
  }
  return { name, imageUrl };
}

/** Hitung ukuran kotak scan agar pas di viewport kamera yang terpotong rapi dan tetap >= 50px untuk html5-qrcode. */
export function computeScannerBox(
  viewfinderWidth: number,
  viewfinderHeight: number,
  viewportHeight: number
): { width: number; height: number } {
  const safeVw = Math.max(50, Math.floor(viewfinderWidth));
  const safeVh = Math.max(50, Math.floor(viewfinderHeight));
  const visibleH = Math.max(
    50,
    Math.min(safeVh, Math.floor(viewportHeight || safeVh))
  );
  const maxW = Math.max(50, safeVw - 24);
  const maxH = Math.max(50, visibleH - 24);
  const width = Math.min(
    safeVw,
    Math.max(50, Math.min(260, Math.floor(safeVw * 0.78), maxW))
  );
  const height = Math.min(
    safeVh,
    Math.max(50, Math.min(136, Math.floor(visibleH * 0.62), maxH))
  );
  return { width, height };
}

/** Hasilkan opsi pecahan tunai pintar (> total) agar kasir tidak perlu ketik nominal manual. */
export function buildQuickCashOptions(total: number, maxCount = 7): number[] {
  const safeTotal = roundMoney(Number.isFinite(total) ? total : 0);
  if (safeTotal <= 0) return [];

  const candidates = new Set<number>();
  for (const step of [5000, 10000, 20000, 50000, 100000]) {
    const rounded = Math.ceil(safeTotal / step) * step;
    if (rounded > safeTotal) candidates.add(rounded);
  }
  for (const bill of [2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000]) {
    if (bill > safeTotal) candidates.add(bill);
  }
  if (candidates.size < 3) {
    const next100k = Math.ceil((safeTotal + 1) / 100000) * 100000;
    candidates.add(next100k);
    candidates.add(next100k + 50000);
    candidates.add(next100k + 100000);
  }

  return Array.from(candidates)
    .filter((v) => v > safeTotal)
    .sort((a, b) => a - b)
    .slice(0, maxCount);
}

export interface BankAccountEntry {
  provider: string;
  accountNumber: string;
  accountHolder: string;
}

/** Parse string daftar rekening/e-wallet (`Provider Nomor a.n. Nama • ...`) menjadi entri terstruktur. */
export function parseBankAccounts(raw: string): BankAccountEntry[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/\r?\n|\s*[•|;]\s*/)
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const [headRaw, holderRaw] = segment.split(/\s+a\.?n\.?\s+/i);
      const head = (headRaw || '').trim();
      const accountHolder = (holderRaw || '').trim();
      const match = head.match(/^(.+?)\s+([0-9][0-9\- ]{4,})$/);
      if (match) {
        return {
          provider: match[1].trim(),
          accountNumber: match[2].trim(),
          accountHolder,
        };
      }
      return { provider: head, accountNumber: '', accountHolder };
    });
}

/** Gabungkan daftar rekening/e-wallet terstruktur kembali ke format string `bankInfo`. */
export function serializeBankAccounts(
  accounts: ReadonlyArray<BankAccountEntry>
): string {
  return accounts
    .map((acc) => {
      const provider = acc.provider.trim();
      const num = acc.accountNumber.trim();
      const holder = acc.accountHolder.trim();
      if (!provider && !num && !holder) return '';
      const head = [provider, num].filter(Boolean).join(' ');
      return holder ? `${head} a.n. ${holder}`.trim() : head;
    })
    .filter(Boolean)
    .join(' • ');
}
