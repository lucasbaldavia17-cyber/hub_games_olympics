interface Vec3 {
  x: number
  y: number
  z: number
}

interface PentagonPanel {
  center: Vec3
  corners: Vec3[]
  accent: '#38bdf8' | '#facc15'
}

export interface BallDrawOptions {
  spinX?: number
  spinY?: number
  glowColor?: string
  accentColor?: string
}

function norm(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / len, y: v.y / len, z: v.z / len }
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

function buildTruncatedIcosahedron(): {
  pentagons: PentagonPanel[]
  seams: Array<[Vec3, Vec3]>
} {
  const phi = (1 + Math.sqrt(5)) / 2
  const raw: Vec3[] = [
    { x: 0, y: 1, z: phi },
    { x: 0, y: -1, z: phi },
    { x: 0, y: 1, z: -phi },
    { x: 0, y: -1, z: -phi },
    { x: 1, y: phi, z: 0 },
    { x: -1, y: phi, z: 0 },
    { x: 1, y: -phi, z: 0 },
    { x: -1, y: -phi, z: 0 },
    { x: phi, y: 0, z: 1 },
    { x: -phi, y: 0, z: 1 },
    { x: phi, y: 0, z: -1 },
    { x: -phi, y: 0, z: -1 },
  ]
  const verts = raw.map(norm)

  // Encontra os 5 vizinhos mais próximos de cada vértice do icosaedro
  const neighbors: number[][] = verts.map((v, i) => {
    const list: Array<{ j: number; d: number }> = []
    for (let j = 0; j < verts.length; j++) {
      if (i === j) continue
      const diff = sub(verts[j], v)
      const d = Math.hypot(diff.x, diff.y, diff.z)
      if (d < 1.15) list.push({ j, d })
    }
    // Ordena os 5 vizinhos em sentido anti-horário no plano tangente do vértice
    const ref: Vec3 = Math.abs(v.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }
    const u = norm(cross(ref, v))
    const w = norm(cross(v, u))
    return list
      .map(({ j }) => {
        const dv = sub(verts[j], v)
        return { j, ang: Math.atan2(dot(dv, w), dot(dv, u)) }
      })
      .sort((a, b) => a.ang - b.ang)
      .map((item) => item.j)
  })

  // Canto do pentágono i na direção do vizinho j
  const cornerOf = (i: number, j: number): Vec3 =>
    norm({
      x: verts[i].x * 0.67 + verts[j].x * 0.33,
      y: verts[i].y * 0.67 + verts[j].y * 0.33,
      z: verts[i].z * 0.67 + verts[j].z * 0.33,
    })

  const pentagons: PentagonPanel[] = verts.map((center, i) => ({
    center,
    corners: neighbors[i].map((j) => cornerOf(i, j)),
    accent: i % 2 === 0 ? '#38bdf8' : '#facc15',
  }))

  // 30 arestas únicas de costura ligando os pentágonos vizinhos (formam os hexágonos brancos!)
  const seams: Array<[Vec3, Vec3]> = []
  for (let i = 0; i < verts.length; i++) {
    for (const j of neighbors[i]) {
      if (i < j) {
        seams.push([cornerOf(i, j), cornerOf(j, i)])
      }
    }
  }

  return { pentagons, seams }
}

const GEOMETRY = buildTruncatedIcosahedron()

// Exportado apenas para testes unitários das invariantes geométricas
export const BALL_GEOMETRY_STATS = {
  pentagonCount: GEOMETRY.pentagons.length,
  cornersPerPentagon: GEOMETRY.pentagons[0]?.corners.length ?? 0,
  seamCount: GEOMETRY.seams.length,
}

export function getBallGeometryForTest() {
  return GEOMETRY
}

function rotatePoint(
  p: Vec3,
  cosX: number,
  sinX: number,
  cosY: number,
  sinY: number
): Vec3 {
  // Rotação Y (efeito lateral / curva)
  const x1 = p.x * cosY + p.z * sinY
  const z1 = -p.x * sinY + p.z * cosY
  // Rotação X (rolamento / top-spin)
  const y2 = p.y * cosX - z1 * sinX
  const z2 = p.y * sinX + z1 * cosX
  return { x: x1, y: y2, z: z2 }
}

/**
 * Desenha uma bola de futebol olímpica 3D (icosaedro truncado) com gomos esféricos,
 * costuras em relevo, detalhes olímpicos em ciano/dourado, sombra esférica, reflexo
 * verde do gramado e brilho especular dos refletores do estádio.
 */
export function drawOlympicSoccerBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rotAngle: number,
  opts?: BallDrawOptions
): void {
  if (r <= 0.5) return

  const spinYFactor = (opts?.spinY ?? 0) * 0.09
  const rx = rotAngle * 0.92
  const ry = rotAngle * 0.35 + rotAngle * spinYFactor
  const cosX = Math.cos(rx)
  const sinX = Math.sin(rx)
  const cosY = Math.cos(ry)
  const sinY = Math.sin(ry)

  ctx.save()
  ctx.translate(x, y)

  // Halo cinético opcional quando em voo
  if (opts?.glowColor) {
    const glow = ctx.createRadialGradient(0, 0, r * 0.45, 0, 0, r * 1.85)
    glow.addColorStop(0, `${opts.glowColor}5c`)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(0, 0, r * 1.85, 0, Math.PI * 2)
    ctx.fill()
  }

  // Esfera base branco perolado
  const baseGrad = ctx.createRadialGradient(-r * 0.34, -r * 0.36, r * 0.08, 0, 0, r)
  baseGrad.addColorStop(0, '#ffffff')
  baseGrad.addColorStop(0.55, '#f8fafc')
  baseGrad.addColorStop(0.84, '#e2e8f0')
  baseGrad.addColorStop(1, '#cbd5e1')
  ctx.fillStyle = baseGrad
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  // Recorta tudo dentro da esfera
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.clip()

  // Costuras entre os gomos hexagonais (visíveis em bolas médias/grandes)
  if (r >= 7) {
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.38)'
    ctx.lineWidth = Math.max(0.65, r * 0.042)
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (const [a, b] of GEOMETRY.seams) {
      const ra = rotatePoint(a, cosX, sinX, cosY, sinY)
      const rb = rotatePoint(b, cosX, sinX, cosY, sinY)
      if (ra.z > 0.02 || rb.z > 0.02) {
        ctx.moveTo(ra.x * r, -ra.y * r)
        ctx.lineTo(rb.x * r, -rb.y * r)
      }
    }
    ctx.stroke()
  }

  // 12 gomos pentagonais 3D com escorço esférico real e friso olímpico
  for (const panel of GEOMETRY.pentagons) {
    const rc = rotatePoint(panel.center, cosX, sinX, cosY, sinY)
    if (rc.z <= -0.18) continue

    const pts = panel.corners.map((c) => rotatePoint(c, cosX, sinX, cosY, sinY))
    ctx.beginPath()
    ctx.moveTo(pts[0].x * r, -pts[0].y * r)
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x * r, -pts[i].y * r)
    }
    ctx.closePath()

    ctx.fillStyle = '#0f172a'
    ctx.fill()
    ctx.strokeStyle = '#334155'
    ctx.lineWidth = Math.max(0.6, r * 0.03)
    ctx.stroke()

    // Friso interno olímpico (ciano / dourado) em bolas com boa leitura visual
    if (r >= 10) {
      const accent = opts?.accentColor ?? panel.accent
      ctx.beginPath()
      for (let i = 0; i < pts.length; i++) {
        const px = (rc.x * 0.36 + pts[i].x * 0.64) * r
        const py = -(rc.y * 0.36 + pts[i].y * 0.64) * r
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.strokeStyle = accent
      ctx.globalAlpha = Math.max(0.25, Math.min(0.88, (rc.z + 0.18) * 0.95))
      ctx.lineWidth = Math.max(0.7, r * 0.045)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
  }

  // Sombra esférica suave (terminator inferior-direito)
  const shadeGrad = ctx.createRadialGradient(-r * 0.36, -r * 0.38, r * 0.25, r * 0.12, r * 0.12, r * 1.12)
  shadeGrad.addColorStop(0, 'rgba(15, 23, 42, 0)')
  shadeGrad.addColorStop(0.58, 'rgba(15, 23, 42, 0.08)')
  shadeGrad.addColorStop(1, 'rgba(15, 23, 42, 0.44)')
  ctx.fillStyle = shadeGrad
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  // Luz verde sutil rebatida do gramado na borda inferior
  const turfBounce = ctx.createRadialGradient(0, r * 0.95, r * 0.06, 0, r * 0.82, r * 0.78)
  turfBounce.addColorStop(0, 'rgba(74, 222, 128, 0.24)')
  turfBounce.addColorStop(1, 'rgba(74, 222, 128, 0)')
  ctx.fillStyle = turfBounce
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  // Brilho especular dos refletores do estádio (superior-esquerdo)
  ctx.save()
  ctx.translate(-r * 0.34, -r * 0.34)
  ctx.rotate(-0.62)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)'
  ctx.beginPath()
  ctx.ellipse(0, 0, r * 0.28, r * 0.14, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)'
  ctx.beginPath()
  ctx.ellipse(-r * 0.05, -r * 0.03, r * 0.11, r * 0.055, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.restore() // fim do clip

  // Contorno fino elegante
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)'
  ctx.lineWidth = Math.max(0.8, Math.min(1.8, r * 0.055))
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.stroke()

  ctx.restore()
}
