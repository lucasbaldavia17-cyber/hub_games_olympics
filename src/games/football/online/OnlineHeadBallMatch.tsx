import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import {
  getGoalHeightForTeam,
  HB_GOAL_H,
  HB_GROUND_Y,
  HB_H,
  HB_HEAD_R,
  HB_POWER_COOLDOWN_MS,
  HB_W,
} from '../game/headBallPhysics'
import { drawHeadBallArena, drawHeadBallBall, drawProHeadBallPlayer } from '../game/headBallRenderer'
import { HeadBallVfxSystem } from '../game/headBallVfx'
import { getCountryByCode } from '../../../shared/countries'
import { LandscapeGuard, trySoftLockLandscape } from '../../../shared/LandscapeGuard'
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

const FREEZE_DURATION_MS = 2500
const BIG_GOAL_DURATION_MS = 6000

interface PlayerVisualCache {
  x: number
  y: number
  wasOnGround: boolean
  wasFrozen: boolean
  wasKickTimer: number
  squashX: number
  squashY: number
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
  const vfxRef = useRef<HeadBallVfxSystem>(new HeadBallVfxSystem())

  useEffect(() => {
    trySoftLockLandscape()
  }, [])
  const prevScoreRef = useRef({ a: 0, b: 0 })
  const prevBigGoalRef = useRef<'A' | 'B' | null>(null)
  const visualRef = useRef<{
    players: Record<string, PlayerVisualCache>
    ballX: number
    ballY: number
    trail: Array<{ x: number; y: number }>
    goalHeightA: number
    goalHeightB: number
    netShakeA: number
    netShakeB: number
    goalFlash: number
    shake: number
  }>({
    players: {},
    ballX: HB_W * 0.5,
    ballY: 170,
    trail: [],
    goalHeightA: HB_GOAL_H,
    goalHeightB: HB_GOAL_H,
    netShakeA: 0,
    netShakeB: 0,
    goalFlash: 0,
    shake: 0,
  })
  const [cdSec, setCdSec] = useState(0)
  const [cdRatio, setCdRatio] = useState(0)

  matchRef.current = match
  onInputRef.current = onInput

  const emitInput = () => {
    onInputRef.current({ ...inputRef.current })
  }

  useEffect(() => {
    if (!match) return
    const vis = visualRef.current
    const vfx = vfxRef.current

    if (match.scoreA !== prevScoreRef.current.a || match.scoreB !== prevScoreRef.current.b) {
      const scoredA = match.scoreA > prevScoreRef.current.a
      prevScoreRef.current = { a: match.scoreA, b: match.scoreB }
      vis.goalFlash = 1
      vis.shake = 11
      if (scoredA) vis.netShakeB = 1
      else vis.netShakeA = 1
      vfx.emitGoalCelebration(match.ball.x, match.ball.y, scoredA ? 'A' : 'B')
      soundEngine.playNetSwish()
      soundEngine.playGoalCheer(true)
    }

    if (match.bigGoalForTeam && match.bigGoalForTeam !== prevBigGoalRef.current) {
      if (match.bigGoalForTeam === 'A') vis.netShakeA = 0.85
      else vis.netShakeB = 0.85
      soundEngine.playTacticalChime()
    }
    prevBigGoalRef.current = match.bigGoalForTeam

    const me = match.players.find((p) => p.id === myId)
    if (me) {
      const remMs = Math.max(0, me.powerCooldownUntil - Date.now())
      setCdSec(Math.ceil(remMs / 1000))
      setCdRatio(remMs / HB_POWER_COOLDOWN_MS)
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
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      animTime += dt
      const m = matchRef.current
      const vis = visualRef.current
      const vfx = vfxRef.current

      vis.shake = Math.max(0, vis.shake - dt * 24)
      vis.netShakeA = Math.max(0, vis.netShakeA - dt * 1.45)
      vis.netShakeB = Math.max(0, vis.netShakeB - dt * 1.45)
      vis.goalFlash = Math.max(0, vis.goalFlash - dt * 1.8)
      vfx.update(dt)

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const playableH = h <= 560 ? HB_GROUND_Y + 34 : HB_H
      const scale = Math.min(w / HB_W, Math.max(0.25, h / playableH))
      const ox = (w - HB_W * scale) * 0.5
      const oy = h - playableH * scale
      const sx = vis.shake > 0 ? (Math.random() - 0.5) * vis.shake * 1.4 : 0
      const sy = vis.shake > 0 ? (Math.random() - 0.5) * vis.shake * 1.1 : 0

      // Limpa 100% do canvas para eliminar qualquer rastro fantasma
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#07111f'
      ctx.fillRect(0, 0, w, h)

      const horizonY = Math.max(60, oy + HB_GROUND_Y * scale)
      drawOlympicSky(ctx, w, horizonY, 'night', animTime)
      drawOlympicStands(ctx, w, horizonY, 'night', animTime, 0.5 + vis.goalFlash * 0.5, [
        'ONLINE',
        'HEAD',
        'BALL',
        room.code,
      ])
      ctx.fillStyle = '#14532d'
      ctx.fillRect(0, horizonY, w, Math.max(0, h - horizonY))

      if (m) {
        const wallNow = Date.now()
        const targetHA = getGoalHeightForTeam('A', m.bigGoalForTeam, m.bigGoalUntil, wallNow)
        const targetHB = getGoalHeightForTeam('B', m.bigGoalForTeam, m.bigGoalUntil, wallNow)
        vis.goalHeightA += (targetHA - vis.goalHeightA) * Math.min(1, dt * 8.5)
        vis.goalHeightB += (targetHB - vis.goalHeightB) * Math.min(1, dt * 8.5)

        // Interpolação suave da bola entre ticks 30Hz -> 60fps
        const bDist = Math.hypot(m.ball.x - vis.ballX, m.ball.y - vis.ballY)
        if (bDist > 220) {
          vis.ballX = m.ball.x
          vis.ballY = m.ball.y
          vis.trail = []
        } else {
          const lerp = Math.min(1, dt * 22)
          vis.ballX += (m.ball.x - vis.ballX) * lerp
          vis.ballY += (m.ball.y - vis.ballY) * lerp
        }
        vis.trail.push({ x: vis.ballX, y: vis.ballY })
        if (vis.trail.length > 14) vis.trail.shift()
        if (m.ball.isFire) {
          vfx.emitFireTrail(vis.ballX, vis.ballY, m.ball.vx, m.ball.vy)
        }

        const teamACode = getCountryByCode(m.players.find((p) => p.team === 'A')?.countryCode ?? 'BRA').code
        const teamBCode = getCountryByCode(m.players.find((p) => p.team === 'B')?.countryCode ?? 'ARG').code
        const activeBigGoal = m.bigGoalForTeam && wallNow < m.bigGoalUntil ? m.bigGoalForTeam : null

        ctx.save()
        ctx.translate(ox + sx, oy + sy)
        ctx.scale(scale, scale)

        drawHeadBallArena(ctx, {
          leftCode: teamACode,
          rightCode: teamBCode,
          goalHeightA: vis.goalHeightA,
          goalHeightB: vis.goalHeightB,
          bigGoalTeam: activeBigGoal,
          netShakeA: vis.netShakeA,
          netShakeB: vis.netShakeB,
          goalFlash: vis.goalFlash,
          time: animTime,
          bannerText: m.isGoldenGoal ? 'GOL DE OURO' : 'ONLINE PRO',
        })

        if (activeBigGoal) {
          const remRatio = Math.max(0, Math.min(1, (m.bigGoalUntil - wallNow) / BIG_GOAL_DURATION_MS))
          vfx.drawBigGoalAura(
            ctx,
            activeBigGoal,
            activeBigGoal === 'A' ? vis.goalHeightA : vis.goalHeightB,
            remRatio,
            animTime
          )
        }

        for (const p of m.players) {
          let cache = vis.players[p.id]
          if (!cache) {
            cache = {
              x: p.x,
              y: p.y,
              wasOnGround: true,
              wasFrozen: false,
              wasKickTimer: 0,
              squashX: 1,
              squashY: 1,
            }
            vis.players[p.id] = cache
          }
          const lerpP = Math.min(1, dt * 22)
          if (Math.hypot(p.x - cache.x, p.y - cache.y) > 180) {
            cache.x = p.x
            cache.y = p.y
          } else {
            cache.x += (p.x - cache.x) * lerpP
            cache.y += (p.y - cache.y) * lerpP
          }

          const onGround = p.y >= HB_GROUND_Y - HB_HEAD_R - 2.5
          if (cache.wasOnGround && !onGround && p.vy < -180) {
            cache.squashX = 0.84
            cache.squashY = 1.2
            vfx.emitJumpDust(cache.x, HB_GROUND_Y)
          } else if (!cache.wasOnGround && onGround) {
            cache.squashX = 1.24
            cache.squashY = 0.78
            vfx.emitLandDust(cache.x, HB_GROUND_Y)
          }
          cache.wasOnGround = onGround
          cache.squashX += (1 - cache.squashX) * Math.min(1, dt * 11)
          cache.squashY += (1 - cache.squashY) * Math.min(1, dt * 11)

          const frozen = wallNow < p.frozenUntil
          if (!cache.wasFrozen && frozen) {
            const caster = m.players.find((o) => o.team !== p.team)
            if (caster) vfx.emitFreezeCast(caster.x, caster.y - 6, cache.x, cache.y - 6)
          } else if (cache.wasFrozen && !frozen) {
            vfx.emitIceShatter(cache.x, cache.y - 4)
          }
          cache.wasFrozen = frozen

          if (p.kickTimer > cache.wasKickTimer + 0.08 && Math.hypot(vis.ballX - cache.x, vis.ballY - cache.y) < 96) {
            vfx.emitKickImpact(vis.ballX, vis.ballY, p.facing, m.ball.isFire)
          }
          cache.wasKickTimer = p.kickTimer

          const pc = getCountryByCode(p.countryCode)
          if (p.fireReady) {
            vfx.drawFireAura(ctx, cache.x, cache.y - 4, animTime)
          }

          drawProHeadBallPlayer(ctx, {
            x: cache.x,
            y: cache.y,
            vx: p.vx,
            vy: p.vy,
            facing: p.facing,
            primary: pc.primary,
            secondary: pc.secondary,
            kickTimer: p.kickTimer,
            frozen,
            fireReady: p.fireReady,
            celebrating: m.phase === 'goal_pause' && m.lastScorerTeam === p.team,
            ballX: vis.ballX,
            ballY: vis.ballY,
            time: animTime,
            slot: p.slot,
            label: p.name,
            squashX: cache.squashX,
            squashY: cache.squashY,
          })

          if (frozen) {
            const remainRatio = Math.max(0, Math.min(1, (p.frozenUntil - wallNow) / FREEZE_DURATION_MS))
            vfx.drawIceCrystalPrison(ctx, cache.x, cache.y - 4, HB_HEAD_R + 7, remainRatio, animTime)
          }
        }

        drawHeadBallBall(ctx, {
          x: vis.ballX,
          y: vis.ballY,
          vx: m.ball.vx,
          vy: m.ball.vy,
          rot: m.ball.rot,
          isFire: m.ball.isFire,
          time: animTime,
          trail: vis.trail,
        })

        vfx.draw(ctx)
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
              <span className="hb-pw-fill" style={{ width: `${Math.round(cdRatio * 100)}%` }} />
              🔥 Super {cdSec > 0 ? `${cdSec}s` : ''}
            </button>
            <button
              type="button"
              disabled={cdSec > 0 || match.phase !== 'playing'}
              className={`hb-pw-btn ${cdSec === 0 ? 'ready' : ''}`}
              style={{ ['--pw-col' as string]: '#38bdf8' }}
              onClick={() => onPower('freeze')}
            >
              <span className="hb-pw-fill" style={{ width: `${Math.round(cdRatio * 100)}%` }} />
              ❄️ Gelo
            </button>
            <button
              type="button"
              disabled={cdSec > 0 || match.phase !== 'playing'}
              className={`hb-pw-btn ${cdSec === 0 ? 'ready' : ''}`}
              style={{ ['--pw-col' as string]: '#facc15' }}
              onClick={() => onPower('big_goal')}
            >
              <span className="hb-pw-fill" style={{ width: `${Math.round(cdRatio * 100)}%` }} />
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
      <LandscapeGuard required onExit={onLeave} />
    </div>
  )
}
