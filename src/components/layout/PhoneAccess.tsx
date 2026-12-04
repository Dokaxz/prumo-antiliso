import { Share, Smartphone, SquarePlus, Wifi } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IconButton } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'

interface NetworkInfo {
  urls: string[]
  qrSvg: string | null
}

const host = () => window.location.hostname
export const isLocalHost = () => ['localhost', '127.0.0.1', '[::1]'].includes(host())
const isPrivateLan = () => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host())
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

/** Lê o endereço de rede gerado pelo "Abrir Antiliso.bat" (dist/rede.json). */
export function useNetworkInfo(enabled: boolean) {
  const [info, setInfo] = useState<NetworkInfo | null | 'missing'>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    fetch('/rede.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('sem rede.json'))))
      .then((j: NetworkInfo) => alive && setInfo(Array.isArray(j?.urls) ? j : 'missing'))
      .catch(() => alive && setInfo('missing'))
    return () => {
      alive = false
    }
  }, [enabled])
  return info
}

/** QR code do endereço atual (versão publicada na internet), gerado no próprio navegador. */
export function useQrFor(url: string, enabled: boolean) {
  const [svg, setSvg] = useState<string | null>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    import('qrcode')
      .then((QR) => QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b0d12', light: '#ffffff' } }))
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(null))
    return () => {
      alive = false
    }
  }, [url, enabled])
  return svg
}

export function QrBlock({ svg, url, caption }: { svg: string | null; url: string; caption: string }) {
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
      {svg && <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} alt={`QR code para ${url}`} className="size-48 shrink-0 rounded-card bg-white p-2 shadow-card" />}
      <div className="min-w-0 text-center sm:text-left">
        <p className="text-[12.5px] text-fg-3">{caption}</p>
        <p className="mt-1 select-all break-all text-[20px] font-semibold tracking-[-0.01em] text-fg">{url}</p>
      </div>
    </div>
  )
}

const INSTALL_STEPS = [
  { icon: Share, text: 'No iPhone, abra o endereço no Safari e toque em Compartilhar.' },
  { icon: SquarePlus, text: 'Escolha “Adicionar à Tela de Início” e confirme. No Android (Chrome): menu ⋮ › Instalar app.' },
  { icon: Smartphone, text: 'Abra sempre pelo ícone do Antiliso: ele funciona até sem internet e guarda seus dados no celular.' },
]

/** Conteúdo com QR code e passo a passo para abrir o Antiliso no celular. */
export function PhoneAccessContent({ active }: { active: boolean }) {
  const local = isLocalHost()
  const lan = !local && isPrivateLan()
  const online = !local && !lan
  const info = useNetworkInfo(active && local)
  const here = `${window.location.origin}/`
  const qr = useQrFor(here, active && online && !isStandalone())

  if (online) {
    if (isStandalone()) {
      return (
        <div className="flex items-start gap-3 rounded-ctl bg-surface-2 p-4 text-[13.5px] text-fg-2">
          <Smartphone className="mt-0.5 size-5 shrink-0 text-fg" aria-hidden />
          <p>Você já está usando o Antiliso instalado como app. Ele funciona sem internet; faça backup de vez em quando em Configurações › Dados.</p>
        </div>
      )
    }
    return (
      <div className="space-y-5">
        <QrBlock svg={qr} url={here} caption="Aponte a câmera do celular ou abra este endereço:" />
        <ol className="space-y-2.5 text-[13.5px] text-fg-2">
          {INSTALL_STEPS.map((s) => (
            <li key={s.text} className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-fg">
                <s.icon className="size-3.5" aria-hidden />
              </span>
              <span className="pt-1">{s.text}</span>
            </li>
          ))}
        </ol>
        <p className="rounded-ctl bg-surface-2 p-3 text-[12.5px] leading-relaxed text-fg-3">
          Os dados de cada aparelho ficam nele mesmo. Para levar o que já cadastrou: Configurações › Dados e backup › Baixar backup, envie o arquivo para o celular e use “Restaurar backup” lá.
        </p>
      </div>
    )
  }

  if (lan) {
    return (
      <div className="flex items-start gap-3 rounded-ctl bg-surface-2 p-4 text-[13.5px] text-fg-2">
        <Wifi className="mt-0.5 size-5 shrink-0 text-fg" aria-hidden />
        <p>
          Você já está usando o Antiliso pela rede de casa ({window.location.host}). Para abrir como aplicativo, use <strong>Adicionar à Tela de Início</strong> no menu do navegador. Para funcionar fora de casa, publique o app (veja o LEIA-ME).
        </p>
      </div>
    )
  }

  if (info === null) return <p className="py-6 text-center text-[13px] text-fg-3">Procurando o endereço na rede…</p>
  if (info === 'missing' || !info.urls.length) {
    return (
      <div className="space-y-2 text-[13.5px] leading-relaxed text-fg-2">
        <p>O acesso pelo celular é liberado quando o Antiliso é aberto pelo atalho <strong>Abrir Antiliso.bat</strong> (na pasta do app).</p>
        <p className="text-fg-3">Para usar no iPhone em qualquer lugar, sem o computador, use o atalho <strong>Publicar Antiliso.bat</strong> (explicado no LEIA-ME).</p>
      </div>
    )
  }
  const main = info.urls[0]
  return (
    <div className="space-y-5">
      {info.qrSvg ? <QrBlock svg={info.qrSvg} url={main} caption="No navegador do celular (mesmo Wi-Fi), abra:" /> : null}
      {info.urls.length > 1 && <p className="text-[12px] text-fg-3">Se não abrir, tente: {info.urls.slice(1).join(' · ')}</p>}
      <ol className="space-y-2.5 text-[13.5px] text-fg-2">
        {[
          'Conecte o celular no mesmo Wi-Fi deste computador.',
          'Aponte a câmera do celular para o QR code e toque no link.',
          'No celular, use “Adicionar à Tela de Início” para abrir como aplicativo.',
        ].map((t, i) => (
          <li key={t} className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-3 text-[12px] font-semibold text-fg">{i + 1}</span>
            <span className="pt-0.5">{t}</span>
          </li>
        ))}
      </ol>
      <div className="space-y-2 rounded-ctl bg-surface-2 p-3 text-[12.5px] leading-relaxed text-fg-3">
        <p>
          <strong className="text-fg-2">Pela rede de casa, o computador precisa estar ligado</strong> com a janela do Antiliso aberta. Para usar em qualquer lugar, publique com o atalho <strong className="text-fg-2">Publicar Antiliso.bat</strong>.
        </p>
        <p>
          <strong className="text-fg-2">Não abriu?</strong> Confira se os dois estão no mesmo Wi-Fi; se o Windows perguntar sobre o firewall, clique em “Permitir acesso”.
        </p>
      </div>
    </div>
  )
}

export function PhoneAccessButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <IconButton label="Abrir no celular" onClick={() => setOpen(true)} className="max-md:hidden">
        <Smartphone className="size-[18px]" />
      </IconButton>
      <Dialog open={open} onClose={() => setOpen(false)} title="Usar no celular" description="Abra o Antiliso no seu iPhone ou Android." variant="modal">
        <PhoneAccessContent active={open} />
      </Dialog>
    </>
  )
}
