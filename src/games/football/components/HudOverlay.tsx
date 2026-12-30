import { useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Crosshair,
  Gauge,
  Globe,
  Hand,
  Home,
  Navigation,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wind as WindIcon,
  Zap,
} from 'lucide-react'
import { KICK_ORDER, KICK_PROFILES } from '../game/constants'
import { SITUATION_META } from '../game/tactics'
import type {
  ControlMode,
  GameMode,
  GameSnapshot,
  KickType,
  PracticeSettings,
  SituationType,
  SkyTheme,
  WallJumpMode,
} from '../game/types'
import type { Country } from '../../../shared/types'

interface HudOverlayProps {
  snap: GameSnapshot
  country: Country
  onBackToHub: () => void
  onStartGame: (mode: GameMode, cupIdx?: number) => void
  onStartGoalkeeper: () => void
  onOpenOnline: () => void
  onGoToTitle: () => void
  onSetControlMode: (mode: ControlMode) => void
  onSetKickType: (type: KickType) => void
  onToggleMute: () => void
  onNextShot: () => void
  onAdvanceStage: () => void
  onRetryStage: () => void
  onUpdatePractice: (patch: Partial<PracticeSettings>) => void
  onResetPracticeShot: () => void
}

function getKickIcon(type: KickType) {
  switch (type) {
    case 'placed':
      return <Crosshair size={14} />
    case 'trivela':
      return <Sparkles size={14} />
    case 'knuckleball':
      return <Zap size={14} />
    case 'chip':
      return <Navigation size={14} style={{ transform: 'rotate(20deg)' }} />
    case 'low_driven':
      return <ArrowDown size={14} />
  }
}

const KICK_SHORT_LABELS: Record<KickType, string> = {
  placed: 'Coloc.',
  trivela: 'Trivela',
  knuckleball: 'Folha',
  chip: 'Cavad.',
  low_driven: 'Rast.',
}

const SITUATION_LIST: SituationType[] = ['direct', 'close_wall', 'long_range', 'cross', 'tight_angle']

export function HudOverlay({
  snap,
  country,
  onBackToHub,
  onStartGame,
  onStartGoalkeeper,
  onOpenOnline,
  onGoToTitle,
  onSetControlMode,
  onSetKickType,
  onToggleMute,
  onNextShot,
  onAdvanceStage,
  onRetryStage,
  onUpdatePractice,
  onResetPracticeShot,
}: HudOverlayProps) {
  const [practiceOpen, setPracticeOpen] = useState(true)

  const windKmh = Math.round(snap.wind.speed * 3.6)
  const windBars = Math.min(5, Math.max(0, Math.round((snap.wind.speed / 10.5) * 5)))
  const sitMeta = SITUATION_META[snap.situation]

  if (snap.phase === 'title') {
    return (
      <div className="mk-overlay-center">
        <div className="mk-hero-panel mk-glass">
          <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <button className="oh-btn-ghost" onClick={onBackToHub} style={{ padding: '6px 12px', fontSize: 12 }}>
              <ArrowLeft size={14} /> {country.flag} Hub
            </button>
            <div className="mk-eyebrow">Edição Tática • 2.5D HD</div>
          </div>
          <h1 className="mk-title">Magical Kicks</h1>
          <p className="mk-subtitle">
            Sem barra de timing artificial: vença usando <strong>combinações inteligentes</strong> de chute, curva,
            vento e situação — incluindo <strong>cruzamentos para companheiros</strong>,{' '}
            <strong>longa distância</strong>, <strong>entrada da área</strong> e <strong>ângulo fechado</strong>!
          </p>

          <div className="mk-control-toggle mk-glass mk-pointer">
            <button
              className={`mk-seg-btn ${snap.controlMode === 'classic' ? 'active' : ''}`}
              onClick={() => onSetControlMode('classic')}
            >
              <Gauge size={14} /> Clássico (3 Barras)
            </button>
            <button
              className={`mk-seg-btn ${snap.controlMode === 'swipe' ? 'active' : ''}`}
              onClick={() => onSetControlMode('swipe')}
            >
              <Hand size={14} /> Arrastar (Swipe)
            </button>
          </div>

          <div className="mk-mode-grid">
            <button className="mk-mode-card primary" onClick={() => onStartGame('cups', 0)}>
              <div className="mk-mode-name">
                <Trophy size={18} color="#fde047" /> Modo Copas
              </div>
              <div className="mk-mode-desc">
                4 Copas e 20 fases variadas: falta direta, curta, longa distância, cruzamentos e ângulo fechado.
              </div>
            </button>

            <button className="mk-mode-card" onClick={() => onStartGame('targets')}>
              <div className="mk-mode-name">
                <Target size={18} color="#f43f5e" /> Desafio de Alvos
              </div>
              <div className="mk-mode-desc">
                Acerte os alvos nos cantos e ângulos em diferentes distâncias e situações de jogo.
              </div>
            </button>

            <button className="mk-mode-card" onClick={onStartGoalkeeper} style={{ borderColor: 'rgba(163, 230, 53, 0.55)' }}>
              <div className="mk-mode-name">
                <span style={{ fontSize: 18 }}>🧤</span> Modo Goleiro
              </div>
              <div className="mk-mode-desc">
                Defenda faltas com as duas luvinhas usando o mouse no PC ou o dedo no celular!
              </div>
            </button>

            <button
              className="mk-mode-card"
              onClick={onOpenOnline}
              style={{
                borderColor: 'rgba(56, 189, 248, 0.72)',
                background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.22), rgba(16, 185, 129, 0.14))',
              }}
            >
              <div className="mk-mode-name">
                <Globe size={18} color="#38bdf8" /> Online 1×1 / 2×2
              </div>
              <div className="mk-mode-desc">
                Crie uma sala, envie o convite e enfrente amigos em chutes e defesas alternados!
              </div>
            </button>

            <button className="mk-mode-card" onClick={() => onStartGame('practice')}>
              <div className="mk-mode-name">
                <SlidersHorizontal size={18} color="#38bdf8" /> Treino Livre
              </div>
              <div className="mk-mode-desc">
                Alterne entre falta direta, curta, longa (até 35m), cruzamento na área e ângulo fechado.
              </div>
            </button>
          </div>

          <div className="mk-stats-bar mk-glass" style={{ width: '100%' }}>
            <div className="mk-stat-item">
              <span className="mk-stat-label">Gols</span>
              <span className="mk-stat-val green">{snap.stats.goals}</span>
            </div>
            <div className="mk-stat-item">
              <span className="mk-stat-label">Traves</span>
              <span className="mk-stat-val">{snap.stats.crossbars}</span>
            </div>
            <div className="mk-stat-item">
              <span className="mk-stat-label">Melhor Seq.</span>
              <span className="mk-stat-val gold">{snap.stats.bestStreak}</span>
            </div>
            <div className="mk-stat-item">
              <span className="mk-stat-label">Copas</span>
              <span className="mk-stat-val gold">{snap.stats.cupsWon}</span>
            </div>
            <div className="mk-stat-item">
              <span className="mk-stat-label">Recorde</span>
              <span className="mk-stat-val">{snap.stats.highScore}</span>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mk-hud">
      {/* Grupo superior unificado (topbar + dica tática sempre sem sobrepor o gol!) */}
      <div className="mk-top-group">
        <div className="mk-topbar">
        <div className="mk-stage-card mk-glass">
          <div className="mk-stage-title">
            <Trophy size={13} color={snap.cup.trophyColor} />
            {snap.gameMode === 'cups'
              ? `${snap.cup.name} • ${snap.stageIndex + 1}/5`
              : snap.gameMode === 'targets'
              ? `Alvos • Rodada ${snap.targetsRound}`
              : 'Treino Livre'}
          </div>
          <div className="mk-stage-sub">
            <span
              className="mk-sit-pill"
              style={{ borderColor: `${sitMeta.badgeColor}99`, color: sitMeta.badgeColor, background: `${sitMeta.badgeColor}22` }}
            >
              {snap.situation === 'cross' && <Users size={11} />}
              {snap.situationLabel}
            </span>
            <span style={{ color: '#cbd5e1' }}>{snap.ballDistance}m</span>
            <span style={{ color: '#a3e635', fontWeight: 700, fontSize: 11 }}>
              • GK {Math.round(snap.stage.keeperSkill * 100)}
            </span>
          </div>
          {snap.gameMode !== 'practice' && (
            <div className="mk-attempts">
              {snap.gameMode === 'cups' && (
                <span className="mk-goal-pill">
                  {snap.stageGoals}/{snap.stageGoalsRequired} gols
                </span>
              )}
              {snap.gameMode === 'targets' && (
                <span className="mk-goal-pill" style={{ background: '#fb7185', color: '#4c0519' }}>
                  {snap.targetsRemaining} alvos
                </span>
              )}
              {Array.from({ length: snap.gameMode === 'targets' ? 6 : snap.stage.attempts }).map((_, idx) => (
                <span key={idx} className={`mk-ball-pip ${idx >= snap.attemptsLeft ? 'used' : ''}`} />
              ))}
            </div>
          )}
        </div>

        {/* Indicador de Vento */}
        {(() => {
          const windColor = windKmh >= 25 ? '#f87171' : windKmh >= 12 ? '#fbbf24' : '#38bdf8'
          return (
            <div className="mk-wind-box mk-glass">
              <div className="mk-compass" style={{ borderColor: `${windColor}aa` }}>
                <ArrowRight
                  size={18}
                  strokeWidth={2.6}
                  className="mk-wind-arrow"
                  style={{
                    color: windColor,
                    transform: `rotate(${snap.wind.angleDeg - 90}deg)`,
                  }}
                />
              </div>
              <div className="mk-wind-meta">
                <span className="mk-wind-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <WindIcon size={11} color={windColor} /> Vento
                </span>
                <span className="mk-wind-val">{windKmh} km/h</span>
                <div className="mk-wind-bars">
                  {[1, 2, 3, 4, 5].map((b) => (
                    <span
                      key={b}
                      className={`mk-wind-bar ${
                        b <= windBars ? (b >= 5 ? 'extreme' : b >= 3 ? 'strong' : 'active') : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )
        })()}

        {/* Ações e Toggle Híbrido */}
        <div className="mk-top-actions mk-pointer">
          <div className="mk-control-toggle mk-glass" title="Alternar controle (tecla C)">
            <button
              className={`mk-seg-btn ${snap.controlMode === 'classic' ? 'active' : ''}`}
              onClick={() => onSetControlMode('classic')}
            >
              <Gauge size={13} /> 3 Barras
            </button>
            <button
              className={`mk-seg-btn ${snap.controlMode === 'swipe' ? 'active' : ''}`}
              onClick={() => onSetControlMode('swipe')}
            >
              <Hand size={13} /> Arrastar
            </button>
          </div>
          {snap.gameMode === 'practice' && (
            <button
              className="mk-icon-btn"
              title="Ajustes do Treino"
              onClick={() => setPracticeOpen((v) => !v)}
            >
              <SlidersHorizontal size={16} />
            </button>
          )}
          <button className="mk-icon-btn" title="Som" onClick={onToggleMute}>
            {snap.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button className="mk-icon-btn" title="Menu Futebol" onClick={onGoToTitle}>
            <Home size={16} />
          </button>
          <button className="mk-icon-btn" title="Voltar ao Hub Olímpico" onClick={onBackToHub}>
            <ArrowLeft size={16} />
          </button>
        </div>
      </div>

        {/* Dica tática da situação */}
        {snap.phase === 'aiming' && (
          <div
            className="mk-wall-badge"
            style={{
              background: 'rgba(10, 17, 32, 0.78)',
              borderColor: `${sitMeta.badgeColor}88`,
              color: '#f1f5f9',
            }}
          >
            <Sparkles size={13} color={sitMeta.badgeColor} />
            {snap.situationHint}
          </div>
        )}
      </div>

      {/* Drawer de configurações do Treino Livre */}
      {snap.gameMode === 'practice' && practiceOpen && (
        <div className="mk-practice-drawer mk-glass mk-pointer">
          <div className="mk-practice-head">
            <span>Sandbox</span>
            <button className="mk-mini-pill" style={{ flex: 'none', padding: '3px 8px' }} onClick={onResetPracticeShot}>
              <RotateCcw size={11} /> Repor
            </button>
          </div>

          <div className="mk-slider-row">
            <label>
              <span>Situação</span>
              <strong style={{ color: sitMeta.badgeColor }}>{sitMeta.shortLabel}</strong>
            </label>
            <div className="mk-mini-pills" style={{ flexWrap: 'wrap' }}>
              {SITUATION_LIST.map((sit) => (
                <button
                  key={sit}
                  className={`mk-mini-pill ${snap.practice.situation === sit ? 'active' : ''}`}
                  style={{ flex: '1 1 30%' }}
                  onClick={() => onUpdatePractice({ situation: sit })}
                >
                  {SITUATION_META[sit].shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="mk-slider-row">
            <label>
              <span>Distância</span>
              <strong>{snap.practice.distance}m</strong>
            </label>
            <input
              type="range"
              min={10}
              max={35}
              step={0.5}
              value={snap.practice.distance}
              onChange={(e) => onUpdatePractice({ distance: Number(e.target.value) })}
            />
          </div>

          <div className="mk-slider-row">
            <label>
              <span>Ângulo lateral</span>
              <strong>{snap.practice.angleX > 0 ? `+${snap.practice.angleX}` : snap.practice.angleX}m</strong>
            </label>
            <input
              type="range"
              min={-15}
              max={15}
              step={0.5}
              value={snap.practice.angleX}
              onChange={(e) => onUpdatePractice({ angleX: Number(e.target.value) })}
            />
          </div>

          <div className="mk-slider-row">
            <label>
              <span>Barreira</span>
              <strong>{snap.practice.wallCount} jog.</strong>
            </label>
            <input
              type="range"
              min={0}
              max={5}
              step={1}
              value={snap.practice.wallCount}
              onChange={(e) => onUpdatePractice({ wallCount: Number(e.target.value) })}
            />
          </div>

          <div className="mk-mini-pills">
            {(['always', 'random', 'never'] as WallJumpMode[]).map((jm) => (
              <button
                key={jm}
                className={`mk-mini-pill ${snap.practice.wallJumpMode === jm ? 'active' : ''}`}
                onClick={() => onUpdatePractice({ wallJumpMode: jm })}
              >
                {jm === 'always' ? 'Pula' : jm === 'random' ? 'Aleat.' : 'Fixa'}
              </button>
            ))}
          </div>

          <div className="mk-slider-row">
            <label>
              <span>Goleiro (GK)</span>
              <strong>{Math.round(snap.practice.keeperSkill * 100)}%</strong>
            </label>
            <input
              type="range"
              min={0.2}
              max={0.9}
              step={0.05}
              value={snap.practice.keeperSkill}
              onChange={(e) => onUpdatePractice({ keeperSkill: Number(e.target.value) })}
            />
          </div>

          <div className="mk-slider-row">
            <label>
              <span>Vento ({Math.round(snap.practice.windSpeed * 3.6)} km/h)</span>
              <strong>{snap.practice.windAngleDeg}°</strong>
            </label>
            <input
              type="range"
              min={0}
              max={11}
              step={0.5}
              value={snap.practice.windSpeed}
              onChange={(e) => onUpdatePractice({ windSpeed: Number(e.target.value) })}
            />
            <input
              type="range"
              min={-180}
              max={180}
              step={15}
              value={snap.practice.windAngleDeg}
              onChange={(e) => onUpdatePractice({ windAngleDeg: Number(e.target.value) })}
            />
          </div>

          <div className="mk-mini-pills">
            {(['day', 'sunset', 'twilight', 'night'] as SkyTheme[]).map((th) => (
              <button
                key={th}
                className={`mk-mini-pill ${snap.practice.skyTheme === th ? 'active' : ''}`}
                onClick={() => onUpdatePractice({ skyTheme: th })}
              >
                {th === 'day' ? 'Dia' : th === 'sunset' ? 'Sol' : th === 'twilight' ? 'Tarde' : 'Noite'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Callout de resultado do chute */}
      {snap.phase === 'result' && snap.lastResult && (
        <div className="mk-result-banner mk-pointer">
          <div className={`mk-result-title ${snap.lastResult.outcome === 'goal' ? 'goal' : 'miss'}`}>
            {snap.lastResult.label}
          </div>
          <div className="mk-result-sub">{snap.lastResult.sublabel}</div>
          <div className="mk-result-chips">
            <span className="mk-chip">{snap.lastResult.speedKmh} km/h</span>
            {snap.lastResult.outcome === 'goal' && (
              <span className="mk-chip pts">+{snap.lastResult.points} pts</span>
            )}
            <span
              className={`mk-chip tactical-${snap.lastResult.tactical.rating}`}
              title={snap.lastResult.tactical.reason}
            >
              {snap.lastResult.tactical.title}
            </span>
          </div>
          {snap.lastResult.tactical.reason && (
            <div className="mk-tactical-reason">{snap.lastResult.tactical.reason}</div>
          )}
          <button className="mk-next-btn" onClick={onNextShot}>
            Próxima Falta <ChevronRight size={17} />
          </button>
        </div>
      )}

      {/* Modal: Fase concluída */}
      {snap.phase === 'stage_clear' && (
        <div className="mk-overlay-center">
          <div className="mk-modal mk-glass">
            <Trophy size={46} color="#4ade80" />
            <h2>Fase Concluída!</h2>
            <p>
              Você avançou em <strong>{snap.cup.name}</strong> fazendo {snap.stageGoals} gols em{' '}
              <strong>{snap.stage.name}</strong>.
            </p>
            <div className="mk-btn-row">
              <button className="mk-next-btn" onClick={onAdvanceStage}>
                Próxima Fase <ChevronRight size={17} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Copa vencida */}
      {snap.phase === 'cup_won' && (
        <div className="mk-overlay-center">
          <div className="mk-modal mk-glass" style={{ borderColor: 'rgba(253,224,71,0.55)' }}>
            <Trophy size={58} color="#fde047" />
            <h2 style={{ color: '#fde047' }}>Campeão!</h2>
            <p>
              Você conquistou a <strong>{snap.cup.name}</strong> e levou a taça para casa! Bônus +1000 pontos.
            </p>
            <div className="mk-btn-row">
              <button className="mk-next-btn" onClick={onAdvanceStage}>
                {snap.cupIndex < 3 ? 'Próxima Copa' : 'Jogar Novamente'} <ChevronRight size={17} />
              </button>
              <button className="mk-sec-btn" onClick={onGoToTitle}>
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Fim de tentativas */}
      {snap.phase === 'game_over' && (
        <div className="mk-overlay-center">
          <div className="mk-modal mk-glass">
            <h2 style={{ color: '#f87171' }}>Fim de Jogo</h2>
            <p>
              {snap.gameMode === 'targets'
                ? `Suas bolas acabaram na rodada ${snap.targetsRound}. Pontuação: ${snap.stats.score}`
                : `Você marcou ${snap.stageGoals}/${snap.stageGoalsRequired} gols necessários em ${snap.stage.name}.`}
            </p>
            <div className="mk-btn-row">
              <button className="mk-next-btn" onClick={onRetryStage}>
                <RotateCcw size={16} /> Tentar Novamente
              </button>
              <button className="mk-sec-btn" onClick={onGoToTitle}>
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rodapé: Tipos de chute + Placar clássico */}
      <div className="mk-bottom-area">
        <div className="mk-kicks-dock mk-pointer">
          {KICK_ORDER.map((id) => {
            const profile = KICK_PROFILES[id]
            const active = snap.kickType === id
            const isRecommended = snap.recommendedKicks.includes(id)
            return (
              <button
                key={id}
                className={`mk-kick-btn ${active ? 'active' : ''}`}
                style={{
                  borderColor: active ? profile.color : isRecommended ? `${profile.color}66` : undefined,
                  boxShadow: active ? `0 0 18px ${profile.color}44` : undefined,
                }}
                onClick={() => onSetKickType(id)}
                title={profile.description}
              >
                {isRecommended && <span className="mk-tactic-badge">TÁTICO</span>}
                <div className="mk-kick-head">
                  <span className="mk-kick-name" style={{ color: active ? profile.color : '#f1f5f9' }}>
                    {getKickIcon(id)}
                    <span className="mk-kick-full">{profile.shortName}</span>
                    <span className="mk-kick-short">{KICK_SHORT_LABELS[id]}</span>
                  </span>
                  <span className="mk-hotkey">{profile.hotkey}</span>
                </div>
                <span className="mk-kick-desc">{profile.tip.slice(0, 28)}</span>
              </button>
            )
          })}
        </div>

        <div className="mk-stats-bar mk-glass">
          <div className="mk-stat-item">
            <span className="mk-stat-label">Gols</span>
            <span className="mk-stat-val green">{snap.stats.goals}</span>
          </div>
          <div className="mk-stat-item">
            <span className="mk-stat-label">Traves</span>
            <span className="mk-stat-val">{snap.stats.crossbars}</span>
          </div>
          <div className="mk-stat-item">
            <span className="mk-stat-label">Sequência</span>
            <span className="mk-stat-val gold">{snap.stats.streak}</span>
          </div>
          <div className="mk-stat-item">
            <span className="mk-stat-label">Copas</span>
            <span className="mk-stat-val gold">{snap.stats.cupsWon}</span>
          </div>
          <div className="mk-stat-item">
            <span className="mk-stat-label">Pontos</span>
            <span className="mk-stat-val">{snap.stats.score}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
