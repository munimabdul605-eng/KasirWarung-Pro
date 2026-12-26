import { Capacitor, registerPlugin } from '@capacitor/core';

export interface BluetoothPrinterDevice {
  name: string;
  address: string;
}

interface KasirNativePluginInterface {
  getDeviceFingerprint(): Promise<{ deviceId: string }>;
  printWebView(options: { jobName: string; widthMm: 58 | 80 }): Promise<void>;
  saveFile(options: {
    filename: string;
    content: string;
    mimeType: string;
  }): Promise<{ path: string; shared: boolean }>;
  shareText(options: { title: string; text: string }): Promise<void>;
  listBluetoothPrinters(): Promise<{ devices: BluetoothPrinterDevice[] }>;
  printBluetoothEscPos(options: {
    address?: string;
    dataBase64: string;
  }): Promise<{ deviceName: string; address: string }>;
}

const KasirNative = registerPlugin<KasirNativePluginInterface>('KasirNative');

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function getNativeDeviceId(): Promise<string | null> {
  if (!isAndroidNative()) return null;
  try {
    const res = await KasirNative.getDeviceFingerprint();
    const cleaned = res?.deviceId?.trim().toUpperCase() || '';
    return cleaned || null;
  } catch {
    return null;
  }
}

export function sanitizeExportFilename(filename: string): string {
  const cleaned = filename.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').trim();
  return cleaned || 'export.txt';
}

/** Encode arbitrary binary bytes (e.g. ESC/POS commands) to base64 safely in browser and Node. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function printReceiptHtml(
  jobName: string,
  widthMm: 58 | 80
): Promise<{ ok: boolean; message?: string }> {
  if (isAndroidNative()) {
    try {
      await KasirNative.printWebView({ jobName, widthMm });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Gagal membuka dialog cetak Android.',
      };
    }
  }

  try {
    window.print();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal mencetak halaman.',
    };
  }
}

export async function saveOrDownloadTextFile(
  filename: string,
  content: string,
  mimeType: string
): Promise<{ ok: boolean; message: string }> {
  const safeName = sanitizeExportFilename(filename);

  if (isAndroidNative()) {
    try {
      const res = await KasirNative.saveFile({
        filename: safeName,
        content,
        mimeType,
      });
      return {
        ok: true,
        message: res.shared
          ? `Siap dibagikan: ${res.path}`
          : `Tersimpan di ${res.path}`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan file di Android.',
      };
    }
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { ok: true, message: `File ${safeName} berhasil diunduh.` };
}

export async function shareTextNative(
  title: string,
  text: string
): Promise<boolean> {
  if (isAndroidNative()) {
    try {
      await KasirNative.shareText({ title, text });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export async function listAndroidBluetoothPrinters(): Promise<
  BluetoothPrinterDevice[]
> {
  if (!isAndroidNative()) return [];
  const res = await KasirNative.listBluetoothPrinters();
  return Array.isArray(res.devices) ? res.devices : [];
}

export async function printAndroidBluetoothEscPos(
  bytes: Uint8Array,
  address?: string
): Promise<{ ok: boolean; message: string; deviceName?: string }> {
  try {
    const res = await KasirNative.printBluetoothEscPos({
      address,
      dataBase64: bytesToBase64(bytes),
    });
    return {
      ok: true,
      deviceName: res.deviceName,
      message: `Struk berhasil dicetak ke ${res.deviceName}.`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Gagal mencetak ke printer Bluetooth.',
    };
  }
}
