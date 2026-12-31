import type { Server, Socket } from 'socket.io'
import type {
  InternalRoom,
  PenaltyMatchState,
  PenaltyOutcome,
  PenaltyResolvePayload,
  PenaltyRoundResult,
  PenaltyRoundSetup,
  PenaltyShotPayload,
  PenaltyStyle,
  RoomSnapshot,
  SkyTheme,
  TeamId,
} from '../types.js'

const GOAL_HALF_W = 3.66
const GOAL_HEIGHT = 2.44
const SHOT_CLOCK_MS = 22000
const FLYING_FALLBACK_MS = 5500
const NEXT_TURN_DELAY_MS = 2600

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function getPenaltyLabels(
  outcome: PenaltyOutcome,
  style: PenaltyStyle,
  isTopCorner: boolean,
  speedKmh: number
): { label: string; sublabel: string } {
  switch (outcome) {
    case 'goal':
      if (style === 'panenka') return { label: 'CAVADINHA!', sublabel: `Frieza absurda! • ${speedKmh} km/h` }
      if (isTopCorner) return { label: 'NA GAVETA!', sublabel: `Pênalti perfeito • ${speedKmh} km/h` }
      if (style === 'power') return { label: 'BOMBA NA REDE!', sublabel: `Chute indefensável • ${speedKmh} km/h` }
      return { label: 'GOL DE PÊNALTI!', sublabel: `Fundo da rede • ${speedKmh} km/h` }
    case 'saved_catch':
      return { label: 'ENCAIXOU!', sublabel: 'Muralha no gol! Segurou firme!' }
    case 'saved_parry':
      return { label: 'DEFENDEU!', sublabel: 'Espalmou na ponta da luva!' }
    case 'post':
      return { label: 'NA TRAVE!', sublabel: 'Explodiu no ferro!' }
    case 'timeout':
      return { label: 'TEMPO ESGOTADO!', sublabel: 'O batedor perdeu a cobrança!' }
    case 'miss':
    default:
      return { label: 'PRA FORA!', sublabel: 'Isolou a cobrança!' }
  }
}

export class PenaltyMatchController {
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
    room.turnIndex = 0
    room.status = 'playing'

    const match: PenaltyMatchState = {
      phase: 'aiming',
      roundsPerTeam: room.roundsPerTeam,
      scoreA: 0,
      scoreB: 0,
      historyA: [],
      historyB: [],
      currentRound: null,
      lastShot: null,
      lastResult: null,
      winnerTeam: null,
    }
    room.penaltyMatch = match
    this.startRound(room)
  }

  private generateRoundSetup(room: InternalRoom, turnIndex: number): PenaltyRoundSetup {
    const teamA = room.players.filter((p) => p.team === 'A')
    const teamB = room.players.filter((p) => p.team === 'B')

    const pairIdx = Math.floor(turnIndex / 2)
    const isTeamAKicking = turnIndex % 2 === 0
    const slotA = pairIdx % teamA.length
    const slotB = pairIdx % teamB.length

    const kicker = isTeamAKicking ? teamA[slotA] : teamB[slotB]
    const keeper = isTeamAKicking ? teamB[slotB] : teamA[slotA]
    const kickingTeam: TeamId = isTeamAKicking ? 'A' : 'B'
    const defendingTeam: TeamId = isTeamAKicking ? 'B' : 'A'

    const totalRegularTurns = room.roundsPerTeam * 2
    const isSuddenDeath = turnIndex >= totalRegularTurns
    const skyThemes: SkyTheme[] = ['night', 'sunset', 'twilight', 'night']
    const skyTheme = skyThemes[pairIdx % skyThemes.length]

    return {
      roundIndex: turnIndex,
      turnNumber: turnIndex + 1,
      totalRegularTurns,
      isSuddenDeath,
      kickingTeam,
      defendingTeam,
      kickerId: kicker.id,
      kickerName: kicker.name,
      kickerCountry: kicker.countryCode,
      keeperId: keeper.id,
      keeperName: keeper.name,
      keeperCountry: keeper.countryCode,
      skyTheme,
      shotClockMs: SHOT_CLOCK_MS,
      startedAt: Date.now(),
    }
  }

  private startRound(room: InternalRoom): void {
    const match = room.penaltyMatch
    if (!match) return
    this.clearTimers(room)

    const round = this.generateRoundSetup(room, room.turnIndex)
    match.phase = 'aiming'
    match.currentRound = round
    match.lastShot = null
    match.lastResult = null

    this.io.to(room.code).emit('room:state', this.toSnapshot(room))
    this.io.to(room.code).emit('pen:round_start', round)

    room.shotClockTimer = setTimeout(() => {
      if (
        room.penaltyMatch?.phase === 'aiming' &&
        room.penaltyMatch.currentRound?.roundIndex === round.roundIndex
      ) {
        this.finalizeRound(room, 'timeout', 0, 1.15, false)
      }
    }, SHOT_CLOCK_MS + 400)
  }

  public handleGloveMove(
    room: InternalRoom,
    socket: Socket,
    playerId: string,
    payload: { gx: number; gy: number }
  ): void {
    const match = room.penaltyMatch
    const round = match?.currentRound
    if (!match || !round) return
    if (match.phase !== 'aiming' && match.phase !== 'flying') return
    if (playerId !== round.keeperId) return

    const gx = clamp(Number(payload?.gx) || 0, -GOAL_HALF_W, GOAL_HALF_W)
    const gy = clamp(Number(payload?.gy) || 1.15, 0.2, GOAL_HEIGHT)
    socket.to(room.code).volatile.emit('pen:glove_update', { gx, gy })
  }

  public handleShoot(
    room: InternalRoom,
    _socket: Socket,
    playerId: string,
    payload: PenaltyShotPayload
  ): void {
    const match = room.penaltyMatch
    const round = match?.currentRound
    if (!match || !round) return
    if (match.phase !== 'aiming') return
    if (playerId !== round.kickerId) return
    if (payload?.roundIndex !== round.roundIndex) return

    if (room.shotClockTimer) {
      clearTimeout(room.shotClockTimer)
      room.shotClockTimer = null
    }

    const validStyles: PenaltyStyle[] = ['placed', 'power', 'panenka']
    const style: PenaltyStyle = validStyles.includes(payload.style) ? payload.style : 'placed'

    const sanitized: PenaltyShotPayload = {
      roundIndex: round.roundIndex,
      style,
      targetX: clamp(Number(payload.targetX) || 0, -GOAL_HALF_W - 1.5, GOAL_HALF_W + 1.5),
      targetY: clamp(Number(payload.targetY) || 1.2, 0.1, GOAL_HEIGHT + 1.8),
      vel: {
        x: clamp(Number(payload.vel?.x) || 0, -35, 35),
        y: clamp(Number(payload.vel?.y) || 0, -10, 30),
        z: clamp(Number(payload.vel?.z) || -22, -45, -6),
      },
      speedKmh: clamp(Math.round(Number(payload.speedKmh) || 95), 45, 165),
      accuracy: clamp(Number(payload.accuracy) || 0.7, 0, 1),
    }

    match.phase = 'flying'
    match.lastShot = sanitized
    this.io.to(room.code).emit('pen:shot_fired', sanitized)
    this.io.to(room.code).emit('room:state', this.toSnapshot(room))

    room.fallbackTimer = setTimeout(() => {
      if (
        room.penaltyMatch?.phase === 'flying' &&
        room.penaltyMatch.currentRound?.roundIndex === round.roundIndex
      ) {
        this.finalizeRound(room, 'miss', 0, 1.15, false)
      }
    }, FLYING_FALLBACK_MS)
  }

  public handleResolveShot(
    room: InternalRoom,
    _socket: Socket,
    playerId: string,
    payload: PenaltyResolvePayload
  ): void {
    const match = room.penaltyMatch
    const round = match?.currentRound
    if (!match || !round) return
    if (match.phase !== 'flying') return
    if (payload?.roundIndex !== round.roundIndex) return

    const isKeeper = playerId === round.keeperId
    const isKickerFallback = playerId === round.kickerId && payload.fallback === true
    if (!isKeeper && !isKickerFallback) return

    const validOutcomes: PenaltyOutcome[] = [
      'goal',
      'saved_catch',
      'saved_parry',
      'post',
      'miss',
      'timeout',
    ]
    const outcome: PenaltyOutcome = validOutcomes.includes(payload.outcome) ? payload.outcome : 'miss'
    const gx = clamp(Number(payload.gloveX) || 0, -GOAL_HALF_W, GOAL_HALF_W)
    const gy = clamp(Number(payload.gloveY) || 1.15, 0.2, GOAL_HEIGHT)

    this.finalizeRound(room, outcome, gx, gy, Boolean(payload.isTopCorner))
  }

  private finalizeRound(
    room: InternalRoom,
    outcome: PenaltyOutcome,
    gloveX: number,
    gloveY: number,
    isTopCorner: boolean
  ): void {
    const match = room.penaltyMatch
    const round = match?.currentRound
    if (!match || !round) return

    this.clearTimers(room)
    match.phase = 'result'

    const isGoal = outcome === 'goal'
    if (round.kickingTeam === 'A') {
      match.historyA.push(outcome)
      if (isGoal) match.scoreA++
    } else {
      match.historyB.push(outcome)
      if (isGoal) match.scoreB++
    }

    const { matchOver, winnerTeam } = this.evaluateMatchOutcome(match)
    const speedKmh = match.lastShot?.speedKmh ?? 0
    const style = match.lastShot?.style ?? 'placed'
    const { label, sublabel } = getPenaltyLabels(outcome, style, isTopCorner, speedKmh)

    const result: PenaltyRoundResult = {
      roundIndex: round.roundIndex,
      kickingTeam: round.kickingTeam,
      kickerId: round.kickerId,
      keeperId: round.keeperId,
      outcome,
      isGoal,
      label,
      sublabel,
      speedKmh,
      style,
      gloveX,
      gloveY,
      isTopCorner,
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      historyA: [...match.historyA],
      historyB: [...match.historyB],
      matchOver,
      winnerTeam,
    }

    match.lastResult = result
    this.io.to(room.code).emit('pen:round_result', result)

    if (matchOver) {
      match.phase = 'finished'
      match.winnerTeam = winnerTeam
      room.status = 'finished'
      this.io.to(room.code).emit('room:state', this.toSnapshot(room))
      return
    }

    this.io.to(room.code).emit('room:state', this.toSnapshot(room))
    room.nextTurnTimer = setTimeout(() => {
      room.turnIndex++
      this.startRound(room)
    }, NEXT_TURN_DELAY_MS)
  }

  private evaluateMatchOutcome(match: PenaltyMatchState): { matchOver: boolean; winnerTeam: TeamId | null } {
    const kicksA = match.historyA.length
    const kicksB = match.historyB.length
    const target = match.roundsPerTeam

    if (kicksA <= target && kicksB <= target) {
      const remA = Math.max(0, target - kicksA)
      const remB = Math.max(0, target - kicksB)

      if (match.scoreA > match.scoreB + remB) {
        return { matchOver: true, winnerTeam: 'A' }
      }
      if (match.scoreB > match.scoreA + remA) {
        return { matchOver: true, winnerTeam: 'B' }
      }
      if (kicksA === target && kicksB === target && match.scoreA !== match.scoreB) {
        return { matchOver: true, winnerTeam: match.scoreA > match.scoreB ? 'A' : 'B' }
      }
      return { matchOver: false, winnerTeam: null }
    }

    if (kicksA === kicksB && match.scoreA !== match.scoreB) {
      return { matchOver: true, winnerTeam: match.scoreA > match.scoreB ? 'A' : 'B' }
    }
    return { matchOver: false, winnerTeam: null }
  }
}
