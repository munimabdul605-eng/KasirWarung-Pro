import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const W = 320;
const H = 240;
const OUT_DIR = path.resolve('public/assets/products');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(rgba, width, height) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function createCanvas() {
  // 2x supersampled buffer (640x480) downsampled to 320x240 for crisp AA edges
  const sw = W * 2;
  const sh = H * 2;
  const buf = new Uint8ClampedArray(sw * sh * 4);

  function blend(x, y, r, g, b, a) {
    if (x < 0 || x >= sw || y < 0 || y >= sh || a <= 0) return;
    const idx = (y * sw + x) * 4;
    const sa = a / 255;
    const da = buf[idx + 3] / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 0) return;
    buf[idx] = Math.round((r * sa + buf[idx] * da * (1 - sa)) / outA);
    buf[idx + 1] = Math.round((g * sa + buf[idx + 1] * da * (1 - sa)) / outA);
    buf[idx + 2] = Math.round((b * sa + buf[idx + 2] * da * (1 - sa)) / outA);
    buf[idx + 3] = Math.round(outA * 255);
  }

  function roundedRect(x, y, w, h, radius, hex, alpha = 255, specular = false) {
    const [cr, cg, cb] = hexToRgb(hex);
    const x0 = Math.max(0, Math.floor(x * 2));
    const y0 = Math.max(0, Math.floor(y * 2));
    const x1 = Math.min(sw - 1, Math.ceil((x + w) * 2));
    const y1 = Math.min(sh - 1, Math.ceil((y + h) * 2));
    const rr = radius * 2;
    const rx0 = x * 2;
    const ry0 = y * 2;
    const rx1 = (x + w) * 2;
    const ry1 = (y + h) * 2;

    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const cx = Math.max(rx0 + rr, Math.min(px, rx1 - rr));
        const cy = Math.max(ry0 + rr, Math.min(py, ry1 - rr));
        const dist = Math.hypot(px - cx, py - cy);
        if (dist <= rr) {
          let r = cr;
          let g = cg;
          let b = cb;
          if (specular) {
            const relX = (px - rx0) / Math.max(1, rx1 - rx0);
            const gloss = Math.exp(-Math.pow((relX - 0.24) / 0.12, 2)) * 38;
            const shade = Math.max(0, (relX - 0.65) * 42);
            r = Math.min(255, Math.max(0, r + gloss - shade));
            g = Math.min(255, Math.max(0, g + gloss - shade));
            b = Math.min(255, Math.max(0, b + gloss - shade));
          }
          blend(px, py, r, g, b, alpha);
        }
      }
    }
  }

  function ellipse(cx, cy, rx, ry, hex, alpha = 255, specular = false) {
    const [cr, cg, cb] = hexToRgb(hex);
    const scx = cx * 2;
    const scy = cy * 2;
    const srx = rx * 2;
    const sry = ry * 2;
    const x0 = Math.max(0, Math.floor(scx - srx));
    const y0 = Math.max(0, Math.floor(scy - sry));
    const x1 = Math.min(sw - 1, Math.ceil(scx + srx));
    const y1 = Math.min(sh - 1, Math.ceil(scy + sry));

    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const nx = (px - scx) / srx;
        const ny = (py - scy) / sry;
        if (nx * nx + ny * ny <= 1) {
          let r = cr;
          let g = cg;
          let b = cb;
          if (specular) {
            const gloss = Math.exp(-Math.pow((nx + 0.35) / 0.28, 2) - Math.pow((ny + 0.35) / 0.28, 2)) * 45;
            r = Math.min(255, r + gloss);
            g = Math.min(255, g + gloss);
            b = Math.min(255, b + gloss);
          }
          blend(px, py, r, g, b, alpha);
        }
      }
    }
  }

  function shadow() {
    ellipse(160, 210, 86, 12, '#0F172A', 36, false);
    ellipse(160, 210, 58, 7, '#0F172A', 28, false);
  }

  function toPngBuffer() {
    const out = Buffer.alloc(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const idx = ((y * 2 + dy) * sw + (x * 2 + dx)) * 4;
            const sa = buf[idx + 3];
            r += buf[idx] * sa;
            g += buf[idx + 1] * sa;
            b += buf[idx + 2] * sa;
            a += sa;
          }
        }
        const outIdx = (y * W + x) * 4;
        if (a > 0) {
          out[outIdx] = Math.round(r / a);
          out[outIdx + 1] = Math.round(g / a);
          out[outIdx + 2] = Math.round(b / a);
          out[outIdx + 3] = Math.round(a / 4);
        }
      }
    }
    return encodePng(out, W, H);
  }

  return { roundedRect, ellipse, shadow, toPngBuffer };
}

const generators = {
  'indomie.png': (c) => {
    c.shadow();
    c.roundedRect(76, 48, 168, 152, 16, '#F8FAFC', 255, true);
    c.roundedRect(76, 48, 168, 44, 16, '#DC2626', 255, true);
    c.roundedRect(76, 76, 168, 16, 0, '#DC2626', 255, false);
    c.roundedRect(92, 108, 136, 42, 8, '#F59E0B', 255, false);
    c.ellipse(160, 174, 48, 22, '#FDE68A', 255, false);
    c.ellipse(160, 174, 34, 13, '#D97706', 255, false);
  },
  'aqua.png': (c) => {
    c.shadow();
    c.roundedRect(142, 26, 36, 20, 6, '#0284C7', 255, true);
    c.roundedRect(130, 44, 60, 22, 10, '#BAE6FD', 235, true);
    c.roundedRect(114, 60, 92, 146, 22, '#E0F2FE', 240, true);
    c.roundedRect(114, 106, 92, 54, 4, '#0284C7', 255, true);
    c.roundedRect(126, 122, 68, 14, 4, '#FFFFFF', 235, false);
    c.roundedRect(126, 142, 46, 8, 4, '#38BDF8', 255, false);
  },
  'teh-pucuk.png': (c) => {
    c.shadow();
    c.roundedRect(142, 28, 36, 18, 6, '#15803D', 255, true);
    c.roundedRect(118, 44, 84, 162, 22, '#78350F', 240, true);
    c.roundedRect(118, 98, 84, 58, 4, '#16A34A', 255, true);
    c.ellipse(160, 126, 24, 14, '#FEF08A', 255, false);
    c.ellipse(160, 126, 14, 8, '#15803D', 255, false);
  },
  'minyak-goreng.png': (c) => {
    c.shadow();
    c.roundedRect(140, 24, 40, 18, 5, '#D97706', 255, true);
    c.roundedRect(98, 40, 124, 166, 22, '#FBBF24', 245, true);
    c.roundedRect(110, 56, 24, 52, 10, '#FEF3C7', 220, false);
    c.roundedRect(104, 112, 112, 54, 8, '#0F766E', 255, true);
    c.roundedRect(122, 126, 76, 12, 4, '#FFFFFF', 240, false);
    c.roundedRect(132, 144, 56, 8, 4, '#FDE047', 240, false);
  },
  'gula-pasir.png': (c) => {
    c.shadow();
    c.roundedRect(88, 42, 144, 164, 24, '#16A34A', 255, true);
    c.roundedRect(100, 60, 120, 124, 16, '#F0FDF4', 255, false);
    c.roundedRect(114, 86, 92, 34, 8, '#15803D', 255, false);
    c.roundedRect(122, 134, 76, 12, 6, '#BBF7D0', 255, false);
    c.roundedRect(128, 152, 64, 10, 5, '#86EFAC', 255, false);
  },
  'beras.png': (c) => {
    c.shadow();
    c.roundedRect(80, 44, 160, 162, 26, '#F1F5F9', 255, true);
    c.roundedRect(96, 36, 128, 18, 8, '#CBD5E1', 255, false);
    c.roundedRect(80, 96, 160, 62, 6, '#0F766E', 255, true);
    c.ellipse(160, 126, 38, 18, '#FEF3C7', 255, false);
    c.roundedRect(132, 120, 56, 12, 6, '#D97706', 255, false);
    c.roundedRect(108, 174, 104, 10, 5, '#94A3B8', 180, false);
  },
  'telur.png': (c) => {
    c.shadow();
    c.roundedRect(72, 144, 176, 56, 14, '#CBD5E1', 255, true);
    c.ellipse(116, 122, 28, 38, '#E7B98A', 255, true);
    c.ellipse(160, 114, 30, 42, '#DDA874', 255, true);
    c.ellipse(204, 124, 28, 38, '#E7B98A', 255, true);
    c.roundedRect(86, 158, 148, 24, 8, '#94A3B8', 220, false);
  },
  'kopi.png': (c) => {
    c.shadow();
    c.roundedRect(88, 38, 144, 168, 16, '#1E293B', 255, true);
    c.roundedRect(98, 56, 124, 62, 10, '#B91C1C', 255, true);
    c.ellipse(160, 148, 42, 28, '#FFFFFF', 255, false);
    c.ellipse(160, 144, 28, 16, '#78350F', 255, false);
    c.roundedRect(120, 74, 80, 16, 6, '#FDE047', 255, false);
  },
  'snack.png': (c) => {
    c.shadow();
    c.roundedRect(90, 34, 140, 172, 20, '#DC2626', 255, true);
    c.roundedRect(90, 34, 140, 16, 8, '#991B1B', 255, false);
    c.roundedRect(90, 190, 140, 16, 8, '#991B1B', 255, false);
    c.ellipse(160, 118, 52, 42, '#F59E0B', 255, true);
    c.ellipse(160, 118, 34, 22, '#FEF08A', 255, false);
    c.roundedRect(122, 76, 76, 16, 6, '#FFFFFF', 240, false);
  },
  'susu-uht.png': (c) => {
    c.shadow();
    c.roundedRect(108, 46, 104, 158, 12, '#FFFFFF', 255, true);
    c.roundedRect(122, 30, 76, 20, 6, '#1D4ED8', 255, true);
    c.roundedRect(108, 76, 104, 72, 0, '#2563EB', 255, true);
    c.ellipse(160, 112, 26, 20, '#FFFFFF', 255, false);
    c.roundedRect(124, 164, 72, 12, 4, '#93C5FD', 255, false);
  },
  'sabun.png': (c) => {
    c.shadow();
    c.roundedRect(68, 74, 184, 106, 22, '#E11D48', 255, true);
    c.roundedRect(86, 94, 148, 66, 14, '#FFFFFF', 245, false);
    c.roundedRect(108, 112, 104, 18, 6, '#E11D48', 255, false);
    c.roundedRect(124, 138, 72, 10, 5, '#FDA4AF', 255, false);
  },
  'deterjen.png': (c) => {
    c.shadow();
    c.roundedRect(84, 42, 152, 164, 20, '#0284C7', 255, true);
    c.roundedRect(96, 62, 128, 86, 14, '#FFFFFF', 245, false);
    c.ellipse(160, 104, 34, 24, '#10B981', 255, true);
    c.ellipse(160, 104, 18, 12, '#FEF08A', 255, false);
    c.roundedRect(108, 164, 104, 16, 6, '#38BDF8', 255, false);
  },
  'kecap.png': (c) => {
    c.shadow();
    c.roundedRect(142, 24, 36, 20, 6, '#15803D', 255, true);
    c.roundedRect(116, 42, 88, 164, 22, '#1E1B18', 255, true);
    c.roundedRect(116, 90, 88, 76, 6, '#15803D', 255, true);
    c.roundedRect(128, 108, 64, 24, 6, '#FEF08A', 255, false);
    c.roundedRect(136, 140, 48, 10, 4, '#FFFFFF', 235, false);
  },
  'gas-lpg.png': (c) => {
    c.shadow();
    c.roundedRect(128, 30, 64, 22, 8, '#15803D', 255, true);
    c.roundedRect(148, 42, 24, 18, 4, '#94A3B8', 255, false);
    c.ellipse(160, 126, 64, 70, '#84CC16', 255, true);
    c.roundedRect(100, 114, 120, 26, 6, '#15803D', 255, false);
    c.roundedRect(122, 122, 76, 10, 4, '#FFFFFF', 240, false);
    c.roundedRect(126, 186, 68, 18, 6, '#365314', 255, false);
  },
};

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const [filename, draw] of Object.entries(generators)) {
  const canvas = createCanvas();
  draw(canvas);
  fs.writeFileSync(path.join(OUT_DIR, filename), canvas.toPngBuffer());
}
console.log(`Generated ${Object.keys(generators).length} studio product PNGs in ${OUT_DIR}`);
