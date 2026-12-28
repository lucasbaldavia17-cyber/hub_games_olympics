class OlympicAudio {
  private ctx: AudioContext | null = null
  private muted = false

  public setMuted(m: boolean): void {
    this.muted = m
  }

  public isMuted(): boolean {
    return this.muted
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AudioCtx) this.ctx = new AudioCtx()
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

  private noiseBurst(duration: number, freq: number, vol: number, type: BiquadFilterType): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const len = Math.floor(ctx.sampleRate * duration)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
    const src = ctx.createBufferSource()
    src.buffer = buf
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.setValueAtTime(freq, now)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(vol, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    src.start(now)
    src.stop(now + duration)
  }

  public playTick(pitch = 660): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(pitch, now)
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.18, now + 0.045)
    g.gain.setValueAtTime(0.07, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.065)
  }

  public playPistol(): void {
    this.noiseBurst(0.18, 1200, 0.32, 'lowpass')
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(190, now)
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14)
    g.gain.setValueAtTime(0.28, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.17)
  }

  public playWhoosh(): void {
    this.noiseBurst(0.22, 950, 0.14, 'bandpass')
  }

  public playThud(strength = 0.7): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(135, now)
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.13)
    g.gain.setValueAtTime(0.24 * strength, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.16)
  }

  public playSandLand(): void {
    this.noiseBurst(0.28, 700, 0.16, 'bandpass')
    this.playThud(0.55)
  }

  public playPoleFlex(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(140, now)
    osc.frequency.exponentialRampToValueAtTime(390, now + 0.35)
    g.gain.setValueAtTime(0.08, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.4)
  }

  public playBarRattle(falls: boolean): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const notes = falls ? [240, 185, 130] : [520, 610]
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(f, now + idx * 0.08)
      g.gain.setValueAtTime(0.11, now + idx * 0.08)
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.14)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(now + idx * 0.08)
      osc.stop(now + idx * 0.08 + 0.16)
    })
  }

  public playHurdleHit(): void {
    this.noiseBurst(0.1, 800, 0.2, 'bandpass')
    this.playThud(0.85)
  }

  public playBellLap(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    ;[1046.5, 1318.5, 1568].forEach((f, i) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now + i * 0.12)
      g.gain.setValueAtTime(0.1, now + i * 0.12)
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.45)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(now + i * 0.12)
      osc.stop(now + i * 0.12 + 0.48)
    })
  }

  public playFoulBuzzer(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(160, now)
    osc.frequency.setValueAtTime(135, now + 0.15)
    g.gain.setValueAtTime(0.09, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.38)
  }

  public playCrowdCheer(): void {
    this.noiseBurst(1.1, 900, 0.12, 'bandpass')
  }

  public playMedalFanfare(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const chord = [523.25, 659.25, 783.99, 1046.5]
    chord.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(f, now + idx * 0.085)
      g.gain.setValueAtTime(0.001, now + idx * 0.085)
      g.gain.linearRampToValueAtTime(0.09, now + idx * 0.085 + 0.03)
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.085 + 0.65)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(now + idx * 0.085)
      osc.stop(now + idx * 0.085 + 0.68)
    })
    this.playCrowdCheer()
  }
}

export const olympicAudio = new OlympicAudio()
