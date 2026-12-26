import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activateLicenseOnline,
  isLocalLicenseValidForDevice,
  isValidTeraCodeFormat,
  verifyLicenseOnline,
} from '../src/core/license.ts';
import {
  bytesToBase64,
  sanitizeExportFilename,
} from '../src/core/nativeBridge.ts';
import {
  buildEscPosBytes,
  buildQuickCashOptions,
  buildSaleItems,
  buildTransactionsCsv,
  buildWhatsAppKasbonUrl,
  buildWhatsAppReceiptUrl,
  calculateCartSummary,
  computeReportStats,
  computeScannerBox,
  deductStockForSale,
  encodeRgbaToEscPosRaster,
  formatNominalInput,
  formatReceiptText,
  generateDeviceId,
  generateReceiptNo,
  mergeBarcodeLookupResults,
  parseBankAccounts,
  parseNominalInput,
  parseOpenFoodFactsProduct,
  resolveItemPricing,
  restoreStockForVoid,
  sanitizeIndoPhone,
  serializeBankAccounts,
  validateBackupPayload,
  validateCheckout,
} from '../src/core/pos.ts';
import {
  DEFAULT_SETTINGS,
  SEED_CUSTOMERS,
  SEED_PRODUCTS,
} from '../src/data/seed.ts';
import type { Product, SaleTransaction } from '../src/types.ts';

function getProduct(id: string): Product {
  const found = SEED_PRODUCTS.find((p) => p.id === id);
  assert.ok(found, `Seed product ${id} should exist`);
  return structuredClone(found);
}

test('resolveItemPricing: retail vs automatic wholesale qty & wholesale mode', () => {
  const indomie = getProduct('prod-indomie-goreng');

  const retail = resolveItemPricing(indomie, 'base', 4, 'retail');
  assert.equal(retail.unitPrice, 3500);
  assert.equal(retail.normalUnitPrice, 3500);
  assert.equal(retail.savings, 0);
  assert.equal(retail.isWholesaleActive, false);

  const qtyTriggered = resolveItemPricing(indomie, 'base', 5, 'retail');
  assert.equal(qtyTriggered.unitPrice, 3100);
  assert.equal(qtyTriggered.normalUnitPrice, 3500);
  assert.equal(qtyTriggered.subtotal, 15500);
  assert.equal(qtyTriggered.savings, 2000);
  assert.equal(qtyTriggered.isWholesaleActive, true);

  const modeTriggered = resolveItemPricing(indomie, 'base', 1, 'wholesale');
  assert.equal(modeTriggered.unitPrice, 3100);
  assert.equal(modeTriggered.isWholesaleActive, true);
  assert.equal(modeTriggered.savings, 400);
});

test('resolveItemPricing: pack pricing & multiplier savings', () => {
  const indomie = getProduct('prod-indomie-goreng');
  const dus = resolveItemPricing(indomie, 'pack', 2, 'retail');
  assert.equal(dus.unitName, 'Dus');
  assert.equal(dus.multiplier, 40);
  assert.equal(dus.unitPrice, 120000);
  assert.equal(dus.normalUnitPrice, 140000);
  assert.equal(dus.subtotal, 240000);
  assert.equal(dus.savings, 40000);
  assert.equal(dus.isWholesaleActive, true);
});

test('calculateCartSummary: aggregates wholesale savings and clamps discount', () => {
  const productMap = new Map(SEED_PRODUCTS.map((p) => [p.id, p]));
  const items = buildSaleItems(
    [{ productId: 'prod-indomie-goreng', unitMode: 'base', qty: 5 }],
    productMap,
    'retail'
  );
  const summary = calculateCartSummary(items, 50000);
  assert.equal(summary.subtotal, 15500);
  assert.equal(summary.wholesaleSavings, 2000);
  assert.equal(summary.discount, 15500);
  assert.equal(summary.total, 0);
  assert.equal(summary.totalSavings, 17500);
});

test('deductStockForSale & restoreStockForVoid: decimal stock precision without drift', () => {
  const beras = getProduct('prod-beras-ramos');
  beras.stock = 10.5;
  const productMap = new Map([[beras.id, beras]]);

  const saleItems = buildSaleItems(
    [{ productId: beras.id, unitMode: 'base', qty: 1.25 }],
    productMap,
    'retail'
  );

  const afterSale = deductStockForSale([beras], saleItems, '2026-12-25T10:00:00Z');
  assert.equal(afterSale[0].stock, 9.25);

  const afterVoid = restoreStockForVoid(afterSale, saleItems, '2026-12-25T10:05:00Z');
  assert.equal(afterVoid[0].stock, 10.5);
});

test('validateCheckout: enforces non-empty cart, cash sufficiency, and kasbon customer', () => {
  assert.equal(
    validateCheckout({
      cart: [],
      products: SEED_PRODUCTS,
      priceMode: 'retail',
      paymentMethod: 'cash',
      discount: 0,
      cashReceived: 0,
    }).ok,
    false
  );

  assert.equal(
    validateCheckout({
      cart: [{ productId: 'prod-indomie-goreng', unitMode: 'base', qty: 2 }],
      products: SEED_PRODUCTS,
      priceMode: 'retail',
      paymentMethod: 'cash',
      discount: 0,
      cashReceived: 5000,
    }).ok,
    false
  );

  assert.equal(
    validateCheckout({
      cart: [{ productId: 'prod-indomie-goreng', unitMode: 'base', qty: 2 }],
      products: SEED_PRODUCTS,
      priceMode: 'retail',
      paymentMethod: 'kasbon',
      discount: 0,
      cashReceived: 0,
      customerName: '   ',
    }).ok,
    false
  );

  const overStock = validateCheckout({
    cart: [{ productId: 'prod-indomie-goreng', unitMode: 'pack', qty: 10 }],
    products: SEED_PRODUCTS,
    priceMode: 'retail',
    paymentMethod: 'qris',
    discount: 0,
    cashReceived: 0,
  });
  assert.equal(overStock.ok, true);
  assert.ok(overStock.warnings.length > 0);
});

test('generateReceiptNo & generateDeviceId format', () => {
  const date = new Date('2026-12-25T11:00:00+07:00');
  assert.equal(generateReceiptNo([], date), 'KW-20261225-0001');

  const existing: SaleTransaction[] = [
    {
      id: 'tx-1',
      receiptNo: 'KW-20261225-0003',
      createdAt: date.toISOString(),
      items: [],
      subtotal: 0,
      wholesaleSavings: 0,
      discount: 0,
      total: 0,
      totalProfit: 0,
      paymentMethod: 'cash',
      cashReceived: 0,
      changeAmount: 0,
    },
  ];
  assert.equal(generateReceiptNo(existing, date), 'KW-20261225-0004');
  assert.match(generateDeviceId(), /^KW-[A-Z2-9]{6}$/);
});

test('formatReceiptText & buildEscPosBytes: 58mm/80mm widths and ESC/POS header', () => {
  const productMap = new Map(SEED_PRODUCTS.map((p) => [p.id, p]));
  const items = buildSaleItems(
    [{ productId: 'prod-indomie-goreng', unitMode: 'base', qty: 5 }],
    productMap,
    'retail'
  );
  const tx: SaleTransaction = {
    id: 'tx-r',
    receiptNo: 'KW-20261225-0001',
    createdAt: '2026-12-25T04:00:00.000Z',
    items,
    subtotal: 15500,
    wholesaleSavings: 2000,
    discount: 0,
    total: 15500,
    totalProfit: 1750,
    paymentMethod: 'cash',
    cashReceived: 20000,
    changeAmount: 4500,
  };

  const text58 = formatReceiptText(tx, { ...DEFAULT_SETTINGS, printerWidth: 58 });
  for (const line of text58.split('\n')) {
    assert.ok(line.length <= 32, `58mm line too long: ${line}`);
  }
  assert.match(text58, /\(Grosir\)/);
  assert.equal(text58.trimEnd().endsWith('Tera'), true);

  const textNoBrand = formatReceiptText(
    tx,
    { ...DEFAULT_SETTINGS, printerWidth: 58 },
    false
  );
  assert.equal(textNoBrand.trimEnd().endsWith('Tera'), false);

  const text80 = formatReceiptText(tx, { ...DEFAULT_SETTINGS, printerWidth: 80 });
  for (const line of text80.split('\n')) {
    assert.ok(line.length <= 48, `80mm line too long: ${line}`);
  }

  const bytes = buildEscPosBytes(tx, DEFAULT_SETTINGS);
  assert.equal(bytes[0], 0x1b);
  assert.equal(bytes[1], 0x40);
  assert.equal(bytes[bytes.length - 4], 0x1d);
  assert.equal(bytes[bytes.length - 3], 0x56);

  // Verify GS v 0 raster logotype header + non-zero bitmap payload are embedded
  let gsVIdx = -1;
  for (let i = 0; i <= bytes.length - 6; i++) {
    if (
      bytes[i] === 0x1d &&
      bytes[i + 1] === 0x76 &&
      bytes[i + 2] === 0x30 &&
      bytes[i + 3] === 0x00 &&
      bytes[i + 4] === 16 &&
      bytes[i + 5] === 0
    ) {
      gsVIdx = i;
      break;
    }
  }
  assert.ok(gsVIdx > 0, 'ESC/POS bytes should include GS v 0 raster command');
  const bitmapSlice = bytes.slice(gsVIdx + 8, gsVIdx + 8 + 16 * 10);
  assert.ok(
    bitmapSlice.some((b) => b !== 0),
    'Embedded Tera logotype raster bitmap should contain non-zero pixels'
  );
});

test('encodeRgbaToEscPosRaster & buildEscPosBytes: embeds store logo raster at top when provided', () => {
  // 16x2 RGBA: left 8px opaque black, right 8px transparent
  const rgba = new Uint8ClampedArray(16 * 2 * 4);
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 8; x++) {
      const idx = (y * 16 + x) * 4;
      rgba[idx] = 0;
      rgba[idx + 1] = 0;
      rgba[idx + 2] = 0;
      rgba[idx + 3] = 255;
    }
  }

  const raster = encodeRgbaToEscPosRaster(rgba, 16, 2);
  assert.deepEqual(
    Array.from(raster.slice(0, 11)),
    [0x1b, 0x61, 0x01, 0x1d, 0x76, 0x30, 0x00, 2, 0, 2, 0]
  );
  assert.deepEqual(Array.from(raster.slice(11, 15)), [0xff, 0x00, 0xff, 0x00]);
  assert.deepEqual(Array.from(raster.slice(15)), [0x0a, 0x1b, 0x61, 0x00]);

  const productMap = new Map(SEED_PRODUCTS.map((p) => [p.id, p]));
  const items = buildSaleItems(
    [{ productId: 'prod-indomie-goreng', unitMode: 'base', qty: 1 }],
    productMap,
    'retail'
  );
  const tx: SaleTransaction = {
    id: 'tx-logo',
    receiptNo: 'KW-20261227-0001',
    createdAt: '2026-12-27T01:00:00.000Z',
    items,
    subtotal: 3500,
    wholesaleSavings: 0,
    discount: 0,
    total: 3500,
    totalProfit: 500,
    paymentMethod: 'cash',
    cashReceived: 5000,
    changeAmount: 1500,
  };

  const withLogo = buildEscPosBytes(tx, DEFAULT_SETTINGS, raster);
  assert.equal(withLogo[0], 0x1b);
  assert.equal(withLogo[1], 0x40);
  // Header logo raster sits right after ESC @ (index 2), before receipt text
  assert.deepEqual(
    Array.from(withLogo.slice(2, 2 + raster.length)),
    Array.from(raster)
  );
  // Footer Tera logotype still appears after header logo & text
  let secondGsVIdx = -1;
  for (let i = 2 + raster.length; i <= withLogo.length - 6; i++) {
    if (
      withLogo[i] === 0x1d &&
      withLogo[i + 1] === 0x76 &&
      withLogo[i + 2] === 0x30 &&
      withLogo[i + 3] === 0x00
    ) {
      secondGsVIdx = i;
      break;
    }
  }
  assert.ok(secondGsVIdx > 2 + raster.length);
});

test('sanitizeIndoPhone & WhatsApp URL builders', () => {
  assert.equal(sanitizeIndoPhone('0812-3456-7890'), '6281234567890');
  assert.ok(
    buildWhatsAppKasbonUrl(SEED_CUSTOMERS[0], DEFAULT_SETTINGS).startsWith(
      'https://wa.me/6281398765432?text='
    )
  );
  assert.ok(
    buildWhatsAppReceiptUrl(
      {
        id: 'tx-wa',
        receiptNo: 'KW-20261225-0009',
        createdAt: '2026-12-25T04:00:00.000Z',
        items: [],
        subtotal: 10000,
        wholesaleSavings: 0,
        discount: 0,
        total: 10000,
        totalProfit: 2000,
        paymentMethod: 'qris',
        cashReceived: 10000,
        changeAmount: 0,
      },
      DEFAULT_SETTINGS,
      '0812-0000-1111'
    ).startsWith('https://wa.me/6281200001111?text=')
  );
});

test('computeReportStats & buildTransactionsCsv: category breakdown & void exclusion', () => {
  const now = new Date('2026-12-25T12:00:00+07:00');
  const productMap = new Map(SEED_PRODUCTS.map((p) => [p.id, p]));
  const items = buildSaleItems(
    [{ productId: 'prod-beras-ramos', unitMode: 'pack', qty: 1 }],
    productMap,
    'retail'
  );

  const validTx: SaleTransaction = {
    id: 'tx-valid',
    receiptNo: 'KW-20261225-0001',
    createdAt: now.toISOString(),
    items,
    subtotal: 350000,
    wholesaleSavings: 25000,
    discount: 0,
    total: 350000,
    totalProfit: 20000,
    paymentMethod: 'cash',
    cashReceived: 400000,
    changeAmount: 50000,
    customerName: 'Pak Budi, Warung',
  };

  const voidedTx: SaleTransaction = {
    ...validTx,
    id: 'tx-voided',
    receiptNo: 'KW-20261225-0002',
    voidedAt: now.toISOString(),
  };

  const stats = computeReportStats(
    [validTx, voidedTx],
    SEED_PRODUCTS,
    SEED_CUSTOMERS,
    'today',
    now
  );
  assert.equal(stats.txCount, 1);
  assert.equal(stats.revenue, 350000);
  assert.equal(stats.profit, 20000);
  const sembako = stats.byCategory.find((c) => c.category === 'Sembako');
  assert.equal(sembako?.revenue, 350000);

  const csv = buildTransactionsCsv([validTx]);
  assert.match(csv, /"Pak Budi, Warung"/);
});

test('validateBackupPayload: validates v2 schema strictly', () => {
  const valid = {
    version: 2,
    exportedAt: new Date().toISOString(),
    settings: DEFAULT_SETTINGS,
    products: SEED_PRODUCTS,
    transactions: [],
    customers: SEED_CUSTOMERS,
    kasbonEntries: [],
    heldCarts: [],
  };
  assert.equal(validateBackupPayload(valid), true);
  assert.equal(validateBackupPayload({ ...valid, version: 1 }), false);
  assert.equal(validateBackupPayload({ ...valid, products: [{ bad: true }] }), false);
});

test('parseOpenFoodFactsProduct & mergeBarcodeLookupResults: prefers hi-res official URLs, blocks random hosts & strips PT prefixes', () => {
  const kapalApi = parseOpenFoodFactsProduct({
    status: 1,
    product: {
      brands: 'PT. Santosa Jaya Abadi',
      product_name: 'Kapal Api Spesial Mix',
      image_front_small_url:
        'https://images.openfoodfacts.org/images/products/899/100/213/5376/front_en.11.200.jpg',
      image_front_url:
        'https://images.openfoodfacts.org/images/products/899/100/213/5376/front_en.11.full.jpg',
    },
  });
  assert.equal(kapalApi.name, 'Kapal Api Spesial Mix');
  assert.equal(
    kapalApi.imageUrl,
    'https://images.openfoodfacts.org/images/products/899/100/213/5376/front_en.11.full.jpg'
  );

  const kapalApiMultiBrand = parseOpenFoodFactsProduct({
    status: 1,
    product: {
      brands: 'PT Santos Jaya Abadi, Kapal Api',
      product_name: 'Kopi Kapal Api Special',
    },
  });
  assert.equal(kapalApiMultiBrand.name, 'Kopi Kapal Api Special');

  const indomie = parseOpenFoodFactsProduct({
    status: 1,
    product: {
      brands: 'Indofood, indomie',
      product_name: 'Indomie Mi Goreng Original',
      product_name_id: 'Indomie Goreng Asli',
      image_front_url: 'https://random-internet.example/arbitrary-photo.jpg',
      image_front_small_url: 'http://insecure.example/photo.jpg',
      image_url: 'javascript:alert(1)',
    },
  });
  assert.equal(indomie.name, 'Indomie Goreng Asli');
  assert.equal(indomie.imageUrl, undefined);

  assert.deepEqual(parseOpenFoodFactsProduct({ status: 0 }), {});

  const merged = mergeBarcodeLookupResults([
    {},
    { name: 'Dji Sam Soe Super Premium' },
    {
      name: 'Sampoerna Dji Sam Soe',
      imageUrl: 'https://images.openproductsfacts.org/images/products/899/990/902/8999/front_id.3.full.jpg',
    },
  ]);
  assert.deepEqual(merged, {
    name: 'Dji Sam Soe Super Premium',
    imageUrl:
      'https://images.openproductsfacts.org/images/products/899/990/902/8999/front_id.3.full.jpg',
  });
});

test('buildSaleItems with allowWholesale = false keeps retail price even at wholesaleMin qty', () => {
  const indomie = getProduct('prod-indomie-goreng');
  const map = new Map([[indomie.id, indomie]]);
  const items = buildSaleItems(
    [{ productId: indomie.id, unitMode: 'base', qty: 10 }],
    map,
    'wholesale',
    false
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].unitPrice, indomie.retailPrice);
  assert.equal(items[0].isWholesaleActive, false);
  assert.equal(items[0].savings, 0);

  // validateCheckout must also enforce retail total when allowWholesale = false (5 * 3500 = 17500)
  const underpaid = validateCheckout({
    cart: [{ productId: indomie.id, unitMode: 'base', qty: 5 }],
    products: [indomie],
    priceMode: 'retail',
    paymentMethod: 'cash',
    discount: 0,
    cashReceived: 16000,
    allowWholesale: false,
  });
  assert.equal(underpaid.ok, false);

  const exact = validateCheckout({
    cart: [{ productId: indomie.id, unitMode: 'base', qty: 5 }],
    products: [indomie],
    priceMode: 'retail',
    paymentMethod: 'cash',
    discount: 0,
    cashReceived: 17500,
    allowWholesale: false,
  });
  assert.equal(exact.ok, true);
});

test('computeReportStats: aggregates custom Coffee Shop categories', () => {
  const now = new Date('2026-12-25T12:00:00+07:00');
  const latte: Product = {
    ...getProduct('prod-kopi-kapal-api'),
    id: 'prod-latte',
    name: 'Kopi Susu Gula Aren',
    category: 'Kopi',
    costPrice: 8000,
    retailPrice: 18000,
    wholesalePrice: 18000,
    packPrice: 0,
    packSize: 1,
  };
  const croissant: Product = {
    ...latte,
    id: 'prod-croissant',
    name: 'Butter Croissant',
    category: 'Pastry',
    costPrice: 12000,
    retailPrice: 24000,
  };
  const productMap = new Map([
    [latte.id, latte],
    [croissant.id, croissant],
  ]);
  const items = buildSaleItems(
    [
      { productId: latte.id, unitMode: 'base', qty: 2 },
      { productId: croissant.id, unitMode: 'base', qty: 1 },
    ],
    productMap,
    'retail',
    false
  );
  const tx: SaleTransaction = {
    id: 'tx-coffee-1',
    receiptNo: 'KW-20261225-0001',
    createdAt: now.toISOString(),
    items,
    subtotal: 60000,
    wholesaleSavings: 0,
    discount: 0,
    total: 60000,
    totalProfit: 32000,
    paymentMethod: 'qris',
    cashReceived: 60000,
    changeAmount: 0,
    note: 'Meja 3, Less Sugar',
  };

  const stats = computeReportStats(
    [tx],
    [...SEED_PRODUCTS, latte, croissant],
    [],
    'today',
    now,
    ['Kopi', 'Non-Kopi', 'Pastry']
  );
  assert.deepEqual(
    stats.byCategory.map((c) => c.category),
    ['Kopi', 'Non-Kopi', 'Pastry']
  );
  assert.equal(stats.byCategory[0].revenue, 36000);
  assert.equal(stats.byCategory[1].revenue, 0);
  assert.equal(stats.byCategory[2].revenue, 24000);
});

test('DEFAULT_SETTINGS & validateBackupPayload: storeLogoUrl & showLogoOnReceipt compatibility', () => {
  assert.equal(DEFAULT_SETTINGS.storeLogoUrl, '');
  assert.equal(DEFAULT_SETTINGS.showLogoOnReceipt, false);

  const legacySettings = {
    storeName: 'Warung Lama',
    storeAddress: 'Jl. Merdeka 1',
    storePhone: '0812345',
    bankInfo: '',
    receiptFooter: 'Makasih',
    qrisImageUrl: '',
    printerWidth: 58,
    deviceId: 'KW-123456',
    soundEnabled: true,
    businessType: 'warung',
    categories: ['Sembako'],
    features: { wholesale: true, kasbon: true, barcode: true, orderNote: false },
  };
  assert.equal(
    validateBackupPayload({
      version: 2,
      exportedAt: '2026-12-25T10:00:00Z',
      settings: legacySettings,
      products: [],
      transactions: [],
      customers: [],
      kasbonEntries: [],
      heldCarts: [],
    }),
    true
  );
});

test('nativeBridge helpers: bytesToBase64 preserves binary ESC/POS bytes & sanitizeExportFilename strips unsafe chars', () => {
  const sample = new Uint8Array([0x1b, 0x40, 0x1d, 0x56, 0x00, 0xff, 0x41]);
  const b64 = bytesToBase64(sample);
  assert.equal(
    Buffer.from(b64, 'base64').equals(Buffer.from(sample)),
    true
  );
  assert.equal(sanitizeExportFilename('laporan/2026:12*?.csv'), 'laporan_2026_12__.csv');
  assert.equal(sanitizeExportFilename('   '), 'export.txt');
});

test('formatNominalInput & parseNominalInput: formats thousand dots and parses back cleanly', () => {
  assert.equal(formatNominalInput(''), '');
  assert.equal(formatNominalInput('0'), '0');
  assert.equal(formatNominalInput('00500'), '500');
  assert.equal(formatNominalInput('15000'), '15.000');
  assert.equal(formatNominalInput('15.000'), '15.000');
  assert.equal(formatNominalInput(1250000), '1.250.000');
  assert.equal(formatNominalInput('Rp 50.000'), '50.000');

  assert.equal(parseNominalInput(''), 0);
  assert.equal(parseNominalInput('0'), 0);
  assert.equal(parseNominalInput('15.000'), 15000);
  assert.equal(parseNominalInput('1.250.000'), 1250000);
});

test('computeScannerBox: keeps scan reticle compact and centered within cropped viewport', () => {
  const portrait = computeScannerBox(310, 413, 220);
  assert.ok(portrait.width >= 50 && portrait.width <= 260);
  assert.ok(portrait.height >= 50 && portrait.height <= 136);
  assert.ok(portrait.width <= 310 - 24);
  assert.ok(portrait.height <= 220 - 24);

  const desktop = computeScannerBox(460, 258, 240);
  assert.deepEqual(desktop, { width: 260, height: 136 });

  const shortLandscape = computeScannerBox(300, 168, 220);
  assert.ok(shortLandscape.height >= 50 && shortLandscape.height <= 168);

  const tiny = computeScannerBox(60, 60, 60);
  assert.ok(tiny.width >= 50 && tiny.width <= 60);
  assert.ok(tiny.height >= 50 && tiny.height <= 60);
});

test('Google Sheets license client: validates format, device lock, 2-device cap & offline fallback', async () => {
  assert.equal(isValidTeraCodeFormat('TERA-AB12-CD34'), true);
  assert.equal(isValidTeraCodeFormat('tera-ab12-cd34'), true);
  assert.equal(isValidTeraCodeFormat('INVALID'), false);

  const mockUrl = 'https://script.google.com/macros/s/demo/exec';

  const okFetch = (async () =>
    new Response(
      JSON.stringify({
        ok: true,
        licenseCode: 'TERA-AB12-CD34',
        buyerName: 'Toko Berkah',
        maxDevice: 2,
        activeCount: 1,
      }),
      { status: 200 }
    )) as typeof fetch;

  const activated = await activateLicenseOnline(
    'tera-ab12-cd34',
    'TR-AAA11111',
    okFetch,
    mockUrl
  );
  assert.equal(activated.ok, true);
  if (activated.ok) {
    assert.equal(isLocalLicenseValidForDevice(activated.record, 'TR-AAA11111'), true);
    assert.equal(isLocalLicenseValidForDevice(activated.record, 'TR-OTHER999'), false);

    const offlineVerify = await verifyLicenseOnline(
      activated.record,
      (async () => {
        throw new Error('offline');
      }) as typeof fetch,
      mockUrl
    );
    assert.equal(offlineVerify.ok, false);
    if (!offlineVerify.ok) assert.equal(offlineVerify.revoked, false);

    const replacedVerify = await verifyLicenseOnline(
      activated.record,
      (async () =>
        new Response(
          JSON.stringify({
            ok: false,
            code: 'DEVICE_REPLACED',
            error: 'Lisensi telah dipindahkan.',
          }),
          { status: 200 }
        )) as typeof fetch,
      mockUrl
    );
    assert.equal(replacedVerify.ok, false);
    if (!replacedVerify.ok) assert.equal(replacedVerify.revoked, true);
  }

  const limitFetch = (async () =>
    new Response(
      JSON.stringify({
        ok: false,
        code: 'DEVICE_LIMIT_REACHED',
        error: 'Kuota perangkat aktif penuh (2 HP).',
        maxDevice: 2,
        swapsRemaining: 3,
        devices: [
          { id: 'TR-AAA11111', label: 'HP 1', lastSeenAt: 1000 },
          { id: 'TR-BBB22222', label: 'HP 2', lastSeenAt: 2000 },
        ],
      }),
      { status: 200 }
    )) as typeof fetch;

  const limited = await activateLicenseOnline(
    'TERA-AB12-CD34',
    'TR-CCC33333',
    limitFetch,
    mockUrl
  );
  assert.equal(limited.ok, false);
  if (!limited.ok) {
    assert.equal(limited.code, 'DEVICE_LIMIT_REACHED');
    assert.equal(limited.devices?.length, 2);
    assert.equal(limited.swapsRemaining, 3);
  }
});

test('buildQuickCashOptions: produces smart Rupiah denominations strictly above total', () => {
  assert.deepEqual(buildQuickCashOptions(0), []);
  assert.deepEqual(buildQuickCashOptions(3500), [
    5000, 10000, 20000, 50000, 100000, 200000, 500000,
  ]);
  assert.deepEqual(buildQuickCashOptions(21000), [
    25000, 30000, 40000, 50000, 100000, 200000, 500000,
  ]);
  assert.deepEqual(buildQuickCashOptions(50000), [60000, 100000, 200000, 500000]);
  assert.deepEqual(buildQuickCashOptions(650000), [
    660000, 700000, 750000, 800000,
  ]);
});

test('parseBankAccounts & serializeBankAccounts: round-trips structured bank and e-wallet entries', () => {
  assert.deepEqual(parseBankAccounts(''), []);
  const parsed = parseBankAccounts(
    'BCA 1234567890 a.n. Warung Berkah • DANA 0812-3456-7890'
  );
  assert.deepEqual(parsed, [
    {
      provider: 'BCA',
      accountNumber: '1234567890',
      accountHolder: 'Warung Berkah',
    },
    {
      provider: 'DANA',
      accountNumber: '0812-3456-7890',
      accountHolder: '',
    },
  ]);

  const multiWord = parseBankAccounts('Bank BRI 0012-0100-4567 a.n. Budi');
  assert.deepEqual(multiWord, [
    {
      provider: 'Bank BRI',
      accountNumber: '0012-0100-4567',
      accountHolder: 'Budi',
    },
  ]);

  assert.equal(
    serializeBankAccounts([
      ...parsed,
      { provider: '  ', accountNumber: '', accountHolder: '' },
    ]),
    'BCA 1234567890 a.n. Warung Berkah • DANA 0812-3456-7890'
  );
});
