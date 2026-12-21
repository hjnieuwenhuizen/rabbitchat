import type { Command, Session } from '../functions/src/contracts.ts'

export interface Reply {
  state: Session
  iceServers?: RTCIceServer[]
}
export interface Transport {
  send(command: Command): Promise<Reply>
  listen(update: (state: Session) => void, fail: () => void): () => void
}

export const local = import.meta.env.DEV && !import.meta.env.VITE_FIREBASE_PROJECT_ID

function review(): Transport {
  const token = crypto.randomUUID()
  async function post(command: Command | { type: 'read' }): Promise<Session> {
    const response = await fetch('/api/session', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
      keepalive: command.type === 'leave',
      signal: AbortSignal.timeout(9000),
    })
    const result = await response.json()
    if (!response.ok || !result) throw new Error(result?.error ?? 'Session lost')
    return result
  }
  return {
    async send(command) {
      return { state: await post(command) }
    },
    listen(update, fail) {
      let closed = false
      async function poll() {
        if (closed) return
        try {
          const state = await post({ type: 'read' })
          if (!closed) update(state)
        } catch {
          if (!closed) fail()
          return
        }
        if (!closed) setTimeout(poll, 700)
      }
      void poll()
      return () => {
        closed = true
      }
    },
  }
}

let instance: Promise<Transport> | undefined
export function connect(): Promise<Transport> {
  instance ??= (
    local ? Promise.resolve(review()) : import('./firebase.ts').then((m) => m.firebase())
  ).catch((error) => {
    instance = undefined
    throw error
  })
  return instance
}
