import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const outDir = path.resolve(process.cwd(), 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([signature, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const primary = [0x1f, 0x4e, 0x79, 0xff]; // #1F4E79
  const white = [0xff, 0xff, 0xff, 0xff];
  const cornerRadius = maskable ? 0 : size * 0.19;

  const cx = size / 2;
  const cy = size / 2;
  const glyphScale = maskable ? 0.54 : 0.62;
  const outerR = (size * glyphScale) / 2;
  const innerR = outerR * 0.56;
  const gapAngle = 0.68; // radians open on right side for stylized 'C'

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let insideBg = true;
      if (cornerRadius > 0) {
        const dx = Math.max(0, cornerRadius - x, x - (size - 1 - cornerRadius));
        const dy = Math.max(0, cornerRadius - y, y - (size - 1 - cornerRadius));
        if (dx * dx + dy * dy > cornerRadius * cornerRadius) {
          insideBg = false;
        }
      }

      const idx = (y * size + x) * 4;
      if (!insideBg) {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
        continue;
      }

      const rx = x + 0.5 - cx;
      const ry = y + 0.5 - cy;
      const dist = Math.hypot(rx, ry);
      const angle = Math.abs(Math.atan2(ry, rx));

      const isC = dist <= outerR && dist >= innerR && angle >= gapAngle;
      const barTop = cy - outerR * 0.34;
      const barH = outerR * 0.24;
      const barLeft = cx + innerR * 0.45;
      const barRight = cx + outerR * 0.94;
      const isDot = Math.hypot(rx - outerR * 0.62, ry) <= innerR * 0.23;

      const color = isC || isDot ? white : primary;
      buf[idx] = color[0];
      buf[idx + 1] = color[1];
      buf[idx + 2] = color[2];
      buf[idx + 3] = color[3];
      void barTop;
      void barH;
      void barLeft;
      void barRight;
    }
  }
  return encodePng(size, size, buf);
}

const specs = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-512-maskable.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
];

for (const s of specs) {
  const png = renderIcon(s.size, s.maskable);
  fs.writeFileSync(path.join(outDir, s.file), png);
  console.log(`wrote ${s.file} (${s.size}x${s.size}, ${png.length} bytes)`);
}
