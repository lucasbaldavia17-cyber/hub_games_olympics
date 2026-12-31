import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Eye, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import {
  AIR_DRAG,
  BALL_RADIUS,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  GRAVITY,
  PENALTY_SPOT_Z,
  POST_RADIUS,
} from '../game/constants'
import { drawAthleticGoalkeeper, drawAthleticPlayer, drawProKeeperGloves } from '../game/playerRenderer'
import { createCamera, projectPoint, unprojectToPlaneZ } from '../game/projection'
import { drawBallShadow3D, drawFootballStage3D } from '../game/renderer'
import type { NetRipple, Vec3 } from '../game/types'
import { getCountryByCode } from '../../../shared/countries'
import {
  drawOlympicSky,
  drawOlympicStands,
  drawParticles2D,
  spawnConfetti2D,
  updateParticles,
  type StageParticle,
} from '../../../shared/stadiumRenderer'
import type {
  PenaltyOutcome,
  PenaltyResolvePayload,
  PenaltyRoundResult,
  PenaltyRoundSetup,
  PenaltyShotPayload,
  PenaltyStyle,
  RoomSnapshot,
} from '../../../multiplayer/types'
import {
  checkOnlineGloveSave,
  computeKeeperGoalRect,
  pointerToKeeperWorld,
  projectFromKeeperWorld,
} from './onlinePhysics'

interface OnlinePenaltyMatchProps {
  room: RoomSnapshot
  myId: string
  muted: boolean
  liveGlove: { gx: number; gy: number }
  roundEvent: PenaltyRoundSetup | null
  shotEvent: PenaltyShotPayload | null
  resultEvent: PenaltyRoundResult | null
  onToggleMute: () => void
  onGloveMove: (gx: number, gy: number) => void
  onShoot: (payload: PenaltyShotPayload) => void
  onResolveShot: (payload: PenaltyResolvePayload) => void
  onRematch: (returnToLobby: boolean) => void
  onLeave: () => void
}

const PENALTY_START = { x: 0, z: PENALTY_SPOT_Z }

const STYLE_INFO: Record<
  PenaltyStyle,
  { label: string; icon: string; color: string; greenHalf: number; speed: number }
> = {
  placed: { label: 'Colocado', icon: '🎯', color: '#38bdf8', greenHalf: 0.23, speed: 25.0 },
  power: { label: 'Bomba', icon: '💥', color: '#f43f5e', greenHalf: 0.13, speed: 32.5 },
  panenka: { label: 'Cavadinha', icon: '🪶', color: '#10b981', greenHalf: 0.2, speed: 15.8 },
}

function pipClass(outcome: PenaltyOutcome | undefined): string {
  if (!outcome) return 'empty'
  if (outcome === 'goal') return 'goal'
  if (outcome === 'saved_catch' || outcome === 'saved_parry') return 'saved'
  return 'miss'
}

function clampGoalAim(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(-GOAL_HALF_W + 0.22, Math.min(GOAL_HALF_W - 0.22, x)),
    y: Math.max(0.28, Math.min(GOAL_HEIGHT - 0.2, y)),
  }
}

export function OnlinePenaltyMatch({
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
}: OnlinePenaltyMatchProps) {
  const match = room.penaltyMatch
  const round = roundEvent ?? match?.currentRound ?? null
  const activeShot =
    shotEvent && shotEvent.roundIndex === round?.roundIndex
      ? shotEvent
      : match?.lastShot && match.lastShot.roundIndex === round?.roundIndex
      ? match.lastShot
      : null
  const activeResult =
    resultEvent && resultEvent.roundIndex === round?.roundIndex
      ? resultEvent
      : match?.lastResult && match.lastResult.roundIndex === round?.roundIndex
      ? match.lastResult
      : null

  const [specCam, setSpecCam] = useState<'kicker' | 'keeper'>('kicker')
  const [clockSec, setClockSec] = useState(22)
  const [style, setStyle] = useState<PenaltyStyle>('placed')
  const [kickSubPhase, setKickSubPhase] = useState<'aim' | 'power' | 'sent'>('aim')
  const [powerUi, setPowerUi] = useState(0.5)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const liveGloveRef = useRef(liveGlove)
  const shotRef = useRef<PenaltyShotPayload | null>(null)
  const resultRef = useRef<PenaltyRoundResult | null>(null)
  const lastGloveEmitRef = useRef(0)
  const onGloveMoveRef = useRef(onGloveMove)
  const onShootRef = useRef(onShoot)
  const onResolveRef = useRef(onResolveShot)
  const fallbackTimerRef = useRef<number | null>(null)

  liveGloveRef.current = liveGlove
  onGloveMoveRef.current = onGloveMove
  onShootRef.current = onShoot
  onResolveRef.current = onResolveShot

  const isKicker = round?.kickerId === myId
  const isKeeper = round?.keeperId === myId
  const isSpectator = !isKicker && !isKeeper
  const showKeeperCam = isKeeper || (isSpectator && specCam === 'keeper')

  const isKickerRef = useRef(isKicker)
  const isKeeperRef = useRef(isKeeper)
  const showKeeperCamRef = useRef(showKeeperCam)
  const roundRef = useRef(round)
  isKickerRef.current = isKicker
  isKeeperRef.current = isKeeper
  showKeeperCamRef.current = showKeeperCam
  roundRef.current = round

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    style: 'placed' as PenaltyStyle,
    kickSubPhase: 'aim' as 'aim' | 'power' | 'sent',
    aimWorld: { x: 1.8, y: 1.45 },
    powerVal: 0.5,
    powerDir: 1,
    // Shared 3D ball
    ballActive: false,
    ballResolved: false,
    ballPos: { x: 0, y: BALL_RADIUS, z: PENALTY_SPOT_Z } as Vec3,
    ballVel: { x: 0, y: 0, z: 0 } as Vec3,
    ballRot: 0,
    ballTrail: [] as Vec3[],
    ballTouchedPost: false,
    shotStyle: 'placed' as PenaltyStyle,
    followThrough: 0,
    // Keeper state (world coords)
    gloveX: 0,
    gloveY: 1.15,
    prevGloveX: 0,
    gloveTilt: 0,
    catchAnim: 0,
    parryFlash: 0,
    resolvedSent: false,
    // VFX
    shake: 0,
    excitement: 0.35,
    ripples: [] as NetRipple[],
    particles: [] as StageParticle[],
  })

  useEffect(() => {
    stRef.current.style = style
  }, [style])

  // Relógio do turno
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

  // Reset de estado a cada nova rodada
  useEffect(() => {
    if (!round) return
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = null
    }
    const st = stRef.current
    st.kickSubPhase = 'aim'
    st.powerVal = 0.5
    st.powerDir = 1
    st.ballActive = false
    st.ballResolved = false
    st.ballPos = { x: 0, y: BALL_RADIUS, z: PENALTY_SPOT_Z }
    st.ballVel = { x: 0, y: 0, z: 0 }
    st.ballTrail = []
    st.ballTouchedPost = false
    st.followThrough = 0
    st.gloveX = 0
    st.gloveY = 1.15
    st.catchAnim = 0
    st.parryFlash = 0
    st.resolvedSent = false
    st.shake = 0
    st.ripples = []
    st.particles = []
    shotRef.current = null
    resultRef.current = null
    setKickSubPhase('aim')
    setPowerUi(0.5)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.roundIndex])

  // Recebeu chute disparado
  useEffect(() => {
    if (!round || !activeShot || activeShot.roundIndex !== round.roundIndex) return
    if (shotRef.current?.roundIndex === activeShot.roundIndex) return
    shotRef.current = activeShot
    const st = stRef.current
    st.ballPos = { x: 0, y: BALL_RADIUS, z: PENALTY_SPOT_Z }
    st.ballVel = { x: activeShot.vel.x, y: activeShot.vel.y, z: activeShot.vel.z }
    st.ballTrail = [{ ...st.ballPos }]
    st.ballActive = true
    st.ballResolved = false
    st.ballTouchedPost = false
    st.shotStyle = activeShot.style
    st.resolvedSent = false
    st.kickSubPhase = 'sent'
    setKickSubPhase('sent')
    soundEngine.playKick(activeShot.style === 'panenka' ? 'chip' : activeShot.style === 'power' ? 'knuckleball' : 'placed', true)
  }, [activeShot, round])

  // Recebeu resultado oficial
  useEffect(() => {
    if (!round || !activeResult || activeResult.roundIndex !== round.roundIndex) return
    if (resultRef.current?.roundIndex === activeResult.roundIndex) return
    resultRef.current = activeResult
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = null
    }
    const st = stRef.current
    if (activeResult.isGoal) {
      soundEngine.playNetSwish()
      soundEngine.playGoalCheer(activeResult.isTopCorner || activeResult.style === 'panenka')
      st.shake = 9
      st.excitement = 1
      st.ripples.push({
        x: Math.max(-GOAL_HALF_W + 0.4, Math.min(GOAL_HALF_W - 0.4, st.ballPos.x)),
        y: Math.max(0.35, Math.min(GOAL_HEIGHT - 0.3, st.ballPos.y)),
        z: -GOAL_DEPTH,
        age: 0,
        strength: 1.2,
        side: 'back',
      })
      spawnConfetti2D(st.particles, st.w, st.h * 0.25, 38)
    } else if (activeResult.outcome === 'saved_catch' || activeResult.outcome === 'saved_parry') {
      st.parryFlash = 1
      if (activeResult.outcome === 'saved_catch') st.catchAnim = 1
      st.ballActive = activeResult.outcome === 'saved_parry'
      st.ballResolved = true
      if (activeResult.outcome === 'saved_parry') {
        st.ballPos = { x: activeResult.gloveX, y: activeResult.gloveY, z: 0.25 }
        st.ballVel = { x: (activeResult.gloveX >= 0 ? 1 : -1) * 7.2, y: 4.2, z: 7.5 }
      }
      soundEngine.playSave(0.95)
      st.shake = 7
      st.excitement = 0.9
    } else if (activeResult.outcome === 'post') {
      soundEngine.playPostClang(1.0)
      st.shake = 10
    } else {
      soundEngine.playMissGroan()
    }
  }, [activeResult, round])

  const lockPowerAndShoot = useCallback(() => {
    const r = roundRef.current
    const st = stRef.current
    if (!r || !isKickerRef.current || st.kickSubPhase !== 'power' || shotRef.current || resultRef.current) return

    const info = STYLE_INFO[st.style]
    const distFromCenter = Math.abs(st.powerVal - 0.5)
    const accuracy = Math.max(0, Math.min(1, 1 - Math.max(0, distFromCenter - info.greenHalf) / (0.5 - info.greenHalf)))
    const errSpread = (1 - accuracy) * (st.style === 'power' ? 1.85 : 1.05)
    const targetX = st.aimWorld.x + (Math.random() - 0.5) * errSpread
    const targetY = st.aimWorld.y + (Math.random() - 0.5) * (errSpread * 0.6)

    const speed = info.speed * (0.94 + accuracy * 0.08)
    const dx = targetX - PENALTY_START.x
    const dy = targetY - BALL_RADIUS
    const dz = 0 - PENALTY_START.z
    const dist = Math.hypot(dx, dz)
    const tFlight = Math.max(0.32, dist / speed)

    const vx = dx / tFlight
    const vz = dz / tFlight
    const vy = (dy + 0.5 * GRAVITY * tFlight * tFlight) / tFlight + (st.style === 'panenka' ? 0.55 : 0.12)
    const speedKmh = Math.round(Math.hypot(vx, vy, vz) * 3.6)

    st.kickSubPhase = 'sent'
    setKickSubPhase('sent')

    onShootRef.current({
      roundIndex: r.roundIndex,
      style: st.style,
      targetX,
      targetY,
      vel: { x: vx, y: vy, z: vz },
      speedKmh,
      accuracy,
    })
  }, [])

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    soundEngine.unlock()
    const st = stRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top

    if (showKeeperCamRef.current) {
      if (!isKeeperRef.current || resultRef.current) return
      const gr = computeKeeperGoalRect(st.w, st.h)
      const world = pointerToKeeperWorld(px, py, gr)
      st.gloveX = world.x
      st.gloveY = world.y
      const now = performance.now()
      if (now - lastGloveEmitRef.current >= 28) {
        lastGloveEmitRef.current = now
        onGloveMoveRef.current(world.x, world.y)
      }
      return
    }

    if (!isKickerRef.current || shotRef.current || resultRef.current) return
    if (st.kickSubPhase === 'aim') {
      const cam = createCamera(PENALTY_START, st.w, st.h)
      const hit = unprojectToPlaneZ(px, py, 0, cam, st.w, st.h)
      if (hit) {
        st.aimWorld = clampGoalAim(hit.x, hit.y)
        soundEngine.playTick(760)
        st.kickSubPhase = 'power'
        st.powerVal = 0.5
        st.powerDir = 1
        setKickSubPhase('power')
      }
    } else if (st.kickSubPhase === 'power') {
      lockPowerAndShoot()
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top

    if (showKeeperCamRef.current) {
      if (!isKeeperRef.current || resultRef.current) return
      const gr = computeKeeperGoalRect(st.w, st.h)
      const world = pointerToKeeperWorld(px, py, gr)
      st.gloveX = world.x
      st.gloveY = world.y
      const now = performance.now()
      if (now - lastGloveEmitRef.current >= 32) {
        lastGloveEmitRef.current = now
        onGloveMoveRef.current(world.x, world.y)
      }
      return
    }

    if (isKickerRef.current && st.kickSubPhase === 'aim' && !shotRef.current) {
      const cam = createCamera(PENALTY_START, st.w, st.h)
      const hit = unprojectToPlaneZ(px, py, 0, cam, st.w, st.h)
      if (hit) st.aimWorld = clampGoalAim(hit.x, hit.y)
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let last = performance.now()

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      const st = stRef.current
      const r = roundRef.current
      st.time += dt
      st.shake = Math.max(0, st.shake - dt * 22)
      st.parryFlash = Math.max(0, st.parryFlash - dt * 3.2)
      st.excitement = Math.max(0.25, st.excitement - dt * 0.22)
      st.ripples = st.ripples
        .map((rp) => ({ ...rp, age: rp.age + dt }))
        .filter((rp) => rp.age < 1.35)

      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      st.w = w
      st.h = h
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      updateParticles(st.particles, dt)

      if (!r) {
        raf = requestAnimationFrame(loop)
        return
      }

      // Se não é o goleiro ativo, acompanha luva do rival ao vivo
      if (!isKeeperRef.current) {
        st.gloveX += (liveGloveRef.current.gx - st.gloveX) * Math.min(1, dt * 20)
        st.gloveY += (liveGloveRef.current.gy - st.gloveY) * Math.min(1, dt * 20)
      }
      const gxVel = (st.gloveX - st.prevGloveX) / dt
      st.prevGloveX = st.gloveX
      st.gloveTilt += (Math.max(-0.35, Math.min(0.35, -gxVel * 0.03)) - st.gloveTilt) * Math.min(1, dt * 14)

      // Barra de força/precisão oscilando
      if (isKickerRef.current && st.kickSubPhase === 'power' && !shotRef.current) {
        const oscSpeed = st.style === 'power' ? 2.1 : st.style === 'panenka' ? 1.5 : 1.7
        st.powerVal += st.powerDir * dt * oscSpeed
        if (st.powerVal >= 1) {
          st.powerVal = 1
          st.powerDir = -1
        } else if (st.powerVal <= 0) {
          st.powerVal = 0
          st.powerDir = 1
        }
        setPowerUi(st.powerVal)
      }

      // Simulação física 3D determinística
      if (st.ballActive) {
        st.followThrough = Math.min(1, st.followThrough + dt * 4.5)
        const steps = 4
        const sub = dt / steps
        for (let i = 0; i < steps; i++) {
          const prevX = st.ballPos.x
          const prevY = st.ballPos.y
          const prevZ = st.ballPos.z
          const spd = Math.hypot(st.ballVel.x, st.ballVel.y, st.ballVel.z)
          const drag = AIR_DRAG * spd
          st.ballVel.x += -drag * st.ballVel.x * sub
          st.ballVel.y += (-drag * st.ballVel.y - GRAVITY) * sub
          st.ballVel.z += -drag * st.ballVel.z * sub
          st.ballPos.x += st.ballVel.x * sub
          st.ballPos.y += st.ballVel.y * sub
          st.ballPos.z += st.ballVel.z * sub
          st.ballRot += spd * 2.2 * sub

          if (st.ballPos.y <= BALL_RADIUS) {
            st.ballPos.y = BALL_RADIUS
            if (st.ballVel.y < -0.9) st.ballVel.y = -st.ballVel.y * 0.5
            else st.ballVel.y = 0
            st.ballVel.x *= 0.88
            st.ballVel.z *= 0.88
          }

          // Defesa autoritativa no cliente do goleiro (planos z=0.20 e z=0.0)
          if (
            isKeeperRef.current &&
            !st.resolvedSent &&
            !resultRef.current &&
            st.ballVel.z < 0 &&
            prevZ >= -0.05 &&
            st.ballPos.z <= 0.65
          ) {
            const denom = Math.max(1e-4, prevZ - st.ballPos.z)
            for (const saveZ of [0.2, 0.0]) {
              const crossed = prevZ > saveZ && st.ballPos.z <= saveZ
              const near = Math.abs(st.ballPos.z - saveZ) <= 0.25
              if (!crossed && !near) continue
              const t = crossed ? Math.max(0, Math.min(1, (prevZ - saveZ) / denom)) : 1
              const sx = prevX + (st.ballPos.x - prevX) * t
              const sy = prevY + (st.ballPos.y - prevY) * t
              const res = checkOnlineGloveSave(sx, sy, st.gloveX, st.gloveY, 0.78, 0.58)
              if (res) {
                st.resolvedSent = true
                st.ballResolved = true
                st.parryFlash = 1
                if (res === 'saved_catch') {
                  st.ballActive = false
                  st.catchAnim = 1
                } else {
                  st.ballVel.z = 7.5
                  st.ballVel.x = (sx >= st.gloveX ? 1 : -1) * 7.2
                  st.ballVel.y = 4.2
                }
                onResolveRef.current({
                  roundIndex: r.roundIndex,
                  outcome: res,
                  gloveX: st.gloveX,
                  gloveY: st.gloveY,
                })
                break
              }
            }
          }

          // Cruzou linha do gol (z = 0)
          if (!st.ballResolved && prevZ > 0 && st.ballPos.z <= 0) {
            const bx = st.ballPos.x
            const by = st.ballPos.y
            const hitLeft = Math.abs(bx + GOAL_HALF_W) < POST_RADIUS + BALL_RADIUS * 0.85 && by <= GOAL_HEIGHT + POST_RADIUS
            const hitRight = Math.abs(bx - GOAL_HALF_W) < POST_RADIUS + BALL_RADIUS * 0.85 && by <= GOAL_HEIGHT + POST_RADIUS
            const hitBar = Math.abs(by - GOAL_HEIGHT) < POST_RADIUS + BALL_RADIUS * 0.85 && Math.abs(bx) <= GOAL_HALF_W + POST_RADIUS

            let outcome: PenaltyOutcome = 'miss'
            let isTopCorner = false

            if (hitLeft || hitRight || hitBar) {
              outcome = 'post'
              st.ballTouchedPost = true
              st.ballVel.z = Math.abs(st.ballVel.z) * 0.42
              st.ballVel.x = hitLeft ? 3.5 : hitRight ? -3.5 : st.ballVel.x * 0.6
              st.ballVel.y = hitBar ? 3.8 : st.ballVel.y
            } else if (Math.abs(bx) < GOAL_HALF_W - BALL_RADIUS * 0.25 && by > 0 && by < GOAL_HEIGHT - BALL_RADIUS * 0.2) {
              outcome = 'goal'
              isTopCorner = Math.abs(bx) > 2.3 && by > 1.58
            } else {
              outcome = 'miss'
            }

            st.ballResolved = true

            if (isKeeperRef.current && !st.resolvedSent && !resultRef.current) {
              st.resolvedSent = true
              onResolveRef.current({
                roundIndex: r.roundIndex,
                outcome,
                gloveX: st.gloveX,
                gloveY: st.gloveY,
                isTopCorner,
              })
            } else if (isKickerRef.current && !resultRef.current) {
              // Segura na linha caso goleiro ainda esteja resolvendo
              if (outcome === 'goal') {
                st.ballActive = false
                st.ballPos.z = 0.22
              }
              if (fallbackTimerRef.current === null) {
                const capturedOutcome = outcome
                const capturedCorner = isTopCorner
                fallbackTimerRef.current = window.setTimeout(() => {
                  if (!resultRef.current) {
                    onResolveRef.current({
                      roundIndex: r.roundIndex,
                      outcome: capturedOutcome,
                      gloveX: st.gloveX,
                      gloveY: st.gloveY,
                      isTopCorner: capturedCorner,
                      fallback: true,
                    })
                  }
                }, 1300)
              }
            }
          }

          // Rede interna
          if (Math.abs(st.ballPos.x) < GOAL_HALF_W && st.ballPos.y < GOAL_HEIGHT && st.ballPos.z < -GOAL_DEPTH + BALL_RADIUS) {
            st.ballPos.z = -GOAL_DEPTH + BALL_RADIUS
            st.ballVel.z = -st.ballVel.z * 0.16
            st.ballVel.x *= 0.45
          }
        }
        st.ballTrail.push({ ...st.ballPos })
        if (st.ballTrail.length > 18) st.ballTrail.shift()
      }

      // === RENDERIZAÇÃO ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.6 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.1 : 0
      ctx.save()
      ctx.translate(sx, sy)

      const kickerCountry = getCountryByCode(r.kickerCountry)
      const keeperCountry = getCountryByCode(r.keeperCountry)

      if (showKeeperCamRef.current) {
        // === VISÃO DE GOLEIRO (1ª PESSOA, SEM BARREIRA) ===
        const gr = computeKeeperGoalRect(w, h)
        const gW = gr.right - gr.left
        const gH = gr.bottom - gr.top
        const horizonY = gr.top + gH * 0.36
        drawOlympicSky(ctx, w, horizonY, r.skyTheme, st.time)
        drawOlympicStands(ctx, w, horizonY, r.skyTheme, st.time, st.excitement, [
          'PÊNALTIS',
          kickerCountry.code,
          'VS',
          keeperCountry.code,
        ])

        const turf = ctx.createLinearGradient(0, horizonY, 0, h)
        turf.addColorStop(0, '#0d3f1d')
        turf.addColorStop(0.5, '#166534')
        turf.addColorStop(1, '#14532d')
        ctx.fillStyle = turf
        ctx.fillRect(0, horizonY, w, h - horizonY)

        for (let z = 0; z < 24; z += 4) {
          if ((z / 4) % 2 === 1) {
            const p0 = projectFromKeeperWorld(-16, 0, z, gr)
            const p1 = projectFromKeeperWorld(16, 0, z, gr)
            const p2 = projectFromKeeperWorld(16, 0, z + 4, gr)
            const p3 = projectFromKeeperWorld(-16, 0, z + 4, gr)
            ctx.fillStyle = 'rgba(255,255,255,0.055)'
            ctx.beginPath()
            ctx.moveTo(p0.x, p0.y)
            ctx.lineTo(p1.x, p1.y)
            ctx.lineTo(p2.x, p2.y)
            ctx.lineTo(p3.x, p3.y)
            ctx.closePath()
            ctx.fill()
          }
        }

        // Marca do pênalti + batedor
        const penSpot = projectFromKeeperWorld(0, 0, PENALTY_SPOT_Z, gr)
        ctx.fillStyle = 'rgba(255,255,255,0.88)'
        ctx.beginPath()
        ctx.ellipse(penSpot.x, penSpot.y, Math.max(4, penSpot.scale * 0.22), Math.max(2, penSpot.scale * 0.08), 0, 0, Math.PI * 2)
        ctx.fill()

        const kShadow = projectFromKeeperWorld(-0.4, 0, PENALTY_SPOT_Z + 0.55, gr)
        ctx.fillStyle = 'rgba(0,0,0,0.36)'
        ctx.beginPath()
        ctx.ellipse(kShadow.x, kShadow.y, Math.max(8, kShadow.scale * 0.34), Math.max(3, kShadow.scale * 0.1), 0, 0, Math.PI * 2)
        ctx.fill()
        const kH = Math.max(42, kShadow.scale * 1.82)
        drawAthleticPlayer(ctx, {
          x: kShadow.x,
          y: kShadow.y,
          height: kH,
          width: kH * 0.27,
          view: 'front',
          pose: 'striker',
          jerseyPrimary: kickerCountry.primary,
          jerseySecondary: kickerCountry.secondary,
          shortsColor: kickerCountry.secondary,
          sockColor: kickerCountry.primary,
          jerseyNumber: 9,
          followKick: shotRef.current ? 0.85 : 0,
        })

        // Rastro + bola
        if (st.ballTrail.length > 1) {
          for (let i = 1; i < st.ballTrail.length; i++) {
            const p0 = projectFromKeeperWorld(st.ballTrail[i - 1].x, st.ballTrail[i - 1].y, st.ballTrail[i - 1].z, gr)
            const p1 = projectFromKeeperWorld(st.ballTrail[i].x, st.ballTrail[i].y, st.ballTrail[i].z, gr)
            const ratio = i / st.ballTrail.length
            ctx.strokeStyle = '#fde047'
            ctx.globalAlpha = ratio * 0.55
            ctx.lineWidth = Math.max(2, p1.scale * 0.26 * ratio)
            ctx.beginPath()
            ctx.moveTo(p0.x, p0.y)
            ctx.lineTo(p1.x, p1.y)
            ctx.stroke()
          }
          ctx.globalAlpha = 1
        }
        const bp = projectFromKeeperWorld(st.ballPos.x, st.ballPos.y, st.ballPos.z, gr)
        const bRad = Math.max(4, bp.scale * BALL_RADIUS * 1.25)
        drawOlympicSoccerBall(ctx, bp.x, bp.y, bRad, st.ballRot)

        // Moldura do gol em 1ª pessoa
        ctx.strokeStyle = 'rgba(255,255,255,0.92)'
        ctx.lineWidth = 6
        ctx.strokeRect(gr.left, gr.top, gW, gH)

        // Duas luvinhas pro do goleiro
        const gp = projectFromKeeperWorld(st.gloveX, st.gloveY, 0, gr)
        const gs = w < h ? Math.max(0.76, Math.min(1.16, gW / 500)) : Math.max(0.78, Math.min(1.22, gW / 760))
        drawProKeeperGloves(
          ctx,
          gp.x,
          gp.y,
          gs,
          st.gloveTilt,
          keeperCountry.primary,
          st.parryFlash > 0.1,
          st.catchAnim > 0
        )
        if (st.catchAnim > 0) {
          drawOlympicSoccerBall(ctx, gp.x, gp.y, 26 * gs, st.time * 0.6)
        }
      } else {
        // === VISÃO DO BATEDOR (ESTÁDIO 3D HD) ===
        const cam = createCamera(PENALTY_START, w, h)
        drawFootballStage3D(ctx, {
          width: w,
          height: h,
          camera: cam,
          skyTheme: r.skyTheme,
          time: st.time,
          crowdExcitement: st.excitement,
          ripples: st.ripples,
          ballSpot: PENALTY_START,
        })

        // Mira do batedor
        if (isKickerRef.current && !shotRef.current && !resultRef.current) {
          const bp = projectPoint({ x: PENALTY_START.x, y: 0.05, z: PENALTY_START.z }, cam, w, h)
          const tp = projectPoint({ x: st.aimWorld.x, y: st.aimWorld.y, z: 0 }, cam, w, h)
          const col = st.kickSubPhase === 'power' ? '#fde047' : STYLE_INFO[st.style].color
          if (bp.visible && tp.visible) {
            ctx.strokeStyle = `${col}66`
            ctx.lineWidth = 2.5
            ctx.setLineDash([7, 7])
            ctx.beginPath()
            ctx.moveTo(bp.x, bp.y)
            ctx.lineTo(tp.x, tp.y)
            ctx.stroke()
            ctx.setLineDash([])

            const rad = 16 + Math.sin(st.time * 7) * 2
            ctx.strokeStyle = col
            ctx.lineWidth = 3
            ctx.beginPath()
            ctx.arc(tp.x, tp.y, rad, 0, Math.PI * 2)
            ctx.stroke()
          }
        }

        // Goleiro rival sincronizado ao vivo!
        const kgP = projectPoint({ x: st.gloveX, y: 0, z: 0.28 }, cam, w, h)
        if (kgP.visible) {
          const s = kgP.scale
          ctx.fillStyle = 'rgba(0,0,0,0.36)'
          ctx.beginPath()
          ctx.ellipse(kgP.x, kgP.y, 0.44 * s, 0.1 * s, 0, 0, Math.PI * 2)
          ctx.fill()
          drawAthleticGoalkeeper(ctx, {
            x: kgP.x,
            y: kgP.y,
            h: 1.88 * s,
            w: 0.52 * s,
            diveAngle: Math.max(-0.95, Math.min(0.95, gxVel * 0.06)),
            diveDir: Math.abs(gxVel) > 1.2 ? (gxVel > 0 ? 1 : -1) : 0,
            diving: Math.abs(gxVel) > 2.2,
            time: st.time,
            gloveFlash: st.parryFlash,
          })
        }

        // Rastro + bola 3D
        drawBallShadow3D(ctx, cam, w, h, st.ballPos)
        if (st.ballTrail.length > 1) {
          const tc = STYLE_INFO[st.shotStyle].color
          for (let i = 1; i < st.ballTrail.length; i++) {
            const p0 = projectPoint(st.ballTrail[i - 1], cam, w, h)
            const p1 = projectPoint(st.ballTrail[i], cam, w, h)
            if (!p0.visible || !p1.visible) continue
            const ratio = i / st.ballTrail.length
            ctx.strokeStyle = tc
            ctx.globalAlpha = ratio * 0.62
            ctx.lineWidth = Math.max(2, p1.scale * 0.2 * ratio)
            ctx.beginPath()
            ctx.moveTo(p0.x, p0.y)
            ctx.lineTo(p1.x, p1.y)
            ctx.stroke()
          }
          ctx.globalAlpha = 1
        }
        const bp = projectPoint(st.ballPos, cam, w, h)
        if (bp.visible) {
          drawOlympicSoccerBall(ctx, bp.x, bp.y, Math.max(4, bp.scale * BALL_RADIUS * 1.18), st.ballRot)
        }

        // Cobrador
        const stP = projectPoint({ x: PENALTY_START.x - 0.52, y: 0, z: PENALTY_START.z + 0.62 }, cam, w, h)
        if (stP.visible) {
          drawAthleticPlayer(ctx, {
            x: stP.x,
            y: stP.y,
            height: 1.82 * stP.scale,
            width: 0.48 * stP.scale,
            view: 'back',
            pose: 'striker',
            jerseyPrimary: kickerCountry.primary,
            jerseySecondary: kickerCountry.secondary,
            shortsColor: kickerCountry.secondary,
            sockColor: kickerCountry.primary,
            jerseyNumber: 10,
            followKick: st.followThrough,
          })
        }
      }

      ctx.restore()
      drawParticles2D(ctx, st.particles)
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      if (fallbackTimerRef.current !== null) window.clearTimeout(fallbackTimerRef.current)
    }
  }, [])

  if (!match || !round) return null

  const teamA = room.players.filter((p) => p.team === 'A')
  const teamB = room.players.filter((p) => p.team === 'B')
  const isHost = room.hostId === myId
  const myTeam = room.players.find((p) => p.id === myId)?.team
  const didIWin = match.winnerTeam !== null && match.winnerTeam === myTeam
  const totalPips = Math.max(match.roundsPerTeam, match.historyA.length, match.historyB.length)

  return (
    <div className="on-match-root">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: showKeeperCam ? 'none' : isKicker && !activeShot ? 'crosshair' : 'default' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      />

      <div className="on-top-stack">
        <div className="on-scoreboard-bar">
          <button className="oh-icon-btn oh-glass" onClick={onLeave} title="Sair da sala">
            <ArrowLeft size={16} />
          </button>

          <div className="on-scoreboard oh-glass">
            <div className="on-sb-team left">
              <div className="on-sb-flags">
                {teamA.map((p) => (
                  <span key={p.id}>{getCountryByCode(p.countryCode).flag}</span>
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
                {round.isSuddenDeath ? '⚡ MORTE SÚBITA' : `PÊNALTI ${round.turnNumber}/${round.totalRegularTurns}`}
              </span>
              <span className={`on-clock ${clockSec <= 5 ? 'urgent' : ''}`}>
                {activeShot ? '🚀 NO AR!' : activeResult ? 'FIM' : `${clockSec}s`}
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
                  <span key={p.id}>{getCountryByCode(p.countryCode).flag}</span>
                ))}
              </div>
            </div>
          </div>

          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        <div className="on-turn-strip">
          <div className={`on-role-pill oh-glass ${isKicker ? 'kicker' : isKeeper ? 'keeper' : 'spec'}`}>
            {isKicker
              ? '⚽ SUA COBRANÇA!'
              : isKeeper
              ? '🧤 DEFENDA O PÊNALTI!'
              : `👁️ ${round.kickerName} × ${round.keeperName}`}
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
      </div>

      {/* CONTROLES DO BATEDOR */}
      {isKicker && !activeShot && !activeResult && match.phase !== 'finished' && (
        <div className="on-pen-controls">
          {kickSubPhase === 'aim' ? (
            <>
              <div className="oh-float-tip oh-glass" style={{ position: 'static' }}>
                Toque no gol para escolher o canto!
              </div>
              <div className="on-pen-style-row oh-glass">
                {(['placed', 'power', 'panenka'] as PenaltyStyle[]).map((s) => (
                  <button
                    key={s}
                    className={`on-pen-style-btn ${style === s ? 'active' : ''}`}
                    style={style === s ? { borderColor: STYLE_INFO[s].color, color: STYLE_INFO[s].color } : undefined}
                    onClick={() => {
                      soundEngine.playTick(700)
                      setStyle(s)
                    }}
                  >
                    {STYLE_INFO[s].icon} {STYLE_INFO[s].label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="on-pen-power-box oh-glass">
              <div className="on-pen-power-track">
                <div
                  className="on-pen-power-zone"
                  style={{
                    left: `${(0.5 - STYLE_INFO[style].greenHalf) * 100}%`,
                    width: `${STYLE_INFO[style].greenHalf * 200}%`,
                  }}
                />
                <div className="on-pen-power-needle" style={{ left: `${powerUi * 100}%` }} />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="oh-btn-ghost"
                  onClick={() => {
                    stRef.current.kickSubPhase = 'aim'
                    setKickSubPhase('aim')
                  }}
                >
                  Mudar Canto
                </button>
                <button className="oh-primary-btn" onClick={lockPowerAndShoot}>
                  CHUTAR!
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {isKeeper && !activeResult && match.phase !== 'finished' && (
        <div className="oh-float-tip oh-glass" style={{ bottom: 18 }}>
          Mova o dedo/mouse para posicionar as luvas!
        </div>
      )}

      {activeResult && match.phase !== 'finished' && (
        <div className="oh-big-flash" style={{ textAlign: 'center', color: activeResult.isGoal ? '#4ade80' : '#fde047' }}>
          <div>{activeResult.label}</div>
          <div style={{ fontSize: 16, color: '#f8fafc', marginTop: 4 }}>{activeResult.sublabel}</div>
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
