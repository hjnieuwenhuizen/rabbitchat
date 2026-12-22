import { useEffect, useState } from 'react'
import { Send, Video, Flag, Heart, Clock, ArrowLeft, Ban } from 'lucide-react'
import { reasons, type Contact, type SocialCommand } from '../functions/src/contracts.ts'
import type { End } from './useRoom.ts'
import { connect } from './transport.ts'

interface Props {
    end?: End
    close: () => void
    call: (contact: Contact) => void
}

export function Contacts({ end, close, call }: Props) {
    const [list, setList] = useState<Contact[]>([])
    const [selected, setSelected] = useState(end?.room)
    const [error, setError] = useState('')
    const [draft, setDraft] = useState('')
    const [report, setReport] = useState(false)
    const [loading, setLoading] = useState(!end?.solo)
    const [demo, setDemo] = useState(false)
    const current = list.find((c) => c.room === selected)
    const room = selected ?? ''

    useEffect(() => {
        if (end?.solo) return
        let closed = false
        setLoading(true)
        const refresh = async () => {
            try {
                const data = await (
                    await connect()
                ).social(selected ? { type: 'thread', room: selected } : { type: 'list' })
                if (!closed) setList(data)
            } catch {
                if (!closed) setError('Couldn’t load connections. Try again later.')
            } finally {
                if (!closed) setLoading(false)
            }
        }
        void refresh()
        const timer = setInterval(
            () => {
                if (!document.hidden) void refresh()
            },
            selected ? 6000 : 20000,
        )
        return () => {
            closed = true
            clearInterval(timer)
        }
    }, [end, selected])

    async function act(command: SocialCommand) {
        if (loading) return
        if (end?.solo) {
            if (command.type === 'decide' && command.choice === 'keep') setDemo(true)
            else close()
            return
        }
        setLoading(true)
        setError('')
        try {
            const api = await connect()
            await api.social(command)
            if (command.type === 'message') setDraft('')
            if (command.type === 'remove' || (command.type === 'decide' && command.choice !== 'keep')) {
                close()
                return
            }
            setList(await api.social({ type: 'thread', room }))
        } catch {
            setError('Couldn’t confirm that action. Try again.')
        } finally {
            setLoading(false)
        }
    }
    const name = current?.name ?? end?.name

    return (
        <section className="contacts">
            {error && <p role="alert">{error}</p>}
            {!selected ? (
                <>
                    {!loading && !list.length && (
                        <p>
                            Your recent calls will appear here for 24 hours. Choose each other to keep
                            chatting.
                        </p>
                    )}
                    {list.map((c) => (
                        <button
                            key={c.room}
                            className="contactRow"
                            onClick={() => {
                                setSelected(c.room)
                                setReport(false)
                                setDraft('')
                            }}
                        >
                            {c.connected ? <Heart /> : <Clock />}
                            <b>{c.name}</b>
                            <span>
                                {c.connected
                                    ? 'Connected'
                                    : c.choice === 'keep'
                                      ? 'Saved privately'
                                      : c.choice === 'pass'
                                        ? 'Passed'
                                        : 'Recent call'}
                            </span>
                        </button>
                    ))}
                </>
            ) : (
                <>
                    {!end && (
                        <button
                            className="plain"
                            onClick={() => {
                                setList([])
                                setSelected(undefined)
                            }}
                        >
                            <ArrowLeft />
                            All connections
                        </button>
                    )}
                    {loading && !name ? (
                        <p>Loading…</p>
                    ) : !name || (!current && !end?.solo && !loading) ? (
                        <p>This connection is no longer available.</p>
                    ) : (
                        <>
                            {end?.note && <small>{end.note}</small>}
                            <h3>{name}</h3>
                            {end?.vibe && <small>Your private vibe check · {end.vibe}</small>}
                            {end?.solo && (
                                <p>Practice only · No real connection or report will be saved.</p>
                            )}
                            {report ? (
                                <>
                                    <p>Block this profile, or select a reason to report and block.</p>
                                    {reasons.map((reason) => (
                                        <button
                                            key={reason}
                                            className="report"
                                            onClick={() => act({ type: 'remove', room, reason })}
                                        >
                                            {reason}
                                            <Flag />
                                        </button>
                                    ))}
                                    <button
                                        className="alt"
                                        onClick={() => act({ type: 'remove', room })}
                                    >
                                        <Ban />
                                        Block only
                                    </button>
                                    <button className="plain" onClick={() => setReport(false)}>
                                        Cancel
                                    </button>
                                </>
                            ) : (
                                <>
                                    {demo ? (
                                        <>
                                            <p>
                                                In a real match, mutual interest unlocks messages and
                                                another video call.
                                            </p>
                                            <button className="go" onClick={close}>
                                                Got it
                                            </button>
                                        </>
                                    ) : current?.connected ? (
                                        <>
                                            <p>
                                                It’s mutual! Agree on a time here, then both select Video
                                                call.
                                            </p>
                                            <div className="mail" role="log">
                                                {current.messages.map((m, i) => (
                                                    <div
                                                        key={i}
                                                        className={m.mine ? 'bubble mine' : 'bubble'}
                                                    >
                                                        {m.text}
                                                    </div>
                                                ))}
                                            </div>
                                            <form
                                                onSubmit={(e) => {
                                                    e.preventDefault()
                                                    if (draft.trim())
                                                        void act({
                                                            type: 'message',
                                                            room,
                                                            text: draft.trim(),
                                                        })
                                                }}
                                            >
                                                <input
                                                    aria-label="Message"
                                                    value={draft}
                                                    placeholder="Message your connection"
                                                    maxLength={400}
                                                    onChange={(e) => setDraft(e.target.value)}
                                                />
                                                <button
                                                    disabled={!draft.trim() || loading}
                                                    aria-label="Send"
                                                >
                                                    <Send />
                                                </button>
                                            </form>
                                            <button className="go" onClick={() => call(current)}>
                                                <Video />
                                                Video call
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            {current?.choice === 'keep' ? (
                                                <p>
                                                    Saved privately. If they choose you within 24 hours,
                                                    you’ll find them in Connections.
                                                </p>
                                            ) : (
                                                <p>
                                                    Want to meet again? Only a mutual yes unlocks
                                                    messages and another call. You have 24 hours.
                                                </p>
                                            )}
                                            {current?.choice !== 'keep' && (
                                                <button
                                                    className="go"
                                                    disabled={loading}
                                                    onClick={() =>
                                                        act({ type: 'decide', room, choice: 'keep' })
                                                    }
                                                >
                                                    <Heart />
                                                    Keep in touch
                                                </button>
                                            )}
                                            <div className="row">
                                                <button
                                                    disabled={loading}
                                                    className="alt"
                                                    onClick={() =>
                                                        act({ type: 'decide', room, choice: 'later' })
                                                    }
                                                >
                                                    Maybe later
                                                </button>
                                                <button
                                                    className="plain"
                                                    disabled={loading}
                                                    onClick={() =>
                                                        act({ type: 'decide', room, choice: 'pass' })
                                                    }
                                                >
                                                    Move on
                                                </button>
                                            </div>
                                        </>
                                    )}
                                    <button className="plain" onClick={() => setReport(true)}>
                                        <Flag />
                                        Block or report
                                    </button>
                                </>
                            )}
                        </>
                    )}
                </>
            )}
        </section>
    )
}
