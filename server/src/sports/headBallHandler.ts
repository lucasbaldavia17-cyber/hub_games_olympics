import type { Server } from 'socket.io'
import type {
  HeadBallInputPayload,
  HeadBallMatchState,
  HeadBallPlayerState,
  HeadBallPower,
  InternalRoom,
  RoomSnapshot,
  TeamId,
} from '../types.js'
import { HB_GROUND_Y, HB_HEAD_R, HB_POWER_COOLDOWN_MS, HB_W, stepHeadBallServer } from './headBallSim.js'

const TICK_MS = 33
const GOAL_PAUSE_MS = 1600
const COUNTDOWN_MS = 1100

export class HeadBallMatchController {
  private io: Server
  private toSnapshot: (room: InternalRoom) => RoomSnapshot
  private inputs = new Map<string, Record<string, HeadBallInputPayload>>()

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

  private resetPositions(room: InternalRoom, match: HeadBallMatchState): void {
    const teamA = room.players.filter((p) => p.team === 'A')
    const teamB = room.players.filter((p) => p.team === 'B')
    const list: HeadBallPlayerState[] = []

    teamA.forEach((p, idx) => {
      list.push({
        id: p.id,
        name: p.name,
        countryCode: p.countryCode,
        team: 'A',
        slot: idx,
        x: idx === 0 ? 220 : 340,
        y: HB_GROUND_Y - HB_HEAD_R,
        vx: 0,
        vy: 0,
        facing: 1,
        kickTimer: 0,
        frozenUntil: 0,
        fireReady: false,
        powerCooldownUntil: match.players.find((o) => o.id === p.id)?.powerCooldownUntil ?? 0,
      })
    })

    teamB.forEach((p, idx) => {
      list.push({
        id: p.id,
        name: p.name,
        countryCode: p.countryCode,
        team: 'B',
        slot: idx,
        x: idx === 0 ? HB_W - 220 : HB_W - 340,
        y: HB_GROUND_Y - HB_HEAD_R,
        vx: 0,
        vy: 0,
        facing: -1,
        kickTimer: 0,
        frozenUntil: 0,
        fireReady: false,
        powerCooldownUntil: match.players.find((o) => o.id === p.id)?.powerCooldownUntil ?? 0,
      })
    })

    match.players = list
    match.ball = { x: HB_W * 0.5, y: 170, vx: 0, vy: 0, rot: 0, isFire: false }
  }

  public startMatch(room: InternalRoom): void {
    this.clearTimers(room)
    room.status = 'playing'
    const durationSec = [45, 60, 90].includes(room.roundsPerTeam) ? room.roundsPerTeam : 60

    const match: HeadBallMatchState = {
      phase: 'countdown',
      durationSec,
      timeLeftMs: durationSec * 1000,
      isGoldenGoal: false,
      scoreA: 0,
      scoreB: 0,
      bigGoalForTeam: null,
      bigGoalUntil: 0,
      ball: { x: HB_W * 0.5, y: 170, vx: 0, vy: 0, rot: 0, isFire: false },
      players: [],
      lastScorerTeam: null,
      lastPowerBanner: null,
      winnerTeam: null,
      seq: 1,
    }
    this.resetPositions(room, match)
    room.headBallMatch = match
    this.inputs.set(room.code, {})
    this.io.to(room.code).emit('room:state', this.toSnapshot(room))

    room.nextTurnTimer = setTimeout(() => {
      if (!room.headBallMatch || room.headBallMatch.phase !== 'countdown') return
      room.headBallMatch.phase = 'playing'
      this.io.to(room.code).emit('room:state', this.toSnapshot(room))
    }, COUNTDOWN_MS)

    let lastTs = Date.now()
    room.realtimeTickTimer = setInterval(() => {
      const m = room.headBallMatch
      if (!m || m.phase === 'finished') {
        this.clearTimers(room)
        return
      }
      const now = Date.now()
      const dt = Math.min(0.05, Math.max(0.01, (now - lastTs) / 1000))
      lastTs = now

      if (m.phase === 'playing') {
        if (!m.isGoldenGoal) {
          m.timeLeftMs = Math.max(0, m.timeLeftMs - dt * 1000)
          if (m.timeLeftMs <= 0) {
            if (m.scoreA === m.scoreB) {
              m.isGoldenGoal = true
              m.lastPowerBanner = '⚡ GOL DE OURO!'
            } else {
              this.finishMatch(room, m.scoreA > m.scoreB ? 'A' : 'B')
              return
            }
          }
        }

        if (m.bigGoalForTeam && now >= m.bigGoalUntil) {
          m.bigGoalForTeam = null
        }

        const roomInputs = this.inputs.get(room.code) ?? {}
        const scoredBy = stepHeadBallServer(dt, m, roomInputs, now)
        if (scoredBy) {
          if (scoredBy === 'A') m.scoreA += 1
          else m.scoreB += 1
          m.lastScorerTeam = scoredBy
          m.lastPowerBanner = null
          m.bigGoalForTeam = null
          m.phase = 'goal_pause'
          m.seq += 1

          if (m.isGoldenGoal) {
            this.finishMatch(room, scoredBy)
            return
          }

          this.io.to(room.code).emit('room:state', this.toSnapshot(room))
          room.nextTurnTimer = setTimeout(() => {
            if (!room.headBallMatch || room.headBallMatch.phase !== 'goal_pause') return
            this.resetPositions(room, room.headBallMatch)
            room.headBallMatch.phase = 'playing'
            room.headBallMatch.lastScorerTeam = null
            this.io.to(room.code).emit('room:state', this.toSnapshot(room))
          }, GOAL_PAUSE_MS)
        }
      }

      m.seq += 1
      this.io.to(room.code).volatile.emit('hb:state', m)
    }, TICK_MS)
  }

  private finishMatch(room: InternalRoom, winnerTeam: TeamId): void {
    const m = room.headBallMatch
    if (!m) return
    m.phase = 'finished'
    m.winnerTeam = winnerTeam
    room.status = 'finished'
    this.clearTimers(room)
    this.io.to(room.code).emit('room:state', this.toSnapshot(room))
    this.io.to(room.code).emit('hb:state', m)
  }

  public handleInput(room: InternalRoom, playerId: string, payload: HeadBallInputPayload): void {
    const map = this.inputs.get(room.code)
    if (!map) return
    const move: -1 | 0 | 1 = payload?.move === -1 ? -1 : payload?.move === 1 ? 1 : 0
    map[playerId] = {
      move,
      jump: Boolean(payload?.jump),
      kick: Boolean(payload?.kick),
    }
  }

  public handlePower(room: InternalRoom, playerId: string, power: HeadBallPower): void {
    const m = room.headBallMatch
    if (!m || m.phase !== 'playing') return
    const actor = m.players.find((p) => p.id === playerId)
    if (!actor) return
    const now = Date.now()
    if (now < actor.powerCooldownUntil) return

    if (power === 'fire') {
      actor.fireReady = true
      actor.powerCooldownUntil = now + HB_POWER_COOLDOWN_MS
      m.lastPowerBanner = `🔥 ${actor.name} carregou SUPER CHUTE!`
    } else if (power === 'freeze') {
      const enemies = m.players.filter((p) => p.team !== actor.team)
      if (enemies.length > 0) {
        const target = enemies.reduce((best, cur) =>
          Math.abs(cur.x - actor.x) < Math.abs(best.x - actor.x) ? cur : best
        )
        target.frozenUntil = now + 2500
        actor.powerCooldownUntil = now + HB_POWER_COOLDOWN_MS
        m.lastPowerBanner = `❄️ ${actor.name} congelou ${target.name}!`
      }
    } else if (power === 'big_goal') {
      m.bigGoalForTeam = actor.team === 'A' ? 'B' : 'A'
      m.bigGoalUntil = now + 6000
      actor.powerCooldownUntil = now + HB_POWER_COOLDOWN_MS
      m.lastPowerBanner = `🥅 GOL GIGANTE contra Time ${m.bigGoalForTeam}!`
    }

    this.io.to(room.code).emit('hb:state', m)
  }
}
