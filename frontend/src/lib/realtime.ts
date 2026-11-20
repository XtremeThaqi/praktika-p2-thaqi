import Echo from 'laravel-echo'
import Pusher from 'pusher-js'
import {
  connectionStateForTransport,
  createSubscriptionHub,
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

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
const appKey = (import.meta.env.VITE_REVERB_APP_KEY || '').trim()
const host = (import.meta.env.VITE_REVERB_HOST || '127.0.0.1').trim()
const port = Number(import.meta.env.VITE_REVERB_PORT || 8080)
const scheme = (import.meta.env.VITE_REVERB_SCHEME || 'http').trim() === 'https' ? 'https' : 'http'
const configured = appKey.length > 0

let client: EchoClient | null = null
let connectionState: ConnectionState = configured ? 'reconnecting' : 'unconfigured'
const connectionListeners = new Set<(state: ConnectionState) => void>()

function publishState(next: ConnectionState): void {
  if (connectionState === next) return
  connectionState = next
  connectionListeners.forEach((listener) => listener(next))
}

function currentState(): ConnectionState {
  return connectionState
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
    enabledTransports: scheme === 'https' ? ['wss'] : ['ws'],
    authEndpoint: `${apiBaseUrl}/broadcasting/auth`,
    auth: {
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
    },
    withCredentials: true,
  })

  client.connector.onConnectionChange((status) => {
    publishState(connectionStateForTransport(status))
  })

  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => publishState('offline'))
    window.addEventListener('online', () => {
      if (connectionState !== 'connected') publishState('reconnecting')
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

const channelHub = createSubscriptionHub<OrderStateEvent>((channel, dispatch) => {
  const echo = ensureClient()
  if (!echo) return () => {}

  const subscription = echo.private(channel)
  const handler = (payload: OrderStateEvent) => dispatch(payload)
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
