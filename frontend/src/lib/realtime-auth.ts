export type ChannelAuthorizationData = {
  auth: string
  channel_data?: string
  shared_secret?: string
}

export type ChannelAuthorizationCallback = (
  error: Error | null,
  data: ChannelAuthorizationData | null,
) => void

export type AuthorizableChannel = { name: string }

export type ChannelAuthorizer = {
  authorize: (socketId: string, callback: ChannelAuthorizationCallback) => void
}

export type ChannelAuthorizerGenerator = (channel: AuthorizableChannel) => ChannelAuthorizer

/**
 * Path for the Laravel broadcasting authorization endpoint. It is deliberately
 * relative: the shared credentialed request helper owns the API base URL and
 * prefixes it exactly once.
 */
export const BROADCAST_AUTHORIZATION_PATH = '/api/broadcasting/auth'

export type ChannelAuthorizationRequest = {
  socket_id: string
  channel_name: string
}

export function isChannelAuthorizationData(value: unknown): value is ChannelAuthorizationData {
  if (value === null || typeof value !== 'object') return false
  const auth = (value as { auth?: unknown }).auth
  return typeof auth === 'string' && auth.trim().length > 0
}

/**
 * Build the Pusher/Laravel Echo authorizer used for private channels. The
 * request is delegated to the application's credentialed HTTP helper so the
 * Sanctum session cookie and CSRF token travel with it. Pusher's built-in
 * authorizer uses XHR without credentials, which is what produced the Day 21
 * 403 responses.
 */
export function createChannelAuthorizer(
  post: (request: ChannelAuthorizationRequest) => Promise<ChannelAuthorizationData>,
): ChannelAuthorizerGenerator {
  return (channel) => ({
    authorize(socketId, callback) {
      let settled = false
      const settle = (error: Error | null, data: ChannelAuthorizationData | null) => {
        if (settled) return
        settled = true
        callback(error, data)
      }

      Promise.resolve()
        .then(() => post({ socket_id: socketId, channel_name: channel.name }))
        .then((data) => {
          if (!isChannelAuthorizationData(data)) {
            settle(new Error('The broadcasting authorization response was invalid.'), null)
            return
          }
          settle(null, data)
        })
        .catch((cause: unknown) => {
          settle(cause instanceof Error ? cause : new Error('Channel authorization failed.'), null)
        })
    },
  })
}
