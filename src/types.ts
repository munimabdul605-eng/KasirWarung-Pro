export type BusinessType = 'warung' | 'toko' | 'grosir' | 'coffee' | 'custom';

export type ProductCategory = string;

export const PRODUCT_CATEGORIES: readonly ProductCategory[] = [
  'Sembako',
  'Minuman',
  'Mie & Instan',
  'Snack & Susu',
  'Sabun & RT',
  'Gas & Lain',
];

export interface BusinessFeatures {
  wholesale: boolean;
  kasbon: boolean;
  barcode: boolean;
  orderNote: boolean;
}

export type PriceMode = 'retail' | 'wholesale';

export interface Product {
  id: string;
  barcode: string;
  name: string;
  category: ProductCategory;
  unit: string;
  packUnitName: string;
  packSize: number;
  costPrice: number;
  retailPrice: number;
  wholesalePrice: number;
  wholesaleMin: number;
  packPrice: number;
  stock: number;
  minStock: number;
  imageUrl: string;
  isFavorite: boolean;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  unitMode: 'base' | 'pack';
  qty: number;
}

export interface HeldCart {
  id: string;
  label: string;
  createdAt: string;
  items: CartItem[];
  priceMode: PriceMode;
  discount: number;
  note?: string;
}

export interface SaleItem {
  productId: string;
  productName: string;
  unitName: string;
  unitMode: 'base' | 'pack';
  multiplier: number;
  qty: number;
  unitPrice: number;
  normalUnitPrice: number;
  costPrice: number;
  subtotal: number;
  normalSubtotal: number;
  savings: number;
  profit: number;
  isWholesaleActive: boolean;
}

export type PaymentMethod = 'cash' | 'qris' | 'transfer' | 'kasbon';

export interface SaleTransaction {
  id: string;
  receiptNo: string;
  createdAt: string;
  items: SaleItem[];
  subtotal: number;
  wholesaleSavings: number;
  discount: number;
  total: number;
  totalProfit: number;
  paymentMethod: PaymentMethod;
  cashReceived: number;
  changeAmount: number;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  note?: string;
  voidedAt?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  debtBalance: number;
  createdAt: string;
  updatedAt: string;
}

export interface KasbonEntry {
  id: string;
  customerId: string;
  type: 'debt' | 'payment' | 'void';
  amount: number;
  receiptNo?: string;
  note: string;
  createdAt: string;
}

export interface LicenseRecord {
  code: string;
  deviceId: string;
  buyerName?: string;
  maxDevice: number;
  activeCount: number;
  activatedAt: string;
  lastVerifiedAt: string;
}

export interface StoreSettings {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  bankInfo: string;
  receiptFooter: string;
  qrisImageUrl: string;
  storeLogoUrl: string;
  showLogoOnReceipt: boolean;
  printerWidth: 58 | 80;
  deviceId: string;
  license?: LicenseRecord | null;
  soundEnabled: boolean;
  businessType: BusinessType;
  categories: string[];
  features: BusinessFeatures;
}

export interface BackupPayload {
  version: 2;
  exportedAt: string;
  settings: StoreSettings;
  products: Product[];
  transactions: SaleTransaction[];
  customers: Customer[];
  kasbonEntries: KasbonEntry[];
  heldCarts: HeldCart[];
}

export type ReportRange = 'today' | '7d' | '30d' | 'all';
