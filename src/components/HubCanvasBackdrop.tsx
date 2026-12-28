import { useEffect, useRef } from 'react'
import { drawOlympicSky, drawOlympicStands } from '../shared/stadiumRenderer'

export function HubCanvasBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let last = performance.now()
    let time = 0

    const embers = Array.from({ length: 34 }, (_, i) => ({
      xOff: (Math.sin(i * 41.2) * 0.5) * 32,
      yOff: (i / 34) * 180,
      speed: 35 + (i % 5) * 14,
      phase: i * 1.1,
      size: 1.5 + (i % 3) * 0.9,
    }))

    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - last) / 1000))
      last = ts
      time += dt

      const w = window.innerWidth
      const h = window.innerHeight
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr
        canvas.height = h * dpr
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const horizonY = h * 0.6
      drawOlympicSky(ctx, w, horizonY, 'night', time)

      // Feixes de refletores varrendo o céu
      for (const side of [0, 1]) {
        const ox = side === 0 ? w * 0.08 : w * 0.92
        const oy = horizonY - 110
        const sweep = Math.sin(time * 0.45 + side * 2) * 0.24 + (side === 0 ? -0.45 : -Math.PI + 0.45)
        ctx.save()
        ctx.translate(ox, oy)
        ctx.rotate(sweep)
        const beam = ctx.createLinearGradient(0, 0, w * 0.65, 0)
        beam.addColorStop(0, 'rgba(254,249,195,0.2)')
        beam.addColorStop(1, 'rgba(254,249,195,0)')
        ctx.fillStyle = beam
        ctx.beginPath()
        ctx.moveTo(0, -14)
        ctx.lineTo(w * 0.65, -90)
        ctx.lineTo(w * 0.65, 90)
        ctx.lineTo(0, 14)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }

      drawOlympicStands(ctx, w, horizonY, 'night', time, 0.18, [
        'JOGOS OLÍMPICOS',
        'ATLETISMO',
        'FUTEBOL',
        'GLÓRIA & OURO',
        'RECORDE MUNDIAL',
      ])

      // Gramado olímpico em perspectiva + pista ao redor
      const turf = ctx.createLinearGradient(0, horizonY, 0, h)
      turf.addColorStop(0, '#0d3f1d')
      turf.addColorStop(0.4, '#145a2a')
      turf.addColorStop(1, '#092412')
      ctx.fillStyle = turf
      ctx.fillRect(0, horizonY, w, h - horizonY)

      // Pista de atletismo oval em perspectiva
      ctx.strokeStyle = '#b94338'
      ctx.lineWidth = Math.max(18, h * 0.045)
      ctx.beginPath()
      ctx.ellipse(w * 0.5, horizonY + h * 0.24, w * 0.58, h * 0.2, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(255,255,255,0.32)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.ellipse(w * 0.5, horizonY + h * 0.24, w * 0.58, h * 0.2, 0, 0, Math.PI * 2)
      ctx.stroke()

      // Pira Olímpica acesa no horizonte central!
      const cx = w * 0.5
      const cy = horizonY - 22
      // Pedestal
      ctx.fillStyle = '#334155'
      ctx.beginPath()
      ctx.moveTo(cx - 26, cy + 28)
      ctx.lineTo(cx + 26, cy + 28)
      ctx.lineTo(cx + 16, cy - 2)
      ctx.lineTo(cx - 16, cy - 2)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#fbbf24'
      ctx.fillRect(cx - 22, cy - 5, 44, 6)

      // Halo quente da chama
      const fGlow = ctx.createRadialGradient(cx, cy - 26, 6, cx, cy - 26, 130)
      fGlow.addColorStop(0, 'rgba(251,146,60,0.68)')
      fGlow.addColorStop(0.4, 'rgba(245,158,11,0.18)')
      fGlow.addColorStop(1, 'rgba(245,158,11,0)')
      ctx.fillStyle = fGlow
      ctx.beginPath()
      ctx.arc(cx, cy - 26, 130, 0, Math.PI * 2)
      ctx.fill()

      // Chamas animadas
      for (let i = 0; i < 3; i++) {
        const fh = (52 - i * 11) + Math.sin(time * (10 + i * 3) + i) * 7
        const fw = 22 - i * 5
        ctx.fillStyle = i === 0 ? '#ef4444' : i === 1 ? '#f59e0b' : '#fef08a'
        ctx.beginPath()
        ctx.moveTo(cx - fw, cy - 4)
        ctx.quadraticCurveTo(cx - fw * 0.4 + Math.sin(time * 9 + i) * 5, cy - fh * 0.7, cx + Math.sin(time * 7 + i) * 6, cy - fh)
        ctx.quadraticCurveTo(cx + fw * 0.4 - Math.sin(time * 8 + i) * 5, cy - fh * 0.65, cx + fw, cy - 4)
        ctx.closePath()
        ctx.fill()
      }

      // Brasas subindo
      ctx.fillStyle = '#fde047'
      for (const e of embers) {
        const y = (e.yOff + time * e.speed) % 180
        const x = cx + e.xOff + Math.sin(time * 3 + e.phase) * 14
        ctx.globalAlpha = Math.max(0, 1 - y / 180) * 0.85
        ctx.beginPath()
        ctx.arc(x, cy - 24 - y, e.size, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1

      // Vinheta sutil para destacar os cards de jogos
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.46, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.75)
      vig.addColorStop(0, 'rgba(4,7,18,0.16)')
      vig.addColorStop(1, 'rgba(4,7,18,0.68)')
      ctx.fillStyle = vig
      ctx.fillRect(0, 0, w, h)

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  return <canvas ref={canvasRef} className="oh-hub-canvas" />
}
