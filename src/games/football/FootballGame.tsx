import { useCallback, useEffect, useRef, useState } from 'react'
import { ButtonSoccerMode } from './components/ButtonSoccerMode'
import { GameCanvas } from './components/GameCanvas'
import { GoalkeeperMode } from './components/GoalkeeperMode'
import { HudOverlay } from './components/HudOverlay'
import { PenaltyShootoutMode } from './components/PenaltyShootoutMode'
import { ScoreHeroMode } from './components/ScoreHeroMode'
import { HeadBallMode } from './components/HeadBallMode'
import { WorldCupMode } from './components/WorldCupMode'
import type { GameEngine } from './game/engine'
import type { ControlMode, GameMode, GameSnapshot, KickType, PracticeSettings } from './game/types'
import type { Country, FootballModeId, MedalType } from '../../shared/types'
import './football.css'

interface FootballGameProps {
  mode: FootballModeId
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToHub: () => void
  onOpenOnline: () => void
  onOpenMode: (mode: FootballModeId) => void
  onRecordResult: (score: number, forcedMedal?: MedalType) => void
}

export function FootballGame({
  mode,
  country,
  muted,
  onToggleMute,
  onBackToHub,
  onOpenOnline,
  onOpenMode,
  onRecordResult,
}: FootballGameProps) {
  const engineRef = useRef<GameEngine | null>(null)
  const [snap, setSnap] = useState<GameSnapshot | null>(null)
  const reportedKeyRef = useRef<string>('')

  const handleEngineReady = useCallback((engine: GameEngine) => {
    engineRef.current = engine
  }, [])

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

  const handleStartGame = useCallback((gMode: GameMode, cupIdx?: number) => {
    reportedKeyRef.current = ''
    engineRef.current?.startGame(gMode, cupIdx)
  }, [])

  const handleGoToTitle = useCallback(() => {
    engineRef.current?.goToTitle()
  }, [])

  const handleSetControlMode = useCallback((cMode: ControlMode) => {
    engineRef.current?.setControlMode(cMode)
  }, [])

  const handleSetKickType = useCallback((type: KickType) => {
    engineRef.current?.setKickType(type)
  }, [])

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute()
    onToggleMute()
  }, [onToggleMute])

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

  if (mode === 'goalkeeper') {
    return (
      <GoalkeeperMode
        country={country}
        muted={muted}
        onToggleMute={onToggleMute}
        onBackToFootballMenu={onBackToHub}
        onBackToHub={onBackToHub}
        onFinishScore={(score) => onRecordResult(score)}
      />
    )
  }

  if (mode === 'penalties') {
    return (
      <PenaltyShootoutMode
        country={country}
        muted={muted}
        onToggleMute={onToggleMute}
        onBackToFootball={onBackToHub}
        onFinishScore={(score) => onRecordResult(score)}
      />
    )
  }

  if (mode === 'button_soccer') {
    return (
      <ButtonSoccerMode
        country={country}
        muted={muted}
        onToggleMute={onToggleMute}
        onBackToFootball={onBackToHub}
        onFinishScore={(score) => onRecordResult(score)}
      />
    )
  }

  if (mode === 'score_hero') {
    return (
      <ScoreHeroMode
        country={country}
        muted={muted}
        onToggleMute={onToggleMute}
        onBackToFootball={onBackToHub}
        onFinishScore={(score) => onRecordResult(score)}
      />
    )
  }

  if (mode === 'head_ball') {
    return (
      <HeadBallMode
        country={country}
        muted={muted}
        onToggleMute={onToggleMute}
        onBackToFootball={onBackToHub}
        onFinishScore={(score) => onRecordResult(score)}
      />
    )
  }

  if (mode === 'world_cup') {
    return (
      <WorldCupMode
        country={country}
        muted={muted}
        onToggleMute={onToggleMute}
        onBackToFootball={onBackToHub}
        onFinishTournament={(score, forcedMedal) => onRecordResult(score, forcedMedal)}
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
          onBackToHub={onBackToHub}
          onStartGame={handleStartGame}
          onStartGoalkeeper={() => onOpenMode('goalkeeper')}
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
