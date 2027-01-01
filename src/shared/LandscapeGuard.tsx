import { useEffect, useState } from 'react'

type LockResult = 'locked' | 'fullscreen_only' | 'unsupported'

interface OrientationWithLock extends ScreenOrientation {
  lock?: (orientation: string) => Promise<void>
}

interface FullscreenDocEl extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void
}

export async function requestLandscapeMode(): Promise<LockResult> {
  let enteredFullscreen = false
  try {
    const el = document.documentElement as FullscreenDocEl
    if (!document.fullscreenElement) {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen()
        enteredFullscreen = true
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen()
        enteredFullscreen = true
      }
    } else {
      enteredFullscreen = true
    }
  } catch {
    // Fullscreen pode ser recusado em alguns navegadores (ex: iOS Safari)
  }

  try {
    const orientation = window.screen?.orientation as OrientationWithLock | undefined
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape')
      return 'locked'
    }
  } catch {
    // Alguns dispositivos exigem rotação física
  }

  return enteredFullscreen ? 'fullscreen_only' : 'unsupported'
}

export function trySoftLockLandscape(): void {
  try {
    const orientation = window.screen?.orientation as OrientationWithLock | undefined
    if (orientation && typeof orientation.lock === 'function') {
      void orientation.lock('landscape').catch(() => {
        // Silencioso: só funciona quando já em fullscreen / PWA
      })
    }
  } catch {
    // ignora
  }
}

function detectMobilePortrait(): { isMobileTouch: boolean; isPortrait: boolean } {
  if (typeof window === 'undefined') {
    return { isMobileTouch: false, isPortrait: false }
  }
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
  const hasTouch = navigator.maxTouchPoints > 0
  const shortSide = Math.min(window.innerWidth, window.innerHeight)
  const isMobileTouch = (coarse || hasTouch) && shortSide <= 760
  const isPortrait = window.innerHeight > window.innerWidth * 1.05
  return { isMobileTouch, isPortrait }
}

export interface LandscapeGuardProps {
  required?: boolean
  onExit?: () => void
}

export function LandscapeGuard({ required = false, onExit }: LandscapeGuardProps = {}) {
  const [env, setEnv] = useState(detectMobilePortrait)
  const [dismissed, setDismissed] = useState(false)
  const [hint, setHint] = useState('')

  useEffect(() => {
    const update = () => {
      const next = detectMobilePortrait()
      setEnv(next)
      if (!next.isPortrait) {
        setHint('')
      }
    }
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    update()
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])

  if (!env.isMobileTouch || !env.isPortrait) return null

  const handleActivate = async () => {
    const result = await requestLandscapeMode()
    if (result === 'locked') {
      setHint('')
      return
    }
    setHint('Gire o aparelho lateralmente para jogar na horizontal')
    setDismissed(false)
  }

  if (!required && dismissed) {
    return (
      <button
        type="button"
        className="oh-landscape-fab"
        onClick={handleActivate}
        aria-label="Ativar modo horizontal"
      >
        📱 Horizontal
      </button>
    )
  }

  return (
    <div className="oh-landscape-guard" role="dialog" aria-modal="true" aria-label="Modo horizontal obrigatório">
      <div className="oh-landscape-card">
        <div className="oh-landscape-phone-wrap" aria-hidden="true">
          <div className="oh-landscape-phone">
            <span className="oh-landscape-screen-dot" />
          </div>
        </div>
        <h2 className="oh-landscape-title">Gire o celular para a horizontal</h2>
        <p className="oh-landscape-sub">
          {required
            ? 'O modo Cabeçudinhos 2D exige a tela na horizontal para melhor controle e visão completa do campo.'
            : 'O Hub Olímpico funciona melhor na horizontal — campo maior, controles confortáveis e visão completa!'}
        </p>
        {hint && <p className="oh-landscape-hint">{hint}</p>}
        <button type="button" className="oh-primary-btn oh-landscape-cta" onClick={handleActivate}>
          📱 Ativar Tela Cheia Horizontal
        </button>
        {required ? (
          onExit && (
            <button type="button" className="oh-landscape-dismiss" onClick={onExit}>
              ← Voltar
            </button>
          )
        ) : (
          <button
            type="button"
            className="oh-landscape-dismiss"
            onClick={() => setDismissed(true)}
          >
            Continuar na vertical
          </button>
        )}
      </div>
    </div>
  )
}
