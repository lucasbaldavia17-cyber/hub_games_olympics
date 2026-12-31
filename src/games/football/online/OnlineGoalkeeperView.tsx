import { useEffect, useRef } from 'react'
import { soundEngine } from '../game/audio'
import { BALL_RADIUS, KICK_PROFILES } from '../game/constants'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import { drawAthleticPlayer, drawProKeeperGloves } from '../game/playerRenderer'
import { getCountryByCode } from '../../../shared/countries'
import {
  drawOlympicSky,
  drawOlympicStands,
  drawParticles2D,
  spawnBurst,
  spawnConfetti2D,
  updateParticles,
  type StageParticle,
} from '../../../shared/stadiumRenderer'
import type {
  FootballResolvePayload,
  FootballRoundResult,
  FootballRoundSetup,
  FootballShotPayload,
} from '../../../multiplayer/types'
import {
  computeKeeperGoalRect,
  createOnlineBallFromShot,
  createOnlineWallState,
  ONLINE_TIME_SCALE,
  pointerToKeeperWorld,
  projectFromKeeperWorld,
  stepOnlineBall,
  type GoalRect,
  type OnlineBallState,
  type OnlineWallState,
} from './onlinePhysics'

interface OnlineGoalkeeperViewProps {
  round: FootballRoundSetup
  isActiveKeeper: boolean
  liveGlove: { gx: number; gy: number }
  shotFired: FootballShotPayload | null
  roundResult: FootballRoundResult | null
  onGloveMove: (gx: number, gy: number) => void
  onResolveShot: (payload: FootballResolvePayload) => void
}

export function OnlineGoalkeeperView({
  round,
  isActiveKeeper,
  liveGlove,
  shotFired,
  roundResult,
  onGloveMove,
  onResolveShot,
}: OnlineGoalkeeperViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const liveGloveRef = useRef(liveGlove)
  const shotFiredRef = useRef<FootballShotPayload | null>(null)
  const roundResultRef = useRef<FootballRoundResult | null>(null)
  const onGloveMoveRef = useRef(onGloveMove)
  const onResolveRef = useRef(onResolveShot)
  const isActiveRef = useRef(isActiveKeeper)
  const lastEmitRef = useRef(0)

  liveGloveRef.current = liveGlove
  onGloveMoveRef.current = onGloveMove
  onResolveRef.current = onResolveShot
  isActiveRef.current = isActiveKeeper

  const keeperCountry = getCountryByCode(round.keeperCountry)
  const kickerCountry = getCountryByCode(round.kickerCountry)

  const stateRef = useRef({
    gloveX: 0,
    gloveY: 1.15,
    prevGloveX: 0,
    gloveTilt: 0,
    catchAnim: 0,
    parryFlash: 0,
    shake: 0,
    excitement: 0,
    time: 0,
    particles: [] as StageParticle[],
    width: 1280,
    height: 720,
    goalRect: { left: 100, right: 1100, top: 100, bottom: 600 } as GoalRect,
    onlineBall: null as OnlineBallState | null,
    onlineWall: createOnlineWallState(round.wallDefenders) as OnlineWallState[],
    resolvedSent: false,
  })

  useEffect(() => {
    const st = stateRef.current
    st.onlineBall = null
    st.onlineWall = createOnlineWallState(round.wallDefenders)
    st.gloveX = 0
    st.gloveY = 1.15
    st.catchAnim = 0
    st.parryFlash = 0
    st.shake = 0
    st.excitement = 0
    st.particles = []
    st.resolvedSent = false
    shotFiredRef.current = null
    roundResultRef.current = null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round.roundIndex])

  useEffect(() => {
    if (!shotFired || shotFired.roundIndex !== round.roundIndex) return
    if (shotFiredRef.current?.roundIndex === shotFired.roundIndex) return
    shotFiredRef.current = shotFired
    const st = stateRef.current
    st.onlineWall = createOnlineWallState(round.wallDefenders)
    st.onlineBall = createOnlineBallFromShot(round.ballStart, shotFired, st.onlineWall)
    st.resolvedSent = false
    soundEngine.playKick(shotFired.kickType, false)
  }, [shotFired, round.roundIndex, round.ballStart, round.wallDefenders])

  useEffect(() => {
    if (!roundResult || roundResult.roundIndex !== round.roundIndex) return
    if (roundResultRef.current?.roundIndex === roundResult.roundIndex) return
    roundResultRef.current = roundResult
    const st = stateRef.current
    if (roundResult.isGoal) {
      soundEngine.playNetSwish()
      soundEngine.playMissGroan()
      st.shake = 10
    } else if (roundResult.outcome === 'saved_catch') {
      st.catchAnim = 1
      st.parryFlash = 1
      st.excitement = 1
      soundEngine.playSave(0.95)
      soundEngine.playGoalCheer(false)
      spawnConfetti2D(st.particles, st.width, st.height * 0.3, 24)
    } else if (roundResult.outcome === 'saved_parry') {
      st.parryFlash = 1
      st.excitement = 1
      st.shake = 8
      if (!isActiveRef.current && st.onlineBall) {
        st.onlineBall.active = true
        st.onlineBall.touchedKeeper = true
        st.onlineBall.resolved = true
        st.onlineBall.outcome = 'saved_parry'
        st.onlineBall.pos = { x: roundResult.gloveX, y: roundResult.gloveY, z: 0.3 }
        st.onlineBall.vel = {
          x: (roundResult.gloveX >= 0 ? 1 : -1) * 7.5,
          y: 4.5,
          z: 8.8,
        }
        st.onlineBall.trail = st.onlineBall.trail.filter((pt) => pt.z >= 0.2)
      }
      soundEngine.playSave(1.0)
      soundEngine.playGoalCheer(false)
    } else if (roundResult.outcome === 'wall') {
      soundEngine.playWallHit(0.95)
      st.shake = 8
    } else if (roundResult.outcome === 'post') {
      soundEngine.playPostClang(0.95)
      st.shake = 9
    }
  }, [roundResult, round.roundIndex])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let last = performance.now()

    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - last) / 1000))
      last = ts
      const st = stateRef.current
      st.time += dt
      st.shake = Math.max(0, st.shake - dt * 22)
      st.excitement = Math.max(0, st.excitement - dt * 0.25)
      st.parryFlash = Math.max(0, st.parryFlash - dt * 3.2)

      const w = window.innerWidth
      const h = window.innerHeight
      st.width = w
      st.height = h
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      updateParticles(st.particles, dt)

      const gr = computeKeeperGoalRect(w, h)
      const gW = gr.right - gr.left
      const gH = gr.bottom - gr.top
      const { left, top, bottom } = gr
      st.goalRect = gr

      // Se espectador, segue as luvas transmitidas pelo goleiro ao vivo
      if (!isActiveRef.current) {
        st.gloveX += (liveGloveRef.current.gx - st.gloveX) * Math.min(1, dt * 18)
        st.gloveY += (liveGloveRef.current.gy - st.gloveY) * Math.min(1, dt * 18)
      }

      const gxVel = (st.gloveX - st.prevGloveX) / dt
      st.prevGloveX = st.gloveX
      // Inclinação espelhada com movimento visual na tela
      st.gloveTilt += (Math.max(-0.32, Math.min(0.32, -gxVel * 0.032)) - st.gloveTilt) * Math.min(1, dt * 14)

      if (st.onlineBall) {
        stepOnlineBall(
          dt,
          st.onlineBall,
          st.onlineWall,
          round.wind,
          {
            checkGloves: isActiveRef.current && !st.resolvedSent,
            gloveX: st.gloveX,
            gloveY: st.gloveY,
            timeScale: round.speedScale ?? ONLINE_TIME_SCALE,
          },
          {
            onWallHit: (pos) => {
              const p = projectFromKeeperWorld(pos.x, pos.y, pos.z, st.goalRect)
              spawnBurst(st.particles, p.x, p.y, 14, '#fde047', { speed: 150 })
            },
            onGloveSave: (type, pos) => {
              const p = projectFromKeeperWorld(pos.x, pos.y, 0, st.goalRect)
              spawnBurst(st.particles, p.x, p.y, 18, type === 'saved_catch' ? '#4ade80' : '#fde047', { speed: 180 })
              if (type === 'saved_catch') st.catchAnim = 1
              st.parryFlash = 1
            },
            onResolve: (outcome, isTopCorner, isUnderWall) => {
              if (isActiveRef.current && !st.resolvedSent && !roundResultRef.current) {
                st.resolvedSent = true
                onResolveRef.current({
                  roundIndex: round.roundIndex,
                  outcome,
                  gloveX: st.gloveX,
                  gloveY: st.gloveY,
                  isTopCorner,
                  isUnderWall,
                })
              }
            },
          }
        )
      }

      // === RENDERIZAÇÃO ===
      const sxShake = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 2 : 0
      const syShake = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.5 : 0
      ctx.save()
      ctx.translate(sxShake, syShake)

      const horizonY = top + gH * 0.36
      drawOlympicSky(ctx, w, horizonY, round.skyTheme, st.time)
      drawOlympicStands(ctx, w, horizonY, round.skyTheme, st.time, st.excitement, [
        'ARENA ONLINE',
        `${keeperCountry.code} × ${kickerCountry.code}`,
        'DEFENDA!',
        'HUB OLÍMPICO',
      ])

      const turf = ctx.createLinearGradient(0, horizonY, 0, h)
      turf.addColorStop(0, '#0d3f1d')
      turf.addColorStop(0.5, '#166534')
      turf.addColorStop(1, '#14532d')
      ctx.fillStyle = turf
      ctx.fillRect(0, horizonY, w, h - horizonY)

      // Faixas do gramado
      for (let z = 0; z < 32; z += 4) {
        if ((z / 4) % 2 === 1) {
          const p0 = projectFromKeeperWorld(-22, 0, z, st.goalRect)
          const p1 = projectFromKeeperWorld(22, 0, z, st.goalRect)
          const p2 = projectFromKeeperWorld(22, 0, z + 4, st.goalRect)
          const p3 = projectFromKeeperWorld(-22, 0, z + 4, st.goalRect)
          ctx.fillStyle = 'rgba(255,255,255,0.05)'
          ctx.beginPath()
          ctx.moveTo(p0.x, p0.y)
          ctx.lineTo(p1.x, p1.y)
          ctx.lineTo(p2.x, p2.y)
          ctx.lineTo(p3.x, p3.y)
          ctx.closePath()
          ctx.fill()
        }
      }

      // Linhas da pequena e grande área
      ctx.strokeStyle = 'rgba(255,255,255,0.68)'
      ctx.lineWidth = 2.5
      const drawLine3D = (x1: number, z1: number, x2: number, z2: number) => {
        const a = projectFromKeeperWorld(x1, 0, z1, st.goalRect)
        const b = projectFromKeeperWorld(x2, 0, z2, st.goalRect)
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }
      drawLine3D(-9.16, 0, -9.16, 5.5)
      drawLine3D(9.16, 0, 9.16, 5.5)
      drawLine3D(-9.16, 5.5, 9.16, 5.5)
      drawLine3D(-14, 16.5, 14, 16.5)

      // Batedor adversário na marca da falta
      const kickerP = projectFromKeeperWorld(round.ballStart.x, 0, round.ballStart.z, st.goalRect)
      const ks = Math.max(0.28, kickerP.scale * 0.04)
      drawAthleticPlayer(ctx, {
        x: kickerP.x,
        y: kickerP.y,
        height: Math.max(22, 52 * ks),
        width: Math.max(8, 17 * ks),
        view: 'front',
        pose: 'remote_kicker',
        jerseyPrimary: kickerCountry.primary,
        jerseySecondary: kickerCountry.secondary,
        shortsColor: kickerCountry.secondary,
        sockColor: kickerCountry.primary,
        sockStripe: kickerCountry.secondary,
        jerseyNumber: 10,
      })

      const b = st.onlineBall
      const avgWallZ =
        st.onlineWall.length > 0
          ? st.onlineWall.reduce((s, d) => s + d.z, 0) / st.onlineWall.length
          : 9

      const drawTrailRange = (behindWall: boolean) => {
        if (!b || b.trail.length <= 1) return
        const profile = KICK_PROFILES[b.kickType]
        ctx.strokeStyle = profile.color
        for (let i = 1; i < b.trail.length; i++) {
          const t0 = b.trail[i - 1]
          const t1 = b.trail[i]
          const midZ = (t0.z + t1.z) * 0.5
          if ((midZ > avgWallZ) !== behindWall) continue
          const p0 = projectFromKeeperWorld(t0.x, t0.y, t0.z, st.goalRect)
          const p1 = projectFromKeeperWorld(t1.x, t1.y, t1.z, st.goalRect)
          const ratio = i / b.trail.length
          ctx.globalAlpha = ratio * 0.72
          ctx.lineWidth = Math.max(2, BALL_RADIUS * p1.scale * 1.1 * ratio)
          ctx.beginPath()
          ctx.moveTo(p0.x, p0.y)
          ctx.lineTo(p1.x, p1.y)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }

      const drawBallNow = () => {
        if (st.catchAnim > 0) return
        const pos = b ? b.pos : { x: round.ballStart.x, y: BALL_RADIUS, z: round.ballStart.z }
        const bp = projectFromKeeperWorld(pos.x, pos.y, pos.z, st.goalRect)
        const shadowP = projectFromKeeperWorld(pos.x, 0, pos.z, st.goalRect)
        ctx.fillStyle = 'rgba(0,0,0,0.42)'
        ctx.beginPath()
        ctx.ellipse(shadowP.x, shadowP.y, Math.max(4, BALL_RADIUS * shadowP.scale), 4, 0, 0, Math.PI * 2)
        ctx.fill()
        drawOlympicSoccerBall(ctx, bp.x, bp.y, Math.max(6, BALL_RADIUS * bp.scale), b?.rotAngle ?? 0, {
          spinY: b?.spinY,
          glowColor: b?.active ? KICK_PROFILES[b.kickType].color : undefined,
        })
      }

      const ballBehindWall = !b || b.pos.z > avgWallZ
      drawTrailRange(true)
      if (ballBehindWall) drawBallNow()

      // BARREIRA SÓLIDA E OPACA (ordenação de profundidade real!)
      if (st.onlineWall.length > 0) {
        const sorted = [...st.onlineWall].sort((a, d) => d.z - a.z)
        const sprayA = projectFromKeeperWorld(sorted[0].x, 0, sorted[0].z, st.goalRect)
        const sprayB = projectFromKeeperWorld(
          sorted[sorted.length - 1].x,
          0,
          sorted[sorted.length - 1].z,
          st.goalRect
        )
        ctx.save()
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'
        ctx.lineWidth = Math.max(2, sprayA.scale * 0.05)
        ctx.setLineDash([7, 5])
        ctx.beginPath()
        ctx.moveTo(sprayA.x, sprayA.y)
        ctx.lineTo(sprayB.x, sprayB.y)
        ctx.stroke()
        ctx.restore()

        for (const def of sorted) {
          const groundP = projectFromKeeperWorld(def.x, 0, def.z, st.goalRect)
          const feetP = projectFromKeeperWorld(def.x, def.jumpY, def.z, st.goalRect)
          const headP = projectFromKeeperWorld(def.x, def.jumpY + def.height, def.z, st.goalRect)
          const defH = Math.max(26, feetP.y - headP.y)
          const defW = defH * 0.31

          ctx.fillStyle = `rgba(0,0,0,${Math.max(0.18, 0.42 - def.jumpY * 0.25)})`
          ctx.beginPath()
          ctx.ellipse(groundP.x, groundP.y, defW * 0.56, Math.max(3, defW * 0.14), 0, 0, Math.PI * 2)
          ctx.fill()

          const fx = feetP.x
          const fy = feetP.y
          drawAthleticPlayer(ctx, {
            x: fx,
            y: fy,
            height: defH,
            width: defW,
            view: 'back',
            pose: 'wall',
            jerseyPrimary: keeperCountry.primary,
            jerseySecondary: keeperCountry.secondary,
            shortsColor: '#0f172a',
            sockColor: keeperCountry.secondary,
            sockStripe: keeperCountry.primary,
            jerseyNumber: def.jerseyNumber,
            hitFlash: def.hitFlash,
            airborne: def.jumpY > 0.12,
          })
        }
      }

      drawTrailRange(false)
      if (!ballBehindWall) drawBallNow()

      // Traves do gol em primeiro plano
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)'
      ctx.lineWidth = 10
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(left, bottom)
      ctx.lineTo(left, top)
      ctx.lineTo(left + gW, top)
      ctx.lineTo(left + gW, bottom)
      ctx.stroke()

      // Duas luvinhas!
      const gloveScreen = projectFromKeeperWorld(st.gloveX, st.gloveY, 0, st.goalRect)
      const gloveScale = w < h ? Math.max(0.76, Math.min(1.16, gW / 500)) : Math.max(0.78, Math.min(1.22, gW / 760))
      if (w < h) {
        ctx.save()
        ctx.strokeStyle = st.parryFlash > 0.1 ? 'rgba(253, 224, 71, 0.7)' : 'rgba(163, 230, 53, 0.32)'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(gloveScreen.x, gloveScreen.y, 44 * gloveScale, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
      drawProKeeperGloves(
        ctx,
        gloveScreen.x,
        gloveScreen.y,
        gloveScale,
        st.gloveTilt,
        keeperCountry.primary,
        st.parryFlash > 0.1,
        st.catchAnim > 0
      )
      if (st.catchAnim > 0) {
        drawOlympicSoccerBall(ctx, gloveScreen.x, gloveScreen.y, 26 * gloveScale, st.time * 0.6)
      }

      drawParticles2D(ctx, st.particles)
      ctx.restore()
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [round, keeperCountry.code, keeperCountry.primary, keeperCountry.secondary, kickerCountry.code, kickerCountry.primary, kickerCountry.secondary])

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isActiveRef.current) return
    const st = stateRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const touchLift = e.pointerType === 'touch' ? 52 : 0
    const py = e.clientY - rect.top - touchLift
    const world = pointerToKeeperWorld(px, py, st.goalRect)
    st.gloveX = world.x
    st.gloveY = world.y

    const now = performance.now()
    if (now - lastEmitRef.current >= 40) {
      lastEmitRef.current = now
      onGloveMoveRef.current(world.x, world.y)
    }
  }

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: isActiveKeeper ? 'none' : 'default' }}
        onPointerMove={handlePointerMove}
        onPointerDown={(e) => {
          soundEngine.unlock()
          try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
          handlePointerMove(e)
        }}
      />
      {isActiveKeeper && !shotFired && !roundResult && (
        <div className="on-gk-hint oh-glass on-gk-hint-desktop">
          🧤 Mova as luvas com o mouse (PC) ou arraste com o dedo (Celular)!
        </div>
      )}
    </div>
  )
}
