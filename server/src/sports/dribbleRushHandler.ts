import type { Server } from 'socket.io'
import type {
  DribbleRushInputPayload,
  DribbleRushMatchState,
  DribbleRushOutcome,
  DribbleRushPlayerState,
  InternalRoom,
  RoomSnapshot,
  TeamId,
} from '../types.js'
import { DR_GOAL_Y, DR_ROUND_CLOCK_MS, DR_W, stepDribbleRushServer } from './dribbleRushSim.js'

const TICK_MS = 33
const ROUND_PAUSE_MS = 2100

function getLabels(outcome: DribbleRushOutcome): { label: string; sublabel: string } {
  switch (outcome) {
    case 'goal':
      return { label: 'GOLAÇO!', sublabel: 'Entortou o marcador e mandou pra rede!' }
    case 'tackle':
      return { label: 'DESARMADO!', sublabel: 'Bote perfeito da defesa!' }
    case 'saved':
      return { label: 'DEFENDEU!', sublabel: 'O goleiro fechou o ângulo!' }
    case 'timeout':
      return { label: 'TEMPO ESGOTADO!', sublabel: 'O ataque enrolou demais!' }
    case 'miss':
    default:
      return { label: 'PRA FORA!', sublabel: 'Finalização sem direção!' }
  }
}

export class DribbleRushMatchController {
  private io: Server
  private toSnapshot: (room: InternalRoom) => RoomSnapshot
  private inputs = new Map<string, Record<string, DribbleRushInputPayload>>()

  constructor(io: Server, toSnapshot: (room: InternalRoom) => RoomSnapshot) {
    this.io = io
    this.toSnapshot = toSnapshot
  }

  public clearTimers(room: InternalRoom): void {
    if (room.realtimeTickTimer) {
      clearInterval(room.realtimeTickTimer)
      room.realtimeTickTimer = null
    }
    if (room.nextTurnTimer) {
      clearTimeout(room.nextTurnTimer)
      room.nextTurnTimer = null
    }
    this.inputs.delete(room.code)
  }

  private setupRound(room: InternalRoom, match: DribbleRushMatchState, roundIndex: number): void {
    const attackingTeam: TeamId = roundIndex % 2 === 0 ? 'A' : 'B'
    const defendingTeam: TeamId = attackingTeam === 'A' ? 'B' : 'A'
    const attackers = room.players.filter((p) => p.team === attackingTeam)
    const defenders = room.players.filter((p) => p.team === defendingTeam)

    const players: DribbleRushPlayerState[] = []
    attackers.forEach((p, idx) => {
      players.push({
        id: p.id,
        name: p.name,
        countryCode: p.countryCode,
        team: p.team,
        role: 'attacker',
        x: attackers.length === 1 ? DR_W * 0.5 : idx === 0 ? 220 : 420,
        y: 675,
        vx: 0,
        vy: 0,
        facingX: 0,
        facingY: -1,
        dashTimer: 0,
        dashCooldown: 0,
        tackleTimer: 0,
        tackleCooldown: 0,
        stunTimer: 0,
        hasBall: idx === 0,
      })
    })
    defenders.forEach((p, idx) => {
      players.push({
        id: p.id,
        name: p.name,
        countryCode: p.countryCode,
        team: p.team,
        role: 'defender',
        x: defenders.length === 1 ? DR_W * 0.5 : idx === 0 ? 235 : 405,
        y: 350,
        vx: 0,
        vy: 0,
        facingX: 0,
        facingY: 1,
        dashTimer: 0,
        dashCooldown: 0,
        tackleTimer: 0,
        tackleCooldown: 0,
        stunTimer: 0,
        hasBall: false,
      })
    })

    const owner = players.find((p) => p.hasBall)
    match.phase = 'playing'
    match.roundIndex = roundIndex
    match.turnNumber = roundIndex + 1
    match.totalRegularTurns = match.roundsPerTeam * 2
    match.isSuddenDeath = roundIndex >= match.totalRegularTurns
    match.attackingTeam = attackingTeam
    match.defendingTeam = defendingTeam
    match.timeLeftMs = DR_ROUND_CLOCK_MS
    match.keeper = { x: DR_W * 0.5, y: DR_GOAL_Y + 14, diveDir: 0 }
    match.ball = {
      x: owner ? owner.x : DR_W * 0.5,
      y: owner ? owner.y - 28 : 645,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      rot: 0,
      ownerId: owner?.id ?? null,
      shotActive: false,
    }
    match.players = players
    match.lastOutcome = null
    match.seq += 1
    this.inputs.set(room.code, {})
    this.io.to(room.code).emit('room:state', this.toSnapshot(room))
  }

  public startMatch(room: InternalRoom): void {
    this.clearTimers(room)
    room.status = 'playing'

    const roundsPerTeam = [3, 5, 7].includes(room.roundsPerTeam) ? room.roundsPerTeam : 5
    const match: DribbleRushMatchState = {
      phase: 'playing',
      roundsPerTeam,
      roundIndex: 0,
      turnNumber: 1,
      totalRegularTurns: roundsPerTeam * 2,
      isSuddenDeath: false,
      attackingTeam: 'A',
      defendingTeam: 'B',
      timeLeftMs: DR_ROUND_CLOCK_MS,
      scoreA: 0,
      scoreB: 0,
      historyA: [],
      historyB: [],
      keeper: { x: DR_W * 0.5, y: DR_GOAL_Y + 14, diveDir: 0 },
      ball: { x: DR_W * 0.5, y: 645, vx: 0, vy: 0, z: 0, vz: 0, rot: 0, ownerId: null, shotActive: false },
      players: [],
      lastOutcome: null,
      winnerTeam: null,
      seq: 1,
    }
    room.dribbleRushMatch = match
    this.setupRound(room, match, 0)

    let lastTs = Date.now()
    room.realtimeTickTimer = setInterval(() => {
      const m = room.dribbleRushMatch
      if (!m || m.phase === 'finished') {
        this.clearTimers(room)
        return
      }
      const now = Date.now()
      const dt = Math.min(0.05, Math.max(0.01, (now - lastTs) / 1000))
      lastTs = now

      if (m.phase === 'playing') {
        m.timeLeftMs = Math.max(0, m.timeLeftMs - dt * 1000)
        let outcome: DribbleRushOutcome | null = null
        if (m.timeLeftMs <= 0) outcome = 'timeout'
        else outcome = stepDribbleRushServer(dt, m, this.inputs.get(room.code) ?? {})

        if (outcome) {
          this.finalizeRound(room, m, outcome)
          return
        }
      }

      m.seq += 1
      this.io.to(room.code).volatile.emit('dr:state', m)
    }, TICK_MS)
  }

  private finalizeRound(room: InternalRoom, match: DribbleRushMatchState, outcome: DribbleRushOutcome): void {
    const isGoal = outcome === 'goal'
    if (match.attackingTeam === 'A') {
      match.historyA.push(outcome)
      if (isGoal) match.scoreA += 1
    } else {
      match.historyB.push(outcome)
      if (isGoal) match.scoreB += 1
    }

    const { label, sublabel } = getLabels(outcome)
    match.lastOutcome = { outcome, label, sublabel, isGoal }
    match.phase = 'round_result'
    match.seq += 1

    const { matchOver, winnerTeam } = this.evaluateOutcome(match)
    if (matchOver) {
      match.phase = 'finished'
      match.winnerTeam = winnerTeam
      room.status = 'finished'
      this.clearTimers(room)
      this.io.to(room.code).emit('room:state', this.toSnapshot(room))
      this.io.to(room.code).emit('dr:state', match)
      return
    }

    this.io.to(room.code).emit('room:state', this.toSnapshot(room))
    this.io.to(room.code).emit('dr:state', match)

    const nextIdx = match.roundIndex + 1
    room.nextTurnTimer = setTimeout(() => {
      if (!room.dribbleRushMatch || room.dribbleRushMatch.phase !== 'round_result') return
      this.setupRound(room, room.dribbleRushMatch, nextIdx)
    }, ROUND_PAUSE_MS)
  }

  private evaluateOutcome(match: DribbleRushMatchState): { matchOver: boolean; winnerTeam: TeamId | null } {
    const a = match.historyA.length
    const b = match.historyB.length
    const t = match.roundsPerTeam

    if (a <= t && b <= t) {
      const remA = Math.max(0, t - a)
      const remB = Math.max(0, t - b)
      if (match.scoreA > match.scoreB + remB) return { matchOver: true, winnerTeam: 'A' }
      if (match.scoreB > match.scoreA + remA) return { matchOver: true, winnerTeam: 'B' }
      if (a === t && b === t && match.scoreA !== match.scoreB) {
        return { matchOver: true, winnerTeam: match.scoreA > match.scoreB ? 'A' : 'B' }
      }
      return { matchOver: false, winnerTeam: null }
    }
    if (a === b && match.scoreA !== match.scoreB) {
      return { matchOver: true, winnerTeam: match.scoreA > match.scoreB ? 'A' : 'B' }
    }
    return { matchOver: false, winnerTeam: null }
  }

  public handleInput(room: InternalRoom, playerId: string, payload: DribbleRushInputPayload): void {
    const map = this.inputs.get(room.code)
    if (!map) return
    map[playerId] = {
      dx: Math.max(-1, Math.min(1, Number(payload?.dx) || 0)),
      dy: Math.max(-1, Math.min(1, Number(payload?.dy) || 0)),
      dash: Boolean(payload?.dash),
      shoot: Boolean(payload?.shoot),
    }
  }
}
