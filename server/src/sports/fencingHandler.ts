import type { Server } from 'socket.io'
import type {
  FencingLiveFighterState,
  FencingOnlineAction,
  FencingOnlineClash,
  FencingOnlineOutcome,
  FencingWindupEvent,
  FencingWindupState,
  InternalRoom,
  RoomSnapshot,
  TeamId,
} from '../types.js'

const PISTE_HALF = 7.0
const ENGARDE_X = 2.0
const LUNGE_REACH = 3.35
const FEINT_REACH = 3.15
const STEP_DIST = 0.85
const MIN_GAP = 1.15

const ONLINE_LUNGE_WINDUP_MS = 520
const ONLINE_FEINT_WINDUP_MS = 580
const PARRY_ACTIVE_MS = 380
const RECOVERY_MS = 520
const FEINT_RECOVERY_MS = 480
const PARRY_RECOVERY_MS = 360

const ENGARDE_MS = 1050
const CLASH_PAUSE_MS = 1850

// Revezamento clássico 2×2: todos lutam contra todos!
const RELAY_PAIRS_2V2: Array<[number, number]> = [
  [0, 0],
  [1, 1],
  [0, 1],
  [1, 0],
]

function resetFighterState(fs: FencingLiveFighterState): void {
  if (fs.timer) {
    clearTimeout(fs.timer)
    fs.timer = null
  }
  fs.state = 'idle'
  fs.startedAt = 0
  fs.durationMs = 0
}

const DODGE_DIST = STEP_DIST * 2
const DODGE_COOLDOWN_MS = 900

export class FencingMatchController {
  private dodgeAt = new WeakMap<InternalRoom, { A: number; B: number }>()
  private io: Server
  private toSnapshot: (room: InternalRoom) => RoomSnapshot

  constructor(io: Server, toSnapshot: (room: InternalRoom) => RoomSnapshot) {
    this.io = io
    this.toSnapshot = toSnapshot
  }

  public clearTimers(room: InternalRoom): void {
    if (room.shotClockTimer) { clearTimeout(room.shotClockTimer); room.shotClockTimer = null }
    if (room.fallbackTimer) { clearTimeout(room.fallbackTimer); room.fallbackTimer = null }
    if (room.nextTurnTimer) { clearTimeout(room.nextTurnTimer); room.nextTurnTimer = null }
    resetFighterState(room.feStateA)
    resetFighterState(room.feStateB)
  }

  private getPairForLeg(room: InternalRoom, legIndex: number) {
    const teamA = room.players.filter((p) => p.team === 'A')
    const teamB = room.players.filter((p) => p.team === 'B')
    if (teamA.length === 1 || teamB.length === 1) {
      return { fA: teamA[0], fB: teamB[0] }
    }
    const [ia, ib] = RELAY_PAIRS_2V2[legIndex % RELAY_PAIRS_2V2.length]
    return { fA: teamA[ia % teamA.length], fB: teamB[ib % teamB.length] }
  }

  private getFighterState(room: InternalRoom, side: TeamId): FencingLiveFighterState {
    return side === 'A' ? room.feStateA : room.feStateB
  }

  private setFighterState(
    room: InternalRoom,
    side: TeamId,
    state: FencingWindupState,
    durationMs: number,
    onExpire?: () => void
  ): void {
    const fs = this.getFighterState(room, side)
    if (fs.timer) {
      clearTimeout(fs.timer)
      fs.timer = null
    }
    fs.state = state
    fs.startedAt = Date.now()
    fs.durationMs = durationMs

    const ev: FencingWindupEvent = {
      side,
      state,
      durationMs,
      seq: ++room.feWindupSeq,
    }
    this.io.to(room.code).emit('fe:windup', ev)

    if (durationMs > 0 && onExpire) {
      fs.timer = setTimeout(() => {
        fs.timer = null
        onExpire()
      }, durationMs)
    }
  }

  private enterRecovery(room: InternalRoom, side: TeamId, durationMs: number): void {
    const m = room.fencingMatch
    if (!m || m.phase !== 'fighting') return
    this.setFighterState(room, side, 'vulnerable', durationMs, () => {
      const cur = room.fencingMatch
      if (!cur || cur.phase !== 'fighting') return
      this.setFighterState(room, side, 'idle', 0)
    })
  }

  public startMatch(room: InternalRoom): void {
    this.clearTimers(room)
    room.status = 'playing'
    room.feClashSeq = 0
    room.feWindupSeq = 0

    const targetTouches = [5, 10, 15].includes(room.roundsPerTeam) ? room.roundsPerTeam : room.mode === '2v2' ? 10 : 5
    const { fA, fB } = this.getPairForLeg(room, 0)

    room.fencingMatch = {
      phase: 'engarde',
      targetTouches,
      scoreA: 0,
      scoreB: 0,
      xA: -ENGARDE_X,
      xB: ENGARDE_X,
      activeAId: fA.id,
      activeAName: fA.name,
      activeACountry: fA.countryCode,
      activeBId: fB.id,
      activeBName: fB.name,
      activeBCountry: fB.countryCode,
      legIndex: 0,
      lampA: 'off',
      lampB: 'off',
      lastClash: null,
      winnerTeam: null,
    }

    this.io.to(room.code).emit('room:state', this.toSnapshot(room))
    this.scheduleFightStart(room)
  }

  private scheduleFightStart(room: InternalRoom): void {
    if (room.nextTurnTimer) clearTimeout(room.nextTurnTimer)
    room.nextTurnTimer = setTimeout(() => {
      const m = room.fencingMatch
      if (!m || room.status !== 'playing') return
      m.phase = 'fighting'
      m.lampA = 'off'
      m.lampB = 'off'
      resetFighterState(room.feStateA)
      resetFighterState(room.feStateB)
      this.io.to(room.code).emit('room:state', this.toSnapshot(room))
    }, ENGARDE_MS)
  }

  public handleStep(room: InternalRoom, playerId: string, dir: -1 | 1): void {
    const m = room.fencingMatch
    if (!m || m.phase !== 'fighting') return
    const safeDir: -1 | 1 = dir < 0 ? -1 : 1

    if (playerId === m.activeAId) {
      if (room.feStateA.state !== 'idle') return
      const next = m.xA + safeDir * STEP_DIST
      if (next < -PISTE_HALF) {
        this.awardOob(room, 'B', 'A')
        return
      }
      m.xA = Math.min(m.xB - MIN_GAP, next)
    } else if (playerId === m.activeBId) {
      if (room.feStateB.state !== 'idle') return
      // Para o Time B (direita), "Avançar" (+1) move para a esquerda (-X)!
      const next = m.xB - safeDir * STEP_DIST
      if (next > PISTE_HALF) {
        this.awardOob(room, 'A', 'B')
        return
      }
      m.xB = Math.max(m.xA + MIN_GAP, next)
    } else {
      return
    }

    this.io.to(room.code).emit('fe:pos', { xA: m.xA, xB: m.xB })
  }

  public handleDodge(room: InternalRoom, playerId: string): void {
    const m = room.fencingMatch
    if (!m || m.phase !== 'fighting') return
    let side: TeamId
    if (playerId === m.activeAId) side = 'A'
    else if (playerId === m.activeBId) side = 'B'
    else return
    if (this.getFighterState(room, side).state !== 'idle') return

    const marks = this.dodgeAt.get(room) ?? { A: 0, B: 0 }
    const now = Date.now()
    if (now < marks[side]) return
    marks[side] = now + DODGE_COOLDOWN_MS
    this.dodgeAt.set(room, marks)

    if (side === 'A') m.xA = Math.max(-PISTE_HALF + 0.3, m.xA - DODGE_DIST)
    else m.xB = Math.min(PISTE_HALF - 0.3, m.xB + DODGE_DIST)
    this.io.to(room.code).emit('fe:pos', { xA: m.xA, xB: m.xB })
  }

  public handleAction(room: InternalRoom, playerId: string, action: FencingOnlineAction): void {
    const m = room.fencingMatch
    if (!m || m.phase !== 'fighting') return
    const valid: FencingOnlineAction[] = ['lunge', 'parry', 'feint']
    if (!valid.includes(action)) return

    let side: TeamId
    if (playerId === m.activeAId) side = 'A'
    else if (playerId === m.activeBId) side = 'B'
    else return

    const opp: TeamId = side === 'A' ? 'B' : 'A'
    const myFs = this.getFighterState(room, side)
    const oppFs = this.getFighterState(room, opp)

    // Lutador precisa estar livre (idle) para iniciar ação ou reação de reflexo
    if (myFs.state !== 'idle') return

    const dist = Math.abs(m.xB - m.xA)
    const oppState = oppFs.state

    // === 1. REAÇÕES IMEDIATAS DE REFLEXO ===
    if (action === 'parry') {
      if (oppState === 'windup_lunge' && dist <= LUNGE_REACH + 0.35) {
        this.scoreOutcome(room, side, 'riposte', 'APAROU & RIPOSTE!', 'Reflexo perfeito!', true)
        return
      }
      if (oppState === 'windup_feint' && dist <= FEINT_REACH) {
        this.scoreOutcome(room, opp, 'guard_break', 'QUEBROU A GUARDA!', 'Caiu na finta!', true)
        return
      }
      // Levanta escudo ciano por 380ms -> se não receber ataque, entra em recuperação!
      this.setFighterState(room, side, 'parry', PARRY_ACTIVE_MS, () => {
        const cur = room.fencingMatch
        if (!cur || cur.phase !== 'fighting') return
        this.enterRecovery(room, side, PARRY_RECOVERY_MS)
      })
      return
    }

    if (action === 'lunge') {
      if (oppState === 'vulnerable' && dist <= LUNGE_REACH) {
        this.scoreOutcome(room, side, 'touch', 'TOQUE!', 'Puniu o erro!', false, 'lunge', null)
        return
      }
      if (oppState === 'windup_feint' && dist <= LUNGE_REACH) {
        this.scoreOutcome(room, side, 'touch', 'ESTOCADA!', 'Reflexo! Cortou a finta!', true, 'lunge', 'feint')
        return
      }
      if (oppState === 'windup_lunge' && dist <= LUNGE_REACH) {
        this.scoreDoubleTouch(room)
        return
      }
      if (oppState === 'parry' && dist <= LUNGE_REACH + 0.35) {
        this.scoreOutcome(room, opp, 'riposte', 'APAROU & RIPOSTE!', 'Contra-ataque perfeito!', true)
        return
      }

      // Entra em windup de ESTOCADA (520ms) com brilho vermelho visível para o rival!
      this.setFighterState(room, side, 'windup_lunge', ONLINE_LUNGE_WINDUP_MS, () => {
        this.resolveAttackImpact(room, side, 'lunge')
      })
      return
    }

    if (action === 'feint') {
      if (oppState === 'vulnerable' && dist <= FEINT_REACH) {
        this.scoreOutcome(room, side, 'touch', 'TOQUE!', 'Puniu o erro!', false, 'feint', null)
        return
      }
      if (oppState === 'parry' && dist <= FEINT_REACH) {
        this.scoreOutcome(room, side, 'guard_break', 'QUEBROU A GUARDA!', 'Finta perfeita!', true, 'feint', 'parry')
        return
      }

      // Entra em windup de FINTA (580ms) com brilho roxo visível para o rival!
      this.setFighterState(room, side, 'windup_feint', ONLINE_FEINT_WINDUP_MS, () => {
        this.resolveAttackImpact(room, side, 'feint')
      })
    }
  }

  private resolveAttackImpact(room: InternalRoom, side: TeamId, attack: 'lunge' | 'feint'): void {
    const m = room.fencingMatch
    if (!m || m.phase !== 'fighting') return
    const opp: TeamId = side === 'A' ? 'B' : 'A'
    const oppState = this.getFighterState(room, opp).state
    const dist = Math.abs(m.xB - m.xA)
    const maxReach = attack === 'lunge' ? LUNGE_REACH : FEINT_REACH

    if (attack === 'lunge') {
      if (oppState === 'parry' && dist <= LUNGE_REACH + 0.35) {
        this.scoreOutcome(room, opp, 'riposte', 'APAROU & RIPOSTE!', 'Escudo perfeito!', true)
        return
      }
      if (dist <= maxReach) {
        this.scoreOutcome(room, side, 'touch', 'TOQUE!', 'Estocada direta!', false, 'lunge', null)
        return
      }
      // Rival esquivou recuando -> atacante fica ! ABERTO !
      this.emitWhiff(room, side, 'lunge', 'NO VAZIO!', 'Rival esquivou! ! ABERTO !')
      this.enterRecovery(room, side, RECOVERY_MS)
      return
    }

    // Feint impact
    if (oppState === 'parry' && dist <= FEINT_REACH) {
      this.scoreOutcome(room, side, 'guard_break', 'QUEBROU A GUARDA!', 'Finta genial!', true, 'feint', 'parry')
      return
    }
    if (dist <= maxReach) {
      this.scoreOutcome(room, side, 'touch', 'TOQUE!', 'Ataque enganoso!', false, 'feint', null)
      return
    }
    this.emitWhiff(room, side, 'feint', 'NO VAZIO!', 'Rival esquivou! ! ABERTO !')
    this.enterRecovery(room, side, FEINT_RECOVERY_MS)
  }

  private emitWhiff(
    room: InternalRoom,
    side: TeamId,
    action: FencingOnlineAction,
    label: string,
    sublabel: string
  ): void {
    const m = room.fencingMatch
    if (!m) return
    const clash: FencingOnlineClash = {
      seq: ++room.feClashSeq,
      actA: side === 'A' ? action : null,
      actB: side === 'B' ? action : null,
      outcome: 'whiff',
      addA: 0,
      addB: 0,
      label,
      sublabel,
      lampA: 'off',
      lampB: 'off',
      isSpark: false,
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      xA: m.xA,
      xB: m.xB,
      matchOver: false,
      winnerTeam: null,
      legRotated: false,
    }
    m.lastClash = clash
    this.io.to(room.code).emit('fe:clash', clash)
  }

  private scoreDoubleTouch(room: InternalRoom): void {
    const m = room.fencingMatch
    if (!m) return
    this.clearTimers(room)
    m.scoreA += 1
    m.scoreB += 1
    m.lampA = 'green'
    m.lampB = 'red'
    this.finishTouch(room, {
      seq: ++room.feClashSeq,
      actA: 'lunge',
      actB: 'lunge',
      outcome: 'double_touch',
      addA: 1,
      addB: 1,
      label: 'TOQUE DUPLO!',
      sublabel: '+1 para cada lado!',
      lampA: 'green',
      lampB: 'red',
      isSpark: true,
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      xA: m.xA,
      xB: m.xB,
      matchOver: false,
      winnerTeam: null,
      legRotated: false,
    })
  }

  private scoreOutcome(
    room: InternalRoom,
    scoringTeam: TeamId,
    kind: 'touch' | 'riposte' | 'guard_break',
    label: string,
    sublabel: string,
    isSpark: boolean,
    scorerAct?: FencingOnlineAction,
    loserAct?: FencingOnlineAction | null
  ): void {
    const m = room.fencingMatch
    if (!m) return
    this.clearTimers(room)

    const addA = scoringTeam === 'A' ? 1 : 0
    const addB = scoringTeam === 'B' ? 1 : 0
    m.scoreA += addA
    m.scoreB += addB

    const lampA: 'green' | 'white' | 'off' =
      scoringTeam === 'A' ? 'green' : kind === 'riposte' ? 'white' : 'off'
    const lampB: 'red' | 'white' | 'off' =
      scoringTeam === 'B' ? 'red' : kind === 'riposte' ? 'white' : 'off'
    m.lampA = lampA
    m.lampB = lampB

    const outcome: FencingOnlineOutcome =
      kind === 'riposte'
        ? scoringTeam === 'A' ? 'riposte_a' : 'riposte_b'
        : kind === 'guard_break'
        ? scoringTeam === 'A' ? 'guard_break_a' : 'guard_break_b'
        : scoringTeam === 'A' ? 'touch_a' : 'touch_b'

    const defaultScorerAct: FencingOnlineAction =
      kind === 'riposte' ? 'parry' : kind === 'guard_break' ? 'feint' : 'lunge'
    const defaultLoserAct: FencingOnlineAction | null =
      kind === 'riposte' ? 'lunge' : kind === 'guard_break' ? 'parry' : null

    const actS = scorerAct ?? defaultScorerAct
    const actL = loserAct !== undefined ? loserAct : defaultLoserAct

    this.finishTouch(room, {
      seq: ++room.feClashSeq,
      actA: scoringTeam === 'A' ? actS : actL,
      actB: scoringTeam === 'B' ? actS : actL,
      outcome,
      addA,
      addB,
      label,
      sublabel,
      lampA,
      lampB,
      isSpark,
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      xA: m.xA,
      xB: m.xB,
      matchOver: false,
      winnerTeam: null,
      legRotated: false,
    })
  }

  private awardOob(room: InternalRoom, scoringTeam: TeamId, steppedOut: TeamId): void {
    const m = room.fencingMatch
    if (!m) return
    this.clearTimers(room)
    const addA = scoringTeam === 'A' ? 1 : 0
    const addB = scoringTeam === 'B' ? 1 : 0
    m.scoreA += addA
    m.scoreB += addB
    m.lampA = scoringTeam === 'A' ? 'green' : 'off'
    m.lampB = scoringTeam === 'B' ? 'red' : 'off'
    this.finishTouch(room, {
      seq: ++room.feClashSeq,
      actA: null,
      actB: null,
      outcome: steppedOut === 'A' ? 'oob_b' : 'oob_a',
      addA,
      addB,
      label: 'SAÍDA DE PISTA!',
      sublabel: `Ponto para o Time ${scoringTeam}!`,
      lampA: m.lampA,
      lampB: m.lampB,
      isSpark: false,
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      xA: m.xA,
      xB: m.xB,
      matchOver: false,
      winnerTeam: null,
      legRotated: false,
    })
  }

  private finishTouch(room: InternalRoom, clash: FencingOnlineClash): void {
    const m = room.fencingMatch
    if (!m) return
    this.clearTimers(room)

    const aWins = m.scoreA >= m.targetTouches && m.scoreA > m.scoreB
    const bWins = m.scoreB >= m.targetTouches && m.scoreB > m.scoreA
    const matchOver = aWins || bWins
    const winnerTeam: TeamId | null = aWins ? 'A' : bWins ? 'B' : null

    // Revezamento 2×2: troca dupla a cada 2 toques totais!
    const totalTouches = m.scoreA + m.scoreB
    const nextLeg = room.mode === '2v2' ? Math.floor(totalTouches / 2) : 0
    const legRotated = !matchOver && room.mode === '2v2' && nextLeg !== m.legIndex

    clash.matchOver = matchOver
    clash.winnerTeam = winnerTeam
    clash.legRotated = legRotated
    m.lastClash = clash

    this.io.to(room.code).emit('fe:clash', clash)

    if (matchOver) {
      m.phase = 'finished'
      m.winnerTeam = winnerTeam
      room.status = 'finished'
      this.io.to(room.code).emit('room:state', this.toSnapshot(room))
      return
    }

    m.phase = 'clash_pause'
    this.io.to(room.code).emit('room:state', this.toSnapshot(room))

    room.nextTurnTimer = setTimeout(() => {
      const cur = room.fencingMatch
      if (!cur || room.status !== 'playing') return
      if (legRotated) {
        cur.legIndex = nextLeg
        const { fA, fB } = this.getPairForLeg(room, nextLeg)
        cur.activeAId = fA.id
        cur.activeAName = fA.name
        cur.activeACountry = fA.countryCode
        cur.activeBId = fB.id
        cur.activeBName = fB.name
        cur.activeBCountry = fB.countryCode
      }
      cur.xA = -ENGARDE_X
      cur.xB = ENGARDE_X
      cur.lampA = 'off'
      cur.lampB = 'off'
      cur.phase = 'engarde'
      this.io.to(room.code).emit('room:state', this.toSnapshot(room))
      this.scheduleFightStart(room)
    }, CLASH_PAUSE_MS)
  }
}
