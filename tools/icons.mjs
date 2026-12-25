// Original stage cue three-lamp bezel icon generated with zero dependencies.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const payload = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  return Buffer.concat([u32(data.length), payload, u32(crc32(payload))]);
}

function blend(bg, fg, a) {
  const c = Math.max(0, Math.min(1, a));
  return [
    Math.round(bg[0] * (1 - c) + fg[0] * c),
    Math.round(bg[1] * (1 - c) + fg[1] * c),
    Math.round(bg[2] * (1 - c) + fg[2] * c)
  ];
}

function roundedBoxDist(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return out + inside - r;
}

mkdirSync('icons', { recursive: true });

const BG = [0x18, 0x1e, 0x1b];
const BEZEL = [0x26, 0x2e, 0x2a];
const RIM = [0x45, 0x52, 0x4b];
const SOCKET = [0x12, 0x16, 0x14];
const LAMPS = [
  { x: 0.27, color: [0x22, 0xa8, 0x67], hi: [0x6e, 0xe7, 0xb0] },
  { x: 0.50, color: [0xf0, 0xb4, 0x14], hi: [0xfa, 0xdb, 0x76] },
  { x: 0.73, color: [0xd9, 0x38, 0x2c], hi: [0xf5, 0x89, 0x7f] }
];

for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const cx = n * 0.5;
  const cy = n * 0.5;
  const hw = n * 0.40;
  const hh = n * 0.21;
  const br = n * 0.11;
  const lampR = n * 0.072;

  for (let y = 0; y < n; y++) {
    const row = y * (n * 3 + 1);
    data[row] = 0;
    for (let x = 0; x < n; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let col = BG;

      // Subtle outer bezel and rim highlight
      const dBox = roundedBoxDist(px, py, cx, cy, hw, hh, br);
      if (dBox < 1.2) {
        const cov = Math.max(0, Math.min(1, 1 - dBox));
        col = blend(col, RIM, cov);
      }
      const dInner = roundedBoxDist(px, py, cx, cy, hw - n * 0.018, hh - n * 0.018, br - n * 0.015);
      if (dInner < 1.2) {
        const cov = Math.max(0, Math.min(1, 1 - dInner));
        col = blend(col, BEZEL, cov);
      }

      // Three crisp physical signal lamp lenses
      for (const lamp of LAMPS) {
        const lx = n * lamp.x;
        const dLamp = Math.hypot(px - lx, py - cy);
        const dSock = dLamp - (lampR + n * 0.016);
        if (dSock < 1.2) {
          col = blend(col, SOCKET, Math.max(0, Math.min(1, 1 - dSock)));
        }
        const dLens = dLamp - lampR;
        if (dLens < 1.2) {
          const cov = Math.max(0, Math.min(1, 1 - dLens));
          // Gentle top-left studio specular arc
          const dHi = Math.hypot(px - (lx - lampR * 0.26), py - (cy - lampR * 0.28)) / (lampR * 0.72);
          const lensCol = blend(lamp.color, lamp.hi, Math.max(0, 1 - dHi) * 0.45);
          col = blend(col, lensCol, cov);
        }
      }

      const off = row + 1 + x * 3;
      data[off] = col[0];
      data[off + 1] = col[1];
      data[off + 2] = col[2];
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated stage-cue icons (180, 192, 512).');
