// Abre o Antiliso no computador e libera o acesso pelo celular (mesma rede Wi-Fi).
// Usado pelo "Abrir Antiliso.bat". Gera dist/rede.json com o endereço e o QR code
// que o app mostra em "Abrir no celular".
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { preview } from 'vite'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = 4173

function lanAddresses() {
  const virtual = /(vethernet|virtual|vmware|vbox|hyper-v|loopback|bluetooth|wsl|docker|tailscale|zerotier|hamachi|radmin)/i
  const out = []
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue
      let score = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address) ? 10 : 0
      if (/wi-?fi|wireless|wlan/i.test(name)) score += 5
      if (/ethernet|^eth|^en\d/i.test(name)) score += 3
      if (virtual.test(name)) score -= 20
      out.push({ name, address: a.address, score })
    }
  }
  return out.sort((a, b) => b.score - a.score)
}

const addrs = lanAddresses()
const urls = addrs.map((a) => `http://${a.address}:${PORT}/`)
const main = urls[0] ?? null

const info = {
  generatedAt: new Date().toISOString(),
  port: PORT,
  urls,
  interfaces: addrs.map((a) => a.name),
  qrSvg: main ? await QRCode.toString(main, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b0d12', light: '#ffffff' } }) : null,
}
fs.writeFileSync(path.join(root, 'dist', 'rede.json'), JSON.stringify(info))

try {
  await preview({
    root,
    logLevel: 'error',
    preview: { port: PORT, strictPort: true, host: true, open: process.env.PRUMO_NO_OPEN ? false : '/' },
  })
} catch (err) {
  console.error('\n  Nao foi possivel iniciar o Antiliso:', err?.message ?? err)
  console.error('  Talvez ele ja esteja aberto em outra janela.\n')
  process.exit(1)
}

console.log('')
console.log('  ==========================================================')
console.log('   Antiliso aberto neste computador: http://localhost:' + PORT)
if (main) {
  console.log('   No celular (mesmo Wi-Fi):      ' + main)
  for (const u of urls.slice(1)) console.log('   Outro endereco possivel:       ' + u)
} else {
  console.log('   Sem conexao de rede: o acesso pelo celular nao esta disponivel.')
}
console.log('   Mantenha esta janela aberta. Para fechar o Antiliso, feche-a.')
console.log('  ==========================================================')
if (main) {
  console.log('\n  Aponte a camera do celular para o QR code:\n')
  console.log(await QRCode.toString(main, { type: 'terminal', small: true }))
}
