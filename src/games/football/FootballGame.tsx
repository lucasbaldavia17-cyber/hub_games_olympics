import { useCallback, useEffect, useRef, useState } from 'react'
import { GameCanvas } from './components/GameCanvas'
import { GoalkeeperMode } from './components/GoalkeeperMode'
import { HudOverlay } from './components/HudOverlay'
import type { GameEngine } from './game/engine'
import type { ControlMode, GameMode, GameSnapshot, KickType, PracticeSettings } from './game/types'
import type { Country, MedalType } from '../../shared/types'
import './football.css'

interface FootballGameProps {
  country: Country
  muted: boolean
  onBackToHub: () => void
  onOpenOnline: () => void
  onRecordResult: (score: number, forcedMedal?: MedalType) => void
}

const GK_ACTIVE_KEY = 'magical-kicks-gk-active-v1'

export function FootballGame({ country, muted, onBackToHub, onOpenOnline, onRecordResult }: FootballGameProps) {
  const engineRef = useRef<GameEngine | null>(null)
  const [snap, setSnap] = useState<GameSnapshot | null>(null)
  const [gkActive, setGkActive] = useState(() => {
    try {
      return localStorage.getItem(GK_ACTIVE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [gkMuted, setGkMuted] = useState(muted)
  const reportedKeyRef = useRef<string>('')

  const openGoalkeeper = useCallback(() => {
    try {
      localStorage.setItem(GK_ACTIVE_KEY, '1')
    } catch {
      // ignora
    }
    setGkActive(true)
  }, [])

  const closeGoalkeeper = useCallback(() => {
    try {
      localStorage.removeItem(GK_ACTIVE_KEY)
    } catch {
      // ignora
    }
    setGkActive(false)
  }, [])

  const handleBackToHub = useCallback(() => {
    try {
      localStorage.removeItem(GK_ACTIVE_KEY)
    } catch {
      // ignora
    }
    onBackToHub()
  }, [onBackToHub])

  const handleEngineReady = useCallback((engine: GameEngine) => {
    engineRef.current = engine
  }, [])

  useEffect(() => {
    setGkMuted(muted)
  }, [muted])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine || !snap) return
    if (snap.muted !== muted) {
      engine.toggleMute()
    }
  }, [muted, snap])

  const handleSnapshot = useCallback(
    (next: GameSnapshot) => {
      setSnap(next)
      if (next.phase === 'cup_won') {
        const key = `cup-${next.cupIndex}-${next.stats.score}`
        if (reportedKeyRef.current !== key) {
          reportedKeyRef.current = key
          const forced: MedalType =
            next.cupIndex >= 3 ? 'gold' : next.cupIndex >= 1 ? 'silver' : 'bronze'
          onRecordResult(next.stats.score, forced)
        }
      } else if (next.phase === 'game_over' && next.stats.score > 0) {
        const key = `over-${next.stats.score}-${next.stats.goals}`
        if (reportedKeyRef.current !== key) {
          reportedKeyRef.current = key
          onRecordResult(next.stats.score)
        }
      }
    },
    [onRecordResult]
  )

  const handleStartGame = useCallback((mode: GameMode, cupIdx?: number) => {
    reportedKeyRef.current = ''
    engineRef.current?.startGame(mode, cupIdx)
  }, [])

  const handleGoToTitle = useCallback(() => {
    engineRef.current?.goToTitle()
  }, [])

  const handleSetControlMode = useCallback((mode: ControlMode) => {
    engineRef.current?.setControlMode(mode)
  }, [])

  const handleSetKickType = useCallback((type: KickType) => {
    engineRef.current?.setKickType(type)
  }, [])

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute()
    setGkMuted((m) => !m)
  }, [])

  const handleNextShot = useCallback(() => {
    engineRef.current?.nextShot()
  }, [])

  const handleAdvanceStage = useCallback(() => {
    engineRef.current?.advanceStage()
  }, [])

  const handleRetryStage = useCallback(() => {
    reportedKeyRef.current = ''
    engineRef.current?.retryStage()
  }, [])

  const handleUpdatePractice = useCallback((patch: Partial<PracticeSettings>) => {
    engineRef.current?.updatePracticeSettings(patch)
  }, [])

  const handleResetPracticeShot = useCallback(() => {
    engineRef.current?.resetPracticeShot()
  }, [])

  if (gkActive) {
    return (
      <GoalkeeperMode
        country={country}
        muted={gkMuted}
        onToggleMute={handleToggleMute}
        onBackToFootballMenu={closeGoalkeeper}
        onBackToHub={handleBackToHub}
        onFinishScore={(score) => onRecordResult(score)}
      />
    )
  }

  return (
    <div className="mk-app">
      <GameCanvas onSnapshot={handleSnapshot} onEngineReady={handleEngineReady} />
      {snap && (
        <HudOverlay
          snap={snap}
          country={country}
          onBackToHub={handleBackToHub}
          onStartGame={handleStartGame}
          onStartGoalkeeper={openGoalkeeper}
          onOpenOnline={onOpenOnline}
          onGoToTitle={handleGoToTitle}
          onSetControlMode={handleSetControlMode}
          onSetKickType={handleSetKickType}
          onToggleMute={handleToggleMute}
          onNextShot={handleNextShot}
          onAdvanceStage={handleAdvanceStage}
          onRetryStage={handleRetryStage}
          onUpdatePractice={handleUpdatePractice}
          onResetPracticeShot={handleResetPracticeShot}
        />
      )}
    </div>
  )
}
