import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import {
  AIR_DRAG,
  BALL_RADIUS,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  GRAVITY,
  POST_RADIUS,
} from '../game/constants'
import { drawAthleticGoalkeeper, drawAthleticPlayer } from '../game/playerRenderer'
import { createCamera, projectPoint, unprojectToPlaneZ } from '../game/projection'
import { drawBallShadow3D, drawFootballStage3D } from '../game/renderer'
import type { NetRipple, Vec3 } from '../game/types'
import {
  drawParticles2D,
  spawnBurst,
  spawnConfetti2D,
  updateParticles,
  type StageParticle,
} from '../../../shared/stadiumRenderer'
import type { Country } from '../../../shared/types'

interface VolleyChallengeModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootball: () => void
  onFinishScore: (score: number) => void
}

type CrossKind = 'VOLEIO' | 'BICICLETA' | 'CABEÇADA' | 'DE PRIMEIRA'
type VolleyPhase = 'intro' | 'cross' | 'strike' | 'result' | 'finished'

const TOTAL_BALLS = 10
const STRIKER_POS = { x: 0, z: 10.6 }
const CAM_ANCHOR = { x: 0, z: 16.6 }

const CROSS_STYLES: Record<CrossKind, { color: string; strikeY: number; peakY: number; duration: number; callout: string }> = {
  VOLEIO: { color: '#38bdf8', strikeY: 1.25, peakY: 2.8, duration: 1.28, callout: '⚡ VOLEIO NA GAVETA!' },
  BICICLETA: { color: '#facc15', strikeY: 1.95, peakY: 4.3, duration: 1.54, callout: '🔥 BICICLETA ÉPICA!' },
  CABEÇADA: { color: '#10b981', strikeY: 2.15, peakY: 3.9, duration: 1.44, callout: '🎯 CABEÇADA CERTEIRA!' },
  'DE PRIMEIRA': { color: '#f43f5e', strikeY: 0.65, peakY: 1.45, duration: 1.12, callout: '💥 DE PRIMEIRA!' },
}

export function VolleyChallengeMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishScore,
}: VolleyChallengeModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [phase, setPhase] = useState<VolleyPhase>('intro')
  const [ballIndex, setBallIndex] = useState(1)
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [goals, setGoals] = useState(0)
  const [perfects, setPerfects] = useState(0)
  const [bestCombo, setBestCombo] = useState(0)
  const [crossKind, setCrossKind] = useState<CrossKind>('VOLEIO')
  const [banner, setBanner] = useState<{ text: string; sub: string; color: string } | null>(null)

  const reportedRef = useRef(false)

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    phase: 'intro' as VolleyPhase,
    ballIndex: 1,
    score: 0,
    combo: 0,
    goals: 0,
    perfects: 0,
    bestCombo: 0,
    crossKind: 'VOLEIO' as CrossKind,
    crossSide: -1 as -1 | 1,
    crossProgress: 0,
    crossDuration: 1.3,
    // 3D Ball & Strike
    ballPos: { x: -9.5, y: 0.4, z: 12.2 } as Vec3,
    ballVel: { x: 0, y: 0, z: 0 } as Vec3,
    ballRot: 0,
    ballTrail: [] as Vec3[],
    strikeQuality: 'good' as 'perfect' | 'good' | 'early' | 'late',
    strikeResolved: false,
    strikeMarker: null as { x: number; y: number; ttl: number; color: string } | null,
    slowMoTimer: 0,
    strikerAnim: 0,
    // Keeper & Defender
    keeperX: 0,
    keeperDiveDir: 0,
    keeperDiveTargetX: 0,
    keeperDiveProgress: 0,
    keeperGloveFlash: 0,
    markerActive: false,
    markerJumpY: 0,
    // VFX
    shake: 0,
    zoomBoost: 1,
    excitement: 0.3,
    resultTimer: 0,
    ripples: [] as NetRipple[],
    particles: [] as StageParticle[],
  })

  const getCrossBall3D = (p: number, side: -1 | 1, kind: CrossKind): Vec3 => {
    const style = CROSS_STYLES[kind]
    const startX = side * 9.8
    const startZ = 12.2
    const targetX = 0
    const targetZ = STRIKER_POS.z - 0.15
    const endX = -side * 9.2
    const endZ = 9.0

    if (p <= 0.78) {
      const u = p / 0.78
      const x = startX + (targetX - startX) * u
      const z = startZ + (targetZ - startZ) * u
      const baseLine = BALL_RADIUS + (style.strikeY - BALL_RADIUS) * u
      const y = baseLine + Math.sin(u * Math.PI) * (style.peakY - Math.max(BALL_RADIUS, style.strikeY) * 0.5)
      return { x, y, z }
    }
    const u = (p - 0.78) / 0.22
    return {
      x: targetX + (endX - targetX) * u,
      y: Math.max(BALL_RADIUS, style.strikeY - u * 0.9),
      z: targetZ + (endZ - targetZ) * u,
    }
  }

  const spawnNextCross = useCallback((nextIdx: number) => {
    const st = stRef.current
    const kinds: CrossKind[] =
      nextIdx <= 2 ? ['VOLEIO', 'DE PRIMEIRA'] : ['VOLEIO', 'BICICLETA', 'CABEÇADA', 'DE PRIMEIRA']
    const kind = kinds[Math.floor(Math.random() * kinds.length)]
    const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1
    const speedFactor = 1 + (nextIdx - 1) * 0.024

    st.ballIndex = nextIdx
    st.crossKind = kind
    st.crossSide = side
    st.crossProgress = 0
    st.crossDuration = CROSS_STYLES[kind].duration / speedFactor
    st.strikeResolved = false
    st.strikeMarker = null
    st.strikerAnim = 0
    st.keeperDiveDir = 0
    st.keeperDiveTargetX = 0
    st.keeperDiveProgress = 0
    st.keeperGloveFlash = 0
    st.markerActive = nextIdx >= 6
    st.markerJumpY = 0
    st.slowMoTimer = 0
    st.zoomBoost = 1
    st.ballTrail = []
    st.ballPos = getCrossBall3D(0, side, kind)
    st.phase = 'cross'

    setBallIndex(nextIdx)
    setCrossKind(kind)
    setBanner(null)
    setPhase('cross')
  }, [])

  const finishGame = useCallback(() => {
    const st = stRef.current
    st.phase = 'finished'
    setPhase('finished')
    if (st.goals >= 6) {
      soundEngine.playGoalCheer(true)
      spawnConfetti2D(st.particles, st.w, st.h * 0.28, 55)
    }
    if (!reportedRef.current) {
      reportedRef.current = true
      onFinishScore(st.score)
    }
  }, [onFinishScore])

  const startGame = () => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    reportedRef.current = false
    const st = stRef.current
    st.score = 0
    st.combo = 0
    st.goals = 0
    st.perfects = 0
    st.bestCombo = 0
    st.ripples = []
    st.particles = []
    setScore(0)
    setCombo(0)
    setGoals(0)
    setPerfects(0)
    setBestCombo(0)
    spawnNextCross(1)
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    if (st.phase !== 'cross') return
    soundEngine.unlock()

    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    const cam = createCamera(CAM_ANCHOR, st.w, st.h, { zoom: st.zoomBoost })
    const hit = unprojectToPlaneZ(px, py, 0, cam, st.w, st.h)

    let tx = hit ? hit.x : 0
    let ty = hit ? hit.y : 1.3
    tx = Math.max(-GOAL_HALF_W + 0.26, Math.min(GOAL_HALF_W - 0.26, tx))
    ty = Math.max(0.28, Math.min(GOAL_HEIGHT - 0.22, ty))

    const diff = st.crossProgress - 0.78
    const absDiff = Math.abs(diff)
    let quality: 'perfect' | 'good' | 'early' | 'late' = 'good'
    if (absDiff <= 0.085) quality = 'perfect'
    else if (absDiff <= 0.185) quality = 'good'
    else quality = diff < 0 ? 'early' : 'late'

    const ballNow = getCrossBall3D(st.crossProgress, st.crossSide, st.crossKind)
    st.ballPos = { ...ballNow }
    st.strikeQuality = quality
    st.strikeResolved = false
    st.strikeMarker = {
      x: tx,
      y: ty,
      ttl: 0.48,
      color: quality === 'perfect' ? '#fde047' : quality === 'good' ? '#4ade80' : '#f87171',
    }

    // Imprecisão se bater cedo/tarde
    if (quality === 'early') {
      tx += (Math.random() - 0.5) * 4.5
      ty = Math.max(0.25, ty - 0.5)
    } else if (quality === 'late') {
      ty = GOAL_HEIGHT + 1.35 + Math.random() * 0.9
    }

    const speed = quality === 'perfect' ? 29.5 : quality === 'good' ? 23.0 : 20.5
    const dist = Math.hypot(tx - ballNow.x, -ballNow.z)
    const flightT = Math.max(0.32, dist / (speed * 0.95))
    const dragComp = 1 + Math.min(0.16, AIR_DRAG * speed * flightT * 0.45)

    st.ballVel = {
      x: ((tx - ballNow.x) / flightT) * dragComp,
      y: (ty - ballNow.y + 0.5 * GRAVITY * flightT * flightT) / flightT,
      z: (-ballNow.z / flightT) * dragComp,
    }
    st.ballTrail = [{ ...ballNow }]
    st.strikerAnim = 1

    if (quality === 'perfect') {
      st.slowMoTimer = 0.28
      soundEngine.playTacticalChime()
    }
    soundEngine.playKick(
      st.crossKind === 'BICICLETA' ? 'trivela' : st.crossKind === 'CABEÇADA' ? 'chip' : 'low_driven',
      quality === 'perfect'
    )

    st.keeperDiveDir = tx < st.keeperX - 0.45 ? -1 : tx > st.keeperX + 0.45 ? 1 : 0
    st.keeperDiveTargetX = st.keeperX + st.keeperDiveDir * 2.1
    st.keeperDiveProgress = 0
    st.phase = 'strike'
    setPhase('strike')
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let last = performance.now()

    const loop = (now: number) => {
      const rawDt = Math.min(0.05, (now - last) / 1000)
      last = now
      const st = stRef.current
      let timeScale = 1
      if (st.slowMoTimer > 0) {
        st.slowMoTimer = Math.max(0, st.slowMoTimer - rawDt)
        timeScale = 0.38
      }
      const dt = rawDt * timeScale
      st.time += rawDt
      st.shake = Math.max(0, st.shake - rawDt * 24)
      st.keeperGloveFlash = Math.max(0, st.keeperGloveFlash - rawDt * 3.2)
      st.excitement = Math.max(0.28, st.excitement - rawDt * 0.2)
      st.ripples = st.ripples
        .map((r) => ({ ...r, age: r.age + rawDt }))
        .filter((r) => r.age < 1.35)
      if (st.strikeMarker) {
        st.strikeMarker.ttl -= rawDt
        if (st.strikeMarker.ttl <= 0) st.strikeMarker = null
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      st.w = w
      st.h = h
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      updateParticles(st.particles, rawDt)

      // === SIMULAÇÃO ===
      if (st.phase === 'cross') {
        st.keeperX = Math.sin(st.time * (1.2 + st.ballIndex * 0.08)) * 1.95
        st.crossProgress += dt / st.crossDuration
        st.ballPos = getCrossBall3D(Math.min(1, st.crossProgress), st.crossSide, st.crossKind)
        st.ballRot += dt * 11
        if (st.markerActive && st.crossProgress > 0.56) {
          st.markerJumpY = Math.sin(Math.min(1, (st.crossProgress - 0.56) / 0.34) * Math.PI) * 0.72
        }
        if (st.crossProgress >= 1) {
          st.combo = 0
          setCombo(0)
          setBanner({ text: 'PASSOU DIRETO!', sub: 'Toque no gol quando o anel ficar verde ou dourado', color: '#f87171' })
          st.phase = 'result'
          st.resultTimer = 1.15
          setPhase('result')
        }
      } else if (st.phase === 'strike' || st.phase === 'result') {
        st.strikerAnim = Math.max(0, st.strikerAnim - dt * 1.8)
        st.zoomBoost += ((st.phase === 'strike' ? 1.06 : 1.0) - st.zoomBoost) * Math.min(1, rawDt * 4)

        if (st.keeperDiveDir !== 0) {
          st.keeperDiveProgress = Math.min(1, st.keeperDiveProgress + dt * 2.6)
          st.keeperX += (st.keeperDiveTargetX - st.keeperX) * Math.min(1, dt * 6)
        }

        if (st.ballVel.z !== 0 || st.ballVel.x !== 0 || st.ballVel.y !== 0) {
          const steps = 4
          const sub = dt / steps
          for (let i = 0; i < steps; i++) {
            const prevZ = st.ballPos.z
            const spd = Math.hypot(st.ballVel.x, st.ballVel.y, st.ballVel.z)
            const drag = AIR_DRAG * spd
            st.ballVel.x += -drag * st.ballVel.x * sub
            st.ballVel.y += (-drag * st.ballVel.y - GRAVITY) * sub
            st.ballVel.z += -drag * st.ballVel.z * sub
            st.ballPos.x += st.ballVel.x * sub
            st.ballPos.y += st.ballVel.y * sub
            st.ballPos.z += st.ballVel.z * sub
            st.ballRot += spd * 2.4 * sub

            if (st.ballPos.y <= BALL_RADIUS) {
              st.ballPos.y = BALL_RADIUS
              if (st.ballVel.y < -1) st.ballVel.y = -st.ballVel.y * 0.5
              else st.ballVel.y = 0
              st.ballVel.x *= 0.86
              st.ballVel.z *= 0.86
            }

            if (Math.abs(st.ballPos.x) < GOAL_HALF_W && st.ballPos.y < GOAL_HEIGHT && st.ballPos.z < -GOAL_DEPTH + BALL_RADIUS) {
              st.ballPos.z = -GOAL_DEPTH + BALL_RADIUS
              if (st.ballVel.z < -1.5) {
                st.ripples.push({
                  x: st.ballPos.x,
                  y: st.ballPos.y,
                  z: -GOAL_DEPTH,
                  age: 0,
                  strength: Math.min(1.4, Math.abs(st.ballVel.z) / 14),
                  side: 'back',
                })
                st.ballVel.z = -st.ballVel.z * 0.16
                st.ballVel.x *= 0.4
              } else {
                st.ballVel.z = 0
              }
            }

            if (!st.strikeResolved && st.phase === 'strike') {
              // Defesa do goleiro em z = 0.35m (timing perfeito reduz alcance efetivo)
              if (prevZ > 0.35 && st.ballPos.z <= 0.35) {
                const reachX = st.strikeQuality === 'perfect' ? 0.55 : 0.98
                if (Math.abs(st.ballPos.x - st.keeperX) < reachX && st.ballPos.y < 1.98) {
                  st.strikeResolved = true
                  st.keeperGloveFlash = 1
                  st.combo = 0
                  st.ballVel.z = Math.abs(st.ballVel.z) * 0.45 + 3.5
                  st.ballVel.x = (st.ballPos.x >= st.keeperX ? 1 : -1) * 5.2
                  st.ballVel.y = 4.2
                  st.shake = 6
                  soundEngine.playSave(0.95)
                  soundEngine.playMissGroan()
                  setCombo(0)
                  setBanner({ text: 'DEFENDEU!', sub: 'No timing dourado o goleiro não alcança!', color: '#38bdf8' })
                  st.phase = 'result'
                  st.resultTimer = 1.25
                  setPhase('result')
                }
              }

              // Linha do gol (z = 0)
              if (!st.strikeResolved && prevZ > 0 && st.ballPos.z <= 0) {
                st.strikeResolved = true
                const bx = st.ballPos.x
                const by = st.ballPos.y
                const hitPost =
                  (Math.abs(Math.abs(bx) - GOAL_HALF_W) < POST_RADIUS + BALL_RADIUS * 0.8 && by <= GOAL_HEIGHT + POST_RADIUS) ||
                  (Math.abs(by - GOAL_HEIGHT) < POST_RADIUS + BALL_RADIUS * 0.8 && Math.abs(bx) <= GOAL_HALF_W + POST_RADIUS)

                if (hitPost) {
                  st.combo = 0
                  st.ballVel.z = Math.abs(st.ballVel.z) * 0.4
                  st.ballVel.y = 3.5
                  st.shake = 9
                  soundEngine.playPostClang(1.0)
                  soundEngine.playMissGroan()
                  setCombo(0)
                  setBanner({ text: 'NA TRAVE!', sub: 'Quase um golaço!', color: '#facc15' })
                } else if (Math.abs(bx) < GOAL_HALF_W - BALL_RADIUS * 0.3 && by > 0 && by < GOAL_HEIGHT - BALL_RADIUS * 0.25) {
                  const nextCombo = st.combo + 1
                  const basePts = st.strikeQuality === 'perfect' ? 300 : 160
                  const pts = basePts * Math.min(5, nextCombo)
                  st.score += pts
                  st.combo = nextCombo
                  st.bestCombo = Math.max(st.bestCombo, nextCombo)
                  st.goals += 1
                  if (st.strikeQuality === 'perfect') st.perfects += 1
                  st.excitement = 1
                  st.shake = st.strikeQuality === 'perfect' ? 10 : 6
                  soundEngine.playNetSwish()
                  soundEngine.playGoalCheer(st.strikeQuality === 'perfect')
                  const cam = createCamera(CAM_ANCHOR, w, h, { zoom: st.zoomBoost })
                  const gp = projectPoint(st.ballPos, cam, w, h)
                  if (gp.visible) {
                    spawnBurst(st.particles, gp.x, gp.y, st.strikeQuality === 'perfect' ? 28 : 18, st.strikeQuality === 'perfect' ? '#fde047' : '#4ade80', { speed: 215 })
                  }
                  setScore(st.score)
                  setCombo(st.combo)
                  setGoals(st.goals)
                  setPerfects(st.perfects)
                  setBestCombo(st.bestCombo)
                  setBanner({
                    text: st.strikeQuality === 'perfect' ? CROSS_STYLES[st.crossKind].callout : 'GOLAÇO!',
                    sub: `+${pts} pts${nextCombo >= 2 ? ` • Combo ×${Math.min(5, nextCombo)}` : ''}`,
                    color: st.strikeQuality === 'perfect' ? '#fde047' : '#4ade80',
                  })
                } else {
                  st.combo = 0
                  st.shake = 5
                  soundEngine.playMissGroan()
                  setCombo(0)
                  setBanner({
                    text: st.strikeQuality === 'early' ? 'CHUTE MASCADO!' : 'ISOLOU!',
                    sub: st.strikeQuality === 'early' ? 'Você bateu cedo demais' : 'Você bateu tarde demais',
                    color: '#f87171',
                  })
                }
                st.phase = 'result'
                st.resultTimer = 1.25
                setPhase('result')
              }
            }
          }
          if (st.phase === 'strike') {
            st.ballTrail.push({ ...st.ballPos })
            if (st.ballTrail.length > 16) st.ballTrail.shift()
          }
        }

        if (st.phase === 'result') {
          st.resultTimer -= rawDt
          if (st.resultTimer <= 0) {
            if (st.ballIndex >= TOTAL_BALLS) finishGame()
            else spawnNextCross(st.ballIndex + 1)
          }
        }
      }

      // === RENDERIZAÇÃO 3D REAL ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.5 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.1 : 0
      const cam = createCamera(CAM_ANCHOR, w, h, {
        followBall: st.phase === 'strike' ? st.ballPos : undefined,
        zoom: st.zoomBoost,
        shakeX: sx * 0.015,
        shakeY: sy * 0.015,
      })

      ctx.save()
      drawFootballStage3D(ctx, {
        width: w,
        height: h,
        camera: cam,
        skyTheme: 'night',
        time: st.time,
        crowdExcitement: st.excitement,
        ripples: st.ripples,
      })

      // Flash da mira no ponto do gol tocado
      if (st.strikeMarker) {
        const mp = projectPoint({ x: st.strikeMarker.x, y: st.strikeMarker.y, z: 0 }, cam, w, h)
        if (mp.visible) {
          ctx.save()
          ctx.strokeStyle = st.strikeMarker.color
          ctx.globalAlpha = Math.max(0, st.strikeMarker.ttl / 0.48)
          ctx.lineWidth = 3.5
          ctx.beginPath()
          ctx.arc(mp.x, mp.y, 16 + (1 - st.strikeMarker.ttl / 0.48) * 14, 0, Math.PI * 2)
          ctx.stroke()
          ctx.restore()
        }
      }

      const drawList: Array<{ depth: number; draw: () => void }> = []

      // Goleiro rival
      const kgP = projectPoint({ x: st.keeperX, y: 0, z: 0.35 }, cam, w, h)
      if (kgP.visible) {
        drawList.push({
          depth: kgP.depth,
          draw: () => {
            const s = kgP.scale
            ctx.fillStyle = 'rgba(0,0,0,0.36)'
            ctx.beginPath()
            ctx.ellipse(kgP.x, kgP.y, (st.keeperDiveDir !== 0 ? 0.7 : 0.42) * s, 0.1 * s, 0, 0, Math.PI * 2)
            ctx.fill()
            drawAthleticGoalkeeper(ctx, {
              x: kgP.x,
              y: kgP.y,
              h: 1.88 * s,
              w: 0.52 * s,
              diveAngle: st.keeperDiveDir * st.keeperDiveProgress * 1.05,
              diveDir: st.keeperDiveDir,
              diving: st.keeperDiveProgress > 0.08,
              time: st.time,
              gloveFlash: st.keeperGloveFlash,
            })
          },
        })
      }

      // Marcador rival nas bolas 6..10
      if (st.markerActive) {
        const mkP = projectPoint({ x: -st.crossSide * 1.35, y: st.markerJumpY, z: 9.4 }, cam, w, h)
        const mkG = projectPoint({ x: -st.crossSide * 1.35, y: 0, z: 9.4 }, cam, w, h)
        if (mkP.visible && mkG.visible) {
          drawList.push({
            depth: mkG.depth,
            draw: () => {
              const s = mkP.scale
              ctx.fillStyle = 'rgba(0,0,0,0.3)'
              ctx.beginPath()
              ctx.ellipse(mkG.x, mkG.y, 0.3 * s, 0.09 * s, 0, 0, Math.PI * 2)
              ctx.fill()
              drawAthleticPlayer(ctx, {
                x: mkP.x,
                y: mkP.y,
                height: 1.82 * s,
                width: 0.46 * s,
                view: 'front',
                pose: 'marker',
                jerseyPrimary: '#dc2626',
                jerseySecondary: '#ffffff',
                shortsColor: '#1e293b',
                sockColor: '#f8fafc',
                jerseyNumber: 4,
                airborne: st.markerJumpY > 0.12,
              })
            },
          })
        }
      }

      // Ponta que cruza
      const wgP = projectPoint({ x: st.crossSide * 9.8, y: 0, z: 12.2 }, cam, w, h)
      if (wgP.visible) {
        drawList.push({
          depth: wgP.depth,
          draw: () => {
            const s = wgP.scale
            ctx.fillStyle = 'rgba(0,0,0,0.32)'
            ctx.beginPath()
            ctx.ellipse(wgP.x, wgP.y, 0.32 * s, 0.1 * s, 0, 0, Math.PI * 2)
            ctx.fill()
            drawAthleticPlayer(ctx, {
              x: wgP.x,
              y: wgP.y,
              height: 1.8 * s,
              width: 0.46 * s,
              view: 'front',
              pose: 'striker',
              jerseyPrimary: country.primary,
              jerseySecondary: country.secondary,
              shortsColor: country.secondary,
              sockColor: country.primary,
              jerseyNumber: st.crossSide < 0 ? 11 : 7,
              followKick: st.phase === 'cross' && st.crossProgress < 0.25 ? 0.75 : 0,
            })
          },
        })
      }

      // Atacante #9 (com bicicleta rotacionando no centro do tronco!)
      const stG = projectPoint({ x: STRIKER_POS.x, y: 0, z: STRIKER_POS.z }, cam, w, h)
      const jumpY =
        st.strikerAnim > 0
          ? Math.sin(Math.min(1, 1 - st.strikerAnim) * Math.PI) *
            (st.crossKind === 'BICICLETA' ? 0.95 : st.crossKind === 'CABEÇADA' ? 0.85 : 0.32)
          : 0
      const stP = projectPoint({ x: STRIKER_POS.x, y: jumpY, z: STRIKER_POS.z }, cam, w, h)
      if (stP.visible && stG.visible) {
        drawList.push({
          depth: stG.depth,
          draw: () => {
            const s = stP.scale
            const shScale = Math.max(0.5, 1 - jumpY * 0.35)
            ctx.fillStyle = 'rgba(0,0,0,0.36)'
            ctx.beginPath()
            ctx.ellipse(stG.x, stG.y, 0.35 * s * shScale, 0.1 * s * shScale, 0, 0, Math.PI * 2)
            ctx.fill()

            const pH = 1.84 * s
            const pW = 0.48 * s
            ctx.save()
            if (st.crossKind === 'BICICLETA' && st.strikerAnim > 0) {
              // Rotaciona em torno do CENTRO DO TRONCO para parecer uma bicicleta real!
              ctx.translate(stP.x, stP.y - pH * 0.5)
              ctx.rotate(-1.35 * Math.sin(Math.min(1, 1 - st.strikerAnim) * Math.PI))
              ctx.translate(-stP.x, -(stP.y - pH * 0.5))
            }
            drawAthleticPlayer(ctx, {
              x: stP.x,
              y: stP.y,
              height: pH,
              width: pW,
              view: 'back',
              pose: 'teammate',
              jerseyPrimary: country.primary,
              jerseySecondary: country.secondary,
              shortsColor: country.secondary,
              sockColor: country.primary,
              jerseyNumber: 9,
              headerReach: st.crossKind === 'CABEÇADA' && st.strikerAnim > 0,
              followKick: st.strikerAnim > 0 ? 0.9 : 0,
            })
            ctx.restore()
          },
        })
      }

      // Rastro do chute
      if (st.ballTrail.length > 1) {
        const mid = projectPoint(st.ballTrail[Math.floor(st.ballTrail.length / 2)], cam, w, h)
        drawList.push({
          depth: Math.max(mid.depth, kgP.depth + 0.01) - 0.5,
          draw: () => {
            const tc = st.strikeQuality === 'perfect' ? '#fde047' : CROSS_STYLES[st.crossKind].color
            for (let i = 1; i < st.ballTrail.length; i++) {
              const p0 = projectPoint(st.ballTrail[i - 1], cam, w, h)
              const p1 = projectPoint(st.ballTrail[i], cam, w, h)
              if (!p0.visible || !p1.visible) continue
              const ratio = i / st.ballTrail.length
              ctx.strokeStyle = tc
              ctx.globalAlpha = ratio * 0.72
              ctx.lineWidth = Math.max(2, BALL_RADIUS * p1.scale * 1.2 * ratio)
              ctx.lineCap = 'round'
              ctx.beginPath()
              ctx.moveTo(p0.x, p0.y)
              ctx.lineTo(p1.x, p1.y)
              ctx.stroke()
            }
            ctx.globalAlpha = 1
          },
        })
      }

      // Bola 3D + Anel de timing
      const bp = projectPoint(st.ballPos, cam, w, h)
      if (bp.visible && st.phase !== 'intro') {
        drawList.push({
          depth: bp.depth,
          draw: () => {
            drawBallShadow3D(ctx, cam, w, h, st.ballPos)
            const r = Math.max(5, BALL_RADIUS * bp.scale)
            let glowColor: string | undefined = st.strikeQuality === 'perfect' && st.phase === 'strike' ? '#fde047' : undefined

            if (st.phase === 'cross') {
              const ideal = projectPoint({ x: 0, y: CROSS_STYLES[st.crossKind].strikeY, z: STRIKER_POS.z - 0.15 }, cam, w, h)
              if (ideal.visible) {
                ctx.save()
                ctx.strokeStyle = 'rgba(255,255,255,0.32)'
                ctx.lineWidth = 2
                ctx.setLineDash([5, 5])
                ctx.beginPath()
                ctx.arc(ideal.x, ideal.y, Math.max(16, r * 1.4), 0, Math.PI * 2)
                ctx.stroke()
                ctx.setLineDash([])
                ctx.restore()
              }

              const diff = Math.abs(st.crossProgress - 0.78)
              const ringCol = diff <= 0.085 ? '#fde047' : diff <= 0.185 ? '#4ade80' : st.crossProgress > 0.78 ? '#ef4444' : '#38bdf8'
              const ringR = Math.max(r * 1.25, r * 1.25 + (1 - Math.min(1, st.crossProgress / 0.78)) * 54)
              ctx.save()
              ctx.strokeStyle = ringCol
              ctx.lineWidth = diff <= 0.085 ? 4.5 : 3
              ctx.beginPath()
              ctx.arc(bp.x, bp.y, ringR, 0, Math.PI * 2)
              ctx.stroke()
              ctx.restore()
              glowColor = ringCol
            }

            drawOlympicSoccerBall(ctx, bp.x, bp.y, r, st.ballRot, { glowColor })
          },
        })
      }

      drawList.sort((a, b) => b.depth - a.depth)
      for (const item of drawList) item.draw()

      drawParticles2D(ctx, st.particles)
      ctx.restore()
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [country.primary, country.secondary, finishGame, spawnNextCross])

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: phase === 'cross' ? 'crosshair' : 'default' }}
        onPointerDown={handlePointerDown}
      />

      <div className="oh-event-header-float">
        <div className="oh-event-left oh-pointer">
          <button className="oh-btn-ghost oh-glass" onClick={onBackToFootball} style={{ padding: '7px 12px', fontSize: 12 }}>
            <ArrowLeft size={16} /> <span className="oh-btn-label">Futebol</span>
          </button>
        </div>

        <div className="oh-gk-stats oh-glass">
          <span className="oh-target-pill">Bola <strong>{ballIndex}/{TOTAL_BALLS}</strong></span>
          <span className="oh-target-pill">Gols <strong>{goals}</strong></span>
          <span className="oh-target-pill" style={{ color: '#fde047' }}>Combo <strong>×{Math.max(1, combo)}</strong></span>
          <span className="oh-target-pill" style={{ color: '#4ade80' }}><strong>{score}</strong></span>
        </div>

        <div className="oh-event-right oh-pointer">
          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </div>

      {phase !== 'intro' && phase !== 'finished' && (
        <div className="oh-float-hud">
          <div
            className="oh-pill-box oh-glass"
            style={{ borderColor: CROSS_STYLES[crossKind].color, color: CROSS_STYLES[crossKind].color, fontWeight: 800 }}
          >
            {crossKind}
          </div>
          {combo >= 2 && (
            <div className="oh-pill-box oh-glass" style={{ color: '#fde047' }}>
              🔥 ×{Math.min(5, combo)}
            </div>
          )}
        </div>
      )}

      {phase === 'cross' && (
        <div className="oh-float-tip oh-glass">
          Toque no canto do gol quando o anel ficar <strong>VERDE</strong> ou <strong>DOURADO</strong>!
        </div>
      )}

      {phase === 'result' && banner && (
        <div className="oh-big-flash" style={{ color: banner.color, textAlign: 'center' }}>
          <div>{banner.text}</div>
          <div style={{ fontSize: 15, color: '#f8fafc', marginTop: 4 }}>{banner.sub}</div>
        </div>
      )}

      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Voleio &amp; Bicicleta</div>
          <p className="oh-res-note">
            <strong>10 cruzamentos 3D</strong> na grande área! Toque no canto do gol quando o anel ficar <strong>verde</strong> ou <strong>dourado</strong> para soltar voleios e bicicletas indefensáveis.
          </p>
          <button className="oh-primary-btn" onClick={startGame}>
            Começar Desafio
          </button>
        </div>
      )}

      {phase === 'finished' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={48} color="#fde047" />
          <div className="oh-res-big good">{score} pts</div>
          <p className="oh-res-note">
            <strong>{goals}/{TOTAL_BALLS} gols</strong> • <strong>{perfects} perfeitos</strong> • melhor combo <strong>×{Math.max(1, bestCombo)}</strong>!
          </p>
          <div className="oh-btn-row">
            <button className="oh-primary-btn" onClick={startGame}>
              <RotateCcw size={16} /> Jogar de Novo
            </button>
            <button className="oh-btn-ghost" onClick={onBackToFootball}>← Futebol</button>
          </div>
        </div>
      )}
    </div>
  )
}
