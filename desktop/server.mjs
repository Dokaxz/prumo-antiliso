// Servidor do Antiliso.exe: entrega o app embutido no próprio executável,
// abre o navegador do computador e libera o acesso do celular pela mesma rede Wi-Fi.
// É empacotado em um único arquivo pelo scripts/gerar-exe.mjs.
import { exec } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import * as sea from 'node:sea'
import QRCode from 'qrcode'

const PORT = 4173
const IS_SEA = typeof sea.isSea === 'function' && sea.isSea()
const DIST = path.resolve(process.cwd(), 'dist')
const LOCAL_URL = `http://localhost:${PORT}/`

process.title = 'Antiliso'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
}

const cache = new Map()

/** Lê um arquivo do app: de dentro do .exe ou, em desenvolvimento, da pasta dist. */
function asset(rel) {
  if (cache.has(rel)) return cache.get(rel)
  let buf = null
  if (IS_SEA) {
    try {
      buf = Buffer.from(sea.getRawAsset(rel))
    } catch {
      buf = null
    }
  } else {
    const p = path.resolve(DIST, rel)
    if (p.startsWith(DIST + path.sep) && fs.existsSync(p) && fs.statSync(p).isFile()) buf = fs.readFileSync(p)
  }
  cache.set(rel, buf)
  return buf
}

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
      out.push({ address: a.address, score })
    }
  }
  return out.sort((a, b) => b.score - a.score).map((a) => `http://${a.address}:${PORT}/`)
}

function openBrowser() {
  if (process.env.ANTILISO_NO_OPEN) return
  const cmd = process.platform === 'win32' ? `start "" "${LOCAL_URL}"` : process.platform === 'darwin' ? `open "${LOCAL_URL}"` : `xdg-open "${LOCAL_URL}"`
  exec(cmd, () => {})
}

const urls = lanAddresses()
const phoneUrl = urls[0] ?? null
let rede = JSON.stringify({ urls, qrSvg: null })
if (phoneUrl) {
  QRCode.toString(phoneUrl, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b0d12', light: '#ffffff' } })
    .then((qrSvg) => (rede = JSON.stringify({ urls, qrSvg })))
    .catch(() => {})
}

function send(res, status, type, body, cacheControl, headOnly = false) {
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': body.length,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(headOnly ? undefined : body)
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405)
    return res.end()
  }
  let pathname
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://antiliso').pathname)
  } catch {
    res.writeHead(400)
    return res.end()
  }
  if (pathname === '/rede.json') return send(res, 200, MIME['.json'], Buffer.from(rede), 'no-store', req.method === 'HEAD')
  let rel = pathname.replace(/^\/+/, '')
  if (rel.includes('\\') || rel.split('/').includes('..')) {
    res.writeHead(400)
    return res.end()
  }
  if (!rel) rel = 'index.html'
  let body = asset(rel)
  if (!body && !path.extname(rel)) {
    rel = 'index.html'
    body = asset(rel)
  }
  if (!body) return send(res, 404, MIME['.txt'], Buffer.from('Não encontrado'), 'no-store', req.method === 'HEAD')
  const type = MIME[path.extname(rel).toLowerCase()] ?? 'application/octet-stream'
  send(res, 200, type, body, rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', req.method === 'HEAD')
})

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.log('\n  O Antiliso já está aberto em outra janela. Abrindo o navegador...\n')
    openBrowser()
    setTimeout(() => process.exit(0), 2500)
    return
  }
  console.error('\n  Não foi possível iniciar o Antiliso:', err?.message ?? err)
  setTimeout(() => process.exit(1), 8000)
})

server.listen(PORT, '0.0.0.0', async () => {
  console.log('')
  console.log('  ==========================================================')
  console.log(`   Antiliso aberto neste computador: ${LOCAL_URL}`)
  if (phoneUrl) {
    console.log(`   No celular (mesmo Wi-Fi):         ${phoneUrl}`)
    for (const u of urls.slice(1)) console.log(`   Outro endereço possível:          ${u}`)
  } else {
    console.log('   Sem conexão de rede: o acesso pelo celular não está disponível.')
  }
  console.log('   Mantenha esta janela aberta. Para fechar o Antiliso, feche-a.')
  console.log('  ==========================================================')
  if (phoneUrl) {
    console.log('')
    console.log('   O celular não abriu? Na primeira vez, o Windows pergunta se o')
    console.log('   Antiliso pode usar a rede: clique em "Permitir acesso".')
    console.log('   Se a pergunta não apareceu, use o "Abrir Antiliso.bat" ou libere')
    console.log('   o Antiliso.exe em Segurança do Windows > Firewall e proteção de')
    console.log('   rede > Permitir um aplicativo pelo firewall (marque "Pública").')
  }
  if (phoneUrl) {
    console.log('\n  Aponte a câmera do celular para o QR code:\n')
    console.log(await QRCode.toString(phoneUrl, { type: 'terminal', small: true }))
  }
  openBrowser()
})
