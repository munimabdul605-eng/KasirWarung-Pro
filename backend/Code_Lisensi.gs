/**
 * ============================================================================
 * BACKEND SERVER LISENSI - TERA POS (GOOGLE SHEETS + APPS SCRIPT)
 * ============================================================================
 * Cara pasang:
 * 1. Buat Google Sheet baru (misal: "Lisensi_Tera_POS").
 * 2. Buka Ekstensi -> Apps Script, tempel seluruh isi file ini, lalu Simpan.
 * 3. Refresh Google Sheet -> akan muncul menu "🔑 Lisensi Tera".
 * 4. Klik "Setup Tab Lisensi & Config" lalu "Generate 10 Kode Baru (Maks 2 HP)".
 * 5. Klik Terapkan (Deploy) -> Deployment Baru -> Aplikasi Web:
 *    - Jalankan sebagai: Saya (Me)
 *    - Yang memiliki akses: Siapa saja (Anyone)
 * 6. Salin URL /exec lalu tempel ke LICENSE_SERVER_URL di src/core/license.ts.
 * ============================================================================
 */

const INACTIVE_EXPIRE_DAYS = 30;
const MAX_DEVICE_SWAPS_PER_30D = 3;

const LIC_CONFIG = {
  SHEET_LISENSI: 'Lisensi',
  SHEET_CONFIG: 'Config',
  TIMEZONE: 'Asia/Jakarta',
  DEFAULT_MAX_DEVICE: 2,
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🔑 Lisensi Tera')
    .addItem('Setup Tab Lisensi & Config', 'setupLicenseSheets')
    .addItem('Generate 10 Kode Baru (Maks 2 HP)', 'generateBatchCodes')
    .addItem('Reset Device ID (Baris Dipilih)', 'resetSelectedDeviceId')
    .addToUi();
}

function ensureSheetsReady_(ss, seedInitialCodes) {
  let shLic = ss.getSheetByName(LIC_CONFIG.SHEET_LISENSI);
  if (!shLic) shLic = ss.insertSheet(LIC_CONFIG.SHEET_LISENSI);
  const licHeaders = [
    'Kode_Lisensi',
    'Nama_Pembeli',
    'No_WA',
    'Status',
    'Device_ID',
    'Expired',
    'Activated_At',
    'Max_Device',
    'Swap_Log',
  ];
  if (shLic.getLastRow() === 0) {
    shLic.getRange(1, 1, 1, licHeaders.length).setValues([licHeaders]).setFontWeight('bold');
    shLic.setFrozenRows(1);
  } else {
    ensureLicenseColumns_(shLic);
  }

  let shCfg = ss.getSheetByName(LIC_CONFIG.SHEET_CONFIG);
  if (!shCfg) shCfg = ss.insertSheet(LIC_CONFIG.SHEET_CONFIG);
  if (shCfg.getLastRow() === 0) {
    shCfg
      .getRange(1, 1, 4, 2)
      .setValues([
        ['Key', 'Value'],
        ['Versi_Terbaru', '1.0.0'],
        ['Link_APK', ''],
        ['Catatan_Update', 'Rilis perdana Tera Offline-First (Jual Putus · Maks 2 HP)'],
      ]);
    shCfg.getRange(1, 1, 1, 2).setFontWeight('bold');
  }

  if (seedInitialCodes && shLic.getLastRow() <= 1) {
    const rows = createBatchRows_(10);
    shLic.getRange(shLic.getLastRow() + 1, 1, rows.length, 9).setValues(rows);
  }

  return shLic;
}

function createBatchRows_(count) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randBlock = function () {
    let s = '';
    for (let i = 0; i < 4; i++) {
      s += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return s;
  };
  const rows = [];
  for (let i = 0; i < count; i++) {
    const code = 'TERA-' + randBlock() + '-' + randBlock();
    rows.push([
      code,
      '',
      '',
      'AKTIF',
      '',
      'SEUMUR_HIDUP',
      '',
      LIC_CONFIG.DEFAULT_MAX_DEVICE,
      '',
    ]);
  }
  return rows;
}

function setupLicenseSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheetsReady_(ss, false);
  SpreadsheetApp.getUi().alert('Tab Lisensi & Config Tera berhasil disiapkan!');
}

function ensureLicenseColumns_(sh) {
  if (!sh || sh.getLastRow() === 0) return;
  const h8 = String(sh.getRange(1, 8).getValue() || '').trim();
  const h9 = String(sh.getRange(1, 9).getValue() || '').trim();
  if (!h8) sh.getRange(1, 8).setValue('Max_Device').setFontWeight('bold');
  if (!h9) sh.getRange(1, 9).setValue('Swap_Log').setFontWeight('bold');
}

function generateBatchCodes() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureSheetsReady_(ss, false);
  const rows = createBatchRows_(10);
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 9).setValues(rows);
  SpreadsheetApp.getUi().alert('10 kode lisensi TERA baru (maks. 2 HP) berhasil dibuat!');
}

function resetSelectedDeviceId() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getActiveSheet();
  if (sheet.getName() !== LIC_CONFIG.SHEET_LISENSI) {
    SpreadsheetApp.getUi().alert('Pilih baris pada tab "Lisensi" terlebih dahulu.');
    return;
  }
  const row = sheet.getActiveRange().getRow();
  if (row <= 1) {
    SpreadsheetApp.getUi().alert('Pilih baris data pembeli (bukan baris header).');
    return;
  }
  sheet.getRange(row, 5).setValue('');
  sheet.getRange(row, 7).setValue('');
  sheet.getRange(row, 9).setValue('');
  SpreadsheetApp.getUi().alert(
    'Device_ID pada baris ' + row + ' berhasil direset. Pembeli dapat mengaktifkan ulang di HP baru.'
  );
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  const action = String(params.action || 'ping').trim();
  if (action === 'ping') {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(10000)) {
      try {
        ensureSheetsReady_(SpreadsheetApp.getActiveSpreadsheet(), true);
      } finally {
        lock.releaseLock();
      }
    }
    return jsonResp(true, { status: 'online', service: 'Tera License Server' });
  }
  return jsonResp(false, { error: 'Gunakan method POST untuk endpoint lisensi.' });
}

function doPost(e) {
  let req = {};
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    req = JSON.parse(raw);
  } catch (err) {
    return jsonResp(false, { error: 'Payload JSON tidak valid.' });
  }

  const action = String(req.action || '').trim();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return jsonResp(false, { error: 'Server sibuk, coba beberapa saat lagi.' });
  }

  try {
    if (action === 'activateLicense') return handleActivateLicense_(req);
    if (action === 'verifyLicense') return handleVerifyLicense_(req);
    if (action === 'replaceLicenseDevice') return handleReplaceLicenseDevice_(req);
    if (action === 'deactivateLicense') return handleDeactivateLicense_(req);
    return jsonResp(false, { error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonResp(false, { error: err.message || 'Kesalahan server.' });
  } finally {
    lock.releaseLock();
  }
}

function getConfigMap_(ss) {
  const sh = ss.getSheetByName(LIC_CONFIG.SHEET_CONFIG);
  const out = { latestVersion: '1.0.0', apkUrl: '', releaseNote: '' };
  if (!sh) return out;
  const vals = sh.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) {
    const k = String(vals[i][0] || '').trim();
    const v = String(vals[i][1] || '').trim();
    if (k === 'Versi_Terbaru' && v) out.latestVersion = v;
    if (k === 'Link_APK') out.apkUrl = v;
    if (k === 'Catatan_Update') out.releaseNote = v;
  }
  return out;
}

function findLicenseRow_(sh, codeInput) {
  const target = String(codeInput || '').trim().toUpperCase();
  if (!target) return null;
  const vals = sh.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) {
    const rowCode = String(vals[i][0] || '').trim().toUpperCase();
    if (rowCode === target) {
      const maxDevRaw = Number(vals[i][7]);
      return {
        rowNum: i + 1,
        code: rowCode,
        buyerName: String(vals[i][1] || '').trim(),
        wa: String(vals[i][2] || '').trim(),
        status: String(vals[i][3] || '').trim().toUpperCase(),
        deviceIdRaw: String(vals[i][4] || '').trim(),
        expired: String(vals[i][5] || '').trim(),
        activatedAt: String(vals[i][6] || '').trim(),
        maxDevice:
          !isNaN(maxDevRaw) && maxDevRaw >= 1
            ? Math.floor(maxDevRaw)
            : LIC_CONFIG.DEFAULT_MAX_DEVICE,
        swapLogRaw: String(vals[i][8] || '').trim(),
      };
    }
  }
  return null;
}

function isExpired_(expStr) {
  const s = String(expStr || '').trim().toUpperCase();
  if (!s || s === 'SEUMUR_HIDUP' || s === 'LIFETIME') return false;
  const today = Utilities.formatDate(new Date(), LIC_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && today > s;
}

function parseTimestampFallback_(strVal) {
  if (!strVal) return 0;
  const s = String(strVal).trim();
  const isoTry = Date.parse(s.replace(' ', 'T') + (s.indexOf('T') < 0 ? '+07:00' : ''));
  return !isNaN(isoTry) ? isoTry : 0;
}

function parseActiveDevices_(rawCell, fallbackActivatedStr, nowMs) {
  const tsNow = nowMs || Date.now();
  const raw = String(rawCell || '').trim();
  if (!raw) return [];

  if (raw.charAt(0) === '[') {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        const seen = {};
        const out = [];
        for (let i = 0; i < arr.length; i++) {
          const item = arr[i];
          if (!item || typeof item !== 'object') continue;
          const id = String(item.id || '').trim().toUpperCase();
          if (!id || seen[id]) continue;
          seen[id] = true;
          out.push({
            id: id,
            label: String(item.label || 'Perangkat').trim() || 'Perangkat',
            lastSeenAt: Number(item.lastSeenAt) || tsNow,
            activatedAt: Number(item.activatedAt) || tsNow,
          });
        }
        return out;
      }
    } catch (e) {}
  }

  const parts = raw.split(/[,;\r\n]+/);
  const legacyActMs = parseTimestampFallback_(fallbackActivatedStr) || tsNow;
  const seen = {};
  const legacyOut = [];
  for (let i = 0; i < parts.length; i++) {
    const id = String(parts[i] || '').trim().toUpperCase();
    if (!id || seen[id]) continue;
    seen[id] = true;
    legacyOut.push({
      id: id,
      label: 'Perangkat Terdaftar',
      lastSeenAt: tsNow,
      activatedAt: legacyActMs,
    });
  }
  return legacyOut;
}

function pruneExpiredDevices_(devices, nowMs) {
  const cutoff = (nowMs || Date.now()) - INACTIVE_EXPIRE_DAYS * 24 * 60 * 60 * 1000;
  return (devices || []).filter(function (d) {
    return (Number(d.lastSeenAt) || 0) >= cutoff;
  });
}

function parseSwapLog_(rawCell, nowMs) {
  const cutoff = (nowMs || Date.now()) - 30 * 24 * 60 * 60 * 1000;
  const raw = String(rawCell || '').trim();
  if (!raw) return [];
  let arr = [];
  if (raw.charAt(0) === '[') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed;
    } catch (e) {}
  } else {
    arr = raw.split(/[,;\s]+/);
  }
  return arr
    .map(function (v) {
      return Number(v) || 0;
    })
    .filter(function (ts) {
      return ts >= cutoff;
    });
}

function getSwapsRemaining_(swapLog) {
  return Math.max(0, MAX_DEVICE_SWAPS_PER_30D - (swapLog ? swapLog.length : 0));
}

function writeActiveDevicesCell_(sh, rowNum, devices) {
  const val = devices && devices.length ? JSON.stringify(devices) : '';
  sh.getRange(rowNum, 5).setValue(val);
}

function formatPublicDevices_(devices) {
  return (devices || []).map(function (d) {
    return {
      id: d.id,
      label: d.label || 'Perangkat',
      lastSeenAt: Number(d.lastSeenAt) || 0,
    };
  });
}

function handleActivateLicense_(req) {
  const code = String(req.licenseCode || '').trim().toUpperCase();
  const deviceId = String(req.deviceId || '').trim().toUpperCase();
  const deviceLabel = String(req.deviceLabel || '').trim() || 'Perangkat';
  if (!code || !deviceId) {
    return jsonResp(false, { error: 'Kode lisensi dan ID Perangkat wajib diisi.' });
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(LIC_CONFIG.SHEET_LISENSI);
  if (!sh) return jsonResp(false, { error: 'Tab Lisensi belum disiapkan.' });

  const lic = findLicenseRow_(sh, code);
  if (!lic) return jsonResp(false, { error: 'Kode lisensi tidak ditemukan.' });
  if (lic.status !== 'AKTIF') {
    return jsonResp(false, {
      error: 'Kode lisensi berstatus ' + (lic.status || 'NONAKTIF') + '.',
    });
  }
  if (isExpired_(lic.expired)) {
    return jsonResp(false, {
      error: 'Masa berlaku lisensi telah berakhir (' + lic.expired + ').',
    });
  }

  const nowMs = Date.now();
  const nowStr = Utilities.formatDate(new Date(nowMs), LIC_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  let devices = parseActiveDevices_(lic.deviceIdRaw, lic.activatedAt, nowMs);

  let existingIdx = -1;
  for (let i = 0; i < devices.length; i++) {
    if (devices[i].id === deviceId) {
      existingIdx = i;
      break;
    }
  }

  if (existingIdx >= 0) {
    devices[existingIdx].lastSeenAt = nowMs;
    if (deviceLabel && deviceLabel !== 'Perangkat') {
      devices[existingIdx].label = deviceLabel;
    }
    writeActiveDevicesCell_(sh, lic.rowNum, devices);
    if (!lic.activatedAt) sh.getRange(lic.rowNum, 7).setValue(nowStr);
  } else {
    const beforePruneLen = devices.length;
    devices = pruneExpiredDevices_(devices, nowMs);
    if (devices.length !== beforePruneLen) {
      writeActiveDevicesCell_(sh, lic.rowNum, devices);
    }

    if (devices.length >= lic.maxDevice) {
      const swapLog = parseSwapLog_(lic.swapLogRaw, nowMs);
      return jsonResp(false, {
        code: 'DEVICE_LIMIT_REACHED',
        error: 'Kuota perangkat aktif penuh (' + lic.maxDevice + ' HP).',
        devices: formatPublicDevices_(devices),
        maxDevice: lic.maxDevice,
        swapsRemaining: getSwapsRemaining_(swapLog),
      });
    }

    devices.push({
      id: deviceId,
      label: deviceLabel,
      lastSeenAt: nowMs,
      activatedAt: nowMs,
    });
    writeActiveDevicesCell_(sh, lic.rowNum, devices);
    if (!lic.activatedAt) sh.getRange(lic.rowNum, 7).setValue(nowStr);
  }

  const cfg = getConfigMap_(ss);
  return jsonResp(true, {
    licenseCode: lic.code,
    buyerName: lic.buyerName,
    status: lic.status,
    maxDevice: lic.maxDevice,
    activeCount: devices.length,
    latestVersion: cfg.latestVersion,
    apkUrl: cfg.apkUrl,
    releaseNote: cfg.releaseNote,
  });
}

function handleVerifyLicense_(req) {
  const code = String(req.licenseCode || '').trim().toUpperCase();
  const deviceId = String(req.deviceId || '').trim().toUpperCase();
  const deviceLabel = String(req.deviceLabel || '').trim();
  if (!code || !deviceId) {
    return jsonResp(false, { error: 'Data verifikasi tidak lengkap.' });
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(LIC_CONFIG.SHEET_LISENSI);
  if (!sh) return jsonResp(false, { error: 'Tab Lisensi tidak ditemukan.' });

  const lic = findLicenseRow_(sh, code);
  if (!lic) return jsonResp(false, { status: 'INVALID', error: 'Kode lisensi tidak valid.' });
  if (lic.status !== 'AKTIF') {
    return jsonResp(false, { status: lic.status, error: 'Lisensi ' + lic.status + '.' });
  }
  if (isExpired_(lic.expired)) {
    return jsonResp(false, { status: 'EXPIRED', error: 'Lisensi kedaluwarsa.' });
  }

  const nowMs = Date.now();
  const devices = parseActiveDevices_(lic.deviceIdRaw, lic.activatedAt, nowMs);
  let foundIdx = -1;
  for (let i = 0; i < devices.length; i++) {
    if (devices[i].id === deviceId) {
      foundIdx = i;
      break;
    }
  }

  if (foundIdx < 0) {
    return jsonResp(false, {
      code: 'DEVICE_REPLACED',
      error: 'Lisensi telah dipindahkan ke perangkat lain.',
    });
  }

  devices[foundIdx].lastSeenAt = nowMs;
  if (deviceLabel) devices[foundIdx].label = deviceLabel;
  writeActiveDevicesCell_(sh, lic.rowNum, devices);

  const cfg = getConfigMap_(ss);
  return jsonResp(true, {
    buyerName: lic.buyerName,
    status: lic.status,
    maxDevice: lic.maxDevice,
    activeCount: devices.length,
    latestVersion: cfg.latestVersion,
    apkUrl: cfg.apkUrl,
    releaseNote: cfg.releaseNote,
  });
}

function handleReplaceLicenseDevice_(req) {
  const code = String(req.licenseCode || '').trim().toUpperCase();
  const deviceId = String(req.deviceId || '').trim().toUpperCase();
  const deviceLabel = String(req.deviceLabel || '').trim() || 'Perangkat';
  const replaceDeviceId = String(req.replaceDeviceId || '').trim().toUpperCase();
  if (!code || !deviceId || !replaceDeviceId) {
    return jsonResp(false, {
      error: 'Kode lisensi, ID perangkat baru, dan perangkat lama wajib diisi.',
    });
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(LIC_CONFIG.SHEET_LISENSI);
  if (!sh) return jsonResp(false, { error: 'Tab Lisensi belum disiapkan.' });
  ensureLicenseColumns_(sh);

  const lic = findLicenseRow_(sh, code);
  if (!lic) return jsonResp(false, { error: 'Kode lisensi tidak ditemukan.' });
  if (lic.status !== 'AKTIF') {
    return jsonResp(false, {
      error: 'Kode lisensi berstatus ' + (lic.status || 'NONAKTIF') + '.',
    });
  }
  if (isExpired_(lic.expired)) {
    return jsonResp(false, {
      error: 'Masa berlaku lisensi telah berakhir (' + lic.expired + ').',
    });
  }

  const nowMs = Date.now();
  const nowStr = Utilities.formatDate(new Date(nowMs), LIC_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  const swapLog = parseSwapLog_(lic.swapLogRaw, nowMs);
  if (swapLog.length >= MAX_DEVICE_SWAPS_PER_30D) {
    return jsonResp(false, {
      code: 'SWAP_LIMIT_REACHED',
      error:
        'Batas pindah perangkat mandiri (' +
        MAX_DEVICE_SWAPS_PER_30D +
        'x dalam 30 hari) telah tercapai. Hubungi admin.',
      swapsRemaining: 0,
    });
  }

  let devices = pruneExpiredDevices_(
    parseActiveDevices_(lic.deviceIdRaw, lic.activatedAt, nowMs),
    nowMs
  );
  const replacedExists = devices.some(function (d) {
    return d.id === replaceDeviceId;
  });
  devices = devices.filter(function (d) {
    return d.id !== replaceDeviceId && d.id !== deviceId;
  });

  if (!replacedExists && devices.length >= lic.maxDevice) {
    return jsonResp(false, {
      code: 'DEVICE_LIMIT_REACHED',
      error: 'Daftar perangkat berubah. Pilih kembali perangkat yang ingin diganti.',
      devices: formatPublicDevices_(devices),
      maxDevice: lic.maxDevice,
      swapsRemaining: getSwapsRemaining_(swapLog),
    });
  }

  devices.push({
    id: deviceId,
    label: deviceLabel,
    lastSeenAt: nowMs,
    activatedAt: nowMs,
  });

  swapLog.push(nowMs);
  writeActiveDevicesCell_(sh, lic.rowNum, devices);
  sh.getRange(lic.rowNum, 9).setValue(JSON.stringify(swapLog));
  if (!lic.activatedAt) sh.getRange(lic.rowNum, 7).setValue(nowStr);

  const cfg = getConfigMap_(ss);
  return jsonResp(true, {
    licenseCode: lic.code,
    buyerName: lic.buyerName,
    status: lic.status,
    maxDevice: lic.maxDevice,
    activeCount: devices.length,
    swapsRemaining: getSwapsRemaining_(swapLog),
    latestVersion: cfg.latestVersion,
    apkUrl: cfg.apkUrl,
    releaseNote: cfg.releaseNote,
  });
}

function handleDeactivateLicense_(req) {
  const code = String(req.licenseCode || '').trim().toUpperCase();
  const deviceId = String(req.deviceId || '').trim().toUpperCase();
  if (!code || !deviceId) {
    return jsonResp(false, { error: 'Kode lisensi dan ID Perangkat wajib diisi.' });
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(LIC_CONFIG.SHEET_LISENSI);
  if (!sh) return jsonResp(false, { error: 'Tab Lisensi belum disiapkan.' });

  const lic = findLicenseRow_(sh, code);
  if (!lic) return jsonResp(false, { error: 'Kode lisensi tidak ditemukan.' });

  const nowMs = Date.now();
  const devices = parseActiveDevices_(lic.deviceIdRaw, lic.activatedAt, nowMs).filter(function (d) {
    return d.id !== deviceId;
  });
  writeActiveDevicesCell_(sh, lic.rowNum, devices);

  return jsonResp(true, {
    licenseCode: lic.code,
    activeCount: devices.length,
    maxDevice: lic.maxDevice,
  });
}

function jsonResp(ok, extra) {
  const payload = Object.assign({ ok: Boolean(ok) }, extra || {});
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}
