import type { Server, Socket } from 'socket.io'
import type {
  ButtonSoccerGoalEvent,
  ButtonSoccerMatchState,
  ButtonSoccerPower,
  ButtonSoccerShotEvent,
  InternalRoom,
  RoomSnapshot,
  TeamId,
} from '../types.js'
import {
  ALL_POWERS,
  createInitialPowerCounts,
  createKickoffBoard,
  MAX_POWER_CHARGES,
  MAX_SHOT_SPEED,
  simulateShotToCompletion,
  spawnMidfieldOrb,
} from './buttonSoccerSim.js'

const TURN_CLOCK_MS = 20_000
const GOAL_PAUSE_MS = 2_100

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function sanitizePower(raw: unknown): ButtonSoccerPower | null {
  return ALL_POWERS.includes(raw as ButtonSoccerPower) ? (raw as ButtonSoccerPower) : null
}

export class ButtonSoccerMatchController {
  private io: Server
  private toSnapshot: (room: InternalRoom) => RoomSnapshot

  constructor(io: Server, toSnapshot: (room: InternalRoom) => RoomSnapshot) {
    this.io = io
    this.toSnapshot = toSnapshot
  }

  public clearTimers(room: InternalRoom): void {
    if (room.shotClockTimer) {
      clearTimeout(room.shotClockTimer)
      room.shotClockTimer = null
    }
    if (room.fallbackTimer) {
      clearTimeout(room.fallbackTimer)
      room.fallbackTimer = null
    }
    if (room.nextTurnTimer) {
      clearTimeout(room.nextTurnTimer)
      room.nextTurnTimer = null
    }
  }

  public startMatch(room: InternalRoom): void {
    this.clearTimers(room)
    room.status = 'playing'
    room.bsTurnIndexA = 0
    room.bsTurnIndexB = 0

    const board = createKickoffBoard()
    const starter = this.pickActivePlayer(room, 'A')

    const match: ButtonSoccerMatchState = {
      phase: 'aiming',
      targetGoals: room.roundsPerTeam || 3,
      scoreA: 0,
      scoreB: 0,
      turnNumber: 1,
      turnTeam: 'A',
      activePlayerId: starter.id,
      activePlayerName: starter.name,
      activePlayerCountry: starter.countryCode,
      turnClockMs: TURN_CLOCK_MS,
      turnStartedAt: Date.now(),
      caps: board.caps,
      ball: board.ball,
      powersA: createInitialPowerCounts(),
      powersB: createInitialPowerCounts(),
      frozenCapId: null,
      frozenForTeam: null,
      orb: null,
      lastScoredBy: null,
      lastShot: null,
      winnerTeam: null,
      seq: 1,
    }

    room.buttonSoccerMatch = match
    this.emitTurnStart(room)
  }

  private pickActivePlayer(room: InternalRoom, team: TeamId) {
    const list = room.players.filter((p) => p.team === team)
    if (list.length === 0) return room.players[0]
    const idx = team === 'A' ? room.bsTurnIndexA : room.bsTurnIndexB
    const player = list[idx % list.length]
    if (team === 'A') room.bsTurnIndexA = (idx + 1) % list.length
    else room.bsTurnIndexB = (idx + 1) % list.length
    return player
  }

  private emitTurnStart(room: InternalRoom): void {
    const match = room.buttonSoccerMatch
    if (!match) return
    if (room.shotClockTimer) {
      clearTimeout(room.shotClockTimer)
      room.shotClockTimer = null
    }

    match.phase = 'aiming'
    match.turnStartedAt = Date.now()
    const snap = this.toSnapshot(room)
    this.io.to(room.code).emit('room:state', snap)
    this.io.to(room.code).emit('bs:turn_start', snap.buttonSoccerMatch)

    const currentSeq = match.seq
    room.shotClockTimer = setTimeout(() => {
      if (
        room.buttonSoccerMatch?.phase === 'aiming' &&
        room.buttonSoccerMatch.seq === currentSeq
      ) {
        this.passTurn(room)
      }
    }, TURN_CLOCK_MS + 400)
  }

  private passTurn(room: InternalRoom, forcedTeam?: TeamId, nextFreezeCapId?: string | null): void {
    const match = room.buttonSoccerMatch
    if (!match) return
    const nextTeam: TeamId = forcedTeam ?? (match.turnTeam === 'A' ? 'B' : 'A')
    const active = this.pickActivePlayer(room, nextTeam)
    match.turnTeam = nextTeam
    match.turnNumber += 1
    match.activePlayerId = active.id
    match.activePlayerName = active.name
    match.activePlayerCountry = active.countryCode
    match.lastScoredBy = null
    match.seq += 1

    if (nextFreezeCapId) {
      match.frozenCapId = nextFreezeCapId
      match.frozenForTeam = nextTeam
    } else {
      match.frozenCapId = null
      match.frozenForTeam = null
    }

    // Spawna orbe coletável de poder no meio-campo a cada 2 turnos se não houver nenhum ativo
    if (!match.orb && match.turnNumber >= 2 && match.turnNumber % 2 === 0) {
      match.orb = spawnMidfieldOrb(match.caps, match.ball, match.seq)
    }

    this.emitTurnStart(room)
  }

  private grantComebackCharge(match: ButtonSoccerMatchState, team: TeamId): void {
    const bag = team === 'A' ? match.powersA : match.powersB
    const candidates = ALL_POWERS.filter((p) => bag[p] < MAX_POWER_CHARGES)
    if (candidates.length === 0) return
    const pick = candidates[Math.floor(Math.random() * candidates.length)]
    bag[pick] = Math.min(MAX_POWER_CHARGES, bag[pick] + 1)
  }

  public handleAim(
    room: InternalRoom,
    socket: Socket,
    playerId: string,
    payload: { capId?: string; pullX?: number; pullY?: number; power?: ButtonSoccerPower | null }
  ): void {
    const match = room.buttonSoccerMatch
    if (!match || match.phase !== 'aiming') return
    if (playerId !== match.activePlayerId) return

    const capId = String(payload?.capId ?? '')
    const pullX = clamp(Number(payload?.pullX) || 0, -220, 220)
    const pullY = clamp(Number(payload?.pullY) || 0, -220, 220)
    const power = sanitizePower(payload?.power)
    socket.to(room.code).volatile.emit('bs:aim', {
      shooterId: playerId,
      capId,
      pullX,
      pullY,
      power,
    })
  }

  public handleShoot(
    room: InternalRoom,
    _socket: Socket,
    playerId: string,
    payload: {
      seq?: number
      capId?: string
      vx?: number
      vy?: number
      power?: ButtonSoccerPower | null
    }
  ): void {
    const match = room.buttonSoccerMatch
    if (!match || match.phase !== 'aiming') return
    if (playerId !== match.activePlayerId) return
    if (typeof payload?.seq === 'number' && payload.seq !== match.seq) return

    const capId = String(payload?.capId ?? '')
    // Impede uso de botão congelado neste turno!
    if (match.frozenForTeam === match.turnTeam && match.frozenCapId === capId) return

    const cap = match.caps.find((c) => c.id === capId && c.team === match.turnTeam)
    if (!cap) return

    let vx = Number(payload?.vx) || 0
    let vy = Number(payload?.vy) || 0
    const spd = Math.hypot(vx, vy)
    if (spd < 40) return
    if (spd > MAX_SHOT_SPEED) {
      const k = MAX_SHOT_SPEED / spd
      vx *= k
      vy *= k
    }

    // Valida e consome carga de poder caso solicitado
    let power = sanitizePower(payload?.power)
    const teamBag = match.turnTeam === 'A' ? match.powersA : match.powersB
    if (power) {
      if ((teamBag[power] ?? 0) <= 0) {
        power = null
      } else {
        teamBag[power] -= 1
      }
    }

    if (room.shotClockTimer) {
      clearTimeout(room.shotClockTimer)
      room.shotClockTimer = null
    }

    const startCaps = match.caps.map((c) => ({ ...c, vx: 0, vy: 0 }))
    const startBall = { ...match.ball, vx: 0, vy: 0 }
    const shotOrb = match.orb ? { ...match.orb } : null

    const shot: ButtonSoccerShotEvent = {
      seq: match.seq,
      turnNumber: match.turnNumber,
      shooterId: playerId,
      shooterTeam: match.turnTeam,
      capId,
      vx,
      vy,
      power,
      orb: shotOrb,
      startCaps,
      startBall,
    }

    const sim = simulateShotToCompletion(
      startCaps,
      startBall,
      capId,
      vx,
      vy,
      match.turnTeam,
      power,
      shotOrb
    )

    if (sim.collectedOrb) {
      teamBag[sim.collectedOrb.power] = Math.min(
        MAX_POWER_CHARGES,
        (teamBag[sim.collectedOrb.power] ?? 0) + 1
      )
      match.orb = null
    }

    match.phase = 'simulating'
    match.lastShot = shot
    this.io.to(room.code).emit('bs:shot_fired', shot)
    this.io.to(room.code).emit('room:state', this.toSnapshot(room))

    const waitMs = clamp(sim.durationMs + 120, 450, 4600)
    room.nextTurnTimer = setTimeout(() => {
      if (!room.buttonSoccerMatch || room.buttonSoccerMatch.phase !== 'simulating') return

      if (sim.scoredBy) {
        if (sim.scoredBy === 'A') match.scoreA += 1
        else match.scoreB += 1

        match.lastScoredBy = sim.scoredBy
        const matchOver = match.scoreA >= match.targetGoals || match.scoreB >= match.targetGoals
        const winnerTeam: TeamId | null = matchOver
          ? match.scoreA >= match.targetGoals
            ? 'A'
            : 'B'
          : null

        const goalEvent: ButtonSoccerGoalEvent = {
          seq: match.seq,
          scoredBy: sim.scoredBy,
          scoreA: match.scoreA,
          scoreB: match.scoreB,
          matchOver,
          winnerTeam,
        }

        if (matchOver) {
          match.phase = 'finished'
          match.winnerTeam = winnerTeam
          match.caps = sim.finalCaps
          match.ball = sim.finalBall
          match.frozenCapId = null
          match.frozenForTeam = null
          room.status = 'finished'
          this.io.to(room.code).emit('bs:goal', goalEvent)
          this.io.to(room.code).emit('room:state', this.toSnapshot(room))
          return
        }

        match.phase = 'goal_pause'
        match.caps = sim.finalCaps
        match.ball = sim.finalBall
        match.frozenCapId = null
        match.frozenForTeam = null
        this.io.to(room.code).emit('bs:goal', goalEvent)
        this.io.to(room.code).emit('room:state', this.toSnapshot(room))

        room.nextTurnTimer = setTimeout(() => {
          if (!room.buttonSoccerMatch || room.buttonSoccerMatch.phase !== 'goal_pause') return
          const fresh = createKickoffBoard()
          match.caps = fresh.caps
          match.ball = fresh.ball
          // Quem sofreu o gol sai jogando e ganha +1 recarga de poder de virada!
          const kickoffTeam: TeamId = sim.scoredBy === 'A' ? 'B' : 'A'
          this.grantComebackCharge(match, kickoffTeam)
          this.passTurn(room, kickoffTeam, null)
        }, GOAL_PAUSE_MS)
        return
      }

      match.caps = sim.finalCaps
      match.ball = sim.finalBall
      this.passTurn(room, undefined, sim.frozenCapId)
    }, waitMs)
  }
}
