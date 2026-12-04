import { useEffect, useState } from 'react'
import { useSettings } from '@/hooks/useFinance'
import { readableOn } from '@/lib/utils'

function systemDark() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

const COLOR_VARS = ['--primary', '--primary-fg', '--accent', '--accent-fg']

/** Aplica tema, paleta (preto e branco ou colorida), cantos e movimento no <html>. */
export function ThemeController() {
  const s = useSettings()
  const [sysDark, setSysDark] = useState(systemDark)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = () => setSysDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const dark = s.theme === 'system' ? sysDark : s.theme === 'dark'
    root.dataset.theme = dark ? 'dark' : 'light'
    root.dataset.palette = s.monochrome ? 'mono' : 'color'
    root.dataset.radius = s.radius
    root.dataset.motion = s.reduceMotion ? 'reduce' : 'full'
    if (s.monochrome) {
      for (const v of COLOR_VARS) root.style.removeProperty(v)
    } else {
      root.style.setProperty('--primary', s.primaryColor)
      root.style.setProperty('--primary-fg', readableOn(s.primaryColor))
      root.style.setProperty('--accent', s.accentColor)
      root.style.setProperty('--accent-fg', readableOn(s.accentColor))
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#f4f4f4')
    document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute('content', dark ? 'black-translucent' : 'default')
  }, [s.theme, s.monochrome, s.radius, s.reduceMotion, s.primaryColor, s.accentColor, sysDark])

  return null
}
