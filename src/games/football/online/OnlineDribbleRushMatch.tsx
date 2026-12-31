import { useEffect, useRef } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import { DR_BALL_R, DR_H, DR_W } from '../game/dribbleRushPhysics'
import { drawDribbleRushField } from '../components/DribbleRushMode'
import { drawAthleticGoalkeeper, drawAthleticPlayer } from '../game/playerRenderer'
import { getCountryByCode } from '../../../shared/countries'
import type {
  DribbleRushInputPayload,
  DribbleRushMatchState,
  RoomSnapshot,
} from '../../../multiplayer/types'

interface OnlineDribbleRushMatchProps {
  room: RoomSnapshot
  myId: string
  muted: boolean
  drState: DribbleRushMatchState | null
  onToggleMute: () => void
  onInput: (input: DribbleRushInputPayload) => void
  onRematch: (returnToLobby: boolean) => void
  onLeave: () => void
}

export function OnlineDribbleRushMatch({
  room,
  myId,
  muted,
  drState,
  onToggleMute,
  onInput,
  onRematch,
  onLeave,
}: OnlineDribbleRushMatchProps) {
  const match = drState ?? room.dribbleRushMatch
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const matchRef = useRef(match)
  const onInputRef = useRef(onInput)
  const inputRef = useRef<DribbleRushInputPayload>({ dx: 0, dy: 0, dash: false, shoot: false })
  const joyRef = useRef<{ active: boolean; ox: number; oy: number; cx: number; cy: number }>({
    active: false,
    ox: 0,
    oy: 0,
    cx: 0,
    cy: 0,
  })
  const lastEmitRef = useRef(0)

  matchRef.current = match
  onInputRef.current = onInput

  const emitInput = (force = false) => {
    const now = performance.now()
    if (!force && now - lastEmitRef.current < 32) return
    lastEmitRef.current = now
    onInputRef.current({ ...inputRef.current })
    inputRef.current.dash = false
    inputRef.current.shoot = false
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (matchRef.current?.phase !== 'playing') return
    soundEngine.unlock()
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    joyRef.current = { active: true, ox: x, oy: y, cx: x, cy: y }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // ignora
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!joyRef.current.active) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    joyRef.current.cx = x
    joyRef.current.cy = y
    const dx = x - joyRef.current.ox
    const dy = y - joyRef.current.oy
    const dist = Math.hypot(dx, dy)
    if (dist > 4) {
      const k = Math.min(1, dist / 46)
      inputRef.current.dx = (dx / dist) * k
      inputRef.current.dy = (dy / dist) * k
    } else {
      inputRef.current.dx = 0
      inputRef.current.dy = 0
    }
    emitInput(false)
  }

  const handlePointerUp = () => {
    joyRef.current.active = false
    inputRef.current.dx = 0
    inputRef.current.dy = 0
    emitInput(true)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let animTime = 0
    let last = performance.now()

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      animTime += dt
      const m = matchRef.current
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, 60, w * 0.5, h * 0.5, Math.max(w, h) * 0.72)
      bg.addColorStop(0, '#1e293b')
      bg.addColorStop(1, '#020617')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      const padTop = 98
      const padBot = 24
      const scale = Math.min((w - 16) / DR_W, Math.max(0.25, (h - padTop - padBot) / DR_H))
      const ox = (w - DR_W * scale) * 0.5
      const oy = padTop + (h - padTop - padBot - DR_H * scale) * 0.5

      if (m) {
        ctx.save()
        ctx.translate(ox, oy)
        ctx.scale(scale, scale)
        ctx.beginPath()
        ctx.roundRect(0, 0, DR_W, DR_H, 16)
        ctx.clip()

        drawDribbleRushField(ctx)

        drawAthleticGoalkeeper(ctx, {
          x: m.keeper.x,
          y: m.keeper.y + 8,
          h: 72,
          w: 20,
          diveAngle: m.keeper.diveDir * 0.85,
          diveDir: m.keeper.diveDir,
          diving: m.keeper.diveDir !== 0,
          time: animTime,
          gloveFlash: 0,
        })

        const sorted = [...m.players].sort((a, b) => a.y - b.y)
        for (const p of sorted) {
          const pc = getCountryByCode(p.countryCode)
          ctx.fillStyle = 'rgba(0,0,0,0.34)'
          ctx.beginPath()
          ctx.ellipse(p.x, p.y + 6, 18, 7, 0, 0, Math.PI * 2)
          ctx.fill()

          if (p.dashTimer > 0) {
            ctx.strokeStyle = '#a78bfa'
            ctx.lineWidth = 5
            ctx.beginPath()
            ctx.arc(p.x, p.y - 10, 32, 0, Math.PI * 2)
            ctx.stroke()
          } else if (p.tackleTimer > 0) {
            ctx.strokeStyle = '#f43f5e'
            ctx.lineWidth = 5
            ctx.beginPath()
            ctx.arc(p.x, p.y - 10, 32, 0, Math.PI * 2)
            ctx.stroke()
          }

          drawAthleticPlayer(ctx, {
            x: p.x,
            y: p.y + 8,
            height: 70,
            width: 20,
            view: p.role === 'attacker' ? 'back' : 'front',
            pose: p.role === 'attacker' ? 'striker' : 'marker',
            jerseyPrimary: pc.primary,
            jerseySecondary: pc.secondary,
            shortsColor: pc.secondary,
            sockColor: pc.primary,
            jerseyNumber: p.role === 'attacker' ? 10 : 4,
          })
        }

        ctx.fillStyle = 'rgba(0,0,0,0.35)'
        ctx.beginPath()
        ctx.ellipse(m.ball.x, m.ball.y + 4, DR_BALL_R, 6, 0, 0, Math.PI * 2)
        ctx.fill()
        drawOlympicSoccerBall(ctx, m.ball.x, m.ball.y - m.ball.z * 0.45, DR_BALL_R + m.ball.z * 0.08, m.ball.rot)
        ctx.restore()
      }

      if (joyRef.current.active) {
        const j = joyRef.current
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(j.ox, j.oy, 44, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = 'rgba(167, 139, 250, 0.72)'
        ctx.beginPath()
        ctx.arc(j.cx, j.cy, 20, 0, Math.PI * 2)
        ctx.fill()
      }

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  if (!match) return null

  const isHost = room.hostId === myId
  const me = match.players.find((p) => p.id === myId)
  const myTeam = room.players.find((p) => p.id === myId)?.team
  const didIWin = match.winnerTeam !== null && match.winnerTeam === myTeam
  const secLeft = Math.max(0, Math.ceil(match.timeLeftMs / 1000))
  const isAttacker = me?.role === 'attacker'

  return (
    <div className="on-match-root">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      <div className="on-top-stack">
        <div className="on-scoreboard-bar">
          <button className="oh-icon-btn oh-glass" onClick={onLeave}>
            <ArrowLeft size={16} />
          </button>
          <div className="on-scoreboard oh-glass">
            <div className="on-sb-team left">
              <div className="on-sb-info"><span className="on-sb-name">TIME A</span></div>
              <strong className="on-sb-score">{match.scoreA}</strong>
            </div>
            <div className="on-sb-center">
              <span className={`on-round-tag ${match.isSuddenDeath ? 'sd' : ''}`}>
                {match.isSuddenDeath ? '⚡ MORTE SÚBITA' : `ATAQUE ${match.turnNumber}/${match.totalRegularTurns}`}
              </span>
              <span className={`on-clock ${secLeft <= 4 ? 'urgent' : ''}`}>{secLeft}s</span>
            </div>
            <div className="on-sb-team right">
              <strong className="on-sb-score">{match.scoreB}</strong>
              <div className="on-sb-info"><span className="on-sb-name">TIME B</span></div>
            </div>
          </div>
          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        <div className="on-turn-strip">
          <div className={`on-role-pill oh-glass ${isAttacker ? 'kicker' : 'keeper'}`}>
            {isAttacker ? '⚡ ATAQUE: drible e chute!' : '🛡️ DEFESA: dê bote na bola!'}
          </div>
        </div>
      </div>

      {match.phase === 'playing' && (
        <div className="dr-action-dock">
          {isAttacker ? (
            <>
              <button
                type="button"
                className="dr-action-btn dash"
                onPointerDown={() => {
                  soundEngine.unlock()
                  inputRef.current.dash = true
                  emitInput(true)
                }}
              >
                ⚡<span>FINTA</span>
              </button>
              <button
                type="button"
                className="dr-action-btn shoot"
                onPointerDown={() => {
                  soundEngine.unlock()
                  inputRef.current.shoot = true
                  emitInput(true)
                }}
              >
                ⚽<span>CHUTAR</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className="dr-action-btn tackle"
              onPointerDown={() => {
                soundEngine.unlock()
                inputRef.current.dash = true
                emitInput(true)
              }}
            >
              🛡️<span>BOTE</span>
            </button>
          )}
        </div>
      )}

      {match.phase === 'round_result' && match.lastOutcome && (
        <div
          className="oh-big-flash"
          style={{ textAlign: 'center', color: match.lastOutcome.isGoal ? '#4ade80' : '#fbbf24' }}
        >
          <div>{match.lastOutcome.label}</div>
          <div style={{ fontSize: 16, color: '#f8fafc', marginTop: 4 }}>{match.lastOutcome.sublabel}</div>
        </div>
      )}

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
          <div className="oh-btn-row">
            {isHost && (
              <button className="oh-primary-btn" onClick={() => onRematch(false)}>
                <RotateCcw size={16} /> Revanche
              </button>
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
