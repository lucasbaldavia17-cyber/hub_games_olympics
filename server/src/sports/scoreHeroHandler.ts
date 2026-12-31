import type { Server } from 'socket.io'
import type {
  InternalRoom,
  RoomSnapshot,
  ScoreHeroMatchState,
  ScoreHeroPlayerProgress,
  ScoreHeroStageSummary,
  TeamId,
} from '../types.js'

const STAGE_CLOCK_MS = 45_000
const STAGE_RESULT_PAUSE_MS = 3_200

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function pickStageSequence(count: number): number[] {
  if (count === 3) {
    const pools = [
      [1, 2, 3, 4],
      [5, 6, 7, 8, 9, 10],
      [11, 12, 13, 14, 15],
    ]
    return pools.map((p) => p[Math.floor(Math.random() * p.length)])
  }
  if (count === 7) {
    const all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
    const picks: number[] = []
    while (picks.length < 7 && all.length > 0) {
      const idx = Math.floor(Math.random() * all.length)
      picks.push(all.splice(idx, 1)[0])
    }
    return picks.sort((a, b) => a - b)
  }
  // Padrão: 5 fases com dificuldade crescente
  const bands = [
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
    [10, 11, 12],
    [13, 14, 15],
  ]
  return bands.map((b) => b[Math.floor(Math.random() * b.length)])
}

function buildEmptyProgress(room: InternalRoom): Record<string, ScoreHeroPlayerProgress> {
  const map: Record<string, ScoreHeroPlayerProgress> = {}
  for (const p of room.players) {
    map[p.id] = {
      playerId: p.id,
      team: p.team,
      name: p.name,
      countryCode: p.countryCode,
      status: 'playing',
      attempts: 1,
      touches: 0,
      stars: 0,
      speedBonus: 0,
      beautyScore: 0,
      beautyTag: '',
      bestGoalBonus: 0,
      stagePoints: 0,
      finishedAt: null,
    }
  }
  return map
}

export class ScoreHeroMatchController {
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

    const totalStages = clamp(room.roundsPerTeam || 5, 3, 7)
    const levelIds = pickStageSequence(totalStages)

    const match: ScoreHeroMatchState = {
      phase: 'playing_stage',
      totalStages: levelIds.length,
      stageIndex: 0,
      levelIds,
      currentLevelId: levelIds[0],
      stageClockMs: STAGE_CLOCK_MS,
      stageStartedAt: Date.now(),
      scoreA: 0,
      scoreB: 0,
      starsA: 0,
      starsB: 0,
      progress: buildEmptyProgress(room),
      lastStageSummary: null,
      winnerTeam: null,
    }
    room.scoreHeroMatch = match
    this.startStage(room, 0)
  }

  private startStage(room: InternalRoom, stageIndex: number): void {
    const match = room.scoreHeroMatch
    if (!match) return
    this.clearTimers(room)

    match.phase = 'playing_stage'
    match.stageIndex = stageIndex
    match.currentLevelId = match.levelIds[stageIndex]
    match.stageStartedAt = Date.now()
    match.progress = buildEmptyProgress(room)

    const snap = this.toSnapshot(room)
    this.io.to(room.code).emit('room:state', snap)
    this.io.to(room.code).emit('sh:stage_start', snap.scoreHeroMatch)

    room.shotClockTimer = setTimeout(() => {
      if (
        room.scoreHeroMatch?.phase === 'playing_stage' &&
        room.scoreHeroMatch.stageIndex === stageIndex
      ) {
        this.finalizeStage(room)
      }
    }, STAGE_CLOCK_MS + 400)
  }

  public handleProgress(
    room: InternalRoom,
    playerId: string,
    payload: { stageIndex?: number; attempts?: number; touches?: number }
  ): void {
    const match = room.scoreHeroMatch
    if (!match || match.phase !== 'playing_stage') return
    if (typeof payload?.stageIndex === 'number' && payload.stageIndex !== match.stageIndex) return

    const prog = match.progress[playerId]
    if (!prog || prog.status !== 'playing') return

    prog.attempts = clamp(Math.round(Number(payload?.attempts) || prog.attempts), 1, 99)
    prog.touches = clamp(Math.round(Number(payload?.touches) || 0), 0, 30)
    this.io.to(room.code).emit('sh:progress', {
      stageIndex: match.stageIndex,
      player: { ...prog },
    })
  }

  public handleStageComplete(
    room: InternalRoom,
    playerId: string,
    payload: {
      stageIndex?: number
      scored?: boolean
      attempts?: number
      touches?: number
      stars?: number
      beautyScore?: number
      beautyTag?: string
    }
  ): void {
    const match = room.scoreHeroMatch
    if (!match || match.phase !== 'playing_stage') return
    if (typeof payload?.stageIndex === 'number' && payload.stageIndex !== match.stageIndex) return

    const prog = match.progress[playerId]
    if (!prog || prog.status !== 'playing') return

    prog.attempts = clamp(Math.round(Number(payload?.attempts) || prog.attempts), 1, 99)
    prog.touches = clamp(Math.round(Number(payload?.touches) || prog.touches), 0, 30)
    prog.finishedAt = Date.now()

    if (payload?.scored) {
      const alreadyScoredSomeone = Object.values(match.progress).some(
        (p) => p.playerId !== playerId && p.status === 'scored'
      )
      const stars = clamp(Math.round(Number(payload?.stars) || 1), 1, 3)
      const speedBonus = alreadyScoredSomeone ? 0 : 70
      const beautyScore = clamp(Math.round(Number(payload?.beautyScore) || 0), 0, 180)
      const beautyTag = String(payload?.beautyTag || 'Gol').trim().slice(0, 28) || 'Gol'
      const pts = 100 + stars * 40 + speedBonus + beautyScore

      prog.status = 'scored'
      prog.stars = stars
      prog.speedBonus = speedBonus
      prog.beautyScore = beautyScore
      prog.beautyTag = beautyTag
      prog.bestGoalBonus = 0
      prog.stagePoints = pts

      if (prog.team === 'A') {
        match.scoreA += pts
        match.starsA += stars
      } else {
        match.scoreB += pts
        match.starsB += stars
      }
    } else {
      prog.status = 'skipped'
      prog.stars = 0
      prog.speedBonus = 0
      prog.beautyScore = 0
      prog.beautyTag = ''
      prog.bestGoalBonus = 0
      prog.stagePoints = 0
    }

    this.io.to(room.code).emit('sh:progress', {
      stageIndex: match.stageIndex,
      player: { ...prog },
    })
    this.io.to(room.code).emit('room:state', this.toSnapshot(room))

    // Avança imediatamente quando todos os jogadores conectados terminam a fase!
    const activePlayers = room.players.filter((p) => p.connected)
    const everyoneDone = activePlayers.every((p) => match.progress[p.id]?.status !== 'playing')
    if (everyoneDone) {
      this.finalizeStage(room)
    }
  }

  private finalizeStage(room: InternalRoom): void {
    const match = room.scoreHeroMatch
    if (!match || match.phase !== 'playing_stage') return
    this.clearTimers(room)

    const results = Object.values(match.progress).map((p) => ({ ...p }))
    for (const r of results) {
      if (r.status === 'playing') r.status = 'skipped'
    }

    const scoredList = results
      .filter((r) => r.status === 'scored' && r.finishedAt !== null)
      .sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0))

    const first = scoredList[0] ?? null

    // Prêmio de Gol Mais Bonito da Fase (+40 pts)
    let bestGoalPlayer: ScoreHeroPlayerProgress | null = null
    if (scoredList.length >= 2) {
      const byBeauty = [...scoredList].sort((a, b) => b.beautyScore - a.beautyScore)
      if (byBeauty[0].beautyScore >= 40 && byBeauty[0].beautyScore > byBeauty[1].beautyScore) {
        bestGoalPlayer = byBeauty[0]
      }
    } else if (scoredList.length === 1 && scoredList[0].beautyScore >= 50) {
      bestGoalPlayer = scoredList[0]
    }

    if (bestGoalPlayer) {
      const bonus = 40
      bestGoalPlayer.bestGoalBonus = bonus
      bestGoalPlayer.stagePoints += bonus
      const orig = match.progress[bestGoalPlayer.playerId]
      if (orig) {
        orig.bestGoalBonus = bonus
        orig.stagePoints += bonus
      }
      if (bestGoalPlayer.team === 'A') match.scoreA += bonus
      else match.scoreB += bonus
    }

    const teamAPoints = results.filter((r) => r.team === 'A').reduce((s, p) => s + p.stagePoints, 0)
    const teamBPoints = results.filter((r) => r.team === 'B').reduce((s, p) => s + p.stagePoints, 0)

    const summary: ScoreHeroStageSummary = {
      stageIndex: match.stageIndex,
      levelId: match.currentLevelId,
      teamAPoints,
      teamBPoints,
      firstScorerId: first?.playerId ?? null,
      firstScorerTeam: first?.team ?? null,
      bestGoalPlayerId: bestGoalPlayer?.playerId ?? null,
      bestGoalTeam: bestGoalPlayer?.team ?? null,
      bestGoalTag: bestGoalPlayer?.beautyTag ?? null,
      results,
    }

    match.lastStageSummary = summary
    match.phase = 'stage_result'
    this.io.to(room.code).emit('sh:stage_result', summary)

    const isLast = match.stageIndex + 1 >= match.totalStages
    if (isLast) {
      let winnerTeam: TeamId | null = null
      if (match.scoreA > match.scoreB) winnerTeam = 'A'
      else if (match.scoreB > match.scoreA) winnerTeam = 'B'
      else if (match.starsA > match.starsB) winnerTeam = 'A'
      else if (match.starsB > match.starsA) winnerTeam = 'B'

      room.nextTurnTimer = setTimeout(() => {
        if (!room.scoreHeroMatch) return
        match.phase = 'finished'
        match.winnerTeam = winnerTeam
        room.status = 'finished'
        this.io.to(room.code).emit('room:state', this.toSnapshot(room))
      }, STAGE_RESULT_PAUSE_MS)
      this.io.to(room.code).emit('room:state', this.toSnapshot(room))
      return
    }

    this.io.to(room.code).emit('room:state', this.toSnapshot(room))
    room.nextTurnTimer = setTimeout(() => {
      if (!room.scoreHeroMatch || room.scoreHeroMatch.phase !== 'stage_result') return
      this.startStage(room, match.stageIndex + 1)
    }, STAGE_RESULT_PAUSE_MS)
  }
}
