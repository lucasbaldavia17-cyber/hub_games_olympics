/**
 * Renderizador 2.5D atlético de luvas de goleiro profissionais e jogadores de futebol.
 * Compartilhado entre Faltas Offline/Online (renderer.ts), Modo Goleiro Solo (GoalkeeperMode.tsx)
 * e Modo Goleiro Online (OnlineGoalkeeperView.tsx).
 */

export type PlayerView = 'front' | 'back'
export type PlayerPose = 'wall' | 'striker' | 'teammate' | 'marker' | 'remote_kicker'
export type PlayerHairStyle = 'short' | 'fade' | 'wavy' | 'ponytail'

export interface AthleticPlayerOptions {
  x: number
  y: number // posição dos pés na tela (já com jumpY projetado)
  height: number // altura total em px (preservar exatamente h existente)
  width: number // largura de referência em px (preservar w existente)
  view: PlayerView
  jerseyPrimary: string
  jerseySecondary: string
  jerseyTrim?: string
  shortsColor: string
  sockColor: string
  sockStripe?: string
  bootColor?: string
  bootAccent?: string
  skinTone?: string
  hairColor?: string
  hairStyle?: PlayerHairStyle
  jerseyNumber?: number | string
  pose: PlayerPose
  hitFlash?: number // 0..1
  airborne?: boolean
  stride?: number // deslocamento de passada em px (teammate correndo)
  followKick?: number // 0..1 (striker)
  runSwing?: number // rad (striker)
  bodyTilt?: number // rad
  headerReach?: boolean // levanta braços para cabeceio
}

export interface AthleticGoalkeeperOptions {
  x: number
  y: number // bodyP.y
  h: number // DEVE permanecer exatamente 1.88 * s
  w: number // DEVE permanecer exatamente 0.52 * s
  diveAngle: number // DEVE permanecer exatamente o mesmo ângulo de renderer.ts
  diveDir: number // -1 | 0 | 1
  diving: boolean
  time: number
  gloveFlash: number
}

const SKIN_PALETTE = ['#e8be9e', '#d6a47e', '#c68d63', '#f0cfb2', '#9d6b47', '#dfb08a']
const HAIR_PALETTE = ['#1c1917', '#292524', '#451a03', '#78350f', '#0f172a', '#573b26']
const HAIR_STYLES: PlayerHairStyle[] = ['short', 'fade', 'wavy', 'short', 'fade']

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim()
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16)
    const g = parseInt(clean[1] + clean[1], 16)
    const b = parseInt(clean[2] + clean[2], 16)
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b]
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16)
    const g = parseInt(clean.slice(2, 4), 16)
    const b = parseInt(clean.slice(4, 6), 16)
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b]
  }
  return [100, 116, 139]
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)))
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHex(hex)
  return `rgb(${clampByte(r * factor)}, ${clampByte(g * factor)}, ${clampByte(b * factor)})`
}

function mixHex(hex: string, target: [number, number, number], amount: number): string {
  const [r, g, b] = parseHex(hex)
  return `rgb(${clampByte(r + (target[0] - r) * amount)}, ${clampByte(g + (target[1] - g) * amount)}, ${clampByte(b + (target[2] - b) * amount)})`
}

export function getJerseyTextColor(hex: string): string {
  const [r, g, b] = parseHex(hex)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.62 ? '#0f172a' : '#f8fafc'
}

function hashSeed(value: number | string | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.abs(Math.round(value))
  if (typeof value === 'string') {
    let acc = 0
    for (let i = 0; i < value.length; i++) acc += value.charCodeAt(i) * (i + 1)
    return acc
  }
  return 0
}

function drawSafeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.max(0, Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5))
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, rr)
}

/**
 * Desenha as duas luvas profissionais de goleiro (palma voltada para a bola/jogador).
 * Preserva exatamente o spread (catching ? 20 : 28) e o footprint visual para alinhamento 1:1 com a hitbox.
 */
export function drawProKeeperGloves(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  tilt: number,
  accent: string,
  flash: boolean,
  catching: boolean
): void {
  const safeScale = Math.max(0.1, scale)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(tilt)
  ctx.scale(safeScale, safeScale)

  const spread = catching ? 20 : 28
  const accentDark = shadeHex(accent, 0.72)
  const accentLight = mixHex(accent, [255, 255, 255], 0.28)
  const accentText = getJerseyTextColor(accent)

  // Aura sutil atrás do par quando há defesa/flash ativo
  if (flash) {
    const aura = ctx.createRadialGradient(0, -2, 8, 0, -2, 68)
    aura.addColorStop(0, 'rgba(254, 240, 138, 0.55)')
    aura.addColorStop(0.55, 'rgba(163, 230, 53, 0.22)')
    aura.addColorStop(1, 'rgba(163, 230, 53, 0)')
    ctx.fillStyle = aura
    ctx.beginPath()
    ctx.arc(0, -2, 68, 0, Math.PI * 2)
    ctx.fill()
  }

  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(side * spread, 0)
    ctx.scale(side, 1)

    // 1. Sombra projetada suave (dá volume 3D sobre o campo)
    ctx.save()
    ctx.translate(1.5, 4)
    ctx.fillStyle = 'rgba(2, 6, 23, 0.36)'
    ctx.beginPath()
    ctx.moveTo(-12, 27)
    ctx.lineTo(13, 27)
    ctx.quadraticCurveTo(18, 12, 17, -6)
    ctx.quadraticCurveTo(17, -26, 7, -30)
    ctx.quadraticCurveTo(-5, -32, -14, -22)
    ctx.quadraticCurveTo(-24, -12, -19, 1)
    ctx.quadraticCurveTo(-17, 10, -13, 18)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    // 2. Dedos roll-finger anatômicos (desenhados por trás da palma para transição natural)
    const fingers = [
      // x base, topo y, largura base, ângulo levemente orgânico
      { x: -11.2, top: -30.5, w: 7.4, rot: -0.09 }, // indicador
      { x: -3.2, top: -33.2, w: 7.7, rot: -0.01 }, // médio
      { x: 4.8, top: -31.5, w: 7.4, rot: 0.05 }, // anelar
      { x: 12.1, top: -25.8, w: 6.4, rot: 0.14 }, // mindinho
    ]

    for (const f of fingers) {
      ctx.save()
      ctx.translate(f.x, -12)
      ctx.rotate(f.rot)
      const len = -12 - f.top
      const hw = f.w * 0.5

      const fGrad = ctx.createLinearGradient(-hw, -len, hw, 0)
      if (flash) {
        fGrad.addColorStop(0, '#fef9c3')
        fGrad.addColorStop(0.55, '#fde047')
        fGrad.addColorStop(1, '#eab308')
      } else {
        fGrad.addColorStop(0, '#ffffff')
        fGrad.addColorStop(0.52, '#e2e8f0')
        fGrad.addColorStop(1, '#cbd5e1')
      }

      // Silhueta arredondada do dedo com leve afinamento na ponta
      ctx.fillStyle = fGrad
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 1.65
      ctx.beginPath()
      ctx.moveTo(-hw, 2)
      ctx.quadraticCurveTo(-hw - 0.3, -len * 0.55, -hw * 0.86, -len + hw)
      ctx.arc(0, -len + hw, hw * 0.86, Math.PI, 0, false)
      ctx.quadraticCurveTo(hw + 0.3, -len * 0.55, hw, 2)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      // Pad de aderência na ponta do dedo
      const tipGrad = ctx.createLinearGradient(-hw * 0.7, -len, hw * 0.7, -len + hw * 2.1)
      if (flash) {
        tipGrad.addColorStop(0, '#fef08a')
        tipGrad.addColorStop(1, '#f59e0b')
      } else {
        tipGrad.addColorStop(0, '#bef264')
        tipGrad.addColorStop(1, '#65a30d')
      }
      ctx.fillStyle = tipGrad
      ctx.beginPath()
      ctx.ellipse(0, -len + hw * 1.15, hw * 0.64, hw * 0.82, 0, 0, Math.PI * 2)
      ctx.fill()

      // Costuras de falanges (articulações)
      ctx.strokeStyle = flash ? 'rgba(161, 98, 7, 0.45)' : 'rgba(15, 23, 42, 0.28)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(-hw * 0.62, -len * 0.44)
      ctx.quadraticCurveTo(0, -len * 0.48, hw * 0.62, -len * 0.44)
      ctx.moveTo(-hw * 0.58, -len * 0.16)
      ctx.quadraticCurveTo(0, -len * 0.19, hw * 0.58, -len * 0.16)
      ctx.stroke()

      // Pequeno brilho especular na ponta do dedo
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)'
      ctx.beginPath()
      ctx.ellipse(-hw * 0.22, -len + hw * 0.85, hw * 0.18, hw * 0.34, -0.2, 0, Math.PI * 2)
      ctx.fill()

      ctx.restore()
    }

    // 3. Gusset (membrana de látex entre polegar e palma)
    ctx.fillStyle = flash ? '#eab308' : '#94a3b8'
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.moveTo(-14, -10)
    ctx.lineTo(-19, -5)
    ctx.lineTo(-14, 4)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // 4. Polegar opositor esculpido
    ctx.save()
    ctx.translate(-15.5, 2)
    ctx.rotate(-0.56)
    const tGrad = ctx.createLinearGradient(-5, -16, 5, 4)
    if (flash) {
      tGrad.addColorStop(0, '#fef9c3')
      tGrad.addColorStop(1, '#eab308')
    } else {
      tGrad.addColorStop(0, '#ffffff')
      tGrad.addColorStop(0.55, '#e2e8f0')
      tGrad.addColorStop(1, '#cbd5e1')
    }
    ctx.fillStyle = tGrad
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 1.65
    ctx.beginPath()
    ctx.moveTo(-4.8, 3)
    ctx.quadraticCurveTo(-5.4, -7, -4.1, -13.5)
    ctx.arc(0, -13.5, 4.1, Math.PI, 0, false)
    ctx.quadraticCurveTo(5.2, -6, 4.8, 3)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // Pad aderente no polegar
    ctx.fillStyle = flash ? '#facc15' : '#84cc16'
    ctx.beginPath()
    ctx.ellipse(0.3, -11.5, 2.7, 4.2, 0.08, 0, Math.PI * 2)
    ctx.fill()

    // Dobra articular do polegar
    ctx.strokeStyle = flash ? 'rgba(161, 98, 7, 0.45)' : 'rgba(15, 23, 42, 0.28)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(-3.1, -4.8)
    ctx.quadraticCurveTo(0, -6, 3.1, -4.8)
    ctx.stroke()
    ctx.restore()

    // 5. Palma anatômica esculpida (curvas Bézier — nada de retângulo quadrado!)
    const palmGrad = ctx.createRadialGradient(-3, -6, 3, 2, 4, 24)
    if (flash) {
      palmGrad.addColorStop(0, '#fef9c3')
      palmGrad.addColorStop(0.55, '#fde047')
      palmGrad.addColorStop(1, '#ca8a04')
    } else {
      palmGrad.addColorStop(0, '#ffffff')
      palmGrad.addColorStop(0.58, '#e2e8f0')
      palmGrad.addColorStop(1, '#94a3b8')
    }

    ctx.fillStyle = palmGrad
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 1.75
    ctx.beginPath()
    ctx.moveTo(-12.5, 16)
    ctx.bezierCurveTo(-15.5, 9, -17.2, -1, -15.8, -10)
    ctx.quadraticCurveTo(-14.8, -16.5, -9, -16.2)
    ctx.quadraticCurveTo(0, -17.8, 10.5, -15.4)
    ctx.quadraticCurveTo(16.2, -14.2, 16.4, -7.2)
    ctx.bezierCurveTo(16.8, 2.5, 15.2, 10.5, 12.2, 16)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // 6. Zona de aderência (pro latex grip pad) com textura de grip e linhas de flexão
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(-9.5, 13)
    ctx.bezierCurveTo(-12.5, 7, -13.2, -2, -11.5, -9.5)
    ctx.quadraticCurveTo(-9, -13, 0, -13.4)
    ctx.quadraticCurveTo(9, -13.2, 11.4, -9)
    ctx.bezierCurveTo(13, -1, 11.6, 7.5, 9.5, 13)
    ctx.quadraticCurveTo(0, 14.5, -9.5, 13)
    ctx.closePath()

    const gripGrad = ctx.createLinearGradient(-11, -13, 11, 13)
    if (flash) {
      gripGrad.addColorStop(0, '#fef08a')
      gripGrad.addColorStop(0.5, '#facc15')
      gripGrad.addColorStop(1, '#d97706')
    } else {
      gripGrad.addColorStop(0, '#bef264')
      gripGrad.addColorStop(0.52, '#84cc16')
      gripGrad.addColorStop(1, '#4d7c0f')
    }
    ctx.fillStyle = gripGrad
    ctx.fill()
    ctx.clip()

    // Ranhuras diagonais sutis de grip
    ctx.strokeStyle = flash ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.24)'
    ctx.lineWidth = 1.15
    for (let g = -18; g <= 18; g += 5.2) {
      ctx.beginPath()
      ctx.moveTo(g - 8, -14)
      ctx.lineTo(g + 9, 14)
      ctx.stroke()
    }

    // Micro-pontos aderentes de alta precisão
    ctx.fillStyle = flash ? 'rgba(120, 53, 15, 0.22)' : 'rgba(15, 23, 42, 0.17)'
    for (let py = -8; py <= 9; py += 4.5) {
      for (let px = -7.5; px <= 7.5; px += 4.5) {
        ctx.beginPath()
        ctx.arc(px + (py % 9 === 0 ? 1.4 : 0), py, 0.72, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Linhas anatômicas de flexão da palma
    ctx.strokeStyle = flash ? 'rgba(146, 64, 14, 0.45)' : 'rgba(20, 83, 45, 0.42)'
    ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.moveTo(-10.5, -2.5)
    ctx.quadraticCurveTo(0, -6.5, 11, -1.5)
    ctx.moveTo(-9, 6.2)
    ctx.quadraticCurveTo(-1, 1.5, 8.5, 4.5)
    ctx.stroke()
    ctx.restore()

    // Contorno sutil interno do pad
    ctx.strokeStyle = flash ? 'rgba(180, 83, 9, 0.42)' : 'rgba(21, 128, 61, 0.45)'
    ctx.lineWidth = 1.05
    ctx.beginPath()
    ctx.moveTo(-9.5, 13)
    ctx.bezierCurveTo(-12.5, 7, -13.2, -2, -11.5, -9.5)
    ctx.quadraticCurveTo(-9, -13, 0, -13.4)
    ctx.quadraticCurveTo(9, -13.2, 11.4, -9)
    ctx.bezierCurveTo(13, -1, 11.6, 7.5, 9.5, 13)
    ctx.quadraticCurveTo(0, 14.5, -9.5, 13)
    ctx.closePath()
    ctx.stroke()

    // Brilho especular na lateral externa da palma (látex brilhante)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(13.2, -9)
    ctx.quadraticCurveTo(14.5, 1, 11.6, 11)
    ctx.stroke()

    // 7. Punho elástico em neoprene
    const cuffGrad = ctx.createLinearGradient(-13, 14, 13, 28)
    cuffGrad.addColorStop(0, '#0f172a')
    cuffGrad.addColorStop(0.45, '#1e293b')
    cuffGrad.addColorStop(1, '#020617')
    ctx.fillStyle = cuffGrad
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(-12.6, 14.5)
    ctx.lineTo(12.6, 14.5)
    ctx.lineTo(11.4, 27.5)
    ctx.quadraticCurveTo(0, 29.2, -11.4, 27.5)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // Nervuras verticais no neoprene
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)'
    ctx.lineWidth = 0.9
    for (let cx = -7.5; cx <= 7.5; cx += 3.75) {
      ctx.beginPath()
      ctx.moveTo(cx, 16)
      ctx.lineTo(cx * 0.94, 27)
      ctx.stroke()
    }

    // 8. Cinta de velcro diagonal com cor do país/time + fivela
    const strapGrad = ctx.createLinearGradient(-14, 17, 14, 24)
    strapGrad.addColorStop(0, accentLight)
    strapGrad.addColorStop(0.45, accent)
    strapGrad.addColorStop(1, accentDark)
    ctx.fillStyle = strapGrad
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 1.35
    drawSafeRoundRect(ctx, -13.8, 17.5, 27.6, 8.2, 3.2)
    ctx.fill()
    ctx.stroke()

    // Micro-listra branca esportiva na cinta
    ctx.fillStyle = accentText === '#0f172a' ? 'rgba(15,23,42,0.2)' : 'rgba(255,255,255,0.45)'
    drawSafeRoundRect(ctx, -11.2, 20.6, 16, 1.8, 0.9)
    ctx.fill()

    // Aba/fivela emborrachada do velcro
    ctx.fillStyle = '#0f172a'
    drawSafeRoundRect(ctx, 5.2, 18.2, 7.2, 6.8, 2)
    ctx.fill()
    ctx.fillStyle = flash ? '#fde047' : '#a3e635'
    ctx.beginPath()
    ctx.arc(8.8, 21.6, 1.6, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  ctx.restore()
}

function drawTaperedLeg(
  ctx: CanvasRenderingContext2D,
  topX: number,
  topY: number,
  botX: number,
  botY: number,
  hipW: number,
  ankleW: number,
  skinTone: string,
  sockColor: string,
  sockStripe: string,
  bootColor: string,
  bootAccent: string,
  view: PlayerView
): void {
  const skinShadow = shadeHex(skinTone, 0.84)
  const kneeY = topY + (botY - topY) * 0.44
  const calfY = topY + (botY - topY) * 0.62
  const sockTopY = topY + (botY - topY) * 0.46
  const kneeW = hipW * 0.78
  const calfW = hipW * 0.84

  // Coxa & perna (pele)
  const legGrad = ctx.createLinearGradient(topX - hipW * 0.5, topY, topX + hipW * 0.5, topY)
  legGrad.addColorStop(0, skinShadow)
  legGrad.addColorStop(0.45, skinTone)
  legGrad.addColorStop(1, skinShadow)

  ctx.fillStyle = legGrad
  ctx.beginPath()
  ctx.moveTo(topX - hipW * 0.5, topY)
  ctx.quadraticCurveTo(topX - kneeW * 0.56, kneeY, topX - calfW * 0.5, calfY)
  ctx.lineTo(botX - ankleW * 0.5, botY)
  ctx.lineTo(botX + ankleW * 0.5, botY)
  ctx.lineTo(topX + calfW * 0.5, calfY)
  ctx.quadraticCurveTo(topX + kneeW * 0.56, kneeY, topX + hipW * 0.5, topY)
  ctx.closePath()
  ctx.fill()

  // Sombra sutil do joelho / dobra posterior
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)'
  ctx.beginPath()
  ctx.ellipse(topX, kneeY, kneeW * 0.3, Math.max(1.2, (botY - topY) * 0.045), 0, 0, Math.PI * 2)
  ctx.fill()

  // Meião esportivo anatômico
  const sockGrad = ctx.createLinearGradient(topX - calfW * 0.5, sockTopY, topX + calfW * 0.5, sockTopY)
  sockGrad.addColorStop(0, shadeHex(sockColor, 0.76))
  sockGrad.addColorStop(0.42, sockColor)
  sockGrad.addColorStop(1, shadeHex(sockColor, 0.72))

  ctx.fillStyle = sockGrad
  ctx.beginPath()
  ctx.moveTo(topX - kneeW * 0.51, sockTopY)
  ctx.quadraticCurveTo(topX - calfW * 0.54, calfY, botX - ankleW * 0.52, botY)
  ctx.lineTo(botX + ankleW * 0.52, botY)
  ctx.quadraticCurveTo(topX + calfW * 0.54, calfY, topX + kneeW * 0.51, sockTopY)
  ctx.closePath()
  ctx.fill()

  // Faixas superiores duplas do meião
  const bandH = Math.max(1.5, (botY - sockTopY) * 0.11)
  ctx.fillStyle = sockStripe
  ctx.fillRect(topX - kneeW * 0.49, sockTopY + bandH * 0.45, kneeW * 0.98, bandH * 0.65)
  ctx.fillRect(topX - kneeW * 0.5, sockTopY + bandH * 1.45, kneeW, bandH * 0.42)

  // Chuteira esportiva detalhada
  const bootW = ankleW * 1.55
  const bootH = Math.max(2.6, (botY - topY) * 0.095)
  const dir = view === 'front' ? 0 : 0
  const footCenterX = botX + dir

  // Sola travada
  ctx.fillStyle = '#020617'
  ctx.beginPath()
  ctx.ellipse(footCenterX, botY + bootH * 0.25, bootW * 0.56, bootH * 0.46, 0, 0, Math.PI * 2)
  ctx.fill()

  // Cabedal da chuteira
  ctx.fillStyle = bootColor
  ctx.beginPath()
  ctx.ellipse(footCenterX, botY, bootW * 0.52, bootH * 0.5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Faixa neon/branca de destaque na lateral
  ctx.strokeStyle = bootAccent
  ctx.lineWidth = Math.max(1, bootH * 0.24)
  ctx.beginPath()
  ctx.moveTo(footCenterX - bootW * 0.3, botY + bootH * 0.05)
  ctx.quadraticCurveTo(footCenterX, botY - bootH * 0.18, footCenterX + bootW * 0.32, botY + bootH * 0.06)
  ctx.stroke()
}

function drawShortSleeveArm(
  ctx: CanvasRenderingContext2D,
  shX: number,
  shY: number,
  elX: number,
  elY: number,
  haX: number,
  haY: number,
  thickness: number,
  jerseyPrimary: string,
  jerseySecondary: string,
  skinTone: string
): void {
  const skinShadow = shadeHex(skinTone, 0.84)
  const sleeveX = shX + (elX - shX) * 0.62
  const sleeveY = shY + (elY - shY) * 0.62

  // Antebraço + braço (pele)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = skinShadow
  ctx.lineWidth = thickness * 0.86
  ctx.beginPath()
  ctx.moveTo(sleeveX, sleeveY)
  ctx.lineTo(elX, elY)
  ctx.lineTo(haX, haY)
  ctx.stroke()

  ctx.strokeStyle = skinTone
  ctx.lineWidth = thickness * 0.64
  ctx.beginPath()
  ctx.moveTo(sleeveX, sleeveY)
  ctx.lineTo(elX, elY)
  ctx.lineTo(haX, haY)
  ctx.stroke()

  // Mão
  ctx.fillStyle = skinTone
  ctx.beginPath()
  ctx.arc(haX, haY, thickness * 0.44, 0, Math.PI * 2)
  ctx.fill()

  // Manga curta da camisa
  ctx.strokeStyle = shadeHex(jerseyPrimary, 0.86)
  ctx.lineWidth = thickness * 1.18
  ctx.beginPath()
  ctx.moveTo(shX, shY)
  ctx.lineTo(sleeveX, sleeveY)
  ctx.stroke()

  ctx.strokeStyle = jerseyPrimary
  ctx.lineWidth = thickness * 0.96
  ctx.beginPath()
  ctx.moveTo(shX, shY)
  ctx.lineTo(sleeveX, sleeveY)
  ctx.stroke()

  // Punho da manga (listra secundária)
  const dx = sleeveX - shX
  const dy = sleeveY - shY
  const len = Math.max(0.001, Math.hypot(dx, dy))
  const nx = (-dy / len) * thickness * 0.56
  const ny = (dx / len) * thickness * 0.56
  ctx.strokeStyle = jerseySecondary
  ctx.lineWidth = Math.max(1.2, thickness * 0.24)
  ctx.beginPath()
  ctx.moveTo(sleeveX - nx, sleeveY - ny)
  ctx.lineTo(sleeveX + nx, sleeveY + ny)
  ctx.stroke()
}

function drawPlayerHead(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  view: PlayerView,
  skinTone: string,
  hairColor: string,
  hairStyle: PlayerHairStyle,
  showFaceDetail: boolean
): void {
  const skinShadow = shadeHex(skinTone, 0.82)
  const skinLight = mixHex(skinTone, [255, 255, 255], 0.16)

  // Pescoço
  const neckW = radius * 0.82
  ctx.fillStyle = skinShadow
  ctx.fillRect(cx - neckW * 0.5, cy + radius * 0.55, neckW, radius * 0.65)

  // Orelhas discretas
  ctx.fillStyle = skinShadow
  ctx.beginPath()
  ctx.ellipse(cx - radius * 0.92, cy + radius * 0.04, radius * 0.16, radius * 0.26, -0.1, 0, Math.PI * 2)
  ctx.ellipse(cx + radius * 0.92, cy + radius * 0.04, radius * 0.16, radius * 0.26, 0.1, 0, Math.PI * 2)
  ctx.fill()

  // Cabeça oval com gradiente suave
  const headGrad = ctx.createRadialGradient(
    cx - radius * 0.25,
    cy - radius * 0.25,
    radius * 0.12,
    cx,
    cy,
    radius * 1.15
  )
  headGrad.addColorStop(0, skinLight)
  headGrad.addColorStop(0.65, skinTone)
  headGrad.addColorStop(1, skinShadow)

  ctx.fillStyle = headGrad
  ctx.beginPath()
  ctx.ellipse(cx, cy, radius * 0.94, radius * 1.04, 0, 0, Math.PI * 2)
  ctx.fill()

  // Cabelo conforme vista e estilo
  ctx.fillStyle = hairColor
  if (view === 'back') {
    // Vista traseira: cabelo cobre a parte posterior do crânio deixando a nuca visível
    ctx.beginPath()
    ctx.arc(cx, cy - radius * 0.12, radius * 0.98, Math.PI * 0.92, Math.PI * 2.08)
    ctx.quadraticCurveTo(cx + radius * 0.86, cy + radius * 0.52, cx + radius * 0.48, cy + radius * 0.56)
    ctx.quadraticCurveTo(cx, cy + radius * 0.44, cx - radius * 0.48, cy + radius * 0.56)
    ctx.quadraticCurveTo(cx - radius * 0.86, cy + radius * 0.52, cx - radius * 0.94, cy + radius * 0.1)
    ctx.closePath()
    ctx.fill()

    // Volume superior
    if (hairStyle === 'wavy') {
      ctx.beginPath()
      ctx.arc(cx - radius * 0.35, cy - radius * 0.82, radius * 0.38, 0, Math.PI * 2)
      ctx.arc(cx + radius * 0.3, cy - radius * 0.85, radius * 0.4, 0, Math.PI * 2)
      ctx.fill()
    }

    // Rabo de cavalo clássico (#10!)
    if (hairStyle === 'ponytail') {
      ctx.fillStyle = '#f8fafc' // elástico discreto
      ctx.beginPath()
      ctx.ellipse(cx, cy + radius * 0.48, radius * 0.24, radius * 0.14, 0, 0, Math.PI * 2)
      ctx.fill()

      ctx.strokeStyle = hairColor
      ctx.lineWidth = Math.max(2.4, radius * 0.46)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(cx, cy + radius * 0.55)
      ctx.quadraticCurveTo(cx + radius * 0.65, cy + radius * 1.35, cx + radius * 0.28, cy + radius * 2.05)
      ctx.stroke()

      ctx.strokeStyle = shadeHex(hairColor, 1.55)
      ctx.lineWidth = Math.max(1, radius * 0.14)
      ctx.beginPath()
      ctx.moveTo(cx + radius * 0.08, cy + radius * 0.68)
      ctx.quadraticCurveTo(cx + radius * 0.45, cy + radius * 1.25, cx + radius * 0.22, cy + radius * 1.8)
      ctx.stroke()
    }
  } else {
    // Vista frontal: franja/topete estilizado
    ctx.beginPath()
    if (hairStyle === 'fade') {
      ctx.arc(cx, cy - radius * 0.26, radius * 0.94, Math.PI * 1.04, Math.PI * 1.96)
      ctx.quadraticCurveTo(cx + radius * 0.55, cy - radius * 0.48, cx, cy - radius * 0.44)
      ctx.quadraticCurveTo(cx - radius * 0.55, cy - radius * 0.48, cx - radius * 0.92, cy - radius * 0.22)
    } else if (hairStyle === 'wavy') {
      ctx.arc(cx, cy - radius * 0.22, radius * 1.02, Math.PI * 0.96, Math.PI * 2.04)
      ctx.quadraticCurveTo(cx + radius * 0.42, cy - radius * 0.42, cx, cy - radius * 0.28)
      ctx.quadraticCurveTo(cx - radius * 0.48, cy - radius * 0.48, cx - radius * 0.98, cy - radius * 0.16)
    } else {
      ctx.arc(cx, cy - radius * 0.22, radius * 0.97, Math.PI * 0.98, Math.PI * 2.02)
      ctx.quadraticCurveTo(cx + radius * 0.45, cy - radius * 0.52, cx - radius * 0.15, cy - radius * 0.4)
      ctx.quadraticCurveTo(cx - radius * 0.65, cy - radius * 0.42, cx - radius * 0.95, cy - radius * 0.18)
    }
    ctx.closePath()
    ctx.fill()

    // Expressão focada minimalista (apenas quando grande o bastante)
    if (showFaceDetail) {
      const eyeY = cy - radius * 0.02
      const eyeOffset = radius * 0.34
      ctx.strokeStyle = hairColor
      ctx.lineWidth = Math.max(1, radius * 0.13)
      ctx.lineCap = 'round'
      // Sobrancelhas levemente franzidas
      ctx.beginPath()
      ctx.moveTo(cx - eyeOffset - radius * 0.14, eyeY - radius * 0.24)
      ctx.lineTo(cx - eyeOffset + radius * 0.14, eyeY - radius * 0.18)
      ctx.moveTo(cx + eyeOffset + radius * 0.14, eyeY - radius * 0.24)
      ctx.lineTo(cx + eyeOffset - radius * 0.14, eyeY - radius * 0.18)
      ctx.stroke()

      // Olhos discretos
      ctx.fillStyle = '#0f172a'
      ctx.beginPath()
      ctx.arc(cx - eyeOffset, eyeY, Math.max(1, radius * 0.1), 0, Math.PI * 2)
      ctx.arc(cx + eyeOffset, eyeY, Math.max(1, radius * 0.1), 0, Math.PI * 2)
      ctx.fill()

      // Boca neutra determinada
      ctx.strokeStyle = shadeHex(skinTone, 0.62)
      ctx.lineWidth = Math.max(0.9, radius * 0.09)
      ctx.beginPath()
      ctx.moveTo(cx - radius * 0.2, cy + radius * 0.44)
      ctx.quadraticCurveTo(cx, cy + radius * 0.4, cx + radius * 0.2, cy + radius * 0.44)
      ctx.stroke()
    }
  }
}

/**
 * Renderiza um jogador de futebol 2.5D anatômico (batedor, barreira, companheiro, marcador, batedor remoto).
 */
export function drawAthleticPlayer(ctx: CanvasRenderingContext2D, opts: AthleticPlayerOptions): void {
  const {
    x,
    y,
    height: h,
    width: w,
    view,
    jerseyPrimary,
    jerseySecondary,
    jerseyTrim,
    shortsColor,
    sockColor,
    sockStripe,
    bootColor = '#0f172a',
    bootAccent = '#38bdf8',
    jerseyNumber,
    pose,
    hitFlash = 0,
    airborne = false,
    stride = 0,
    followKick = 0,
    runSwing = 0,
    bodyTilt = 0,
    headerReach = false,
  } = opts

  if (h <= 2 || w <= 1) return

  const seed = hashSeed(jerseyNumber)
  const skinTone = opts.skinTone ?? SKIN_PALETTE[seed % SKIN_PALETTE.length]
  const hairColor = opts.hairColor ?? HAIR_PALETTE[seed % HAIR_PALETTE.length]
  const hairStyle = opts.hairStyle ?? (pose === 'striker' ? 'ponytail' : HAIR_STYLES[seed % HAIR_STYLES.length])
  const isFlashing = hitFlash > 0.12
  const primary = isFlashing ? '#fef08a' : jerseyPrimary
  const secondary = isFlashing ? '#ca8a04' : jerseySecondary
  const trim = jerseyTrim ?? secondary
  const sStripe = sockStripe ?? primary
  const detailed = h >= 34
  const showFaceDetail = view === 'front' && h >= 42

  const kneeTuck = pose === 'wall' && airborne ? 0.08 * h : 0
  const hipW = w * 0.29
  const ankleW = w * 0.17

  ctx.save()
  ctx.translate(x, y)

  // === 1. PERNAS ===
  if (pose === 'striker') {
    // Perna de apoio
    drawTaperedLeg(
      ctx,
      -w * 0.2,
      -h * 0.44,
      -w * 0.22,
      -h * 0.02,
      hipW,
      ankleW,
      skinTone,
      sockColor,
      sStripe,
      bootColor,
      bootAccent,
      view
    )
    // Perna do chute articulada
    ctx.save()
    ctx.translate(w * 0.18, -h * 0.44)
    ctx.rotate(-followKick * 0.56 - runSwing)
    drawTaperedLeg(
      ctx,
      0,
      0,
      w * 0.02,
      h * 0.42,
      hipW,
      ankleW,
      skinTone,
      sockColor,
      sStripe,
      bootColor,
      bootAccent,
      view
    )
    ctx.restore()
  } else {
    const leftOffset = pose === 'teammate' ? stride * 0.4 : 0
    const rightOffset = pose === 'teammate' ? -stride * 0.4 : 0
    const footY = -kneeTuck * 0.45
    drawTaperedLeg(
      ctx,
      -w * 0.2,
      -h * 0.44 + leftOffset,
      -w * 0.21,
      footY + leftOffset,
      hipW,
      ankleW,
      skinTone,
      sockColor,
      sStripe,
      bootColor,
      bootAccent,
      view
    )
    drawTaperedLeg(
      ctx,
      w * 0.2,
      -h * 0.44 + rightOffset,
      w * 0.21,
      footY + rightOffset,
      hipW,
      ankleW,
      skinTone,
      sockColor,
      sStripe,
      bootColor,
      bootAccent,
      view
    )
  }

  // Inclinação do tronco (chute, voleio, cabeceio)
  if (bodyTilt !== 0) {
    ctx.rotate(bodyTilt)
  }

  // === 2. CALÇÃO ATLÉTICO (duas pernas com listra lateral) ===
  const shTop = -h * 0.57
  const shBot = -h * 0.395
  const shortsGrad = ctx.createLinearGradient(-w * 0.46, shTop, w * 0.46, shTop)
  shortsGrad.addColorStop(0, shadeHex(shortsColor, 0.78))
  shortsGrad.addColorStop(0.5, shortsColor)
  shortsGrad.addColorStop(1, shadeHex(shortsColor, 0.74))

  ctx.fillStyle = shortsGrad
  ctx.beginPath()
  ctx.moveTo(-w * 0.42, shTop)
  ctx.lineTo(w * 0.42, shTop)
  ctx.lineTo(w * 0.48, shBot)
  ctx.lineTo(w * 0.04, shBot)
  ctx.lineTo(0, shBot - h * 0.032)
  ctx.lineTo(-w * 0.04, shBot)
  ctx.lineTo(-w * 0.48, shBot)
  ctx.closePath()
  ctx.fill()

  if (detailed) {
    // Listras laterais no calção
    ctx.strokeStyle = primary
    ctx.lineWidth = Math.max(1.2, w * 0.065)
    ctx.beginPath()
    ctx.moveTo(-w * 0.39, shTop + h * 0.01)
    ctx.lineTo(-w * 0.44, shBot - h * 0.008)
    ctx.moveTo(w * 0.39, shTop + h * 0.01)
    ctx.lineTo(w * 0.44, shBot - h * 0.008)
    ctx.stroke()

    // Borda sutil inferior
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.32)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(-w * 0.47, shBot)
    ctx.lineTo(-w * 0.04, shBot)
    ctx.moveTo(w * 0.04, shBot)
    ctx.lineTo(w * 0.47, shBot)
    ctx.stroke()
  }

  // === 3. BRAÇOS DE TRÁS (quando na barreira vista de costas, ficam à frente do corpo/longe da câmera) ===
  const armThick = Math.max(2.2, w * 0.175)
  const shY = -h * 0.805

  if (pose === 'wall' && view === 'back') {
    // Cotovelos discretamente projetados para os lados (mãos protegendo o peito)
    drawShortSleeveArm(ctx, -w * 0.44, shY, -w * 0.56, -h * 0.67, -w * 0.42, -h * 0.58, armThick, primary, secondary, skinTone)
    drawShortSleeveArm(ctx, w * 0.44, shY, w * 0.56, -h * 0.67, w * 0.42, -h * 0.58, armThick, primary, secondary, skinTone)
  } else if (pose === 'striker') {
    drawShortSleeveArm(
      ctx,
      -w * 0.45,
      shY,
      -w * 0.74,
      -h * 0.71 - followKick * h * 0.08,
      -w * 0.94,
      -h * 0.58 - followKick * h * 0.2,
      armThick,
      primary,
      secondary,
      skinTone
    )
    drawShortSleeveArm(
      ctx,
      w * 0.45,
      shY,
      w * 0.72,
      -h * 0.7 + followKick * h * 0.05,
      w * 0.9,
      -h * 0.59 + followKick * h * 0.15,
      armThick,
      primary,
      secondary,
      skinTone
    )
  } else if (pose === 'teammate') {
    const lift = headerReach ? h * 0.2 : 0
    drawShortSleeveArm(
      ctx,
      -w * 0.45,
      shY,
      -w * 0.68,
      -h * 0.72 - lift * 0.5,
      -w * 0.82,
      -h * 0.58 - lift,
      armThick,
      primary,
      secondary,
      skinTone
    )
    drawShortSleeveArm(
      ctx,
      w * 0.45,
      shY,
      w * 0.68,
      -h * 0.72 - lift * 0.5,
      w * 0.82,
      -h * 0.58 - lift,
      armThick,
      primary,
      secondary,
      skinTone
    )
  } else if (pose === 'marker' || pose === 'remote_kicker') {
    drawShortSleeveArm(ctx, -w * 0.44, shY, -w * 0.6, -h * 0.67, -w * 0.54, -h * 0.52, armThick, primary, secondary, skinTone)
    drawShortSleeveArm(ctx, w * 0.44, shY, w * 0.6, -h * 0.67, w * 0.54, -h * 0.52, armThick, primary, secondary, skinTone)
  }

  // === 4. TRONCO / CAMISA EM V ATLÉTICO ===
  const jTop = -h * 0.855
  const jBot = -h * 0.54
  const torsoGrad = ctx.createLinearGradient(-w * 0.56, jTop, w * 0.56, jTop)
  torsoGrad.addColorStop(0, shadeHex(primary, 0.72))
  torsoGrad.addColorStop(0.28, primary)
  torsoGrad.addColorStop(0.55, mixHex(primary, [255, 255, 255], 0.14))
  torsoGrad.addColorStop(0.8, primary)
  torsoGrad.addColorStop(1, shadeHex(primary, 0.68))

  ctx.fillStyle = torsoGrad
  ctx.beginPath()
  ctx.moveTo(-w * 0.42, jTop)
  ctx.quadraticCurveTo(0, jTop - h * 0.024, w * 0.42, jTop)
  ctx.quadraticCurveTo(w * 0.57, jTop + h * 0.015, w * 0.56, jTop + h * 0.085)
  ctx.lineTo(w * 0.43, jBot)
  ctx.quadraticCurveTo(0, jBot + h * 0.018, -w * 0.43, jBot)
  ctx.lineTo(-w * 0.56, jTop + h * 0.085)
  ctx.quadraticCurveTo(-w * 0.57, jTop + h * 0.015, -w * 0.42, jTop)
  ctx.closePath()
  ctx.fill()

  // Faixas nos ombros (acabamento esportivo)
  if (detailed) {
    ctx.fillStyle = secondary
    ctx.globalAlpha = 0.85
    ctx.beginPath()
    ctx.moveTo(-w * 0.42, jTop)
    ctx.lineTo(-w * 0.24, jTop + h * 0.005)
    ctx.lineTo(-w * 0.44, jTop + h * 0.075)
    ctx.lineTo(-w * 0.55, jTop + h * 0.05)
    ctx.closePath()
    ctx.moveTo(w * 0.42, jTop)
    ctx.lineTo(w * 0.24, jTop + h * 0.005)
    ctx.lineTo(w * 0.44, jTop + h * 0.075)
    ctx.lineTo(w * 0.55, jTop + h * 0.05)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 1

    // Gola em V contrastante
    ctx.strokeStyle = trim
    ctx.lineWidth = Math.max(1.4, w * 0.075)
    ctx.beginPath()
    ctx.moveTo(-w * 0.16, jTop + h * 0.003)
    ctx.lineTo(0, view === 'front' ? jTop + h * 0.068 : jTop + h * 0.032)
    ctx.lineTo(w * 0.16, jTop + h * 0.003)
    ctx.stroke()

    // Escudo minimalista no peito quando de frente
    if (view === 'front' && w >= 18) {
      ctx.fillStyle = trim
      ctx.beginPath()
      ctx.moveTo(w * 0.22, jTop + h * 0.088)
      ctx.lineTo(w * 0.31, jTop + h * 0.088)
      ctx.lineTo(w * 0.31, jTop + h * 0.125)
      ctx.lineTo(w * 0.265, jTop + h * 0.15)
      ctx.lineTo(w * 0.22, jTop + h * 0.125)
      ctx.closePath()
      ctx.fill()
    }

    // Sombra leve na barra da camisa sobre o calção
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(-w * 0.43, jBot)
    ctx.quadraticCurveTo(0, jBot + h * 0.018, w * 0.43, jBot)
    ctx.stroke()
  }

  // Número na camisa (sempre legível com contraste automático)
  if (jerseyNumber !== undefined && h >= 28) {
    const numColor = getJerseyTextColor(primary)
    const fontScale = view === 'back' ? 0.145 : 0.105
    const numY = view === 'back' ? -h * 0.695 : -h * 0.69
    ctx.font = `900 ${Math.max(8, Math.round(h * fontScale))}px "Chakra Petch", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = numColor === '#f8fafc' ? 'rgba(15, 23, 42, 0.45)' : 'rgba(255, 255, 255, 0.35)'
    ctx.fillText(String(jerseyNumber), 0.7, numY + 0.9)
    ctx.fillStyle = numColor
    ctx.fillText(String(jerseyNumber), 0, numY)
  }

  // === 5. BRAÇOS À FRENTE (clássico da barreira vista de frente pelo batedor) ===
  if (pose === 'wall' && view === 'front') {
    drawShortSleeveArm(ctx, -w * 0.45, shY, -w * 0.44, -h * 0.66, -w * 0.08, -h * 0.56, armThick, primary, secondary, skinTone)
    drawShortSleeveArm(ctx, w * 0.45, shY, w * 0.44, -h * 0.66, w * 0.08, -h * 0.56, armThick, primary, secondary, skinTone)
  }

  // === 6. CABEÇA ===
  drawPlayerHead(
    ctx,
    0,
    -h * 0.935,
    h * 0.085,
    view,
    skinTone,
    hairColor,
    hairStyle,
    showFaceDetail
  )

  ctx.restore()
}

function drawMiniKeeperGlove(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  radius: number,
  angle: number,
  flash: boolean
): void {
  ctx.save()
  ctx.translate(gx, gy)
  ctx.rotate(angle)

  const palm = flash ? '#38bdf8' : '#f8fafc'
  const grip = flash ? '#fde047' : '#84cc16'

  // Munhequeira preta
  ctx.fillStyle = '#0f172a'
  drawSafeRoundRect(ctx, -radius * 0.72, radius * 0.35, radius * 1.44, radius * 0.58, radius * 0.2)
  ctx.fill()

  // Corpo/palma da luva
  ctx.fillStyle = palm
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = Math.max(1, radius * 0.19)
  ctx.beginPath()
  ctx.moveTo(-radius * 0.78, radius * 0.45)
  ctx.quadraticCurveTo(-radius * 0.95, -radius * 0.35, -radius * 0.55, -radius * 1.05)
  ctx.quadraticCurveTo(0, -radius * 1.32, radius * 0.62, -radius * 1.0)
  ctx.quadraticCurveTo(radius * 0.96, -radius * 0.32, radius * 0.78, radius * 0.45)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Polegar
  ctx.beginPath()
  ctx.ellipse(-radius * 0.86, -radius * 0.1, radius * 0.28, radius * 0.52, -0.45, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Área de grip na palma
  ctx.fillStyle = grip
  ctx.beginPath()
  ctx.ellipse(0.05 * radius, -radius * 0.22, radius * 0.46, radius * 0.6, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

/**
 * Renderiza o goleiro em corpo inteiro na visão do batedor (Faltas Offline e Online).
 * MANTÉM EXATAMENTE h, w, pivot (-h * 0.48), crouch, diveAngle e reachX/reachY para 1:1 com physics.ts!
 */
export function drawAthleticGoalkeeper(ctx: CanvasRenderingContext2D, opts: AthleticGoalkeeperOptions): void {
  const { x, y, h, w, diveAngle, diveDir, diving, time, gloveFlash } = opts
  const crouch = diving ? 0 : Math.sin(time * 4.5) * (0.02 * h)
  const flash = gloveFlash > 0.1
  const detailed = h >= 34

  ctx.save()
  ctx.translate(x, y)
  ctx.translate(0, -h * 0.48 + crouch)
  ctx.rotate(diveAngle)

  const jerseyTop = flash ? '#fef08a' : '#a3e635'
  const jerseyMid = flash ? '#facc15' : '#65a30d'
  const jerseyDark = flash ? '#ca8a04' : '#3f6212'
  const skinTone = '#e0b08a'
  const hairColor = '#292524'

  // === 1. PERNAS & CHUTEIRAS (dobradas levemente no mergulho para realismo) ===
  const kneeBend = diving && diveDir !== 0 ? -diveDir * w * 0.14 : 0
  drawTaperedLeg(
    ctx,
    -w * 0.22,
    h * 0.04,
    -w * 0.24 + kneeBend,
    h * 0.47,
    w * 0.3,
    w * 0.18,
    skinTone,
    '#a3e635',
    '#0f172a',
    '#0f172a',
    '#a3e635',
    'front'
  )
  drawTaperedLeg(
    ctx,
    w * 0.22,
    h * 0.04,
    w * 0.24 + kneeBend,
    h * 0.47,
    w * 0.3,
    w * 0.18,
    skinTone,
    '#a3e635',
    '#0f172a',
    '#0f172a',
    '#a3e635',
    'front'
  )

  // === 2. CALÇÃO DE GOLEIRO ===
  const shortsGrad = ctx.createLinearGradient(-w * 0.48, -h * 0.05, w * 0.48, -h * 0.05)
  shortsGrad.addColorStop(0, '#020617')
  shortsGrad.addColorStop(0.5, '#1e293b')
  shortsGrad.addColorStop(1, '#020617')
  ctx.fillStyle = shortsGrad
  ctx.beginPath()
  ctx.moveTo(-w * 0.44, -h * 0.05)
  ctx.lineTo(w * 0.44, -h * 0.05)
  ctx.lineTo(w * 0.5, h * 0.135)
  ctx.lineTo(w * 0.04, h * 0.135)
  ctx.lineTo(0, h * 0.1)
  ctx.lineTo(-w * 0.04, h * 0.135)
  ctx.lineTo(-w * 0.5, h * 0.135)
  ctx.closePath()
  ctx.fill()

  if (detailed) {
    ctx.strokeStyle = '#a3e635'
    ctx.lineWidth = Math.max(1.2, w * 0.065)
    ctx.beginPath()
    ctx.moveTo(-w * 0.41, -h * 0.03)
    ctx.lineTo(-w * 0.46, h * 0.125)
    ctx.moveTo(w * 0.41, -h * 0.03)
    ctx.lineTo(w * 0.46, h * 0.125)
    ctx.stroke()
  }

  // === 3. CAMISA MANGA LONGA DE GOLEIRO PRO ===
  const jGrad = ctx.createLinearGradient(-w * 0.54, -h * 0.35, w * 0.54, -h * 0.03)
  jGrad.addColorStop(0, jerseyDark)
  jGrad.addColorStop(0.3, jerseyTop)
  jGrad.addColorStop(0.6, jerseyMid)
  jGrad.addColorStop(1, jerseyDark)

  ctx.fillStyle = jGrad
  ctx.beginPath()
  ctx.moveTo(-w * 0.43, -h * 0.345)
  ctx.quadraticCurveTo(0, -h * 0.37, w * 0.43, -h * 0.345)
  ctx.quadraticCurveTo(w * 0.58, -h * 0.33, w * 0.56, -h * 0.25)
  ctx.lineTo(w * 0.44, -h * 0.025)
  ctx.quadraticCurveTo(0, -h * 0.005, -w * 0.44, -h * 0.025)
  ctx.lineTo(-w * 0.56, -h * 0.25)
  ctx.quadraticCurveTo(-w * 0.58, -h * 0.33, -w * 0.43, -h * 0.345)
  ctx.closePath()
  ctx.fill()

  if (detailed) {
    // Chevron geométrico esportivo no peito
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)'
    ctx.beginPath()
    ctx.moveTo(-w * 0.46, -h * 0.24)
    ctx.lineTo(0, -h * 0.145)
    ctx.lineTo(w * 0.46, -h * 0.24)
    ctx.lineTo(w * 0.44, -h * 0.19)
    ctx.lineTo(0, -h * 0.095)
    ctx.lineTo(-w * 0.44, -h * 0.19)
    ctx.closePath()
    ctx.fill()

    // Gola escura de goleiro
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = Math.max(1.5, w * 0.085)
    ctx.beginPath()
    ctx.moveTo(-w * 0.18, -h * 0.342)
    ctx.lineTo(0, -h * 0.275)
    ctx.lineTo(w * 0.18, -h * 0.342)
    ctx.stroke()

    // Número 1 discreto
    ctx.fillStyle = '#0f172a'
    ctx.font = `900 ${Math.max(8, Math.round(h * 0.1))}px "Chakra Petch", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('1', 0, -h * 0.175)
  }

  // === 4. BRAÇOS MANGA LONGA & MINI LUVAS (exatamente reachX / reachY da hitbox!) ===
  const reachX = diving && diveDir !== 0 ? w * 1.05 : w * 0.92
  const reachY = diving && diveDir !== 0 ? -h * 0.62 : -h * 0.18
  const leftHandX = diving && diveDir !== 0 ? -reachX * 0.3 : -reachX
  const rightHandX = diving && diveDir !== 0 ? reachX * 0.92 : reachX

  const armLineW = Math.max(3, w * 0.21)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const drawKeeperArm = (sx: number, sy: number, ex: number, ey: number, isRight: boolean) => {
    const mx = sx + (ex - sx) * 0.52
    const my = sy + (ey - sy) * 0.52 + (diving ? 0 : h * 0.04)

    // Manga escura de base (outline)
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = armLineW * 1.15
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.quadraticCurveTo(mx, my, ex, ey)
    ctx.stroke()

    // Manga principal
    ctx.strokeStyle = jerseyTop
    ctx.lineWidth = armLineW * 0.86
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.quadraticCurveTo(mx, my, ex, ey)
    ctx.stroke()

    // Cotoveleira acolchoada
    if (detailed) {
      ctx.fillStyle = '#0f172a'
      ctx.beginPath()
      ctx.arc(mx, my, armLineW * 0.36, 0, Math.PI * 2)
      ctx.fill()
    }

    // Ângulo da luva alinhado ao braço
    const gloveAngle = Math.atan2(ey - my, ex - mx) + Math.PI * 0.5
    drawMiniKeeperGlove(ctx, ex, ey, Math.max(3.8, w * 0.19), gloveAngle + (isRight ? 0.08 : -0.08), flash)
  }

  drawKeeperArm(-w * 0.42, -h * 0.28, leftHandX, reachY, false)
  drawKeeperArm(w * 0.42, -h * 0.28, rightHandX, reachY, true)

  // === 5. CABEÇA ===
  drawPlayerHead(ctx, 0, -h * 0.445, h * 0.088, 'front', skinTone, hairColor, 'fade', h >= 44)

  ctx.restore()
}
