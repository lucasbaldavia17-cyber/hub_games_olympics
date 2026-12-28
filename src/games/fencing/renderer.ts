import {
  ENGARDE_X,
  LUNGE_REACH,
  PISTE_HALF,
  type FencerRenderState,
  type SparkParticle,
} from './types'

export interface FencingRenderContext {
  width: number
  height: number
  time: number
  left: FencerRenderState
  right: FencerRenderState
  lampA: 'green' | 'white' | 'off'
  lampB: 'red' | 'white' | 'off'
  sparks: SparkParticle[]
  shake: number
  inRange: boolean
}

export function spawnFencingSparks(
  list: SparkParticle[],
  x: number,
  y: number,
  count = 18,
  color = '#fef08a'
): void {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2
    const spd = 120 + Math.random() * 280
    list.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 60,
      color: i % 3 === 0 ? '#ffffff' : color,
      life: 0.28 + Math.random() * 0.28,
      maxLife: 0.56,
      size: 2 + Math.random() * 3.5,
    })
  }
}

export function renderFencingArena(ctx: CanvasRenderingContext2D, rc: FencingRenderContext): void {
  const { width: w, height: h, time, left, right, inRange } = rc
  const isPortrait = w < h

  const shakeX = rc.shake > 0 ? (Math.random() - 0.5) * rc.shake * 2 : 0
  const shakeY = rc.shake > 0 ? (Math.random() - 0.5) * rc.shake * 1.4 : 0

  ctx.save()
  ctx.translate(shakeX, shakeY)

  // 1. Fundo Grand Palais Olímpico (abóbada de vidro & refletores)
  const bg = ctx.createLinearGradient(0, 0, 0, h)
  bg.addColorStop(0, '#090d1f')
  bg.addColorStop(0.45, '#1e1b4b')
  bg.addColorStop(0.75, '#0f172a')
  bg.addColorStop(1, '#020617')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // Arcos arquitetônicos de ferro & vidro do Grand Palais
  const pisteY = isPortrait ? h * 0.64 : h * 0.69
  ctx.save()
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)'
  ctx.lineWidth = 3
  for (let i = 0; i < 4; i++) {
    const r = Math.min(w * 0.62, h * 0.68) - i * 48
    if (r < 80) continue
    ctx.beginPath()
    ctx.arc(w * 0.5, pisteY + 20, r, Math.PI, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()

  // Feixes de refletores olímpicos
  for (const sx of [w * 0.2, w * 0.5, w * 0.8]) {
    const beam = ctx.createLinearGradient(sx, 0, sx, pisteY)
    beam.addColorStop(0, 'rgba(196, 181, 253, 0.18)')
    beam.addColorStop(1, 'rgba(196, 181, 253, 0)')
    ctx.fillStyle = beam
    ctx.beginPath()
    ctx.moveTo(sx - 22, 0)
    ctx.lineTo(sx + 22, 0)
    ctx.lineTo(sx + 120, pisteY)
    ctx.lineTo(sx - 120, pisteY)
    ctx.closePath()
    ctx.fill()
  }

  // Silhuetas da arquibancada ao fundo
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)'
  ctx.fillRect(0, pisteY - 82, w, 86)
  for (let i = 0; i < Math.floor(w / 16); i++) {
    const cx = i * 16 + 8
    const bob = Math.sin(time * 2.2 + i * 0.7) * 1.4
    ctx.fillStyle = i % 7 === 0 ? 'rgba(168, 85, 247, 0.45)' : 'rgba(51, 65, 85, 0.75)'
    ctx.beginPath()
    ctx.arc(cx, pisteY - 46 + bob, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(cx - 5, pisteY - 40 + bob, 10, 18)
  }

  // 2. Câmera dinâmica centrada no ponto médio entre os dois esgrimistas
  const midX = (left.x + right.x) * 0.5
  const dist = Math.abs(right.x - left.x)
  const visibleMeters = Math.max(5.8, dist + (isPortrait ? 2.6 : 4.2))
  const pxPerMeter = Math.min(isPortrait ? 92 : 122, w / visibleMeters)
  const worldToScreenX = (wx: number) => w * 0.5 + (wx - midX) * pxPerMeter

  // 3. Torre central de luzes eletrônicas (VERDE = Esq | VERMELHO = Dir)
  const lampY = isPortrait ? h * 0.25 : h * 0.22
  const lampW = isPortrait ? 86 : 118
  const lampH = isPortrait ? 22 : 26
  const gap = 22

  ctx.save()
  ctx.fillStyle = '#0f172a'
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(w * 0.5 - lampW - gap * 0.5 - 8, lampY - 8, (lampW + 8) * 2 + gap, lampH + 16, 12)
  ctx.fill()
  ctx.stroke()

  // Lâmpada Esquerda (Verde / Branca)
  const colorA = rc.lampA === 'green' ? '#22c55e' : rc.lampA === 'white' ? '#f8fafc' : '#1e293b'
  if (rc.lampA !== 'off') {
    ctx.shadowColor = colorA
    ctx.shadowBlur = 26
  }
  ctx.fillStyle = colorA
  ctx.beginPath()
  ctx.roundRect(w * 0.5 - lampW - gap * 0.5, lampY, lampW, lampH, 6)
  ctx.fill()
  ctx.shadowBlur = 0

  // Lâmpada Direita (Vermelha / Branca)
  const colorB = rc.lampB === 'red' ? '#ef4444' : rc.lampB === 'white' ? '#f8fafc' : '#1e293b'
  if (rc.lampB !== 'off') {
    ctx.shadowColor = colorB
    ctx.shadowBlur = 26
  }
  ctx.fillStyle = colorB
  ctx.beginPath()
  ctx.roundRect(w * 0.5 + gap * 0.5, lampY, lampW, lampH, 6)
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.restore()

  // 4. Pista Metálica Oficial (14 metros: -7 a +7)
  const pLeft = worldToScreenX(-PISTE_HALF)
  const pRight = worldToScreenX(PISTE_HALF)
  const pH = isPortrait ? 38 : 48

  // Base iluminada
  const pisteGrad = ctx.createLinearGradient(0, pisteY - 6, 0, pisteY + pH)
  pisteGrad.addColorStop(0, '#94a3b8')
  pisteGrad.addColorStop(0.25, '#e2e8f0')
  pisteGrad.addColorStop(0.6, '#64748b')
  pisteGrad.addColorStop(1, '#334155')
  ctx.fillStyle = pisteGrad
  ctx.fillRect(pLeft, pisteY - 4, pRight - pLeft, pH)

  // Zonas de perigo nas pontas (±5m a ±7m)
  ctx.fillStyle = 'rgba(239, 68, 68, 0.35)'
  ctx.fillRect(worldToScreenX(-PISTE_HALF), pisteY - 4, 2 * pxPerMeter, pH)
  ctx.fillRect(worldToScreenX(PISTE_HALF - 2), pisteY - 4, 2 * pxPerMeter, pH)

  // Linha central e marcas En Garde (±2m)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  for (const mx of [0, -ENGARDE_X, ENGARDE_X]) {
    const sx = worldToScreenX(mx)
    ctx.beginPath()
    ctx.moveTo(sx, pisteY - 4)
    ctx.lineTo(sx, pisteY + pH - 4)
    ctx.stroke()
  }

  // Halo sutil de alcance entre os dois quando ESTÃO NA DISTÂNCIA DE TOQUE!
  if (inRange) {
    const lx = worldToScreenX(left.x)
    const rx = worldToScreenX(right.x)
    ctx.fillStyle = 'rgba(253, 224, 71, 0.16)'
    ctx.fillRect(lx, pisteY - 4, rx - lx, pH)
  }

  // Escala dos esgrimistas (grandes e heroicos no celular!)
  const fencerScale = Math.max(0.85, Math.min(1.38, pxPerMeter / 64))
  drawFencer(ctx, worldToScreenX(left.x), pisteY + 12, fencerScale, left, time)
  drawFencer(ctx, worldToScreenX(right.x), pisteY + 12, fencerScale, right, time)

  // Pequeno indicador de distância no piso
  const midScreen = (worldToScreenX(left.x) + worldToScreenX(right.x)) * 0.5
  ctx.fillStyle = dist <= LUNGE_REACH ? '#fde047' : '#cbd5e1'
  ctx.font = '800 12px "Chakra Petch", sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(dist <= LUNGE_REACH ? '⚔️ EM ALCANCE!' : `${dist.toFixed(1)}m`, midScreen, pisteY + pH + 18)

  // 5. Faíscas metálicas
  for (const s of rc.sparks) {
    ctx.globalAlpha = Math.max(0, s.life / s.maxLife)
    ctx.fillStyle = s.color
    ctx.beginPath()
    ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  ctx.restore()
}

function drawFencer(
  ctx: CanvasRenderingContext2D,
  x: number,
  feetY: number,
  scale: number,
  f: FencerRenderState,
  time: number
): void {
  ctx.save()
  ctx.translate(x, feetY)

  // Anel identificador no chão
  if (f.isLocal) {
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.ellipse(0, 2, 34 * scale, 9 * scale, 0, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Sombra
  ctx.fillStyle = 'rgba(0,0,0,0.4)'
  ctx.beginPath()
  ctx.ellipse(0, 3, 28 * scale, 8 * scale, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.scale(f.facing * scale, scale)

  const breath = Math.sin(time * 5 + (f.facing > 0 ? 0 : 1.5)) * 2
  let lungeShift = 0
  let bodyLean = 0.08
  let bladeAngle = -0.18
  let bladeLen = 96
  let frontFootX = 24
  let backFootX = -22

  if (f.action === 'windup_lunge') {
    lungeShift = -16
    bodyLean = -0.18
    bladeAngle = -0.14
    bladeLen = 96
    frontFootX = 18
    backFootX = -28
  } else if (f.action === 'windup_feint') {
    lungeShift = 6
    bodyLean = 0.16
    bladeAngle = 0.56
    bladeLen = 98
    frontFootX = 28
    backFootX = -22
  } else if (f.action === 'vulnerable') {
    lungeShift = 22
    bodyLean = 0.36
    bladeAngle = 0.72
    bladeLen = 96
    frontFootX = 42
    backFootX = -28
  } else if (f.action === 'lunge') {
    lungeShift = 38
    bodyLean = 0.42
    bladeAngle = -0.02
    bladeLen = 114
    frontFootX = 56
    backFootX = -32
  } else if (f.action === 'parry') {
    bodyLean = -0.12
    bladeAngle = -1.05
    bladeLen = 92
  } else if (f.action === 'feint') {
    lungeShift = 20
    bodyLean = 0.25
    bladeAngle = 0.24
    bladeLen = 104
    frontFootX = 40
    backFootX = -26
  } else if (f.action === 'hit') {
    lungeShift = -14
    bodyLean = -0.28
    bladeAngle = 0.55
  } else if (f.action === 'celebrate') {
    bodyLean = -0.06
    bladeAngle = -1.35
  }

  const hipX = lungeShift * 0.45
  const hipY = -58 + breath
  const shoulderX = hipX + Math.sin(bodyLean) * 46
  const shoulderY = hipY - Math.cos(bodyLean) * 46

  // Perna de trás
  ctx.strokeStyle = f.hitFlash > 0.2 ? '#fef08a' : '#f8fafc'
  ctx.lineWidth = 11
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(hipX - 4, hipY)
  ctx.lineTo((hipX + backFootX) * 0.5 - 8, hipY + 26)
  ctx.lineTo(backFootX, -3)
  ctx.stroke()

  // Perna da frente
  ctx.beginPath()
  ctx.moveTo(hipX + 4, hipY)
  ctx.lineTo((hipX + frontFootX) * 0.5 + 8, hipY + 24)
  ctx.lineTo(frontFootX, -3)
  ctx.stroke()

  // Meiões / tênis com cor do país
  ctx.fillStyle = f.primaryColor
  ctx.fillRect(backFootX - 6, -12, 14, 12)
  ctx.fillRect(frontFootX - 6, -12, 16, 12)

  // Jaqueta branca olímpica (tronco)
  ctx.strokeStyle = f.hitFlash > 0.2 ? '#fde047' : '#f8fafc'
  ctx.lineWidth = 22
  ctx.beginPath()
  ctx.moveTo(hipX, hipY)
  ctx.lineTo(shoulderX, shoulderY)
  ctx.stroke()

  // Faixa / colete com cor do país
  ctx.strokeStyle = f.primaryColor
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.moveTo(hipX + (shoulderX - hipX) * 0.35, hipY + (shoulderY - hipY) * 0.35)
  ctx.lineTo(shoulderX, shoulderY + 4)
  ctx.stroke()

  // Braço de trás (equilíbrio)
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.moveTo(shoulderX - 4, shoulderY + 6)
  ctx.lineTo(shoulderX - 24, shoulderY - 12)
  ctx.lineTo(shoulderX - 38, shoulderY + 4)
  ctx.stroke()

  // Máscara olímpica metálica + detalhe colorido do país
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.ellipse(shoulderX + 4, shoulderY - 22, 14, 17, bodyLean * 0.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = f.primaryColor
  ctx.lineWidth = 3.5
  ctx.stroke()
  // Grade branca frontal da máscara
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(shoulderX + 10, shoulderY - 32)
  ctx.lineTo(shoulderX + 10, shoulderY - 12)
  ctx.stroke()

  // Braço armado
  const handX = shoulderX + (f.action === 'lunge' ? 46 : f.action === 'parry' ? 24 : 32)
  const handY = shoulderY + (f.action === 'parry' ? -14 : 6)
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.moveTo(shoulderX + 4, shoulderY + 4)
  ctx.lineTo(handX, handY)
  ctx.stroke()

  // Copo da espada (guarda metálica)
  ctx.fillStyle = '#e2e8f0'
  ctx.strokeStyle = '#475569'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(handX + 4, handY, 8, -1.2, 1.2)
  ctx.fill()
  ctx.stroke()

  // Lâmina flexível de aço!
  const tipX = handX + Math.cos(bladeAngle) * bladeLen
  const tipY = handY + Math.sin(bladeAngle) * bladeLen
  const isLungeWindup = f.action === 'windup_lunge'
  const isFeintWindup = f.action === 'windup_feint'
  const bladeColor = isLungeWindup
    ? '#fb923c'
    : isFeintWindup
    ? '#c084fc'
    : f.action === 'parry'
    ? '#22d3ee'
    : f.lampColor === 'green'
    ? '#4ade80'
    : f.lampColor === 'red'
    ? '#f87171'
    : '#f8fafc'

  ctx.strokeStyle = bladeColor
  ctx.lineWidth = isLungeWindup || isFeintWindup || f.action === 'parry' ? 4 : 3
  ctx.beginPath()
  ctx.moveTo(handX + 4, handY)
  if (f.action === 'feint' || isFeintWindup) {
    ctx.quadraticCurveTo(
      (handX + tipX) * 0.5,
      (handY + tipY) * 0.5 - (isFeintWindup ? 30 : 24),
      tipX,
      tipY
    )
  } else {
    ctx.lineTo(tipX, tipY)
  }
  ctx.stroke()

  // Escudo crescente ciano ao APARAR (parry ativo!)
  if (f.action === 'parry') {
    ctx.save()
    ctx.strokeStyle = '#22d3ee'
    ctx.shadowColor = '#06b6d4'
    ctx.shadowBlur = 18
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(handX + 12, handY - 6, 46, -1.05, 0.85)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(207, 250, 254, 0.85)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(handX + 14, handY - 6, 38, -0.95, 0.75)
    ctx.stroke()
    ctx.restore()
  }

  // Ponta elétrica brilhante
  ctx.fillStyle = isLungeWindup
    ? '#ef4444'
    : isFeintWindup
    ? '#a855f7'
    : f.lampColor === 'green'
    ? '#4ade80'
    : f.lampColor === 'red'
    ? '#f87171'
    : '#fde047'
  ctx.beginPath()
  ctx.arc(tipX, tipY, isLungeWindup || isFeintWindup ? 5.5 : 4, 0, Math.PI * 2)
  ctx.fill()

  // Brilho estelar & anel de reflexo encolhendo na ponta da espada durante WINDUP!
  if (isLungeWindup || isFeintWindup) {
    const prog = Math.max(0, Math.min(1, f.windupProgress || 0))
    const glintColor = isLungeWindup ? '#ef4444' : '#a855f7'
    const coreColor = isLungeWindup ? '#fef08a' : '#f5d0fe'

    ctx.save()
    ctx.translate(tipX, tipY)

    // Anel de reflexo que fecha até o momento exato do impacto
    const ringR = 54 * (1 - prog * 0.78)
    ctx.strokeStyle = glintColor
    ctx.shadowColor = glintColor
    ctx.shadowBlur = 16
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(0, 0, ringR, 0, Math.PI * 2)
    ctx.stroke()

    // Anel guia interno fixo
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'
    ctx.shadowBlur = 0
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(0, 0, 12, 0, Math.PI * 2)
    ctx.stroke()

    // Estrela/starburst cintilante
    const starScale = 0.85 + Math.sin(time * 28) * 0.25 + prog * 0.35
    ctx.rotate(time * (isLungeWindup ? 3.5 : -4.2))
    ctx.fillStyle = coreColor
    ctx.shadowColor = glintColor
    ctx.shadowBlur = 22
    const spikes = 4
    const outerR = 26 * starScale
    const innerR = 6 * starScale
    ctx.beginPath()
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR
      const a = (i * Math.PI) / spikes
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  // Badges legíveis (desfaz espelhamento horizontal para o texto nunca ficar invertido!)
  if (isLungeWindup || isFeintWindup || f.action === 'vulnerable') {
    const badgeX = shoulderX + 4
    const badgeY = shoulderY - 64 - (f.action === 'vulnerable' ? Math.sin(time * 18) * 4 : 0)
    ctx.save()
    ctx.translate(badgeX, badgeY)
    ctx.scale(f.facing, 1)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    if (isLungeWindup) {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.92)'
      ctx.beginPath()
      ctx.roundRect(-22, -16, 44, 30, 10)
      ctx.fill()
      ctx.strokeStyle = '#fef08a'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.font = '800 18px sans-serif'
      ctx.fillStyle = '#fff'
      ctx.fillText('⚡', 0, 0)
    } else if (isFeintWindup) {
      ctx.fillStyle = 'rgba(126, 34, 206, 0.92)'
      ctx.beginPath()
      ctx.roundRect(-22, -16, 44, 30, 10)
      ctx.fill()
      ctx.strokeStyle = '#f5d0fe'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.font = '800 18px sans-serif'
      ctx.fillStyle = '#fff'
      ctx.fillText('🎭', 0, 0)
    } else {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.95)'
      ctx.shadowColor = '#facc15'
      ctx.shadowBlur = 14
      ctx.beginPath()
      ctx.roundRect(-48, -14, 96, 28, 9)
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.font = '900 13px "Chakra Petch", sans-serif'
      ctx.fillStyle = '#0f172a'
      ctx.fillText('! ABERTO !', 0, 1)
    }
    ctx.restore()
  }

  ctx.restore()
}
