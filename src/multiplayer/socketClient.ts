import { io, type Socket } from 'socket.io-client'

export type ConnStatus = 'connecting' | 'connected' | 'disconnected'

const MP_URL = (import.meta.env.VITE_MP_URL as string | undefined) || window.location.origin
const CLIENT_ID_KEY = 'hub-olimpico-client-id-v1'
const ONLINE_ROOM_KEY = 'hub-olimpico-online-room-v1'
const ROOM_TTL_MS = 30 * 60 * 1000 // 30 minutos

export interface SavedOnlineRoom {
  code: string
  name: string
  countryCode: string
  savedAt: number
}

export function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_KEY)
    if (existing && existing.length >= 6) return existing
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `cid-${crypto.randomUUID()}`
        : `cid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(CLIENT_ID_KEY, id)
    return id
  } catch {
    return `cid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  }
}

export function loadSavedOnlineRoom(): SavedOnlineRoom | null {
  try {
    const raw = localStorage.getItem(ONLINE_ROOM_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedOnlineRoom>
    if (!parsed.code || !parsed.savedAt) return null
    if (Date.now() - parsed.savedAt > ROOM_TTL_MS) {
      localStorage.removeItem(ONLINE_ROOM_KEY)
      return null
    }
    return {
      code: String(parsed.code).toUpperCase(),
      name: String(parsed.name || 'Atleta'),
      countryCode: String(parsed.countryCode || 'BRA'),
      savedAt: parsed.savedAt,
    }
  } catch {
    return null
  }
}

export function saveOnlineRoom(data: Omit<SavedOnlineRoom, 'savedAt'>): void {
  try {
    localStorage.setItem(
      ONLINE_ROOM_KEY,
      JSON.stringify({ ...data, code: data.code.toUpperCase(), savedAt: Date.now() })
    )
  } catch {
    // ignora
  }
}

export function clearSavedOnlineRoom(): void {
  try {
    localStorage.removeItem(ONLINE_ROOM_KEY)
  } catch {
    // ignora
  }
}

let socketInstance: Socket | null = null

export function getMultiplayerSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(MP_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 400,
      reconnectionDelayMax: 3000,
    })
  } else if (!socketInstance.connected) {
    socketInstance.connect()
  }
  return socketInstance
}

export function disconnectMultiplayerSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect()
  }
}
