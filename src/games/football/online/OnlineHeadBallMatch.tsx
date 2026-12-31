import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import {
  getGoalHeightForTeam,
  HB_BALL_R,
  HB_GOAL_W,
  HB_GROUND_Y,
  HB_H,
  HB_W,
} from '../game/headBallPhysics'
import { drawHeadBallCharacter } from '../components/HeadBallMode'
import { getCountryByCode } from '../../../shared/countries'
import { drawOlympicSky, drawOlympicStands } from '../../../shared/stadiumRenderer'
import type {
  HeadBallInputPayload,
  HeadBallMatchState,
  HeadBallPower,
  RoomSnapshot,
} from '../../../multiplayer/types'

interface OnlineHeadBallMatchProps {
  room: RoomSnapshot
  myId: string
  muted: boolean
  hbState: HeadBallMatchState | null
  onToggleMute: () => void
  onInput: (input: HeadBallInputPayload) => void
  onPower: (power: HeadBallPower) => void
  onRematch: (returnToLobby: boolean) => void
  onLeave: () => void
}

export function OnlineHeadBallMatch({
  room,
  myId,
  muted,
  hbState,
  onToggleMute,
  onInput,
  onPower,
  onRematch,
  onLeave,
}: OnlineHeadBallMatchProps) {
  const match = hbState ?? room.headBallMatch
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const inputRef = useRef<HeadBallInputPayload>({ move: 0, jump: false, kick: false })
  const matchRef = useRef(match)
  const onInputRef = useRef(onInput)
  const prevScoreRef = useRef({ a: 0, b: 0 })
  const [cdSec, setCdSec] = useState(0)

  matchRef.current = match
  onInputRef.current = onInput

  const emitInput = () => {
    onInputRef.current({ ...inputRef.current })
  }

  useEffect(() => {
    if (!match) return
    if (match.scoreA !== prevScoreRef.current.a || match.scoreB !== prevScoreRef.current.b) {
      prevScoreRef.current = { a: match.scoreA, b: match.scoreB }
      soundEngine.playNetSwish()
      soundEngine.playGoalCheer(true)
    }
    const me = match.players.find((p) => p.id === myId)
    if (me) {
      setCdSec(Math.max(0, Math.ceil((me.powerCooldownUntil - Date.now()) / 1000)))
    }
  }, [match, myId])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.move = -1
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.move = 1
      if (e.code === 'ArrowUp' || e.code === 'KeyW') inputRef.current.jump = true
      if (e.code === 'Space' || e.code === 'KeyK') inputRef.current.kick = true
      emitInput()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if ((e.code === 'ArrowLeft' || e.code === 'KeyA') && inputRef.current.move === -1) inputRef.current.move = 0
      if ((e.code === 'ArrowRight' || e.code === 'KeyD') && inputRef.current.move === 1) inputRef.current.move = 0
      if (e.code === 'ArrowUp' || e.code === 'KeyW') inputRef.current.jump = false
      if (e.code === 'Space' || e.code === 'KeyK') inputRef.current.kick = false
      emitInput()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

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

      const padTop = 94
      const padBot = h < 540 ? 96 : 112
      const scale = Math.min((w - 16) / HB_W, Math.max(0.25, (h - padTop - padBot) / HB_H))
      const ox = (w - HB_W * scale) * 0.5
      const oy = padTop + (h - padTop - padBot - HB_H * scale) * 0.5

      // Limpa e repinta 100% da tela para nunca deixar rastro fantasma!
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#07111f'
      ctx.fillRect(0, 0, w, h)

      const horizonY = Math.max(110, oy + HB_GROUND_Y * scale)
      drawOlympicSky(ctx, w, horizonY, 'night', animTime)
      drawOlympicStands(ctx, w, horizonY, 'night', animTime, 0.5, ['ONLINE', 'HEAD', 'BALL', room.code])

      ctx.fillStyle = '#14532d'
      ctx.fillRect(0, horizonY, w, Math.max(0, h - horizonY))

      if (m) {
        const wallNow = Date.now()
        ctx.save()
        ctx.translate(ox, oy)
        ctx.scale(scale, scale)

        ctx.fillStyle = '#15803d'
        ctx.fillRect(0, HB_GROUND_Y, HB_W, HB_H - HB_GROUND_Y + 40)
        for (let i = 0; i < 10; i++) {
          if (i % 2 === 1) {
            ctx.fillStyle = 'rgba(255,255,255,0.08)'
            ctx.fillRect(i * (HB_W / 10), HB_GROUND_Y, HB_W / 10, HB_H - HB_GROUND_Y + 40)
          }
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.moveTo(0, HB_GROUND_Y)
        ctx.lineTo(HB_W, HB_GROUND_Y)
        ctx.stroke()

        const gHA = getGoalHeightForTeam('A', m.bigGoalForTeam, m.bigGoalUntil, wallNow)
        const gHB = getGoalHeightForTeam('B', m.bigGoalForTeam, m.bigGoalUntil, wallNow)
        for (const side of ['A', 'B'] as const) {
          const gh = side === 'A' ? gHA : gHB
          const gx = side === 'A' ? 0 : HB_W - HB_GOAL_W
          const top = HB_GROUND_Y - gh
          ctx.fillStyle = 'rgba(15,23,42,0.45)'
          ctx.fillRect(gx, top, HB_GOAL_W, gh)
          ctx.strokeStyle = m.bigGoalForTeam === side && wallNow < m.bigGoalUntil ? '#facc15' : '#f8fafc'
          ctx.lineWidth = 7
          ctx.strokeRect(gx, top, HB_GOAL_W, gh)
        }

        for (const p of m.players) {
          const pc = getCountryByCode(p.countryCode)
          drawHeadBallCharacter(ctx, {
            x: p.x,
            y: p.y,
            facing: p.facing,
            primary: pc.primary,
            secondary: pc.secondary,
            kickTimer: p.kickTimer,
            frozen: wallNow < p.frozenUntil,
            fireReady: p.fireReady,
            label: p.name,
          })
        }

        drawOlympicSoccerBall(ctx, m.ball.x, m.ball.y, HB_BALL_R, m.ball.rot, {
          glowColor: m.ball.isFire ? '#fb923c' : undefined,
        })
        ctx.restore()
      }

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [room.code])

  if (!match) return null

  const isHost = room.hostId === myId
  const myTeam = room.players.find((p) => p.id === myId)?.team
  const didIWin = match.winnerTeam !== null && match.winnerTeam === myTeam
  const secLeft = Math.max(0, Math.ceil(match.timeLeftMs / 1000))

  return (
    <div className="on-match-root">
      <canvas ref={canvasRef} className="oh-full-canvas" style={{ touchAction: 'none' }} />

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
              <span className="on-round-tag">{match.isGoldenGoal ? '⚡ GOL DE OURO' : 'CABEÇUDINHOS'}</span>
              <span className={`on-clock ${secLeft <= 10 ? 'urgent' : ''}`}>
                {match.phase === 'countdown' ? 'PREPARE...' : match.isGoldenGoal ? 'OURO!' : `${secLeft}s`}
              </span>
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
      </div>

      {match.lastPowerBanner && match.phase === 'playing' && (
        <div className="bs-power-toast">{match.lastPowerBanner}</div>
      )}

      {match.phase === 'goal_pause' && (
        <div className="oh-big-flash" style={{ color: '#4ade80' }}>
          {match.lastScorerTeam === 'A' ? 'GOL DO TIME A!' : 'GOL DO TIME B!'}
        </div>
      )}

      {match.phase !== 'finished' && (
        <>
          <div className="hb-power-strip">
            <button
              type="button"
              disabled={cdSec > 0 || match.phase !== 'playing'}
              className={`hb-pw-btn ${cdSec === 0 ? 'ready' : ''}`}
              style={{ ['--pw-col' as string]: '#fb923c' }}
              onClick={() => onPower('fire')}
            >
              🔥 Super {cdSec > 0 ? `${cdSec}s` : ''}
            </button>
            <button
              type="button"
              disabled={cdSec > 0 || match.phase !== 'playing'}
              className={`hb-pw-btn ${cdSec === 0 ? 'ready' : ''}`}
              style={{ ['--pw-col' as string]: '#38bdf8' }}
              onClick={() => onPower('freeze')}
            >
              ❄️ Gelo
            </button>
            <button
              type="button"
              disabled={cdSec > 0 || match.phase !== 'playing'}
              className={`hb-pw-btn ${cdSec === 0 ? 'ready' : ''}`}
              style={{ ['--pw-col' as string]: '#facc15' }}
              onClick={() => onPower('big_goal')}
            >
              🥅 Golão
            </button>
          </div>

          <div className="hb-controls-bar">
            <div className="hb-dpad">
              <button
                type="button"
                className="hb-touch-btn"
                onPointerDown={() => { inputRef.current.move = -1; emitInput() }}
                onPointerUp={() => { if (inputRef.current.move === -1) { inputRef.current.move = 0; emitInput() } }}
                onPointerLeave={() => { if (inputRef.current.move === -1) { inputRef.current.move = 0; emitInput() } }}
                onPointerCancel={() => { inputRef.current.move = 0; emitInput() }}
              >
                ◀
              </button>
              <button
                type="button"
                className="hb-touch-btn"
                onPointerDown={() => { inputRef.current.move = 1; emitInput() }}
                onPointerUp={() => { if (inputRef.current.move === 1) { inputRef.current.move = 0; emitInput() } }}
                onPointerLeave={() => { if (inputRef.current.move === 1) { inputRef.current.move = 0; emitInput() } }}
                onPointerCancel={() => { inputRef.current.move = 0; emitInput() }}
              >
                ▶
              </button>
            </div>
            <div className="hb-actions">
              <button
                type="button"
                className="hb-touch-btn"
                onPointerDown={() => { inputRef.current.jump = true; emitInput() }}
                onPointerUp={() => { inputRef.current.jump = false; emitInput() }}
                onPointerLeave={() => { inputRef.current.jump = false; emitInput() }}
                onPointerCancel={() => { inputRef.current.jump = false; emitInput() }}
              >
                ⬆<span>PULAR</span>
              </button>
              <button
                type="button"
                className="hb-touch-btn kick"
                onPointerDown={() => { inputRef.current.kick = true; emitInput() }}
                onPointerUp={() => { inputRef.current.kick = false; emitInput() }}
                onPointerLeave={() => { inputRef.current.kick = false; emitInput() }}
                onPointerCancel={() => { inputRef.current.kick = false; emitInput() }}
              >
                ⚡<span>CHUTE</span>
              </button>
            </div>
          </div>
        </>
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
