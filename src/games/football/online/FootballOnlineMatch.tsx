import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Eye, RotateCcw, Trophy, Volume2, VolumeX, Wind as WindIcon } from 'lucide-react'
import { getCountryByCode } from '../../../shared/countries'
import { KICK_PROFILES } from '../game/constants'
import { SITUATION_META } from '../game/tactics'
import type {
  FootballOutcome,
  FootballResolvePayload,
  FootballRoundResult,
  FootballRoundSetup,
  FootballShotPayload,
  RoomSnapshot,
} from '../../../multiplayer/types'
import { OnlineGoalkeeperView } from './OnlineGoalkeeperView'
import { OnlineKickerView } from './OnlineKickerView'

interface FootballOnlineMatchProps {
  room: RoomSnapshot
  myId: string
  muted: boolean
  liveGlove: { gx: number; gy: number }
  roundEvent: FootballRoundSetup | null
  shotEvent: FootballShotPayload | null
  resultEvent: FootballRoundResult | null
  onToggleMute: () => void
  onGloveMove: (gx: number, gy: number) => void
  onShoot: (payload: FootballShotPayload) => void
  onResolveShot: (payload: FootballResolvePayload) => void
  onRematch: (returnToLobby: boolean) => void
  onLeave: () => void
}

function pipClass(outcome: FootballOutcome | undefined): string {
  if (!outcome) return 'empty'
  if (outcome === 'goal') return 'goal'
  if (outcome === 'saved_catch' || outcome === 'saved_parry') return 'saved'
  return 'miss'
}

export function FootballOnlineMatch({
  room,
  myId,
  muted,
  liveGlove,
  roundEvent,
  shotEvent,
  resultEvent,
  onToggleMute,
  onGloveMove,
  onShoot,
  onResolveShot,
  onRematch,
  onLeave,
}: FootballOnlineMatchProps) {
  const match = room.footballMatch
  const round = roundEvent ?? match?.currentRound ?? null
  const activeShot =
    shotEvent && shotEvent.roundIndex === round?.roundIndex
      ? shotEvent
      : match && match.lastShot && match.lastShot.roundIndex === round?.roundIndex
      ? match.lastShot
      : null
  const activeResult =
    resultEvent && resultEvent.roundIndex === round?.roundIndex
      ? resultEvent
      : match && match.lastResult && match.lastResult.roundIndex === round?.roundIndex
      ? match.lastResult
      : null

  const [specCam, setSpecCam] = useState<'kicker' | 'keeper'>('kicker')
  const [clockSec, setClockSec] = useState(25)

  useEffect(() => {
    if (!round || activeShot || activeResult || match?.phase === 'finished') return
    const update = () => {
      const elapsed = Date.now() - round.startedAt
      setClockSec(Math.max(0, Math.ceil((round.shotClockMs - elapsed) / 1000)))
    }
    update()
    const id = setInterval(update, 250)
    return () => clearInterval(id)
  }, [round, activeShot, activeResult, match?.phase])

  if (!match || !round) {
    return null
  }

  const teamA = room.players.filter((p) => p.team === 'A')
  const teamB = room.players.filter((p) => p.team === 'B')
  const isKicker = round.kickerId === myId
  const isKeeper = round.keeperId === myId
  const isSpectator = !isKicker && !isKeeper
  const isHost = room.hostId === myId
  const someoneDisconnected = room.players.some((p) => !p.connected)

  const showKeeperCam = isKeeper || (isSpectator && specCam === 'keeper')
  const kickerCountry = getCountryByCode(round.kickerCountry)
  const keeperCountry = getCountryByCode(round.keeperCountry)
  const sitMeta = SITUATION_META[round.situation]
  const myTeam = room.players.find((p) => p.id === myId)?.team
  const didIWin = match.winnerTeam !== null && match.winnerTeam === myTeam
  const windKmh = Math.round(round.wind.speed * 3.6)
  const windColor = windKmh >= 25 ? '#f87171' : windKmh >= 12 ? '#fbbf24' : '#38bdf8'
  const windArrowDeg = showKeeperCam ? round.wind.angleDeg + 90 : round.wind.angleDeg - 90

  const totalPips = Math.max(match.roundsPerTeam, match.historyA.length, match.historyB.length)

  return (
    <div className="on-match-root">
      {showKeeperCam ? (
        <OnlineGoalkeeperView
          round={round}
          isActiveKeeper={isKeeper && !activeResult && match.phase !== 'finished'}
          liveGlove={liveGlove}
          shotFired={activeShot}
          roundResult={activeResult}
          onGloveMove={onGloveMove}
          onResolveShot={onResolveShot}
        />
      ) : (
        <OnlineKickerView
          round={round}
          isActiveKicker={isKicker && !activeShot && !activeResult && match.phase !== 'finished'}
          liveGlove={liveGlove}
          shotFired={activeShot}
          roundResult={activeResult}
          onShoot={onShoot}
          onResolveFallback={onResolveShot}
        />
      )}

      {/* PILHA SUPERIOR DE TRANSMISSÃO (zero sobreposição em qualquer tela!) */}
      <div className="on-top-stack">
        <div className="on-scoreboard-bar">
        <button className="oh-icon-btn oh-glass" onClick={onLeave} title="Sair da sala">
          <ArrowLeft size={16} />
        </button>

        <div className="on-scoreboard oh-glass">
          <div className="on-sb-team left">
            <div className="on-sb-flags">
              {teamA.map((p) => (
                <span key={p.id} title={p.name}>{getCountryByCode(p.countryCode).flag}</span>
              ))}
            </div>
            <div className="on-sb-info">
              <span className="on-sb-name">TIME A</span>
              <div className="on-pips">
                {Array.from({ length: totalPips }).map((_, i) => (
                  <span key={i} className={`on-pip ${pipClass(match.historyA[i])}`} />
                ))}
              </div>
            </div>
            <strong className="on-sb-score">{match.scoreA}</strong>
          </div>

          <div className="on-sb-center">
            <span className={`on-round-tag ${round.isSuddenDeath ? 'sd' : ''}`}>
              {round.isSuddenDeath ? '⚡ MORTE SÚBITA' : `TURNO ${round.turnNumber}/${round.totalRegularTurns}`}
            </span>
            <span className={`on-clock ${clockSec <= 5 ? 'urgent' : ''}`}>
              {activeShot ? '🚀 NO AR!' : activeResult ? 'FIM DO TURNO' : `${clockSec}s`}
            </span>
          </div>

          <div className="on-sb-team right">
            <strong className="on-sb-score">{match.scoreB}</strong>
            <div className="on-sb-info">
              <span className="on-sb-name">TIME B</span>
              <div className="on-pips">
                {Array.from({ length: totalPips }).map((_, i) => (
                  <span key={i} className={`on-pip ${pipClass(match.historyB[i])}`} />
                ))}
              </div>
            </div>
            <div className="on-sb-flags">
              {teamB.map((p) => (
                <span key={p.id} title={p.name}>{getCountryByCode(p.countryCode).flag}</span>
              ))}
            </div>
          </div>
        </div>

        <button className="oh-icon-btn oh-glass" onClick={onToggleMute} title={muted ? 'Ativar som' : 'Silenciar'}>
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      </div>

      {/* BANNER DO DUELO ATUAL */}
      <div className="on-turn-strip">
        <div
          className={`on-role-pill oh-glass ${isKicker ? 'kicker' : isKeeper ? 'keeper' : 'spec'}`}
        >
          {isKicker
            ? '⚽ SUA VEZ DE BATER!'
            : isKeeper
            ? '🧤 SUA VEZ NO GOL!'
            : `👁️ ${round.kickerName} × ${round.keeperName}`}
        </div>
        <div className="on-meta-pill oh-glass" style={{ borderColor: `${sitMeta.badgeColor}88` }}>
          <span className="on-duel-names">{kickerCountry.flag} {round.kickerName}</span>
          <span className="on-duel-names" style={{ opacity: 0.6 }}>vs</span>
          <span className="on-duel-names">{keeperCountry.flag} {round.keeperName}</span>
          <span className="on-wind-mini" title={`Vento: ${windKmh} km/h`}>
            <span className="on-wind-compass" style={{ borderColor: `${windColor}aa` }}>
              <ArrowRight
                size={12}
                strokeWidth={2.8}
                style={{
                  color: windColor,
                  transform: `rotate(${windArrowDeg}deg)`,
                  transition: 'transform 0.3s ease',
                }}
              />
            </span>
            <WindIcon size={12} color={windColor} /> {windKmh} km/h
          </span>
          {(round.saveCount ?? 0) > 0 && (
            <span
              title={`${round.saveCount} defesa(s) — chutes mais rápidos!`}
              style={{
                color: '#fbbf24',
                fontWeight: 800,
                marginLeft: 4,
              }}
            >
              🔥 +{Math.round(((round.speedScale ?? 1.21) / 1.21 - 1) * 100)}%
            </span>
          )}
        </div>
        {isSpectator && (
          <button
            className="on-cam-toggle oh-glass"
            onClick={() => setSpecCam((c) => (c === 'kicker' ? 'keeper' : 'kicker'))}
          >
            <Eye size={13} /> Câmera: {specCam === 'kicker' ? 'Batedor' : 'Goleiro'}
          </button>
        )}
      </div>

        {/* Tipo de chute quando disparado (visível apenas pro batedor/espectador — sem spoiler pro goleiro!) */}
        {!isKeeper && activeShot && !activeResult && (
          <div
            className="on-shot-chip oh-glass"
            style={{ borderColor: KICK_PROFILES[activeShot.kickType].color }}
          >
            <strong style={{ color: KICK_PROFILES[activeShot.kickType].accent }}>
              {KICK_PROFILES[activeShot.kickType].name.toUpperCase()}
            </strong>{' '}
            • {activeShot.speedKmh} km/h
          </div>
        )}
      </div>

      {/* RESULTADO DO TURNO */}
      {activeResult && match.phase !== 'finished' && (
        <div className="oh-big-flash" style={{ textAlign: 'center', color: activeResult.isGoal ? '#4ade80' : '#fde047' }}>
          <div>{activeResult.label}</div>
          <div style={{ fontSize: 16, color: '#f8fafc', marginTop: 4 }}>{activeResult.sublabel}</div>
        </div>
      )}

      {/* AVISO NÃO-BLOQUEANTE DE RECONEXÃO (ex.: jogador trocou de app no celular) */}
      {someoneDisconnected && match.phase !== 'finished' && (
        <div
          className="on-shot-chip oh-glass"
          style={{
            top: 'auto',
            bottom: 'calc(max(12px, var(--sab)) + 78px)',
            borderColor: 'rgba(253, 224, 71, 0.55)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            pointerEvents: 'auto',
          }}
        >
          <span>
            ⏳ Aguardando{' '}
            <strong>{room.players.find((p) => !p.connected)?.name ?? 'jogador'}</strong> voltar...
          </span>
          <button
            className="oh-btn-ghost"
            style={{ padding: '3px 9px', fontSize: 10 }}
            onClick={() => onRematch(true)}
          >
            Lobby
          </button>
        </div>
      )}

      {/* PÓDIO FINAL */}
      {match.phase === 'finished' && (
        <div className="oh-center-banner oh-glass on-podium">
          <Trophy size={54} color={didIWin ? '#fde047' : '#94a3b8'} />
          <div className={`oh-res-big ${didIWin ? 'good' : ''}`}>
            {match.winnerTeam === 'A' ? 'TIME A VENCEU!' : 'TIME B VENCEU!'}
          </div>
          <div className="on-final-score">
            <span>{match.scoreA}</span>
            <span className="x">×</span>
            <span>{match.scoreB}</span>
          </div>
          <p className="oh-res-note">
            {didIWin ? 'Vitória épica na Arena Online! 🏆' : 'Bela disputa! Peça revanche no lobby!'}
          </p>
          <div className="oh-btn-row">
            {isHost ? (
              <button className="oh-primary-btn" onClick={() => onRematch(false)}>
                <RotateCcw size={16} /> Jogar Revanche
              </button>
            ) : (
              <span style={{ fontSize: 13, color: '#94a3b8' }}>Aguardando host iniciar revanche...</span>
            )}
            <button className="oh-btn-ghost" onClick={() => onRematch(true)}>
              Voltar ao Lobby
            </button>
            <button className="oh-btn-ghost" onClick={onLeave}>
              Sair
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
