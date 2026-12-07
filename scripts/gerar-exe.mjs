// Gera o Antiliso.exe: um único arquivo que roda sem Node instalado.
// Uso: node scripts/gerar-exe.mjs   (ou dois cliques em "Gerar Antiliso.exe.bat")
import { execFileSync, execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'
import { buildICO } from './lib/icon.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const work = path.join(root, 'build')
const exe = path.join(root, 'Antiliso.exe')
fs.mkdirSync(work, { recursive: true })

console.log('1/5  Compilando o app...')
execSync('npx vite build --logLevel error', { cwd: root, stdio: 'inherit' })

console.log('2/5  Empacotando o servidor...')
const bundle = await rolldown({ input: path.join(root, 'desktop', 'server.mjs'), platform: 'node', logLevel: 'silent' })
await bundle.write({ file: path.join(work, 'server.cjs'), format: 'cjs' })
await bundle.close()

console.log('3/5  Criando o ícone...')
const ico = path.join(work, 'antiliso.ico')
fs.writeFileSync(ico, buildICO())

console.log('4/5  Preparando o executável base...')
const base = path.join(work, 'node-base.exe')
fs.copyFileSync(process.execPath, base)
const rcedit = path.join(root, 'node_modules', 'rcedit', 'bin', process.arch === 'ia32' ? 'rcedit.exe' : 'rcedit-x64.exe')
execFileSync(rcedit, [
  base,
  '--set-icon', ico,
  '--set-version-string', 'ProductName', 'Antiliso',
  '--set-version-string', 'FileDescription', 'Antiliso - Financas pessoais',
  '--set-version-string', 'CompanyName', 'Antiliso',
  '--set-version-string', 'InternalName', 'Antiliso',
  '--set-version-string', 'OriginalFilename', 'Antiliso.exe',
  '--set-version-string', 'LegalCopyright', 'Uso pessoal',
  '--set-file-version', '1.1.0',
  '--set-product-version', '1.1.0',
])

console.log('5/5  Embutindo o app no executável...')
const dist = path.join(root, 'dist')
const assets = {}
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f)
    if (fs.statSync(full).isDirectory()) walk(full)
    else {
      const key = path.relative(dist, full).split(path.sep).join('/')
      if (key !== 'rede.json') assets[key] = full
    }
  }
}
walk(dist)
const config = path.join(work, 'sea-config.json')
fs.writeFileSync(
  config,
  JSON.stringify(
    {
      main: path.join(work, 'server.cjs'),
      output: exe,
      executable: base,
      disableExperimentalSEAWarning: true,
      useCodeCache: false,
      assets,
    },
    null,
    2,
  ),
)
if (fs.existsSync(exe)) fs.rmSync(exe)
execFileSync(process.execPath, ['--build-sea', config], { cwd: root, stdio: 'inherit' })
fs.rmSync(base, { force: true })

const mb = (fs.statSync(exe).size / 1048576).toFixed(0)
console.log(`\nPronto: ${exe} (${mb} MB, ${Object.keys(assets).length} arquivos do app embutidos).`)
