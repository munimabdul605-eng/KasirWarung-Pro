import Dexie, { type Table } from 'dexie';
import {
  createDefaultSettings,
  SEED_CUSTOMERS,
  SEED_KASBON_ENTRIES,
  SEED_PRODUCTS,
  WARUNG_FEATURES,
} from './data/seed.ts';
import { restoreStockForVoid, roundMoney, roundStock } from './core/pos.ts';
import {
  PRODUCT_CATEGORIES,
  type BackupPayload,
  type Customer,
  type HeldCart,
  type KasbonEntry,
  type Product,
  type SaleTransaction,
  type StoreSettings,
} from './types.ts';

type SettingsRecord = StoreSettings & { id: string };

class KasirWarungDB extends Dexie {
  products!: Table<Product, string>;
  transactions!: Table<SaleTransaction, string>;
  customers!: Table<Customer, string>;
  kasbonEntries!: Table<KasbonEntry, string>;
  heldCarts!: Table<HeldCart, string>;
  settings!: Table<SettingsRecord, string>;

  constructor() {
    super('kasirwarung_pro_v2');
    this.version(1).stores({
      products: 'id, barcode, category, name',
      transactions: 'id, receiptNo, createdAt, paymentMethod',
      customers: 'id, name',
      kasbonEntries: 'id, customerId, createdAt',
      heldCarts: 'id, createdAt',
      settings: 'id',
    });
  }
}

export interface AppDatabaseSnapshot {
  products: Product[];
  transactions: SaleTransaction[];
  customers: Customer[];
  kasbonEntries: KasbonEntry[];
  heldCarts: HeldCart[];
  settings: StoreSettings;
}

const FALLBACK_KEY = 'kw_pro_fallback_v2';
let useLocalStorageFallback = false;
let dbInstance: KasirWarungDB | null = null;

function getDb(): KasirWarungDB {
  if (!dbInstance) {
    dbInstance = new KasirWarungDB();
  }
  return dbInstance;
}

const LEGACY_SEED_BARCODES: Record<string, string> = {
  '8996001354018': '8996001600146',
  '8991001000028': '8992628020152',
  '8991001000042': '8995177102058',
  '8991002101014': '8991002135376',
  '089686598216': '0089686598056',
  '8998009010101': '8998009011214',
  '8999999002015': '8999999001247',
  '8999999501013': '8700216691840',
  '8999999036010': '8999999100506',
};

function normalizeSettings(raw?: Partial<StoreSettings>): StoreSettings {
  const defaults = createDefaultSettings();
  const isDifferentMode =
    Boolean(raw?.businessType && raw.businessType !== 'warung');
  const cleanCats = Array.isArray(raw?.categories)
    ? raw.categories.map((c) => String(c).trim()).filter(Boolean)
    : [];
  const categories =
    !isDifferentMode && cleanCats.length > 0
      ? cleanCats
      : [...PRODUCT_CATEGORIES];
  return {
    storeName: raw?.storeName ?? defaults.storeName,
    storeAddress: raw?.storeAddress ?? defaults.storeAddress,
    storePhone: raw?.storePhone ?? defaults.storePhone,
    bankInfo: raw?.bankInfo ?? defaults.bankInfo,
    receiptFooter: raw?.receiptFooter ?? defaults.receiptFooter,
    qrisImageUrl: raw?.qrisImageUrl ?? '',
    storeLogoUrl: raw?.storeLogoUrl ?? '',
    showLogoOnReceipt: raw?.showLogoOnReceipt ?? false,
    printerWidth: raw?.printerWidth === 80 ? 80 : 58,
    deviceId: raw?.deviceId || defaults.deviceId,
    license:
      raw?.license && typeof raw.license === 'object' && raw.license.code
        ? {
            code: String(raw.license.code).trim().toUpperCase(),
            deviceId: String(raw.license.deviceId || raw?.deviceId || '')
              .trim()
              .toUpperCase(),
            buyerName:
              typeof raw.license.buyerName === 'string'
                ? raw.license.buyerName.trim()
                : undefined,
            maxDevice:
              Number(raw.license.maxDevice) >= 1
                ? Math.floor(Number(raw.license.maxDevice))
                : 2,
            activeCount:
              Number(raw.license.activeCount) >= 1
                ? Math.floor(Number(raw.license.activeCount))
                : 1,
            activatedAt:
              typeof raw.license.activatedAt === 'string'
                ? raw.license.activatedAt
                : new Date().toISOString(),
            lastVerifiedAt:
              typeof raw.license.lastVerifiedAt === 'string'
                ? raw.license.lastVerifiedAt
                : new Date().toISOString(),
          }
        : null,
    soundEnabled: raw?.soundEnabled ?? true,
    businessType: 'warung',
    categories,
    features: { ...WARUNG_FEATURES },
  };
}

const OFFICIAL_IMAGE_JPG_RE =
  /^\.\/assets\/products\/(indomie|aqua|teh-pucuk|minyak-goreng|gula-pasir|kopi|snack|susu-uht|sabun|deterjen|kecap)\.png$/i;

function migrateLegacyProduct(p: Product): Product | null {
  const nextUrl = OFFICIAL_IMAGE_JPG_RE.test(p.imageUrl)
    ? p.imageUrl.replace(/\.png$/i, '.jpg')
    : p.imageUrl;
  const nextBarcode = LEGACY_SEED_BARCODES[p.barcode] ?? p.barcode;
  if (nextUrl === p.imageUrl && nextBarcode === p.barcode) {
    return null;
  }
  return { ...p, imageUrl: nextUrl, barcode: nextBarcode };
}

function readFallback(): AppDatabaseSnapshot {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDatabaseSnapshot;
      let changed =
        parsed.settings?.businessType !== 'warung' ||
        Boolean(parsed.settings?.features?.orderNote) ||
        !parsed.settings?.features;
      parsed.settings = normalizeSettings(parsed.settings);
      parsed.products = parsed.products.map((p) => {
        const migrated = migrateLegacyProduct(p);
        if (!migrated) return p;
        changed = true;
        return migrated;
      });
      if (changed) writeFallback(parsed);
      return parsed;
    }
  } catch {
    // Ignore parse error and re-seed
  }
  const initial: AppDatabaseSnapshot = {
    products: structuredClone(SEED_PRODUCTS),
    transactions: [],
    customers: structuredClone(SEED_CUSTOMERS),
    kasbonEntries: structuredClone(SEED_KASBON_ENTRIES),
    heldCarts: [],
    settings: createDefaultSettings(),
  };
  writeFallback(initial);
  return initial;
}

function writeFallback(snap: AppDatabaseSnapshot): void {
  localStorage.setItem(FALLBACK_KEY, JSON.stringify(snap));
}

function sortSnapshot(snap: AppDatabaseSnapshot): AppDatabaseSnapshot {
  return {
    products: [...snap.products].sort((a, b) => a.name.localeCompare(b.name, 'id')),
    transactions: [...snap.transactions].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    ),
    customers: [...snap.customers].sort((a, b) => a.name.localeCompare(b.name, 'id')),
    kasbonEntries: [...snap.kasbonEntries].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    ),
    heldCarts: [...snap.heldCarts].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    ),
    settings: snap.settings,
  };
}

async function seedDexie(
  db: KasirWarungDB,
  preserved?: { deviceId?: string; license?: StoreSettings['license'] }
): Promise<void> {
  const defaultSettings = createDefaultSettings();
  if (preserved?.deviceId) {
    defaultSettings.deviceId = preserved.deviceId;
  }
  if (preserved?.license) {
    defaultSettings.license = preserved.license;
  }
  await db.transaction(
    'rw',
    [db.products, db.customers, db.kasbonEntries, db.settings],
    async () => {
      await db.products.bulkPut(SEED_PRODUCTS);
      await db.customers.bulkPut(SEED_CUSTOMERS);
      await db.kasbonEntries.bulkPut(SEED_KASBON_ENTRIES);
      await db.settings.put({ id: 'main', ...defaultSettings });
    }
  );
}

async function readDexieSnapshot(db: KasirWarungDB): Promise<AppDatabaseSnapshot> {
  const [products, transactions, customers, kasbonEntries, heldCarts, settingsRec] =
    await Promise.all([
      db.products.toArray(),
      db.transactions.toArray(),
      db.customers.toArray(),
      db.kasbonEntries.toArray(),
      db.heldCarts.toArray(),
      db.settings.get('main'),
    ]);

  const settings = normalizeSettings(settingsRec);

  return sortSnapshot({
    products,
    transactions,
    customers,
    kasbonEntries,
    heldCarts,
    settings,
  });
}

export async function initAndLoadStore(): Promise<AppDatabaseSnapshot> {
  if (useLocalStorageFallback) {
    return sortSnapshot(readFallback());
  }
  try {
    const db = getDb();
    await db.open();
    const [settingsRec, prodCount] = await Promise.all([
      db.settings.get('main'),
      db.products.count(),
    ]);
    if (!settingsRec && prodCount === 0) {
      await seedDexie(db);
    } else {
      if (
        settingsRec &&
        (settingsRec.businessType !== 'warung' || settingsRec.features?.orderNote)
      ) {
        await db.settings.put({ id: 'main', ...normalizeSettings(settingsRec) });
      }
      if (prodCount > 0) {
        const existing = await db.products.toArray();
        const migrated = existing.flatMap((p) => {
          const next = migrateLegacyProduct(p);
          return next ? [next] : [];
        });
        if (migrated.length > 0) {
          await db.products.bulkPut(migrated);
        }
      }
    }
    return await readDexieSnapshot(db);
  } catch {
    useLocalStorageFallback = true;
    return sortSnapshot(readFallback());
  }
}

export async function upsertProduct(product: Product): Promise<void> {
  if (useLocalStorageFallback) {
    const snap = readFallback();
    const idx = snap.products.findIndex((p) => p.id === product.id);
    if (idx === -1) snap.products.push(product);
    else snap.products[idx] = product;
    writeFallback(snap);
    return;
  }
  await getDb().products.put(product);
}

export async function toggleProductFavorite(productId: string): Promise<void> {
  if (useLocalStorageFallback) {
    const snap = readFallback();
    snap.products = snap.products.map((p) =>
      p.id === productId ? { ...p, isFavorite: !p.isFavorite } : p
    );
    writeFallback(snap);
    return;
  }
  const db = getDb();
  const prod = await db.products.get(productId);
  if (prod) {
    await db.products.update(productId, { isFavorite: !prod.isFavorite });
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  if (useLocalStorageFallback) {
    const snap = readFallback();
    snap.products = snap.products.filter((p) => p.id !== productId);
    writeFallback(snap);
    return;
  }
  await getDb().products.delete(productId);
}

export async function adjustProductStock(
  productId: string,
  delta: number
): Promise<void> {
  if (useLocalStorageFallback) {
    const snap = readFallback();
    snap.products = snap.products.map((p) =>
      p.id === productId
        ? { ...p, stock: roundStock(p.stock + delta), updatedAt: new Date().toISOString() }
        : p
    );
    writeFallback(snap);
    return;
  }
  const db = getDb();
  const existing = await db.products.get(productId);
  if (!existing) return;
  await db.products.put({
    ...existing,
    stock: roundStock(existing.stock + delta),
    updatedAt: new Date().toISOString(),
  });
}

export async function commitSale(
  sale: SaleTransaction,
  updatedProducts: Product[],
  kasbonEntry?: KasbonEntry,
  updatedCustomer?: Customer
): Promise<void> {
  if (useLocalStorageFallback) {
    const snap = readFallback();
    snap.transactions.unshift(sale);
    const updatedMap = new Map(updatedProducts.map((p) => [p.id, p]));
    snap.products = snap.products.map((p) => updatedMap.get(p.id) ?? p);
    if (kasbonEntry) snap.kasbonEntries.unshift(kasbonEntry);
    if (updatedCustomer) {
      const idx = snap.customers.findIndex((c) => c.id === updatedCustomer.id);
      if (idx === -1) snap.customers.push(updatedCustomer);
      else snap.customers[idx] = updatedCustomer;
    }
    writeFallback(snap);
    return;
  }

  const db = getDb();
  await db.transaction(
    'rw',
    [db.transactions, db.products, db.customers, db.kasbonEntries],
    async () => {
      await db.transactions.put(sale);
      await db.products.bulkPut(updatedProducts);
      if (kasbonEntry) await db.kasbonEntries.put(kasbonEntry);
      if (updatedCustomer) await db.customers.put(updatedCustomer);
    }
  );
}

export async function voidSale(txId: string): Promise<void> {
  const now = new Date().toISOString();
  if (useLocalStorageFallback) {
    const snap = readFallback();
    const sale = snap.transactions.find((t) => t.id === txId);
    if (!sale || sale.voidedAt) return;
    sale.voidedAt = now;
    snap.products = restoreStockForVoid(snap.products, sale.items, now);
    if (sale.paymentMethod === 'kasbon' && sale.customerId) {
      snap.customers = snap.customers.map((c) =>
        c.id === sale.customerId
          ? {
              ...c,
              debtBalance: Math.max(0, roundMoney(c.debtBalance - sale.total)),
              updatedAt: now,
            }
          : c
      );
      snap.kasbonEntries.unshift({
        id: `kasbon-void-${crypto.randomUUID()}`,
        customerId: sale.customerId,
        type: 'void',
        amount: sale.total,
        receiptNo: sale.receiptNo,
        note: `Pembatalan struk ${sale.receiptNo}`,
        createdAt: now,
      });
    }
    writeFallback(snap);
    return;
  }

  const db = getDb();
  await db.transaction(
    'rw',
    [db.transactions, db.products, db.customers, db.kasbonEntries],
    async () => {
      const sale = await db.transactions.get(txId);
      if (!sale || sale.voidedAt) return;
      const allProducts = await db.products.toArray();
      const restored = restoreStockForVoid(allProducts, sale.items, now);
      await db.products.bulkPut(restored);
      await db.transactions.put({ ...sale, voidedAt: now });

      if (sale.paymentMethod === 'kasbon' && sale.customerId) {
        const cust = await db.customers.get(sale.customerId);
        if (cust) {
          await db.customers.put({
            ...cust,
            debtBalance: Math.max(0, roundMoney(cust.debtBalance - sale.total)),
            updatedAt: now,
          });
        }
        await db.kasbonEntries.put({
          id: `kasbon-void-${crypto.randomUUID()}`,
          customerId: sale.customerId,
          type: 'void',
          amount: sale.total,
          receiptNo: sale.receiptNo,
          note: `Pembatalan struk ${sale.receiptNo}`,
          createdAt: now,
        });
      }
    }
  );
}

export async function upsertCustomer(customer: Customer): Promise<void> {
  if (useLocalStorageFallback) {
    const snap = readFallback();
    const idx = snap.customers.findIndex((c) => c.id === customer.id);
    if (idx === -1) snap.customers.push(customer);
    else snap.customers[idx] = customer;
    writeFallback(snap);
    return;
  }
  await getDb().customers.put(customer);
}

export async function recordKasbonPayment(
  customerId: string,
  amount: number,
  note: string
): Promise<void> {
  const safeAmount = roundMoney(amount);
  if (safeAmount <= 0) {
    throw new Error('Nominal pembayaran harus lebih dari 0.');
  }
  const now = new Date().toISOString();

  if (useLocalStorageFallback) {
    const snap = readFallback();
    const cust = snap.customers.find((c) => c.id === customerId);
    if (!cust) throw new Error('Pelanggan tidak ditemukan.');
    const applied = Math.min(safeAmount, Math.max(0, cust.debtBalance));
    cust.debtBalance = Math.max(0, roundMoney(cust.debtBalance - applied));
    cust.updatedAt = now;
    snap.kasbonEntries.unshift({
      id: `kasbon-pay-${crypto.randomUUID()}`,
      customerId,
      type: 'payment',
      amount: applied,
      note: note.trim() || 'Pembayaran kasbon',
      createdAt: now,
    });
    writeFallback(snap);
    return;
  }

  const db = getDb();
  await db.transaction('rw', [db.customers, db.kasbonEntries], async () => {
    const cust = await db.customers.get(customerId);
    if (!cust) throw new Error('Pelanggan tidak ditemukan.');
    const applied = Math.min(safeAmount, Math.max(0, cust.debtBalance));
    await db.customers.put({
      ...cust,
      debtBalance: Math.max(0, roundMoney(cust.debtBalance - applied)),
      updatedAt: now,
    });
    await db.kasbonEntries.put({
      id: `kasbon-pay-${crypto.randomUUID()}`,
      customerId,
      type: 'payment',
      amount: applied,
      note: note.trim() || 'Pembayaran kasbon',
      createdAt: now,
    });
  });
}

export async function saveHeldCart(held: HeldCart): Promise<void> {
  if (useLocalStorageFallback) {
    const snap = readFallback();
    snap.heldCarts.unshift(held);
    writeFallback(snap);
    return;
  }
  await getDb().heldCarts.put(held);
}

export async function deleteHeldCart(id: string): Promise<void> {
  if (useLocalStorageFallback) {
    const snap = readFallback();
    snap.heldCarts = snap.heldCarts.filter((h) => h.id !== id);
    writeFallback(snap);
    return;
  }
  await getDb().heldCarts.delete(id);
}

export async function saveSettings(settings: StoreSettings): Promise<void> {
  if (useLocalStorageFallback) {
    const snap = readFallback();
    snap.settings = settings;
    writeFallback(snap);
    return;
  }
  await getDb().settings.put({ id: 'main', ...settings });
}

export async function exportBackupData(): Promise<BackupPayload> {
  const snap = await initAndLoadStore();
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    settings: snap.settings,
    products: snap.products,
    transactions: snap.transactions,
    customers: snap.customers,
    kasbonEntries: snap.kasbonEntries,
    heldCarts: snap.heldCarts,
  };
}

export async function restoreBackupData(payload: BackupPayload): Promise<void> {
  const normalizedSettings = normalizeSettings(payload.settings);
  if (useLocalStorageFallback) {
    writeFallback({
      products: payload.products,
      transactions: payload.transactions,
      customers: payload.customers,
      kasbonEntries: payload.kasbonEntries,
      heldCarts: payload.heldCarts,
      settings: normalizedSettings,
    });
    return;
  }

  const db = getDb();
  await db.transaction(
    'rw',
    [
      db.products,
      db.transactions,
      db.customers,
      db.kasbonEntries,
      db.heldCarts,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.products.clear(),
        db.transactions.clear(),
        db.customers.clear(),
        db.kasbonEntries.clear(),
        db.heldCarts.clear(),
        db.settings.clear(),
      ]);
      await db.products.bulkPut(payload.products);
      await db.transactions.bulkPut(payload.transactions);
      await db.customers.bulkPut(payload.customers);
      await db.kasbonEntries.bulkPut(payload.kasbonEntries);
      await db.heldCarts.bulkPut(payload.heldCarts);
      await db.settings.put({ id: 'main', ...normalizedSettings });
    }
  );
}

export type ClearDataScope = 'operations' | 'all';

export async function clearStoreData(scope: ClearDataScope): Promise<void> {
  if (useLocalStorageFallback) {
    const snap = readFallback();
    writeFallback({
      products: scope === 'all' ? [] : snap.products,
      transactions: [],
      customers: [],
      kasbonEntries: [],
      heldCarts: [],
      settings: snap.settings,
    });
    return;
  }

  const db = getDb();
  await db.transaction(
    'rw',
    [
      db.products,
      db.transactions,
      db.customers,
      db.kasbonEntries,
      db.heldCarts,
      db.settings,
    ],
    async () => {
      const existingSettings = await db.settings.get('main');
      await Promise.all([
        scope === 'all' ? db.products.clear() : Promise.resolve(),
        db.transactions.clear(),
        db.customers.clear(),
        db.kasbonEntries.clear(),
        db.heldCarts.clear(),
      ]);
      // Pastikan settings record tetap ada agar initAndLoadStore tidak re-seed data demo saat reload
      if (!existingSettings) {
        await db.settings.put({ id: 'main', ...normalizeSettings(existingSettings) });
      }
    }
  );
}

export async function resetDemoData(): Promise<void> {
  if (useLocalStorageFallback) {
    const prev = readFallback().settings;
    localStorage.removeItem(FALLBACK_KEY);
    const fresh = readFallback();
    writeFallback({
      ...fresh,
      settings: {
        ...fresh.settings,
        deviceId: prev.deviceId,
        license: prev.license ?? null,
      },
    });
    return;
  }

  const db = getDb();
  let preserved: { deviceId?: string; license?: StoreSettings['license'] } | undefined;
  await db.transaction(
    'rw',
    [
      db.products,
      db.transactions,
      db.customers,
      db.kasbonEntries,
      db.heldCarts,
      db.settings,
    ],
    async () => {
      const prevSettings = await db.settings.get('main');
      preserved = prevSettings
        ? { deviceId: prevSettings.deviceId, license: prevSettings.license ?? null }
        : undefined;
      await Promise.all([
        db.products.clear(),
        db.transactions.clear(),
        db.customers.clear(),
        db.kasbonEntries.clear(),
        db.heldCarts.clear(),
        db.settings.clear(),
      ]);
    }
  );
  await seedDexie(db, preserved);
}
