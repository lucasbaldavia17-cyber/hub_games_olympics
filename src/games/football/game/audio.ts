import { MUTE_STORAGE_KEY } from './constants'
import type { KickType } from './types'

class SoundEngine {
  private ctx: AudioContext | null = null
  private muted: boolean = false

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === 'true'
    } catch {
      this.muted = false
    }
  }

  public isMuted(): boolean {
    return this.muted
  }

  public toggleMute(): boolean {
    this.muted = !this.muted
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, String(this.muted))
    } catch {
      // ignora erro de armazenamento
    }
    return this.muted
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AudioCtx) {
        this.ctx = new AudioCtx()
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
  }

  private getCtx(): AudioContext | null {
    if (this.muted) return null
    if (!this.ctx) this.unlock()
    if (!this.ctx || this.ctx.state !== 'running') return null
    return this.ctx
  }

  public playTick(pitch = 680): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(pitch, now)
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.25, now + 0.045)
    gain.gain.setValueAtTime(0.08, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.065)
  }

  public playWhistle(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const lfo = ctx.createOscillator()
    const lfoGain = ctx.createGain()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(2580, now)
    osc.frequency.exponentialRampToValueAtTime(2440, now + 0.24)

    lfo.frequency.setValueAtTime(28, now)
    lfoGain.gain.setValueAtTime(95, now)
    lfo.connect(lfoGain)
    lfoGain.connect(osc.frequency)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.06, now + 0.025)
    gain.gain.setValueAtTime(0.055, now + 0.19)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26)

    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    lfo.start(now)
    osc.stop(now + 0.27)
    lfo.stop(now + 0.27)
  }

  public playKick(kickType: KickType, isPerfect: boolean): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime

    // Grave de impacto (chute na bola)
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const startFreq =
      kickType === 'chip' ? 165 : kickType === 'low_driven' ? 195 : kickType === 'knuckleball' ? 215 : 180
    osc.type = kickType === 'knuckleball' ? 'sawtooth' : 'sine'
    osc.frequency.setValueAtTime(startFreq, now)
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14)

    const vol = kickType === 'chip' ? 0.18 : isPerfect ? 0.34 : 0.26
    gain.gain.setValueAtTime(vol, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(kickType === 'chip' ? 420 : 950, now)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.17)

    // Estalo do couro
    this.playNoiseBurst(0.06, 1200, 0.14, 'bandpass')

    // Brilho se for chute perfeito
    if (isPerfect) {
      const bell = ctx.createOscillator()
      const bellGain = ctx.createGain()
      bell.type = 'triangle'
      bell.frequency.setValueAtTime(880, now)
      bell.frequency.exponentialRampToValueAtTime(1320, now + 0.12)
      bellGain.gain.setValueAtTime(0.08, now)
      bellGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
      bell.connect(bellGain)
      bellGain.connect(ctx.destination)
      bell.start(now)
      bell.stop(now + 0.19)
    }
  }

  public playPostClang(intensity = 0.8): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [310, 628, 945, 1420]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = idx === 0 ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(f, now)
      osc.frequency.exponentialRampToValueAtTime(f * 0.985, now + 0.55)
      const peak = (0.14 / (idx + 1)) * intensity
      gain.gain.setValueAtTime(peak, now)
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.45 + idx * 0.08)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.72)
    })
  }

  public playWallHit(intensity = 0.7): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(125, now)
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.12)
    gain.gain.setValueAtTime(0.24 * intensity, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.15)
  }

  public playSave(intensity = 0.7): void {
    this.playNoiseBurst(0.09, 650, 0.22 * intensity, 'lowpass')
    this.playWallHit(intensity * 0.65)
  }

  public playNetSwish(): void {
    this.playNoiseBurst(0.28, 1900, 0.12, 'highpass')
  }

  public playGoalCheer(isSpecial: boolean): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime

    // Som de torcida vibrando (ruído filtrado em swell)
    const bufferSize = Math.floor(ctx.sampleRate * 1.45)
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(680, now)
    filter.frequency.linearRampToValueAtTime(1120, now + 0.45)
    filter.Q.setValueAtTime(0.85, now)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(isSpecial ? 0.15 : 0.11, now + 0.16)
    gain.gain.setValueAtTime(isSpecial ? 0.12 : 0.08, now + 0.8)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.42)
    noise.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    noise.start(now)
    noise.stop(now + 1.45)

    // Acorde comemorativo brilhante
    const notes = isSpecial ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now + i * 0.06)
      g.gain.setValueAtTime(0.001, now + i * 0.06)
      g.gain.linearRampToValueAtTime(0.075, now + i * 0.06 + 0.03)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.72 + i * 0.06)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(now + i * 0.06)
      osc.stop(now + 0.9 + i * 0.06)
    })
  }

  public playMissGroan(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(220, now)
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.45)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(420, now)
    gain.gain.setValueAtTime(0.045, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48)
    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.5)
  }

  public playHeader(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(150, now)
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.12)
    gain.gain.setValueAtTime(0.28, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.15)
    this.playNoiseBurst(0.07, 900, 0.12, 'bandpass')
  }

  public playTacticalChime(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    ;[659.25, 987.77].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now + i * 0.08)
      gain.gain.setValueAtTime(0.001, now + i * 0.08)
      gain.gain.linearRampToValueAtTime(0.07, now + i * 0.08 + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.35)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + i * 0.08)
      osc.stop(now + i * 0.08 + 0.38)
    })
  }

  private playNoiseBurst(
    duration: number,
    cutoff: number,
    volume: number,
    type: BiquadFilterType
  ): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const size = Math.floor(ctx.sampleRate * duration)
    const buffer = ctx.createBuffer(1, size, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < size; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / size)
    }
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.setValueAtTime(cutoff, now)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(volume, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    src.start(now)
    src.stop(now + duration)
  }
}

export const soundEngine = new SoundEngine()
