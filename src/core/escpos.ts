import {
  bytesToBase64,
  isAndroidNative,
  listAndroidBluetoothPrinters,
  printAndroidBluetoothEscPos,
  type BluetoothPrinterDevice,
} from './nativeBridge.ts';
import { buildEscPosBytes } from './pos.ts';
import type { SaleTransaction, StoreSettings } from '../types.ts';

export const BT_PRINTER_STORAGE_KEY = 'kw-bt-printer-mac';

export function getSavedBluetoothPrinter(): BluetoothPrinterDevice | null {
  try {
    const raw = localStorage.getItem(BT_PRINTER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BluetoothPrinterDevice>;
    if (
      typeof parsed.address === 'string' &&
      parsed.address.trim() &&
      typeof parsed.name === 'string'
    ) {
      return { name: parsed.name, address: parsed.address };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveBluetoothPrinter(device: BluetoothPrinterDevice): void {
  try {
    localStorage.setItem(BT_PRINTER_STORAGE_KEY, JSON.stringify(device));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSavedBluetoothPrinter(): void {
  try {
    localStorage.removeItem(BT_PRINTER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function listPairedBluetoothPrinters(): Promise<
  BluetoothPrinterDevice[]
> {
  return listAndroidBluetoothPrinters();
}

export { bytesToBase64, type BluetoothPrinterDevice };

interface BluetoothRemoteGATTCharacteristicLike {
  writeValue(value: BufferSource): Promise<void>;
}

interface BluetoothRemoteGATTServiceLike {
  getCharacteristics(): Promise<BluetoothRemoteGATTCharacteristicLike[]>;
}

interface BluetoothDeviceLike {
  gatt?: {
    connect(): Promise<{
      getPrimaryServices(): Promise<BluetoothRemoteGATTServiceLike[]>;
      disconnect(): void;
    }>;
  };
}

const PRINTER_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

export async function printViaBluetoothEscPos(
  tx: SaleTransaction,
  settings: StoreSettings,
  preferredAddress?: string
): Promise<{ ok: boolean; message: string }> {
  const bytes = buildEscPosBytes(tx, settings);

  if (isAndroidNative()) {
    const res = await printAndroidBluetoothEscPos(bytes, preferredAddress);
    return { ok: res.ok, message: res.message };
  }

  const nav = navigator as unknown as {
    bluetooth?: {
      requestDevice(opts: {
        acceptAllDevices: boolean;
        optionalServices: string[];
      }): Promise<BluetoothDeviceLike>;
    };
  };

  if (!nav.bluetooth) {
    return {
      ok: false,
      message:
        'Web Bluetooth tidak didukung di browser ini. Gunakan tombol "Salin RawBT" atau "Cetak Struk".',
    };
  }

  try {
    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: PRINTER_SERVICE_UUIDS,
    });
    if (!device.gatt) {
      return { ok: false, message: 'Perangkat Bluetooth tidak mendukung GATT printer.' };
    }
    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();

    for (const service of services) {
      const chars = await service.getCharacteristics();
      const writable = chars[0];
      if (!writable) continue;
      // Chunk writes in 180-byte packets for BLE MTU compatibility
      for (let offset = 0; offset < bytes.length; offset += 180) {
        const chunk = bytes.slice(offset, offset + 180);
        await writable.writeValue(chunk);
      }
      server.disconnect();
      return { ok: true, message: 'Struk berhasil dikirim ke printer Bluetooth ESC/POS.' };
    }
    server.disconnect();
    return { ok: false, message: 'Tidak menemukan karakteristik tulis pada printer.' };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Gagal cetak Bluetooth: ${err.message}`
          : 'Cetak Bluetooth dibatalkan.',
    };
  }
}
