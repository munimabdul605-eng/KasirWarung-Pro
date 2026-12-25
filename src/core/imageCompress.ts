export async function compressImageFile(
  file: Blob,
  maxDimension = 260,
  quality = 0.82
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('File bukan gambar yang valid.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/jpeg', quality);
}

function rgbDist(
  data: Uint8ClampedArray,
  idx: number,
  r: number,
  g: number,
  b: number
): number {
  return Math.hypot(data[idx] - r, data[idx + 1] - g, data[idx + 2] - b);
}

function runCornerFloodMask(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  corners: ReadonlyArray<readonly [number, number, number]>,
  tolerance: number
): { bg: Uint8Array; count: number } {
  const total = width * height;
  const bg = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  let count = 0;

  const nearestDist = (idx: number): number => {
    let best = Infinity;
    for (const [cr, cg, cb] of corners) {
      const d = rgbDist(data, idx, cr, cg, cb);
      if (d < best) best = d;
    }
    return best;
  };

  const trySeed = (x: number, y: number) => {
    const pos = y * width + x;
    if (visited[pos]) return;
    visited[pos] = 1;
    const idx = pos * 4;
    if (data[idx + 3] === 0 || nearestDist(idx) <= tolerance) {
      bg[pos] = 1;
      count++;
      queue[tail++] = pos;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    if (height > 1) trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    if (width > 1) trySeed(width - 1, y);
  }

  const maxCornerDist = tolerance * 1.45;
  while (head < tail) {
    const pos = queue[head++];
    const pIdx = pos * 4;
    const pr = data[pIdx];
    const pg = data[pIdx + 1];
    const pb = data[pIdx + 2];
    const px = pos % width;
    const py = (pos - px) / width;

    const neighbors = [
      px > 0 ? pos - 1 : -1,
      px + 1 < width ? pos + 1 : -1,
      py > 0 ? pos - width : -1,
      py + 1 < height ? pos + width : -1,
    ];

    for (const nPos of neighbors) {
      if (nPos < 0 || visited[nPos]) continue;
      visited[nPos] = 1;
      const nIdx = nPos * 4;
      const cDist = nearestDist(nIdx);
      const stepDist = rgbDist(data, nIdx, pr, pg, pb);
      if (
        data[nIdx + 3] === 0 ||
        cDist <= tolerance ||
        (stepDist <= 14 && cDist <= maxCornerDist)
      ) {
        bg[nPos] = 1;
        count++;
        queue[tail++] = nPos;
      }
    }
  }

  return { bg, count };
}

export function stripBackgroundRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance = 42
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data);
  if (width <= 0 || height <= 0) return out;

  const cornerCoords: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  const corners = cornerCoords
    .map(([x, y]) => (y * width + x) * 4)
    .filter((idx) => data[idx + 3] > 0)
    .map((idx) => [data[idx], data[idx + 1], data[idx + 2]] as const);

  if (corners.length === 0) return out;

  const total = width * height;
  let effectiveTol = tolerance;
  let mask = runCornerFloodMask(data, width, height, corners, effectiveTol);
  if (mask.count / total > 0.9) {
    effectiveTol = tolerance * 0.55;
    mask = runCornerFloodMask(data, width, height, corners, effectiveTol);
    if (mask.count / total > 0.9) {
      return out;
    }
  }

  const featherDist = effectiveTol * 1.4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pos = y * width + x;
      const idx = pos * 4;
      if (mask.bg[pos]) {
        out[idx + 3] = 0;
        continue;
      }
      const touchesBg =
        (x > 0 && mask.bg[pos - 1]) ||
        (x + 1 < width && mask.bg[pos + 1]) ||
        (y > 0 && mask.bg[pos - width]) ||
        (y + 1 < height && mask.bg[pos + width]);
      if (touchesBg) {
        let best = Infinity;
        for (const [cr, cg, cb] of corners) {
          const d = rgbDist(data, idx, cr, cg, cb);
          if (d < best) best = d;
        }
        if (best < featherDist) {
          out[idx + 3] = Math.round(out[idx + 3] * 0.45);
        }
      }
    }
  }

  return out;
}

export function trimTransparentRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  pad = 4
): { data: Uint8ClampedArray; width: number; height: number } {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { data: new Uint8ClampedArray(data), width, height };
  }

  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(width - 1, maxX + pad);
  const y1 = Math.min(height - 1, maxY + pad);
  const outW = x1 - x0 + 1;
  const outH = y1 - y0 + 1;
  const out = new Uint8ClampedArray(outW * outH * 4);

  for (let row = 0; row < outH; row++) {
    const srcStart = ((y0 + row) * width + x0) * 4;
    const dstStart = row * outW * 4;
    out.set(data.subarray(srcStart, srcStart + outW * 4), dstStart);
  }

  return { data: out, width: outW, height: outH };
}

export async function removeLightBackgroundToPng(
  source: Blob | string,
  maxDimension = 260,
  tolerance = 42
): Promise<string> {
  const srcUrl =
    typeof source === 'string'
      ? source
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
          reader.readAsDataURL(source);
        });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    if (/^https:\/\//i.test(srcUrl)) {
      el.crossOrigin = 'anonymous';
    }
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal memuat gambar untuk hapus background.'));
    el.src = srcUrl;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return srcUrl;

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const imgData = ctx.getImageData(0, 0, width, height);
  const stripped = stripBackgroundRgba(imgData.data, width, height, tolerance);
  const trimmed = trimTransparentRgba(stripped, width, height, 4);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = trimmed.width;
  outCanvas.height = trimmed.height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return srcUrl;

  outCtx.putImageData(
    new ImageData(
      new Uint8ClampedArray(trimmed.data),
      trimmed.width,
      trimmed.height
    ),
    0,
    0
  );
  return outCanvas.toDataURL('image/png');
}
