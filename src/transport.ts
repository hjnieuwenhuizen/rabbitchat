import type { Profile } from '../functions/src/discovery.ts'
import type { Command, Session, Contact, SocialCommand } from '../functions/src/contracts.ts'

export interface Reply {
    state: Session
    iceServers?: RTCIceServer[]
}

export interface Verification {
    age?: number
    url?: string
    pending?: boolean
}

export interface Transport {
    card(value?: Profile): Promise<Profile | null>
    verify(start: boolean): Promise<Verification>
    social(action: SocialCommand): Promise<Contact[]>
    logout(): Promise<void>
    uid: string
    send(command: Command): Promise<Reply>
    listen(update: (state: Session) => void, fail: () => void): () => void
}

export const local = import.meta.env.DEV && !import.meta.env.VITE_FIREBASE_PROJECT_ID

function review(): Transport {
    const token = sessionStorage.getItem('rc-guest') ?? crypto.randomUUID()
    sessionStorage.setItem('rc-guest', token)

    async function post<T = Session>(
        command: Command | { type: 'read' } | { type: 'social'; action: SocialCommand },
    ): Promise<T> {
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
        uid: token,
        async logout() {
            sessionStorage.removeItem('rc-guest')
        },
        async card(value) {
            return value ?? null
        },
        async verify() {
            return {}
        },
        social(action) {
            return post<Contact[]>({ type: 'social', action })
        },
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
