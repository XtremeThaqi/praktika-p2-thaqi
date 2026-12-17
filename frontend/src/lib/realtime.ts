import Echo from 'laravel-echo'
import Pusher from 'pusher-js'
import { ensureCsrf, request } from './api'
import { createChannelAuthorizer, BROADCAST_AUTHORIZATION_PATH, type ChannelAuthorizationData } from './realtime-auth'
import {
  connectionStateForTransport,
  createSubscriptionHub,
  enabledTransportsFor,
  shouldAttemptTransportReconnect,
  type ConnectionState,
  type Unsubscribe,
} from './realtime-state'

export type OrderStateEvent = {
  order_id: number
  branch_id: number
  status: string
  status_version: number
  estimated_ready_at_utc: string | null
  change_type: string
  occurred_at_utc: string
}

type EchoClient = Echo<'reverb'>

const appKey = (import.meta.env.VITE_REVERB_APP_KEY || '').trim()
const host = (import.meta.env.VITE_REVERB_HOST || '127.0.0.1').trim()
const port = Number(import.meta.env.VITE_REVERB_PORT || 8080)
const scheme = (import.meta.env.VITE_REVERB_SCHEME || 'http').trim() === 'https' ? 'https' : 'http'
const configured = appKey.length > 0
const RECONNECT_MIN_INTERVAL_MS = 2_000

let client: EchoClient | null = null
let connectionState: ConnectionState = configured ? 'reconnecting' : 'unconfigured'
let lastReconnectAttemptAt: number | null = null
const connectionListeners = new Set<(state: ConnectionState) => void>()

function publishState(next: ConnectionState): void {
  if (connectionState === next) return
  connectionState = next
  connectionListeners.forEach((listener) => listener(next))
}

function currentState(): ConnectionState {
  return connectionState
}

function online(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine
}

/** The transport's own view of the connection, or null when it is unknown. */
function currentTransportStatus(): string | null {
  if (!client) return null
  try {
    const status = client.connectionStatus()
    return typeof status === 'string' ? status : null
  } catch {
    return null
  }
}

/**
 * Returning online is not the same thing as the WebSocket reconnecting. Ask
 * pusher-js to start a real connection attempt when it is safe to do so. The
 * call is rate limited and pusher-js ignores it while a connection or retry
 * runner already exists.
 */
function attemptTransportReconnect(): void {
  const echo = ensureClient()
  if (!echo) return

  const now = Date.now()
  if (!shouldAttemptTransportReconnect({
    online: online(),
    state: connectionState,
    lastAttemptAt: lastReconnectAttemptAt,
    now,
    minimumIntervalMs: RECONNECT_MIN_INTERVAL_MS,
  })) return

  lastReconnectAttemptAt = now
  try {
    const connection = echo.connector.pusher?.connection
    // pusher-js ignores connect() while an attempt or its back-off is pending,
    // so abandon that first: the new attempt starts now, not after the wait.
    // Channels are re-joined automatically once it connects.
    if (connection && connection.state !== 'connected') connection.disconnect()
    connection?.connect()
  } catch {
    // pusher-js keeps its own retry schedule; a failed attempt is not fatal.
  }
}

function ensureClient(): EchoClient | null {
  if (!configured) return null
  if (client) return client

  client = new Echo<'reverb'>({
    broadcaster: 'reverb',
    Pusher,
    key: appKey,
    wsHost: host,
    wsPort: port,
    wssPort: port,
    forceTLS: scheme === 'https',
    enabledTransports: enabledTransportsFor(scheme),
    authorizer: createChannelAuthorizer(async ({ socket_id, channel_name }) => {
      await ensureCsrf()
      return request<ChannelAuthorizationData>(BROADCAST_AUTHORIZATION_PATH, {
        method: 'POST',
        body: JSON.stringify({ socket_id, channel_name }),
      })
    }),
  })

  client.connector.onConnectionChange((status) => {
    // While the browser reports no network, "connected" from the socket is
    // stale; keep the honest offline label until the browser returns online.
    const mapped = connectionStateForTransport(status)
    publishState(mapped === 'connected' && !online() ? 'offline' : mapped)
  })

  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => {
      // The browser detects the loss before the socket does, so show it at once.
      publishState('offline')
    })
    window.addEventListener('online', () => {
      attemptTransportReconnect()
      // Do not assume "reconnecting": re-read the transport so a socket that
      // never actually dropped returns to "connected" instead of showing a
      // false reconnect label forever. Returning from offline triggers exactly
      // one authoritative reload through didReconnect.
      const status = currentTransportStatus()
      if (status) publishState(connectionStateForTransport(status))
    })
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') attemptTransportReconnect()
    })
  }

  return client
}

export function isRealtimeConfigured(): boolean {
  return configured
}

export function subscribeToRealtimeState(listener: (state: ConnectionState) => void): Unsubscribe {
  connectionListeners.add(listener)
  listener(connectionState)
  return () => {
    connectionListeners.delete(listener)
  }
}

export function getRealtimeState(): ConnectionState {
  return currentState()
}

const orderEventListeners = new Set<(event: OrderStateEvent) => void>()

/**
 * Hear every order event on channels this page already follows, without
 * joining any channel. The notification bell uses it to re-check its count.
 */
export function onAnyOrderEvent(listener: (event: OrderStateEvent) => void): Unsubscribe {
  orderEventListeners.add(listener)
  return () => {
    orderEventListeners.delete(listener)
  }
}

const channelHub = createSubscriptionHub<OrderStateEvent>((channel, dispatch) => {
  const echo = ensureClient()
  if (!echo) return () => {}

  const subscription = echo.private(channel)
  const handler = (payload: OrderStateEvent) => {
    dispatch(payload)
    orderEventListeners.forEach((listener) => listener(payload))
  }
  subscription.listen('.OrderStateChanged', handler)

  return () => {
    subscription.stopListening('.OrderStateChanged', handler)
    echo.leave(channel)
  }
})

export function subscribeToOrder(orderId: number, listener: (event: OrderStateEvent) => void): Unsubscribe {
  return channelHub(`orders.${orderId}`, listener)
}

export function subscribeToManagerOrders(branchId: number, listener: (event: OrderStateEvent) => void): Unsubscribe {
  return channelHub(`branches.${branchId}.orders`, listener)
}

export function subscribeToKitchenOrders(branchId: number, stationId: number | null, listener: (event: OrderStateEvent) => void): Unsubscribe {
  const channel = stationId === null ? `branches.${branchId}.kitchen` : `stations.${stationId}`
  return channelHub(channel, listener)
}

/**
 * Ask the transport to try again now (rate limited). The tracking page calls
 * this on a timer while live updates are down, so recovery does not depend on
 * the browser firing an online or visibility event.
 */
export function retryRealtimeConnection(): void {
  attemptTransportReconnect()
}

export type UserNotificationEvent = {
  id: string
  type: string
  kind?: string
  title?: string
  message?: string
  order_id?: number | null
  tracking_path?: string | null
}

const userNotificationHub = createSubscriptionHub<UserNotificationEvent>((channel, dispatch) => {
  const echo = ensureClient()
  if (!echo) return () => {}

  const subscription = echo.private(channel)
  subscription.notification((payload: UserNotificationEvent) => dispatch(payload))

  return () => {
    echo.leave(channel)
  }
})

/** The signed-in customer's own notifications, pushed as they are saved. */
export function subscribeToUserNotifications(userId: number, listener: (event: UserNotificationEvent) => void): Unsubscribe {
  return userNotificationHub(`users.${userId}`, listener)
}
