// Desenho da marca do Antiliso em PNG/ICO, sem dependências externas.
import zlib from 'node:zlib'

const BG = [0x0a, 0x0a, 0x0a]
const FG = [0xfa, 0xfa, 0xfa]
// Marca: linha em ziguezague subindo (mesmas coordenadas 0–64 do favicon.svg).
const LINE = [
  [13, 43],
  [25, 31],
  [33, 39],
  [51, 21],
]
const HALF = 6.5 / 2

function distToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

const onLine = (u, v) => LINE.slice(1).some((p, i) => distToSegment(u, v, LINE[i], p) <= HALF)

/** Dentro do quadrado de cantos arredondados (raio 16 em 64) — usado no ícone do .exe. */
function inRounded(u, v, r = 16) {
  const cx = Math.min(Math.max(u, r), 64 - r)
  const cy = Math.min(Math.max(v, r), 64 - r)
  return (u - cx) ** 2 + (v - cy) ** 2 <= r * r && u >= 0 && v >= 0 && u <= 64 && v <= 64
}

/** Pixels RGBA da marca. `rounded`: cantos transparentes (ícone de janela); senão quadrado cheio. */
export function drawMark(size, { rounded = false } = {}) {
  const k = size / 64
  const px = Buffer.alloc(size * size * 4)
  const SUB = 4
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inside = 0
      let ink = 0
      for (let sy = 0; sy < SUB; sy++)
        for (let sx = 0; sx < SUB; sx++) {
          const u = (x + (sx + 0.5) / SUB) / k
          const v = (y + (sy + 0.5) / SUB) / k
          if (rounded && !inRounded(u, v)) continue
          inside++
          if (onLine(u, v)) ink++
        }
      const n = SUB * SUB
      const a = ink / Math.max(1, inside)
      const i = (y * size + x) * 4
      for (let c = 0; c < 3; c++) px[i + c] = Math.round(BG[c] + (FG[c] - BG[c]) * a)
      px[i + 3] = Math.round((inside / n) * 255)
    }
  }
  return px
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

/** Codifica RGBA em PNG. Com `alpha: false` grava RGB (ícones do iPhone não podem ter transparência). */
export function encodePNG(size, rgba, { alpha = true } = {}) {
  const ch = alpha ? 4 : 3
  const raw = Buffer.alloc(size * (size * ch + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * ch + 1)] = 0
    for (let x = 0; x < size; x++) {
      const s = (y * size + x) * 4
      const d = y * (size * ch + 1) + 1 + x * ch
      raw[d] = rgba[s]
      raw[d + 1] = rgba[s + 1]
      raw[d + 2] = rgba[s + 2]
      if (alpha) raw[d + 3] = rgba[s + 3]
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = alpha ? 6 : 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Arquivo .ico com imagens PNG (formato aceito pelo Windows Vista em diante). */
export function buildICO(sizes = [256, 64, 48, 32, 16]) {
  const images = sizes.map((s) => encodePNG(s, drawMark(s, { rounded: true })))
  const header = Buffer.alloc(6 + 16 * images.length)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach((img, i) => {
    const e = 6 + i * 16
    const s = sizes[i]
    header[e] = s >= 256 ? 0 : s
    header[e + 1] = s >= 256 ? 0 : s
    header[e + 2] = 0
    header[e + 3] = 0
    header.writeUInt16LE(1, e + 4)
    header.writeUInt16LE(32, e + 6)
    header.writeUInt32LE(img.length, e + 8)
    header.writeUInt32LE(offset, e + 12)
    offset += img.length
  })
  return Buffer.concat([header, ...images])
}
