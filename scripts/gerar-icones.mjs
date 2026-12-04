// Gera os ícones PNG do Antiliso (tela inicial do celular) sem dependências externas.
// Uso: node scripts/gerar-icones.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { drawMark, encodePNG } from './lib/icon.mjs'

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')

for (const [name, size] of [
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
]) {
  // Quadrado cheio e sem transparência: o iPhone/Android aplicam o próprio arredondamento.
  fs.writeFileSync(path.join(out, name), encodePNG(size, drawMark(size), { alpha: false }))
  console.log('gerado', name)
}
