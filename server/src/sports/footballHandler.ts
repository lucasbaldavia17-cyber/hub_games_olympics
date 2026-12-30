import type { Server, Socket } from 'socket.io'
import type {
  FootballMatchState,
  FootballOutcome,
  FootballResolvePayload,
  FootballRoundResult,
  FootballRoundSetup,
  FootballShotPayload,
  FootballSituation,
  InternalRoom,
  OnlineWallDefender,
  OnlineWind,
  RoomSnapshot,
  SkyTheme,
  TeamId,
} from '../types.js'

const GOAL_HALF_W = 3.66
const GOAL_HEIGHT = 2.44
const WALL_DISTANCE = 9.15
const DEFENDER_WIDTH = 0.56
const DEFENDER_HEIGHT = 1.84
const DEFENDER_GAP = 0.58
const SHOT_CLOCK_MS = 25000
const FLYING_FALLBACK_MS = 6000
const NEXT_TURN_DELAY_MS = 2900
const BASE_ONLINE_SPEED_SCALE = 1.42
const SPEED_STEP_PER_SAVE = 0.09
const MAX_ONLINE_SPEED_SCALE = 2.05

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function createWind(speed: number, angleDeg: number): OnlineWind {
  const rad = (angleDeg * Math.PI) / 180
  const accelBase = speed * 0.44
  return {
    speed: Math.round(speed * 10) / 10,
    angleDeg: Math.round(angleDeg),
    ax: Math.sin(rad) * accelBase,
    az: -Math.cos(rad) * accelBase * 0.65,
  }
}

function createWallDefenders(
  ballPos: { x: number; z: number },
  wallCount: number,
  jumpChance: number
): OnlineWallDefender[] {
  if (wallCount <= 0) return []

  const nearPostX = ballPos.x >= 0 ? GOAL_HALF_W * 0.58 : -GOAL_HALF_W * 0.58
  const dx = nearPostX - ballPos.x
  const dz = 0 - ballPos.z
  const dist = Math.hypot(dx, dz) || 1
  const wallDist = Math.min(WALL_DISTANCE, dist * 0.52)

  const ux = dx / dist
  const uz = dz / dist
  const cx = ballPos.x + ux * wallDist
  const cz = ballPos.z + uz * wallDist

  const sideBias = ballPos.x >= 0 ? 0.22 : -0.22
  const centerX = cx + sideBias

  const jerseys = [4, 5, 2, 8, 6]
  const perpX = -uz
  const perpZ = ux
  const defenders: OnlineWallDefender[] = []

  for (let i = 0; i < wallCount; i++) {
    const offsetIndex = i - (wallCount - 1) / 2
    const x = centerX + perpX * (offsetIndex * DEFENDER_GAP)
    const z = cz + perpZ * (offsetIndex * DEFENDER_GAP) + Math.abs(offsetIndex) * 0.03
    defenders.push({
      x,
      z,
      width: DEFENDER_WIDTH,
      height: DEFENDER_HEIGHT + (i % 2 === 0 ? 0.03 : -0.02),
      willJump: Math.random() < jumpChance,
      jumpDelay: 0.01 + (i % 3) * 0.015,
      jerseyNumber: jerseys[i % jerseys.length],
    })
  }

  return defenders
}

function getResultLabels(
  outcome: FootballOutcome,
  isUnderWall: boolean,
  isTopCorner: boolean,
  speedKmh: number
): { label: string; sublabel: string } {
  switch (outcome) {
    case 'goal':
      if (isTopCorner) return { label: 'NO ÂNGULO!', sublabel: `Golaço indefensável • ${speedKmh} km/h` }
      if (isUnderWall) return { label: 'POR BAIXO!', sublabel: `Gênio na rasteira • ${speedKmh} km/h` }
      return { label: 'GOLAÇO!', sublabel: `Bola na rede • ${speedKmh} km/h` }
    case 'saved_catch':
      return { label: 'ENCAIXOU!', sublabel: 'Defesa segura do goleiro!' }
    case 'saved_parry':
      return { label: 'ESPALMOU!', sublabel: 'Defesaça na ponta da luva!' }
    case 'wall':
      return { label: 'NA BARREIRA!', sublabel: 'A barreira bloqueou a cobrança!' }
    case 'post':
      return { label: 'NA TRAVE!', sublabel: 'Passou tirando tinta!' }
    case 'timeout':
      return { label: 'TEMPO ESGOTADO!', sublabel: 'O batedor perdeu a cobrança!' }
    case 'miss':
    default:
      return { label: 'PARA FORA!', sublabel: 'Cobrança sem direção!' }
  }
}

export class FootballMatchController {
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

    const match: FootballMatchState = {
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
    room.footballMatch = match
    this.startRound(room)
  }

  private generateRoundSetup(room: InternalRoom, turnIndex: number): FootballRoundSetup {
    const teamA = room.players.filter((p) => p.team === 'A')
    const teamB = room.players.filter((p) => p.team === 'B')

    // Rotação completa: A1xB1 -> B1xA1 -> A2xB2 -> B2xA2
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

    const situations: FootballSituation[] = ['direct', 'close_wall', 'long_range', 'tight_angle']
    const sit = situations[(pairIdx + Math.floor(Math.random() * 2)) % situations.length]
    const side = Math.random() < 0.5 ? -1 : 1

    let ballStart = { x: side * (1.2 + Math.random() * 3.8), z: 19.5 + Math.random() * 4.5 }
    let wallCount = 3 + (Math.random() > 0.45 ? 1 : 0)
    let jumpChance = 0.5

    if (sit === 'close_wall') {
      ballStart = { x: side * (0.8 + Math.random() * 2.1), z: 16.8 + Math.random() * 1.6 }
      wallCount = 4
      jumpChance = 0.78
    } else if (sit === 'long_range') {
      ballStart = { x: side * (0.5 + Math.random() * 3.0), z: 27.0 + Math.random() * 4.5 }
      wallCount = 3
      jumpChance = 0.35
    } else if (sit === 'tight_angle') {
      ballStart = { x: side * (8.2 + Math.random() * 2.2), z: 11.2 + Math.random() * 2.0 }
      wallCount = 2
      jumpChance = 0.45
    }

    const windSpeed = 0.8 + Math.random() * 6.2
    const windAngle = (Math.random() * 2 - 1) * 165
    const wind = createWind(windSpeed, windAngle)
    const skyThemes: SkyTheme[] = ['night', 'sunset', 'twilight', 'day']
    const skyTheme = skyThemes[Math.floor(Math.random() * skyThemes.length)]

    const history = [...(room.footballMatch?.historyA ?? []), ...(room.footballMatch?.historyB ?? [])]
    const saveCount = history.filter((o) => o === 'saved_catch' || o === 'saved_parry').length
    const speedScale = Math.min(
      MAX_ONLINE_SPEED_SCALE,
      +(BASE_ONLINE_SPEED_SCALE + saveCount * SPEED_STEP_PER_SAVE).toFixed(2)
    )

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
      situation: sit,
      ballStart,
      wallDefenders: createWallDefenders(ballStart, wallCount, jumpChance),
      wind,
      skyTheme,
      shotClockMs: SHOT_CLOCK_MS,
      startedAt: Date.now(),
      saveCount,
      speedScale,
    }
  }

  private startRound(room: InternalRoom): void {
    const match = room.footballMatch
    if (!match) return
    this.clearTimers(room)

    const round = this.generateRoundSetup(room, room.turnIndex)
    match.phase = 'aiming'
    match.currentRound = round
    match.lastShot = null
    match.lastResult = null

    this.io.to(room.code).emit('room:state', this.toSnapshot(room))
    this.io.to(room.code).emit('football:round_start', round)

    room.shotClockTimer = setTimeout(() => {
      if (room.footballMatch?.phase === 'aiming' && room.footballMatch.currentRound?.roundIndex === round.roundIndex) {
        this.finalizeRound(room, 'timeout', 0, 1.15, false, false)
      }
    }, SHOT_CLOCK_MS + 400)
  }

  public handleGloveMove(room: InternalRoom, socket: Socket, playerId: string, payload: { gx: number; gy: number }): void {
    const match = room.footballMatch
    const round = match?.currentRound
    if (!match || !round) return
    if (match.phase !== 'aiming' && match.phase !== 'flying') return
    if (playerId !== round.keeperId) return

    const gx = clamp(Number(payload.gx) || 0, -GOAL_HALF_W, GOAL_HALF_W)
    const gy = clamp(Number(payload.gy) || 1.15, 0.2, GOAL_HEIGHT)
    socket.to(room.code).volatile.emit('football:glove_update', { gx, gy })
  }

  public handleShoot(room: InternalRoom, _socket: Socket, playerId: string, payload: FootballShotPayload): void {
    const match = room.footballMatch
    const round = match?.currentRound
    if (!match || !round) return
    if (match.phase !== 'aiming') return
    if (playerId !== round.kickerId) return
    if (payload.roundIndex !== round.roundIndex) return

    if (room.shotClockTimer) {
      clearTimeout(room.shotClockTimer)
      room.shotClockTimer = null
    }

    const sanitized: FootballShotPayload = {
      roundIndex: round.roundIndex,
      kickType: payload.kickType,
      vel: {
        x: clamp(Number(payload.vel?.x) || 0, -45, 45),
        y: clamp(Number(payload.vel?.y) || 0, -25, 40),
        z: clamp(Number(payload.vel?.z) || -18, -50, 25),
      },
      spinX: clamp(Number(payload.spinX) || 0, -20, 20),
      spinY: clamp(Number(payload.spinY) || 0, -20, 20),
      knucklePhase: Number(payload.knucklePhase) || 0,
      speedKmh: clamp(Math.round(Number(payload.speedKmh) || 0), 20, 185),
      tacticalTitle: String(payload.tacticalTitle || 'Cobrança').slice(0, 48),
      tacticalRating: payload.tacticalRating || 'neutral',
    }

    match.phase = 'flying'
    match.lastShot = sanitized
    this.io.to(room.code).emit('football:shot_fired', sanitized)
    this.io.to(room.code).emit('room:state', this.toSnapshot(room))

    room.fallbackTimer = setTimeout(() => {
      if (room.footballMatch?.phase === 'flying' && room.footballMatch.currentRound?.roundIndex === round.roundIndex) {
        this.finalizeRound(room, 'miss', 0, 1.15, false, false)
      }
    }, FLYING_FALLBACK_MS)
  }

  public handleResolveShot(room: InternalRoom, _socket: Socket, playerId: string, payload: FootballResolvePayload): void {
    const match = room.footballMatch
    const round = match?.currentRound
    if (!match || !round) return
    if (match.phase !== 'flying') return
    if (payload.roundIndex !== round.roundIndex) return

    const isKeeper = playerId === round.keeperId
    const isKickerFallback = playerId === round.kickerId && payload.fallback === true
    if (!isKeeper && !isKickerFallback) return

    const validOutcomes: FootballOutcome[] = [
      'goal',
      'saved_catch',
      'saved_parry',
      'wall',
      'post',
      'miss',
      'timeout',
    ]
    const outcome: FootballOutcome = validOutcomes.includes(payload.outcome) ? payload.outcome : 'miss'
    const gx = clamp(Number(payload.gloveX) || 0, -GOAL_HALF_W, GOAL_HALF_W)
    const gy = clamp(Number(payload.gloveY) || 1.15, 0.2, GOAL_HEIGHT)

    this.finalizeRound(
      room,
      outcome,
      gx,
      gy,
      Boolean(payload.isUnderWall),
      Boolean(payload.isTopCorner)
    )
  }

  private finalizeRound(
    room: InternalRoom,
    outcome: FootballOutcome,
    gloveX: number,
    gloveY: number,
    isUnderWall: boolean,
    isTopCorner: boolean
  ): void {
    const match = room.footballMatch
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
    const { label, sublabel } = getResultLabels(outcome, isUnderWall, isTopCorner, speedKmh)

    const result: FootballRoundResult = {
      roundIndex: round.roundIndex,
      kickingTeam: round.kickingTeam,
      kickerId: round.kickerId,
      keeperId: round.keeperId,
      outcome,
      isGoal,
      label,
      sublabel,
      speedKmh,
      gloveX,
      gloveY,
      isUnderWall,
      isTopCorner,
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      historyA: [...match.historyA],
      historyB: [...match.historyB],
      matchOver,
      winnerTeam,
    }

    match.lastResult = result
    this.io.to(room.code).emit('football:round_result', result)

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

  private evaluateMatchOutcome(match: FootballMatchState): { matchOver: boolean; winnerTeam: TeamId | null } {
    const kicksA = match.historyA.length
    const kicksB = match.historyB.length
    const target = match.roundsPerTeam

    // Fase regular (antes da morte súbita)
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

    // Morte súbita: decide somente quando ambos times baterem a mesma quantidade
    if (kicksA === kicksB && match.scoreA !== match.scoreB) {
      return { matchOver: true, winnerTeam: match.scoreA > match.scoreB ? 'A' : 'B' }
    }
    return { matchOver: false, winnerTeam: null }
  }
}
