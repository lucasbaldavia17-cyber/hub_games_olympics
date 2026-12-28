class FencingAudio {
  private ctx: AudioContext | null = null
  private muted = false

  public setMuted(m: boolean): void {
    this.muted = m
  }

  public unlock(): void {
    if (typeof window === 'undefined') return
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AC) this.ctx = new AC()
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
  }

  private getCtx(): AudioContext | null {
    if (this.muted) return null
    if (!this.ctx) this.unlock()
    return this.ctx
  }

  public playClang(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    // Som metálico de lâminas de aço cruzando
    for (const [freq, peak, dur] of [
      [1840, 0.14, 0.28],
      [2790, 0.1, 0.22],
      [4120, 0.08, 0.16],
    ] as const) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now)
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + dur)
      g.gain.setValueAtTime(peak, now)
      g.gain.exponentialRampToValueAtTime(0.001, now + dur)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + dur + 0.01)
    }
  }

  public playSwish(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.12), ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length)
    const src = ctx.createBufferSource()
    src.buffer = buf
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(1400, now)
    filter.frequency.exponentialRampToValueAtTime(3400, now + 0.1)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.14, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
    src.connect(filter)
    filter.connect(g)
    g.connect(ctx.destination)
    src.start(now)
  }

  public playTouchBeep(isDouble = false): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(isDouble ? 880 : 1240, now)
    g.gain.setValueAtTime(0.08, now)
    g.gain.setValueAtTime(0.08, now + 0.28)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.38)
  }

  public playEnGarde(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(520, now)
    osc.frequency.setValueAtTime(780, now + 0.08)
    g.gain.setValueAtTime(0.08, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.22)
  }

  public playTelegraphLunge(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    // Brilho metálico ascendente (SHING!) — alerta de ESTOCADA
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(920, now)
    osc.frequency.exponentialRampToValueAtTime(2480, now + 0.14)
    g.gain.setValueAtTime(0.06, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19)
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.setValueAtTime(1100, now)
    osc.connect(filter)
    filter.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.21)
  }

  public playTelegraphFeint(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    // WHOOSH-TINK curvo — alerta de FINTA
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(640, now)
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.08)
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.18)
    g.gain.setValueAtTime(0.09, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.25)
  }

  public playVictory(): void {
    const ctx = this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    ;[523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(f, now + idx * 0.09)
      g.gain.setValueAtTime(0.11, now + idx * 0.09)
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.45)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(now + idx * 0.09)
      osc.stop(now + idx * 0.09 + 0.46)
    })
  }
}

export const fencingAudio = new FencingAudio()
