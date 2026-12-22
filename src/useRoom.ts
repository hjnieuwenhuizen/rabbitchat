import { useEffect, useRef, useState } from 'react'
import { connect, local, type Transport } from './transport.ts'
import {
    queueLeaseMs,
    callDurationMs,
    type Command,
    type Session,
    type Topic,
    type Reason,
} from '../functions/src/contracts.ts'
import { Peer, practice, type Media } from './peer.ts'
import { avatar } from './avatar.ts'
import { prompt } from './prompts.ts'
import { decode, type Packet } from './conversation.ts'
import type { Profile, Search } from '../functions/src/discovery.ts'

export type Exit = 'leave' | 'next' | 'block' | Reason
type Device = keyof Media
export type Message = Packet & { mine: boolean }

export interface End {
    vibe?: string
    note?: string
    room: string
    name: string
    shared: Topic[]
    solo: boolean
}

export interface Options {
    topics: Topic[]
    solo: boolean
    profile: Profile
    search: Search
    reconnect?: string
    exit: (msg: string, end?: End) => void
}

const empty: Media = { audio: null, video: null }

function exitCommand({ id, room }: Session, action: Exit): Command {
    if (action === 'leave' || action === 'next') return { type: 'leave', id, room }
    if (action === 'block') return { type: 'block', id, room }
    return { type: 'report', id, room, reason: action }
}

function exitMessage(action: Exit, solo: boolean): string {
    if (action === 'leave' || action === 'next') return ''
    if (solo) return 'Practice call ended. No report was sent.'
    return action === 'block' ? 'Blocked for this session.' : 'Report saved. Match blocked.'
}

export function useRoom({ topics, solo, profile, search, reconnect, exit }: Options) {
    const [state, setState] = useState<Session>()
    const [media, setMedia] = useState<Media>(empty)
    const [remote, setRemote] = useState<MediaStream>()
    const [problem, setProblem] = useState('')
    const [busy, setBusy] = useState(false)
    const [ready, setReady] = useState(false)
    const [messages, setMessages] = useState<Message[]>([])
    const [now, setNow] = useState(Date.now)
    const vibe = useRef('')
    const tracks = useRef<Media>(empty)
    const pending = useRef(new Set<Device>())
    const devices = useRef(0)
    const active = useRef<Session | undefined>(undefined)
    const api = useRef<Transport | undefined>(undefined)
    const call = useRef<Peer | null>(null)
    const closing = useRef(false)
    const retryAt = useRef(0)
    const [round, setRound] = useState(0)
    const practiceTopic = topics[round % topics.length]

    function remember(m: Message) {
        setMessages((prev) => [...prev.slice(-49), m])
    }

    function after(s?: Session): End | undefined {
        return s?.room && !reconnect && (s.phase === 'live' || (s.phase === 'ended' && s.accepted))
            ? { room: s.room, name: s.other, shared: s.shared, solo, vibe: vibe.current }
            : undefined
    }

    function cameraReady() {
        return (
            !!tracks.current.video &&
            tracks.current.video.readyState === 'live' &&
            tracks.current.video.enabled &&
            !tracks.current.video.muted
        )
    }

    function release(keepCamera = false) {
        devices.current++
        pending.current.clear()
        tracks.current.audio?.stop()
        if (!keepCamera) tracks.current.video?.stop()
        tracks.current = keepCamera ? { video: tracks.current.video, audio: null } : empty
        setMedia(tracks.current)
        call.current?.close()
        call.current = null
    }

    function update(s: Session) {
        // Listener updates and command replies can arrive out of order.
        if (closing.current || active.current?.id !== s.id || active.current.revision >= s.revision)
            return
        const previous = active.current
        active.current = s
        setNow(Date.now())
        if (s.phase === 'ended') {
            closing.current = true
            release()
            exit('Your match left or the room expired.', after(previous))
        } else setState(s)
    }

    async function finish(action: Exit = 'leave', message = '') {
        if (closing.current) return
        closing.current = true
        release(action === 'next' && !solo)
        setBusy(true)
        const ticket = active.current
        active.current = undefined
        setState(undefined)
        setRemote(undefined)
        setReady(false)
        setMessages([])
        setProblem('')
        if (ticket && api.current) {
            try {
                await api.current.send(exitCommand(ticket, action))
            } catch {
                release()
                exit('Disconnected. The server couldn’t confirm your request.')
                return
            }
        }
        if (action === 'next') {
            const delay = retryAt.current - Date.now()
            if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
            if (!solo && !cameraReady()) {
                release()
                exit('Camera stopped.')
                return
            }
            setRound((r) => r + 1)
            closing.current = false
            setBusy(false)
            return
        }
        exit(message || exitMessage(action, solo), action === 'leave' ? after(ticket) : undefined)
    }

    function lost() {
        void finish('leave', 'Connection lost. Try again in a moment.')
    }

    async function join() {
        if (active.current || closing.current) return
        if (!solo && !cameraReady()) {
            setProblem('Turn on your camera to join a video call.')
            return
        }
        const first: Session = {
            id: crypto.randomUUID(),
            revision: 0,
            room: '',
            shared: [],
            accepted: false,
            offerer: false,
            remoteSDP: '',
            other: '',
            phase: 'waiting',
            expires: Date.now() + queueLeaseMs,
        }
        vibe.current = ''
        setNow(Date.now())
        active.current = first
        if (local && solo) {
            const names = ['Biscuit', 'Poppy', 'Waffles']
            const partner = names[round % names.length]
            update({
                ...first,
                phase: 'found',
                other: partner,
                goal: search.goal,
                card: {
                    name: partner,
                    age: 28,
                    gender: 'Non-binary',
                    pronouns: 'they/them',
                    traits: ['Playful', 'Night owl'],
                    language: 'English',
                    country: 'Wonderland',
                    bio: 'Record collector. Amateur carrot cake critic.',
                },
                shared: [practiceTopic],
                room: first.id,
                revision: 1,
            })
            return
        }
        setBusy(true)
        try {
            const client = await connect()
            if (active.current?.id !== first.id) return
            api.current = client
            const reply = await client.send({
                type: 'join',
                id: first.id,
                topics,
                profile,
                search,
                ...(reconnect ? { reconnect } : {}),
            })
            if (active.current?.id !== first.id) {
                await client.send({ type: 'leave', id: first.id, room: '' })
                return
            }
            retryAt.current = Date.now() + 1000
            update(reply.state)
        } catch {
            if (active.current?.id === first.id) {
                active.current = undefined
                setProblem('Matching is unavailable. Please try again later.')
            }
        } finally {
            setBusy(false)
        }
    }

    async function accept() {
        if (!state || busy || state.accepted) return
        if (!solo && !cameraReady()) {
            void finish('leave', 'Camera unavailable. Reconnect to try again.')
            return
        }
        if (local && solo) {
            update({
                ...state,
                phase: 'live',
                revision: state.revision + 1,
                accepted: true,
                expires: Date.now() + callDurationMs,
            })
            return
        }
        setBusy(true)
        try {
            update((await api.current!.send({ type: 'accept', id: state.id, room: state.room })).state)
        } catch {
            lost()
        } finally {
            setBusy(false)
        }
    }

    function change(kind: Device, track: MediaStreamTrack | null) {
        tracks.current[kind]?.stop()
        tracks.current = { ...tracks.current, [kind]: track }
        setMedia(tracks.current)
        if (track && kind === 'video' && !solo)
            track.onmute = () => {
                window.setTimeout(() => {
                    if (tracks.current.video === track && track.muted)
                        void finish('leave', 'Camera stopped. Video is required.')
                }, 3500)
            }
        if (track)
            track.onended = () => {
                if (kind === 'video' && !solo && tracks.current.video === track) {
                    void finish('leave', 'Camera disconnected. Video is required.')
                    return
                }
                if (tracks.current[kind] === track) change(kind, null)
            }
    }

    async function toggle(kind: Device) {
        setProblem('')
        if (tracks.current[kind]) {
            if (kind === 'video' && !solo && active.current) {
                void finish('leave', 'Camera stopped.')
                return
            }
            change(kind, null)
            return
        }
        const version = devices.current
        if (pending.current.has(kind) || closing.current) return
        pending.current.add(kind)
        try {
            const stream = await navigator.mediaDevices.getUserMedia(
                kind === 'video'
                    ? {
                          video: {
                              width: { ideal: 640 },
                              height: { ideal: 480 },
                              frameRate: { ideal: 20 },
                          },
                      }
                    : { audio: true },
            )
            const track = stream.getTracks()[0]
            // The user may have left while the permission prompt was open.
            if (version !== devices.current) {
                track.stop()
                return
            }
            change(kind, track)
        } catch {
            if (version === devices.current)
                setProblem(
                    (kind === 'video' ? 'Camera' : 'Microphone') +
                        ' unavailable. Check your device permissions.',
                )
        } finally {
            if (version === devices.current) pending.current.delete(kind)
        }
    }

    function send(packet: Packet): boolean {
        const wire = JSON.stringify(packet)
        if (!ready || !decode(wire) || !call.current?.send(wire)) return false
        remember({ ...packet, mine: true })
        return true
    }

    useEffect(() => {
        const leave = () => {
            release()
            void finish()
        }
        window.addEventListener('pagehide', leave)
        return () => {
            window.removeEventListener('pagehide', leave)
            release()
        }
    }, [])

    useEffect(() => {
        if (solo || round > 0) void join()
    }, [round])
    const id = state?.id
    const phase = state?.phase

    useEffect(() => {
        if (!id) return
        const timer = setInterval(() => {
            const s = active.current
            const time = Date.now()
            setNow(time)
            if (s && time >= s.expires)
                void finish(
                    'leave',
                    s.phase === 'live' ? 'Time’s up. Calls last 15 minutes.' : 'The match timed out.',
                )
        }, 1000)
        const stop = api.current?.listen(update, () => {
            if (active.current?.id === id) lost()
        })
        return () => {
            clearInterval(timer)
            stop?.()
        }
    }, [id])

    useEffect(() => {
        if (!id || phase !== 'waiting') return
        const timer = setInterval(() => {
            api.current
                ?.send({ type: 'refresh', id, room: '' })
                .then((reply) => update(reply.state))
                .catch(() => {
                    if (active.current?.id === id) lost()
                })
        }, queueLeaseMs / 3)
        return () => clearInterval(timer)
    }, [id, phase])

    const fallback = useRef<MediaStreamTrack | null>(null)

    function currentMedia(): Media {
        return { audio: tracks.current.audio, video: tracks.current.video ?? fallback.current }
    }

    useEffect(() => {
        if (!state || phase !== 'live') return
        const { id, room, offerer } = state
        let disposed = false
        let cleanup: (() => void) | undefined
        const valid = () => !disposed && active.current?.id === id && !closing.current
        const events = {
            failed() {
                if (valid()) void finish('leave', 'The other guest left or the connection dropped.')
            },
            ready() {
                if (valid()) setReady(true)
            },
            receive(text: string) {
                const packet = decode(text)
                if (valid() && packet) remember({ ...packet, mine: false })
            },
        }
        const start = async () => {
            const relay =
                solo || local
                    ? undefined
                    : (await api.current!.send({ type: 'ice', id, room })).iceServers
            if (!valid()) return
            if (!local && !solo && !relay?.length) throw new Error('Relay unavailable')
            if (local && solo) {
                const bunny = avatar()
                fallback.current = bunny.track
                cleanup = bunny.close
                const test = practice(events, prompt[practiceTopic], currentMedia())
                cleanup = () => {
                    bunny.close()
                    test.close()
                }
                call.current = test.peer
                setRemote(test.peer.remote)
            } else {
                if (!cameraReady()) throw new Error('Camera unavailable')
                const peer = new Peer(offerer, relay, {
                    ...events,
                    async signal(sdp) {
                        if (valid())
                            update((await api.current!.send({ type: 'signal', id, room, sdp })).state)
                    },
                })
                cleanup = () => {
                    peer.close()
                }
                setRemote(peer.remote)
                await peer.start(currentMedia())
                if (!valid()) return
                call.current = peer
                await peer.setMedia(currentMedia())
                await peer.receive(active.current!.remoteSDP)
            }
        }
        void start().catch(events.failed)
        return () => {
            disposed = true
            cleanup?.()
            call.current = null
            fallback.current = null
        }
    }, [id, phase])

    useEffect(() => {
        const peer = call.current
        if (peer && state?.remoteSDP)
            peer.receive(state.remoteSDP).catch(() => {
                if (peer === call.current) lost()
            })
    }, [state?.remoteSDP])

    useEffect(() => {
        const peer = call.current
        peer?.setMedia(currentMedia()).catch(() => {
            if (peer === call.current) lost()
        })
    }, [media])
    const seconds = state ? Math.max(0, Math.ceil((state.expires - now) / 1000)) : 0
    return {
        state,
        media,
        remote,
        seconds,
        problem,
        busy,
        ready,
        messages,
        vibe,
        toggle,
        join,
        accept,
        finish,
        send,
    }
}
