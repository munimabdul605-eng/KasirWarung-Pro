import type { LicenseRecord } from '../types.ts';

export const MAX_LICENSE_DEVICES = 2;

/** Isi nomor WhatsApp admin (format 628xxx) agar tombol "Minta Kode WA" langsung mengarah ke chat Anda. */
export const ADMIN_WA_PHONE = '';

/**
 * Tempel URL Web App Google Apps Script (/exec) hasil deploy backend/Code_Lisensi.gs di sini.
 * Selama masih kosong, kode uji localhost "TERA-DEMO-0001" aktif untuk simulasi.
 */
export const LICENSE_SERVER_URL =
  'https://script.google.com/macros/s/AKfycbxR8NQq7AZQVUrCme49eatWNeTWj3SqT1xi5Jvpx_Obhosy03MdGavblM0IEmkONP1P/exec';

export const DEV_DEMO_CODE = 'TERA-DEMO-0001';

export interface LicenseDeviceEntry {
  id: string;
  label: string;
  lastSeenAt: number;
}

export type ActivateLicenseResult =
  | { ok: true; record: LicenseRecord }
  | {
      ok: false;
      code?: 'DEVICE_LIMIT_REACHED' | 'SWAP_LIMIT_REACHED' | 'NETWORK' | 'INVALID';
      error: string;
      devices?: LicenseDeviceEntry[];
      maxDevice?: number;
      swapsRemaining?: number;
    };

export type VerifyLicenseResult =
  | { ok: true; record: LicenseRecord }
  | { ok: false; revoked: boolean; reason: string };

export function getLicenseServerUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_LICENSE_SERVER_URL;
  return (envUrl || LICENSE_SERVER_URL || '').trim();
}

export function normalizeDeviceId(raw: string): string {
  return raw.trim().toUpperCase();
}

export function normalizeLicenseCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidTeraCodeFormat(code: string): boolean {
  return /^TERA-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizeLicenseCode(code));
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Perangkat';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'HP Android';
  if (/iphone|ipad/i.test(ua)) return 'iPhone / iPad';
  if (/windows/i.test(ua)) return 'Desktop Windows';
  if (/mac/i.test(ua)) return 'Desktop Mac';
  return 'Browser Web';
}

export function isLocalLicenseValidForDevice(
  record: LicenseRecord | undefined | null,
  currentDeviceId: string
): boolean {
  if (!record || !record.code || !record.deviceId) return false;
  const current = normalizeDeviceId(currentDeviceId);
  if (!current) return false;
  return normalizeDeviceId(record.deviceId) === current;
}

type FetchFn = typeof fetch;

interface GasResponse {
  ok?: boolean;
  code?: string;
  status?: string;
  error?: string;
  licenseCode?: string;
  buyerName?: string;
  maxDevice?: number;
  activeCount?: number;
  devices?: LicenseDeviceEntry[];
  swapsRemaining?: number;
}

async function postLicenseApi(
  payload: Record<string, unknown>,
  serverUrl: string,
  fetchImpl: FetchFn = fetch
): Promise<{ ok: true; data: GasResponse } | { ok: false; network: boolean; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetchImpl(serverUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!resp.ok) {
      return {
        ok: false,
        network: true,
        error: `Server lisensi merespons HTTP ${resp.status}.`,
      };
    }
    const parsed = (await resp.json()) as GasResponse;
    return { ok: true, data: parsed };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Koneksi ke server lisensi timeout (15 detik).'
        : 'Tidak dapat terhubung ke server Google Sheets. Periksa koneksi internet Anda.';
    return { ok: false, network: true, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

export async function activateLicenseOnline(
  rawCode: string,
  rawDeviceId: string,
  fetchImpl: FetchFn = fetch,
  serverUrlOverride?: string
): Promise<ActivateLicenseResult> {
  const code = normalizeLicenseCode(rawCode);
  const deviceId = normalizeDeviceId(rawDeviceId);
  if (!isValidTeraCodeFormat(code)) {
    return {
      ok: false,
      code: 'INVALID',
      error: 'Format kode harus seperti TERA-XXXX-XXXX.',
    };
  }
  if (!deviceId) {
    return { ok: false, code: 'INVALID', error: 'ID perangkat tidak ditemukan.' };
  }

  const serverUrl = (serverUrlOverride ?? getLicenseServerUrl()).trim();
  if (!serverUrl) {
    if (code === DEV_DEMO_CODE) {
      const now = new Date().toISOString();
      return {
        ok: true,
        record: {
          code,
          deviceId,
          buyerName: 'Mode Uji Lokal',
          maxDevice: MAX_LICENSE_DEVICES,
          activeCount: 1,
          activatedAt: now,
          lastVerifiedAt: now,
        },
      };
    }
    return {
      ok: false,
      code: 'INVALID',
      error: `Server Apps Script belum disetel. Gunakan kode uji "${DEV_DEMO_CODE}" atau isi LICENSE_SERVER_URL.`,
    };
  }

  const res = await postLicenseApi(
    {
      action: 'activateLicense',
      licenseCode: code,
      deviceId,
      deviceLabel: getDeviceLabel(),
    },
    serverUrl,
    fetchImpl
  );
  if (!res.ok) {
    return { ok: false, code: 'NETWORK', error: res.error };
  }

  const data = res.data;
  if (!data.ok) {
    const errCode =
      data.code === 'DEVICE_LIMIT_REACHED'
        ? 'DEVICE_LIMIT_REACHED'
        : data.code === 'SWAP_LIMIT_REACHED'
          ? 'SWAP_LIMIT_REACHED'
          : 'INVALID';
    return {
      ok: false,
      code: errCode,
      error: data.error || 'Aktivasi lisensi gagal.',
      devices: Array.isArray(data.devices) ? data.devices : undefined,
      maxDevice: typeof data.maxDevice === 'number' ? data.maxDevice : MAX_LICENSE_DEVICES,
      swapsRemaining:
        typeof data.swapsRemaining === 'number' ? data.swapsRemaining : undefined,
    };
  }

  const now = new Date().toISOString();
  return {
    ok: true,
    record: {
      code: normalizeLicenseCode(data.licenseCode || code),
      deviceId,
      buyerName: data.buyerName?.trim() || undefined,
      maxDevice: data.maxDevice && data.maxDevice >= 1 ? data.maxDevice : MAX_LICENSE_DEVICES,
      activeCount: data.activeCount && data.activeCount >= 1 ? data.activeCount : 1,
      activatedAt: now,
      lastVerifiedAt: now,
    },
  };
}

export async function replaceLicenseDeviceOnline(
  rawCode: string,
  rawDeviceId: string,
  rawReplaceDeviceId: string,
  fetchImpl: FetchFn = fetch,
  serverUrlOverride?: string
): Promise<ActivateLicenseResult> {
  const code = normalizeLicenseCode(rawCode);
  const deviceId = normalizeDeviceId(rawDeviceId);
  const replaceDeviceId = normalizeDeviceId(rawReplaceDeviceId);
  const serverUrl = (serverUrlOverride ?? getLicenseServerUrl()).trim();
  if (!serverUrl) {
    return {
      ok: false,
      code: 'INVALID',
      error: 'Server Apps Script belum disetel.',
    };
  }

  const res = await postLicenseApi(
    {
      action: 'replaceLicenseDevice',
      licenseCode: code,
      deviceId,
      deviceLabel: getDeviceLabel(),
      replaceDeviceId,
    },
    serverUrl,
    fetchImpl
  );
  if (!res.ok) {
    return { ok: false, code: 'NETWORK', error: res.error };
  }

  const data = res.data;
  if (!data.ok) {
    return {
      ok: false,
      code:
        data.code === 'SWAP_LIMIT_REACHED'
          ? 'SWAP_LIMIT_REACHED'
          : data.code === 'DEVICE_LIMIT_REACHED'
            ? 'DEVICE_LIMIT_REACHED'
            : 'INVALID',
      error: data.error || 'Gagal mengganti perangkat.',
      devices: Array.isArray(data.devices) ? data.devices : undefined,
      maxDevice: typeof data.maxDevice === 'number' ? data.maxDevice : MAX_LICENSE_DEVICES,
      swapsRemaining:
        typeof data.swapsRemaining === 'number' ? data.swapsRemaining : undefined,
    };
  }

  const now = new Date().toISOString();
  return {
    ok: true,
    record: {
      code: normalizeLicenseCode(data.licenseCode || code),
      deviceId,
      buyerName: data.buyerName?.trim() || undefined,
      maxDevice: data.maxDevice && data.maxDevice >= 1 ? data.maxDevice : MAX_LICENSE_DEVICES,
      activeCount: data.activeCount && data.activeCount >= 1 ? data.activeCount : 1,
      activatedAt: now,
      lastVerifiedAt: now,
    },
  };
}

export async function verifyLicenseOnline(
  record: LicenseRecord,
  fetchImpl: FetchFn = fetch,
  serverUrlOverride?: string
): Promise<VerifyLicenseResult> {
  const serverUrl = (serverUrlOverride ?? getLicenseServerUrl()).trim();
  if (!serverUrl) {
    return { ok: true, record };
  }

  const res = await postLicenseApi(
    {
      action: 'verifyLicense',
      licenseCode: normalizeLicenseCode(record.code),
      deviceId: normalizeDeviceId(record.deviceId),
      deviceLabel: getDeviceLabel(),
    },
    serverUrl,
    fetchImpl
  );
  if (!res.ok) {
    return { ok: false, revoked: false, reason: res.error };
  }

  const data = res.data;
  if (!data.ok) {
    const revoked =
      data.code === 'DEVICE_REPLACED' ||
      data.status === 'NONAKTIF' ||
      data.status === 'EXPIRED' ||
      data.status === 'INVALID';
    return {
      ok: false,
      revoked,
      reason: data.error || 'Lisensi tidak aktif.',
    };
  }

  return {
    ok: true,
    record: {
      ...record,
      buyerName: data.buyerName?.trim() || record.buyerName,
      maxDevice:
        data.maxDevice && data.maxDevice >= 1 ? data.maxDevice : record.maxDevice,
      activeCount:
        data.activeCount && data.activeCount >= 1
          ? data.activeCount
          : record.activeCount,
      lastVerifiedAt: new Date().toISOString(),
    },
  };
}

export async function deactivateLicenseOnline(
  rawCode: string,
  rawDeviceId: string,
  fetchImpl: FetchFn = fetch,
  serverUrlOverride?: string
): Promise<void> {
  const serverUrl = (serverUrlOverride ?? getLicenseServerUrl()).trim();
  if (!serverUrl) return;
  await postLicenseApi(
    {
      action: 'deactivateLicense',
      licenseCode: normalizeLicenseCode(rawCode),
      deviceId: normalizeDeviceId(rawDeviceId),
    },
    serverUrl,
    fetchImpl
  );
}

export function buildLicenseRequestWaUrl(deviceId: string): string {
  const cleanId = normalizeDeviceId(deviceId);
  const text = encodeURIComponent(
    `Halo Admin Tera, saya ingin beli / aktivasi kode lisensi Tera (Jual Putus).\nID Perangkat: ${cleanId}`
  );
  const phone = ADMIN_WA_PHONE.replace(/\D+/g, '');
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function formatLicenseSummary(record: LicenseRecord): string {
  const slot = `${record.activeCount || 1}/${record.maxDevice || MAX_LICENSE_DEVICES} HP`;
  const owner = record.buyerName ? ` · ${record.buyerName}` : '';
  return `Jual Putus · ${slot}${owner}`;
}
