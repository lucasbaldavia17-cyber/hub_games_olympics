import type { Server, Socket } from 'socket.io'
import { FootballMatchController } from './sports/footballHandler.js'
import { PenaltyMatchController } from './sports/penaltyHandler.js'
import { ButtonSoccerMatchController } from './sports/buttonSoccerHandler.js'
import { ScoreHeroMatchController } from './sports/scoreHeroHandler.js'
import { HeadBallMatchController } from './sports/headBallHandler.js'
import { DribbleRushMatchController } from './sports/dribbleRushHandler.js'
import { FencingMatchController } from './sports/fencingHandler.js'
import { ONLINE_SPORTS } from './sports/registry.js'
import type {
  ButtonSoccerPower,
  DribbleRushInputPayload,
  FencingOnlineAction,
  FootballResolvePayload,
  FootballShotPayload,
  HeadBallInputPayload,
  HeadBallPower,
  InternalRoom,
  OnlineFootballMode,
  OnlineSportId,
  PenaltyResolvePayload,
  PenaltyShotPayload,
  RoomMode,
  RoomPlayer,
  RoomSnapshot,
  TeamId,
} from './types.js'

const VALID_FOOTBALL_MODES: OnlineFootballMode[] = [
  'freekicks',
  'penalties',
  'button_soccer',
  'score_hero',
  'head_ball',
  'dribble_rush',
]

function sanitizeFootballMode(raw: unknown): OnlineFootballMode {
  return VALID_FOOTBALL_MODES.includes(raw as OnlineFootballMode)
    ? (raw as OnlineFootballMode)
    : 'freekicks'
}

function getAllowedRounds(sportId: OnlineSportId, footballMode: OnlineFootballMode): number[] {
  if (sportId === 'fencing') return [5, 10, 15]
  if (footballMode === 'button_soccer') return [2, 3, 5]
  if (footballMode === 'head_ball') return [45, 60, 90]
  return [3, 5, 7]
}

function getDefaultRounds(
  sportId: OnlineSportId,
  footballMode: OnlineFootballMode,
  mode: RoomMode
): number {
  if (sportId === 'fencing') return mode === '2v2' ? 10 : 5
  if (footballMode === 'button_soccer') return 3
  if (footballMode === 'head_ball') return 60
  return 5
}

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const DISCONNECT_GRACE_MS = 120_000 // 2 minutos de tolerância para troca de app no celular

type AckFn = (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => void

function sanitizeName(raw: unknown): string {
  const cleaned = String(raw ?? '').trim().slice(0, 18)
  return cleaned || 'Atleta'
}

function sanitizeCountry(raw: unknown): string {
  const code = String(raw ?? 'BRA').trim().toUpperCase().slice(0, 3)
  return code || 'BRA'
}

function sanitizeClientId(raw: unknown, fallback: string): string {
  const cleaned = String(raw ?? '').trim().slice(0, 64)
  return cleaned || fallback
}

function requiredPerTeam(mode: RoomMode): number {
  return mode === '2v2' ? 2 : 1
}

function extractAck(arg1?: unknown, arg2?: unknown): AckFn | undefined {
  if (typeof arg1 === 'function') return arg1 as AckFn
  if (typeof arg2 === 'function') return arg2 as AckFn
  return undefined
}

export class RoomManager {
  private io: Server
  private rooms = new Map<string, InternalRoom>()
  private socketToSession = new Map<string, { code: string; playerId: string }>()
  private playerSockets = new Map<string, string>()
  private football: FootballMatchController
  private penalty: PenaltyMatchController
  private buttonSoccer: ButtonSoccerMatchController
  private scoreHero: ScoreHeroMatchController
  private headBall: HeadBallMatchController
  private dribbleRush: DribbleRushMatchController
  private fencing: FencingMatchController

  constructor(io: Server) {
    this.io = io
    this.football = new FootballMatchController(io, (r) => this.toSnapshot(r))
    this.penalty = new PenaltyMatchController(io, (r) => this.toSnapshot(r))
    this.buttonSoccer = new ButtonSoccerMatchController(io, (r) => this.toSnapshot(r))
    this.scoreHero = new ScoreHeroMatchController(io, (r) => this.toSnapshot(r))
    this.headBall = new HeadBallMatchController(io, (r) => this.toSnapshot(r))
    this.dribbleRush = new DribbleRushMatchController(io, (r) => this.toSnapshot(r))
    this.fencing = new FencingMatchController(io, (r) => this.toSnapshot(r))
  }

  private clearAllMatchTimers(room: InternalRoom): void {
    this.football.clearTimers(room)
    this.penalty.clearTimers(room)
    this.buttonSoccer.clearTimers(room)
    this.scoreHero.clearTimers(room)
    this.headBall.clearTimers(room)
    this.dribbleRush.clearTimers(room)
    this.fencing.clearTimers(room)
    if (room.realtimeTickTimer) {
      clearInterval(room.realtimeTickTimer)
      room.realtimeTickTimer = null
    }
  }

  private startRoomMatch(room: InternalRoom): void {
    if (room.sportId === 'fencing') {
      this.fencing.startMatch(room)
      return
    }
    switch (room.footballMode) {
      case 'penalties':
        this.penalty.startMatch(room)
        break
      case 'button_soccer':
        this.buttonSoccer.startMatch(room)
        break
      case 'score_hero':
        this.scoreHero.startMatch(room)
        break
      case 'head_ball':
        this.headBall.startMatch(room)
        break
      case 'dribble_rush':
        this.dribbleRush.startMatch(room)
        break
      case 'freekicks':
      default:
        this.football.startMatch(room)
        break
    }
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = ''
      for (let i = 0; i < 5; i++) {
        code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)]
      }
      if (!this.rooms.has(code)) return code
    }
    return `R${Date.now().toString(36).slice(-4).toUpperCase()}`
  }

  public toSnapshot(room: InternalRoom): RoomSnapshot {
    return {
      code: room.code,
      sportId: room.sportId,
      footballMode: room.footballMode,
      mode: room.mode,
      roundsPerTeam: room.roundsPerTeam,
      status: room.status,
      hostId: room.hostId,
      players: room.players.map((p) => ({ ...p })),
      footballMatch: room.footballMatch
        ? {
            ...room.footballMatch,
            historyA: [...room.footballMatch.historyA],
            historyB: [...room.footballMatch.historyB],
            currentRound: room.footballMatch.currentRound
              ? {
                  ...room.footballMatch.currentRound,
                  wallDefenders: room.footballMatch.currentRound.wallDefenders.map((d) => ({ ...d })),
                }
              : null,
            lastShot: room.footballMatch.lastShot ? { ...room.footballMatch.lastShot } : null,
            lastResult: room.footballMatch.lastResult ? { ...room.footballMatch.lastResult } : null,
          }
        : null,
      penaltyMatch: room.penaltyMatch
        ? {
            ...room.penaltyMatch,
            historyA: [...room.penaltyMatch.historyA],
            historyB: [...room.penaltyMatch.historyB],
            currentRound: room.penaltyMatch.currentRound ? { ...room.penaltyMatch.currentRound } : null,
            lastShot: room.penaltyMatch.lastShot ? { ...room.penaltyMatch.lastShot } : null,
            lastResult: room.penaltyMatch.lastResult ? { ...room.penaltyMatch.lastResult } : null,
          }
        : null,
      buttonSoccerMatch: room.buttonSoccerMatch
        ? {
            ...room.buttonSoccerMatch,
            caps: room.buttonSoccerMatch.caps.map((c) => ({ ...c })),
            ball: { ...room.buttonSoccerMatch.ball },
            powersA: { ...room.buttonSoccerMatch.powersA },
            powersB: { ...room.buttonSoccerMatch.powersB },
            orb: room.buttonSoccerMatch.orb ? { ...room.buttonSoccerMatch.orb } : null,
            lastShot: room.buttonSoccerMatch.lastShot ? { ...room.buttonSoccerMatch.lastShot } : null,
          }
        : null,
      scoreHeroMatch: room.scoreHeroMatch
        ? {
            ...room.scoreHeroMatch,
            levelIds: [...room.scoreHeroMatch.levelIds],
            progress: Object.fromEntries(
              Object.entries(room.scoreHeroMatch.progress).map(([k, v]) => [k, { ...v }])
            ),
            lastStageSummary: room.scoreHeroMatch.lastStageSummary
              ? {
                  ...room.scoreHeroMatch.lastStageSummary,
                  results: room.scoreHeroMatch.lastStageSummary.results.map((r) => ({ ...r })),
                }
              : null,
          }
        : null,
      headBallMatch: room.headBallMatch
        ? {
            ...room.headBallMatch,
            ball: { ...room.headBallMatch.ball },
            players: room.headBallMatch.players.map((p) => ({ ...p })),
          }
        : null,
      dribbleRushMatch: room.dribbleRushMatch
        ? {
            ...room.dribbleRushMatch,
            historyA: [...room.dribbleRushMatch.historyA],
            historyB: [...room.dribbleRushMatch.historyB],
            keeper: { ...room.dribbleRushMatch.keeper },
            ball: { ...room.dribbleRushMatch.ball },
            players: room.dribbleRushMatch.players.map((p) => ({ ...p })),
            lastOutcome: room.dribbleRushMatch.lastOutcome
              ? { ...room.dribbleRushMatch.lastOutcome }
              : null,
          }
        : null,
      fencingMatch: room.fencingMatch
        ? {
            ...room.fencingMatch,
            lastClash: room.fencingMatch.lastClash ? { ...room.fencingMatch.lastClash } : null,
          }
        : null,
    }
  }

  public getRoomCount(): number {
    return this.rooms.size
  }

  private bindSocketToPlayer(socket: Socket, code: string, playerId: string): void {
    const prevSocketId = this.playerSockets.get(playerId)
    if (prevSocketId && prevSocketId !== socket.id) {
      this.socketToSession.delete(prevSocketId)
    }
    this.socketToSession.set(socket.id, { code, playerId })
    this.playerSockets.set(playerId, socket.id)
    socket.join(code)
  }

  private clearAllGraceTimers(room: InternalRoom): void {
    for (const t of room.graceTimers.values()) {
      clearTimeout(t)
    }
    room.graceTimers.clear()
  }

  public attachSocket(socket: Socket): void {
    socket.on(
      'room:create',
      (
        payload: {
          clientId?: string
          name?: string
          countryCode?: string
          sportId?: OnlineSportId
          footballMode?: OnlineFootballMode
          mode?: RoomMode
          roundsPerTeam?: number
        },
        ack?: AckFn
      ) => {
        const reply = extractAck(payload, ack)
        this.explicitLeave(socket)

        const sportId: OnlineSportId = payload?.sportId || 'football'
        const sportMeta = ONLINE_SPORTS.find((s) => s.id === sportId)
        if (!sportMeta || !sportMeta.available) {
          reply?.({ ok: false, error: 'Este esporte ainda está em desenvolvimento para o modo online.' })
          return
        }

        const footballMode: OnlineFootballMode =
          sportId === 'football' ? sanitizeFootballMode(payload?.footballMode) : 'freekicks'
        const mode: RoomMode = payload?.mode === '2v2' ? '2v2' : '1v1'
        const allowedRounds = getAllowedRounds(sportId, footballMode)
        const defaultRounds = getDefaultRounds(sportId, footballMode, mode)
        const validRounds = allowedRounds.includes(Number(payload?.roundsPerTeam))
          ? Number(payload?.roundsPerTeam)
          : defaultRounds
        const code = this.generateCode()
        const playerId = sanitizeClientId(payload?.clientId, socket.id)

        const host: RoomPlayer = {
          id: playerId,
          name: sanitizeName(payload?.name),
          countryCode: sanitizeCountry(payload?.countryCode),
          team: 'A',
          ready: true,
          connected: true,
          isHost: true,
        }

        const room: InternalRoom = {
          code,
          sportId,
          footballMode,
          mode,
          roundsPerTeam: validRounds,
          status: 'lobby',
          hostId: playerId,
          players: [host],
          footballMatch: null,
          penaltyMatch: null,
          buttonSoccerMatch: null,
          scoreHeroMatch: null,
          headBallMatch: null,
          dribbleRushMatch: null,
          fencingMatch: null,
          createdAt: Date.now(),
          shotClockTimer: null,
          fallbackTimer: null,
          nextTurnTimer: null,
          realtimeTickTimer: null,
          graceTimers: new Map(),
          turnIndex: 0,
          bsTurnIndexA: 0,
          bsTurnIndexB: 0,
          feStateA: { state: 'idle', timer: null, startedAt: 0, durationMs: 0 },
          feStateB: { state: 'idle', timer: null, startedAt: 0, durationMs: 0 },
          feClashSeq: 0,
          feWindupSeq: 0,
        }

        this.rooms.set(code, room)
        this.bindSocketToPlayer(socket, code, playerId)

        const snap = this.toSnapshot(room)
        reply?.({ ok: true, room: snap })
        this.io.to(code).emit('room:state', snap)
      }
    )

    socket.on(
      'room:join',
      (
        payload: { code?: string; clientId?: string; name?: string; countryCode?: string },
        ack?: AckFn
      ) => {
        const reply = extractAck(payload, ack)
        const code = String(payload?.code ?? '').trim().toUpperCase()
        const room = this.rooms.get(code)
        if (!room) {
          reply?.({ ok: false, error: 'Sala não encontrada. Verifique o código de convite.' })
          return
        }

        const playerId = sanitizeClientId(payload?.clientId, socket.id)

        // Se o jogador já está nessa sala (ex.: reconexão clicando em Entrar), reconecta direto!
        const existing = room.players.find((p) => p.id === playerId)
        if (existing) {
          this.rejoinPlayer(room, socket, existing, payload?.name, payload?.countryCode, reply)
          return
        }

        if (room.status !== 'lobby') {
          reply?.({ ok: false, error: 'Esta partida já está em andamento.' })
          return
        }

        const perTeam = requiredPerTeam(room.mode)
        const maxPlayers = perTeam * 2
        if (room.players.length >= maxPlayers) {
          reply?.({ ok: false, error: `Sala lotada (${maxPlayers}/${maxPlayers}).` })
          return
        }

        this.explicitLeave(socket)

        const countA = room.players.filter((p) => p.team === 'A').length
        const countB = room.players.filter((p) => p.team === 'B').length
        const assignedTeam: TeamId = countA <= countB && countA < perTeam ? 'A' : 'B'

        const player: RoomPlayer = {
          id: playerId,
          name: sanitizeName(payload?.name),
          countryCode: sanitizeCountry(payload?.countryCode),
          team: assignedTeam,
          ready: false,
          connected: true,
          isHost: false,
        }

        room.players.push(player)
        this.bindSocketToPlayer(socket, code, playerId)

        const snap = this.toSnapshot(room)
        reply?.({ ok: true, room: snap })
        this.io.to(code).emit('room:state', snap)
      }
    )

    socket.on(
      'room:rejoin',
      (
        payload: { code?: string; clientId?: string; name?: string; countryCode?: string },
        ack?: AckFn
      ) => {
        const reply = extractAck(payload, ack)
        const code = String(payload?.code ?? '').trim().toUpperCase()
        const room = this.rooms.get(code)
        if (!room) {
          reply?.({ ok: false, error: 'Sala não encontrada ou expirada.' })
          return
        }
        const playerId = sanitizeClientId(payload?.clientId, '')
        const existing = playerId ? room.players.find((p) => p.id === playerId) : undefined
        if (!existing) {
          reply?.({ ok: false, error: 'Sessão expirada. Entre novamente na sala.' })
          return
        }
        this.rejoinPlayer(room, socket, existing, payload?.name, payload?.countryCode, reply)
      }
    )

    socket.on('room:leave', () => {
      this.explicitLeave(socket)
    })

    socket.on('room:switch_team', (payload: { team?: TeamId; code?: string; clientId?: string }) => {
      const ctx = this.resolveSession(socket, payload)
      if (!ctx || ctx.room.status !== 'lobby') return
      const target: TeamId = payload?.team === 'B' ? 'B' : 'A'
      const player = ctx.room.players.find((p) => p.id === ctx.playerId)
      if (!player || player.team === target) return

      const perTeam = requiredPerTeam(ctx.room.mode)
      const countTarget = ctx.room.players.filter((p) => p.team === target).length
      if (countTarget >= perTeam) return

      player.team = target
      this.io.to(ctx.room.code).emit('room:state', this.toSnapshot(ctx.room))
    })

    socket.on(
      'room:update_config',
      (
        payload: { mode?: RoomMode; roundsPerTeam?: number; footballMode?: OnlineFootballMode },
        ack?: AckFn
      ) => {
        const reply = extractAck(payload, ack)
        const ctx = this.getSession(socket)
        if (!ctx || ctx.room.status !== 'lobby' || ctx.room.hostId !== ctx.playerId) return

        if (payload?.footballMode && ctx.room.sportId === 'football') {
          ctx.room.footballMode = sanitizeFootballMode(payload.footballMode)
          const allowed = getAllowedRounds(ctx.room.sportId, ctx.room.footballMode)
          if (!allowed.includes(ctx.room.roundsPerTeam)) {
            ctx.room.roundsPerTeam = getDefaultRounds(
              ctx.room.sportId,
              ctx.room.footballMode,
              ctx.room.mode
            )
          }
        }

        if (payload?.mode && (payload.mode === '1v1' || payload.mode === '2v2')) {
          const nextPerTeam = requiredPerTeam(payload.mode)
          if (ctx.room.players.length > nextPerTeam * 2) {
            reply?.({ ok: false, error: 'Há jogadores demais na sala para mudar para 1×1.' })
            return
          }
          ctx.room.mode = payload.mode
          if (payload.mode === '1v1' && ctx.room.players.length === 2) {
            ctx.room.players[0].team = 'A'
            ctx.room.players[1].team = 'B'
          }
        }

        const allowedRounds = getAllowedRounds(ctx.room.sportId, ctx.room.footballMode)
        if (payload?.roundsPerTeam && allowedRounds.includes(Number(payload.roundsPerTeam))) {
          ctx.room.roundsPerTeam = Number(payload.roundsPerTeam)
        }

        const snap = this.toSnapshot(ctx.room)
        reply?.({ ok: true, room: snap })
        this.io.to(ctx.room.code).emit('room:state', snap)
      }
    )

    socket.on('room:toggle_ready', (arg1?: unknown, arg2?: AckFn) => {
      const ack = extractAck(arg1, arg2)
      const payload =
        arg1 && typeof arg1 === 'object'
          ? (arg1 as { code?: string; clientId?: string; ready?: boolean })
          : undefined
      const ctx = this.resolveSession(socket, payload)
      if (!ctx) {
        ack?.({ ok: false, error: 'Sessão desconectada da sala. Recarregue ou entre novamente.' })
        return
      }
      if (ctx.room.status !== 'lobby') {
        ack?.({ ok: true, room: this.toSnapshot(ctx.room) })
        return
      }
      const player = ctx.room.players.find((p) => p.id === ctx.playerId)
      if (!player) {
        ack?.({ ok: false, error: 'Jogador não encontrado na sala.' })
        return
      }
      player.ready = typeof payload?.ready === 'boolean' ? payload.ready : !player.ready
      const snap = this.toSnapshot(ctx.room)
      this.io.to(ctx.room.code).emit('room:state', snap)
      ack?.({ ok: true, room: snap })
    })

    socket.on('room:update_profile', (payload: { name?: string; countryCode?: string; code?: string; clientId?: string }) => {
      const ctx = this.resolveSession(socket, payload)
      if (!ctx || ctx.room.status !== 'lobby') return
      const player = ctx.room.players.find((p) => p.id === ctx.playerId)
      if (!player) return
      if (payload?.name !== undefined) player.name = sanitizeName(payload.name)
      if (payload?.countryCode !== undefined) player.countryCode = sanitizeCountry(payload.countryCode)
      this.io.to(ctx.room.code).emit('room:state', this.toSnapshot(ctx.room))
    })

    socket.on('room:start_match', (arg1?: unknown, arg2?: AckFn) => {
      const ack = extractAck(arg1, arg2)
      const payload =
        arg1 && typeof arg1 === 'object'
          ? (arg1 as { code?: string; clientId?: string })
          : undefined
      const ctx = this.resolveSession(socket, payload)
      if (!ctx) {
        ack?.({ ok: false, error: 'Você não está em uma sala.' })
        return
      }
      const { room, playerId } = ctx
      if (room.hostId !== playerId) {
        ack?.({ ok: false, error: 'Apenas o criador da sala pode iniciar.' })
        return
      }
      if (room.status !== 'lobby') return

      const perTeam = requiredPerTeam(room.mode)
      const teamA = room.players.filter((p) => p.team === 'A')
      const teamB = room.players.filter((p) => p.team === 'B')
      if (teamA.length !== perTeam || teamB.length !== perTeam) {
        ack?.({
          ok: false,
          error: `É preciso ter ${perTeam} jogador(es) no Time A e ${perTeam} no Time B para iniciar.`,
        })
        return
      }

      const notReady = room.players.find((p) => !p.isHost && !p.ready)
      if (notReady) {
        ack?.({ ok: false, error: `Aguardando ${notReady.name} marcar "Pronto".` })
        return
      }

      this.startRoomMatch(room)
      ack?.({ ok: true, room: this.toSnapshot(room) })
    })

    socket.on('room:rematch', (payload?: { returnToLobby?: boolean }) => {
      const ctx = this.getSession(socket)
      if (!ctx) return
      const { room, playerId } = ctx
      if (payload?.returnToLobby) {
        const hasDisconnect = room.players.some((p) => !p.connected)
        if (room.status === 'finished' || hasDisconnect || room.hostId === playerId) {
          this.clearAllMatchTimers(room)
          this.clearAllGraceTimers(room)
          room.status = 'lobby'
          room.footballMatch = null
          room.penaltyMatch = null
          room.buttonSoccerMatch = null
          room.scoreHeroMatch = null
          room.headBallMatch = null
          room.dribbleRushMatch = null
          room.fencingMatch = null
          room.players = room.players.filter((p) => p.connected)
          room.players.forEach((p) => {
            p.ready = p.isHost
          })
          this.ensureHost(room)
          this.io.to(room.code).emit('room:state', this.toSnapshot(room))
        }
        return
      }

      if (room.hostId !== playerId || room.status !== 'finished') return
      const perTeam = requiredPerTeam(room.mode)
      const teamA = room.players.filter((p) => p.team === 'A' && p.connected)
      const teamB = room.players.filter((p) => p.team === 'B' && p.connected)
      if (teamA.length !== perTeam || teamB.length !== perTeam) return
      this.startRoomMatch(room)
    })

    // Eventos específicos do Futebol (Faltas & Goleiro)
    socket.on('football:glove_move', (payload: { gx: number; gy: number }) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'freekicks') return
      this.football.handleGloveMove(ctx.room, socket, ctx.playerId, payload)
    })

    socket.on('football:shoot', (payload: FootballShotPayload) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'freekicks') return
      this.football.handleShoot(ctx.room, socket, ctx.playerId, payload)
    })

    socket.on('football:resolve_shot', (payload: FootballResolvePayload) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'freekicks') return
      this.football.handleResolveShot(ctx.room, socket, ctx.playerId, payload)
    })

    // Eventos específicos de Pênaltis Online
    socket.on('pen:glove_move', (payload: { gx: number; gy: number }) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'penalties') return
      this.penalty.handleGloveMove(ctx.room, socket, ctx.playerId, payload)
    })

    socket.on('pen:shoot', (payload: PenaltyShotPayload) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'penalties') return
      this.penalty.handleShoot(ctx.room, socket, ctx.playerId, payload)
    })

    socket.on('pen:resolve_shot', (payload: PenaltyResolvePayload) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'penalties') return
      this.penalty.handleResolveShot(ctx.room, socket, ctx.playerId, payload)
    })

    // Eventos específicos de Futebol de Botão Online
    socket.on(
      'bs:aim',
      (payload: { capId?: string; pullX?: number; pullY?: number; power?: ButtonSoccerPower | null }) => {
        const ctx = this.getSession(socket)
        if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'button_soccer') return
        this.buttonSoccer.handleAim(ctx.room, socket, ctx.playerId, payload)
      }
    )

    socket.on(
      'bs:shoot',
      (payload: {
        seq?: number
        capId?: string
        vx?: number
        vy?: number
        power?: ButtonSoccerPower | null
      }) => {
        const ctx = this.getSession(socket)
        if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'button_soccer') return
        this.buttonSoccer.handleShoot(ctx.room, socket, ctx.playerId, payload)
      }
    )

    // Eventos específicos de Jogada de Mestre Online
    socket.on('sh:progress', (payload: { stageIndex?: number; attempts?: number; touches?: number }) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'score_hero') return
      this.scoreHero.handleProgress(ctx.room, ctx.playerId, payload)
    })

    socket.on(
      'sh:stage_complete',
      (payload: {
        stageIndex?: number
        scored?: boolean
        attempts?: number
        touches?: number
        stars?: number
        beautyScore?: number
        beautyTag?: string
      }) => {
        const ctx = this.getSession(socket)
        if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'score_hero') return
        this.scoreHero.handleStageComplete(ctx.room, ctx.playerId, payload)
      }
    )

    // Eventos específicos de Cabeçudinhos 2D Online
    socket.on('hb:input', (payload: HeadBallInputPayload) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'head_ball') return
      this.headBall.handleInput(ctx.room, ctx.playerId, payload)
    })

    socket.on('hb:power', (payload: { power?: HeadBallPower }) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'head_ball') return
      const p = payload?.power
      if (p === 'fire' || p === 'freeze' || p === 'big_goal') {
        this.headBall.handlePower(ctx.room, ctx.playerId, p)
      }
    })

    // Eventos específicos de Drible & Arrancada Online
    socket.on('dr:input', (payload: DribbleRushInputPayload) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'football' || ctx.room.footballMode !== 'dribble_rush') return
      this.dribbleRush.handleInput(ctx.room, ctx.playerId, payload)
    })

    // Eventos específicos da Esgrima Olímpica
    socket.on('fe:step', (payload: { dir: -1 | 1 }) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'fencing') return
      this.fencing.handleStep(ctx.room, ctx.playerId, payload?.dir === -1 ? -1 : 1)
    })

    socket.on('fe:dodge', () => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'fencing') return
      this.fencing.handleDodge(ctx.room, ctx.playerId)
    })

    socket.on('fe:action', (payload: { action: FencingOnlineAction }) => {
      const ctx = this.getSession(socket)
      if (!ctx || ctx.room.sportId !== 'fencing') return
      this.fencing.handleAction(ctx.room, ctx.playerId, payload?.action)
    })

    socket.on('disconnect', () => {
      this.handleDisconnect(socket)
    })
  }

  private rejoinPlayer(
    room: InternalRoom,
    socket: Socket,
    player: RoomPlayer,
    name?: string,
    countryCode?: string,
    ack?: AckFn
  ): void {
    const pendingGrace = room.graceTimers.get(player.id)
    if (pendingGrace) {
      clearTimeout(pendingGrace)
      room.graceTimers.delete(player.id)
    }

    if (name && name.trim()) player.name = sanitizeName(name)
    if (countryCode && countryCode.trim()) player.countryCode = sanitizeCountry(countryCode)
    player.connected = true

    this.bindSocketToPlayer(socket, room.code, player.id)

    const snap = this.toSnapshot(room)
    ack?.({ ok: true, room: snap })
    this.io.to(room.code).emit('room:state', snap)

    // Reenvia estado em andamento para sincronizar canvas do jogador que retornou
    if (room.status === 'playing' && room.footballMatch?.currentRound) {
      socket.emit('football:round_start', room.footballMatch.currentRound)
      if (room.footballMatch.phase === 'flying' && room.footballMatch.lastShot) {
        socket.emit('football:shot_fired', room.footballMatch.lastShot)
      }
      if (room.footballMatch.phase === 'result' && room.footballMatch.lastResult) {
        socket.emit('football:round_result', room.footballMatch.lastResult)
      }
    }
    if (room.status === 'playing' && room.penaltyMatch?.currentRound) {
      socket.emit('pen:round_start', room.penaltyMatch.currentRound)
      if (room.penaltyMatch.phase === 'flying' && room.penaltyMatch.lastShot) {
        socket.emit('pen:shot_fired', room.penaltyMatch.lastShot)
      }
      if (room.penaltyMatch.phase === 'result' && room.penaltyMatch.lastResult) {
        socket.emit('pen:round_result', room.penaltyMatch.lastResult)
      }
    }
  }

  private getSession(socket: Socket): { room: InternalRoom; playerId: string } | null {
    const info = this.socketToSession.get(socket.id)
    if (!info) return null
    const room = this.rooms.get(info.code)
    if (!room) return null
    return { room, playerId: info.playerId }
  }

  private resolveSession(
    socket: Socket,
    fallback?: { code?: string; clientId?: string }
  ): { room: InternalRoom; playerId: string } | null {
    const existing = this.getSession(socket)
    if (existing) return existing

    const code = String(fallback?.code ?? '').trim().toUpperCase()
    const clientId = sanitizeClientId(fallback?.clientId, '')
    if (!code || !clientId) return null

    const room = this.rooms.get(code)
    if (!room) return null
    const player = room.players.find((p) => p.id === clientId)
    if (!player) return null

    const pendingGrace = room.graceTimers.get(player.id)
    if (pendingGrace) {
      clearTimeout(pendingGrace)
      room.graceTimers.delete(player.id)
    }
    player.connected = true
    this.bindSocketToPlayer(socket, room.code, player.id)
    return { room, playerId: player.id }
  }

  private ensureHost(room: InternalRoom): void {
    const currentHost = room.players.find((p) => p.id === room.hostId && p.connected)
    if (currentHost) return
    const nextHost = room.players.find((p) => p.connected) ?? room.players[0]
    if (!nextHost) return
    room.players.forEach((p) => {
      p.isHost = p.id === nextHost.id
    })
    room.hostId = nextHost.id
    nextHost.ready = true
  }

  private removePlayerNow(room: InternalRoom, playerId: string): void {
    const timer = room.graceTimers.get(playerId)
    if (timer) {
      clearTimeout(timer)
      room.graceTimers.delete(playerId)
    }

    const activeSocketId = this.playerSockets.get(playerId)
    if (activeSocketId) {
      this.socketToSession.delete(activeSocketId)
      this.playerSockets.delete(playerId)
    }

    if (room.status === 'lobby') {
      room.players = room.players.filter((p) => p.id !== playerId)
      if (room.players.length === 0) {
        this.clearAllMatchTimers(room)
        this.clearAllGraceTimers(room)
        this.rooms.delete(room.code)
        return
      }
      this.ensureHost(room)
      this.io.to(room.code).emit('room:state', this.toSnapshot(room))
      return
    }

    const player = room.players.find((p) => p.id === playerId)
    if (player) player.connected = false

    const anyConnected = room.players.some((p) => p.connected)
    if (!anyConnected) {
      this.clearAllMatchTimers(room)
      this.clearAllGraceTimers(room)
      this.rooms.delete(room.code)
      return
    }

    this.ensureHost(room)
    this.io.to(room.code).emit('room:state', this.toSnapshot(room))
  }

  private explicitLeave(socket: Socket): void {
    const info = this.socketToSession.get(socket.id)
    if (!info) return
    this.socketToSession.delete(socket.id)
    socket.leave(info.code)

    const room = this.rooms.get(info.code)
    if (!room) return
    this.removePlayerNow(room, info.playerId)
  }

  private handleDisconnect(socket: Socket): void {
    const info = this.socketToSession.get(socket.id)
    if (!info) return
    this.socketToSession.delete(socket.id)

    // Se o jogador já reconectou em outro socket, ignora o disconnect antigo
    if (this.playerSockets.get(info.playerId) !== socket.id) return

    const room = this.rooms.get(info.code)
    if (!room) return

    const player = room.players.find((p) => p.id === info.playerId)
    if (!player) return

    player.connected = false
    this.io.to(room.code).emit('room:state', this.toSnapshot(room))

    // Mantém vaga e sala intactas durante o período de tolerância (troca de app / WhatsApp!)
    const prevTimer = room.graceTimers.get(player.id)
    if (prevTimer) clearTimeout(prevTimer)

    const timer = setTimeout(() => {
      room.graceTimers.delete(player.id)
      const current = room.players.find((p) => p.id === player.id)
      if (!current || current.connected) return
      this.removePlayerNow(room, player.id)
    }, DISCONNECT_GRACE_MS)

    room.graceTimers.set(player.id, timer)
  }
}
