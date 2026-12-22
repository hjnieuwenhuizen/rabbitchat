import { useState, useRef, useEffect, useMemo } from 'react'
import {
    Shuffle,
    ShieldCheck,
    ArrowLeft,
    ArrowRight,
    Video,
    VideoOff,
    Mic,
    MicOff,
    Flag,
    Ban,
    SkipForward,
    PhoneOff,
    Volume2,
} from 'lucide-react'
import { reasons, type Topic } from '../functions/src/contracts.ts'
import { prompt } from './prompts.ts'
import { InCall } from './InCall.tsx'
import { local } from './transport.ts'
import { useRoom, type Options } from './useRoom.ts'
import { Sticker, Title, Dialog } from './ui.tsx'

function Feed({ stream, muted = false }: { stream: MediaStream; muted?: boolean }) {
    const ref = useRef<HTMLVideoElement>(null)
    const [blocked, setBlocked] = useState(false)

    useEffect(() => {
        const video = ref.current!
        video.srcObject = stream
        const play = () => {
            if (stream.active)
                video
                    .play()
                    .then(() => setBlocked(false))
                    .catch(() => setBlocked(true))
        }
        play()
        stream.addEventListener('addtrack', play)
        return () => {
            stream.removeEventListener('addtrack', play)
            video.srcObject = null
        }
    }, [stream])
    return (
        <>
            <video ref={ref} autoPlay muted={muted} playsInline />
            {blocked && (
                <button
                    className="alt unmute"
                    onClick={() =>
                        ref.current
                            ?.play()
                            .then(() => setBlocked(false))
                            .catch(() => {})
                    }
                >
                    <Volume2 />
                    Play
                </button>
            )}
        </>
    )
}

function Self({ track }: { track: MediaStreamTrack | null }) {
    const stream = useMemo(() => (track ? new MediaStream([track]) : null), [track])
    return (
        <div className="frame self">
            {stream ? (
                <Feed stream={stream} muted />
            ) : (
                <>
                    <img src="/rabbit.svg" alt="" />
                    <b>Camera off</b>
                </>
            )}
            <span className="badge">You</span>
        </div>
    )
}

function Stack({ list }: { list: Topic[] }) {
    return (
        <div className="stack">
            {list.map((t) => (
                <div key={t}>
                    <Sticker topic={t} />
                    <span className="tag">{t}</span>
                </div>
            ))}
        </div>
    )
}

export function Room(props: Options & { answers: string[] }) {
    const { topics: chosen, solo, reconnect } = props
    const {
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
    } = useRoom(props)
    const [safety, setSafety] = useState(false)

    useEffect(() => {
        setSafety(false)
    }, [state?.id])
    const live = state?.phase === 'live'
    const devices = (
        <div className="row devices">
            <button className="alt" aria-pressed={!!media.audio} onClick={() => toggle('audio')}>
                {media.audio ? <Mic /> : <MicOff />}Mic {media.audio ? 'on' : 'off'}
            </button>
            {state && !solo ? (
                <button className="alt" onClick={() => finish()}>
                    <VideoOff />
                    {state.phase === 'waiting' ? 'Cancel search' : 'Stop & leave'}
                </button>
            ) : (
                <button className="alt" aria-pressed={!!media.video} onClick={() => toggle('video')}>
                    {media.video ? <Video /> : <VideoOff />}
                    {media.video ? 'Camera on' : 'Start camera'}
                </button>
            )}
        </div>
    )
    const back = (
        <button className="plain" onClick={() => finish()}>
            <ArrowLeft />
            Edit stickers
        </button>
    )
    const next = (
        <button className="alt" disabled={busy} onClick={() => finish('next')}>
            <SkipForward />
            Next
        </button>
    )
    const leave = (
        <button className="alt leave" onClick={() => finish()}>
            <PhoneOff />
            Leave
        </button>
    )
    return (
        <main className={'stage enter ' + (live ? 'live' : '')}>
            {problem && (
                <p className="error" role="alert">
                    {problem}
                </p>
            )}
            {!state &&
                (solo || busy ? (
                    <h2>One sec…</h2>
                ) : (
                    <>
                        <Title accent="check">Quick</Title>
                        <p>
                            Start your camera to join. This preview stays private until you both accept.
                        </p>
                        <Self track={media.video} />
                        {devices}
                        <button className="go" disabled={!media.video} onClick={join}>
                            {reconnect ? 'Start private room' : 'Join queue'} <Shuffle />
                        </button>
                        {local && (
                            <p className="note">
                                Local queue · Open another tab to match on this device.
                            </p>
                        )}
                        {back}
                    </>
                ))}
            {state?.phase === 'waiting' && (
                <>
                    <Title accent="match…">Finding a</Title>
                    <div className="search">
                        <Stack list={chosen} />
                    </div>
                    <p role="status">
                        {reconnect
                            ? 'Waiting for your connection to join the private room.'
                            : 'Looking for a ' +
                              props.search.goal.toLowerCase() +
                              ' match with a shared sticker.'}
                    </p>
                    {local && !reconnect && (
                        <p className="note">Local queue · Pick a matching sticker in a second tab.</p>
                    )}
                    {devices}
                </>
            )}
            {state?.phase === 'found' && (
                <>
                    <Title accent={state.other + '!'}>Meet</Title>
                    <p>
                        {solo ? 'Practice with a simulated partner.' : 'Here’s what you have in common.'}
                    </p>
                    {state.card && (
                        <div className="matchFacts">
                            {[state.card.age, state.card.gender, state.card.pronouns, state.goal]
                                .filter((v) => v && v !== 'Prefer not to say')
                                .join(' · ')}
                        </div>
                    )}
                    <Stack list={state.shared} />
                    <div className="prompt">{prompt[state.shared[0]]}</div>
                    {!solo && devices}
                    <div className="row">
                        {!reconnect && next}
                        <button className="go" disabled={busy || state.accepted} onClick={accept}>
                            {state.accepted ? 'Waiting for them…' : 'Join call'}
                            <ArrowRight />
                        </button>
                    </div>
                    <p className="note" role="status">
                        <ShieldCheck /> {solo ? 'Simulated video · ' : 'Self-declared age · '}
                        {Math.min(seconds, 45)}s to join
                    </p>
                    {back}
                </>
            )}
            {live && (
                <>
                    <div className="callHead">
                        <h2>{state.other}</h2>
                        <span>{state.shared.join(' + ')}</span>
                        <span className="time">
                            {ready
                                ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
                                : 'Connecting…'}
                        </span>
                    </div>
                    <div className="call">
                        <div className="frame other">
                            {remote && <Feed stream={remote} />}
                            {!ready && <strong>Connecting…</strong>}
                            <Self track={media.video} />
                        </div>
                        <InCall
                            vibe={reconnect ? undefined : vibe}
                            state={state}
                            messages={messages}
                            ready={ready}
                            send={send}
                            answers={props.answers}
                        />
                    </div>
                    <div className="row controls">
                        {solo ? (
                            devices
                        ) : (
                            <button
                                className="alt"
                                aria-pressed={!!media.audio}
                                onClick={() => toggle('audio')}
                            >
                                {media.audio ? <Mic /> : <MicOff />}Mic {media.audio ? 'on' : 'off'}
                            </button>
                        )}
                        {!reconnect && next}
                        {leave}
                    </div>
                    <button className="plain" onClick={() => setSafety(true)}>
                        <Flag />
                        Block or report
                    </button>
                    {safety && (
                        <Dialog title="End this call?" close={() => setSafety(false)}>
                            <p>
                                Choose a reason to report and block, or just block. Either ends the call.
                            </p>
                            <p>
                                {solo
                                    ? 'Practice only. No reports will be sent.'
                                    : local
                                      ? 'Local reports stay in memory until the review server stops.'
                                      : 'Reports include the room, guest IDs and reason. Underage reports suspend matching for review.'}
                            </p>
                            {reasons.map((r) => (
                                <button className="report" key={r} onClick={() => finish(r)}>
                                    {r}
                                    <Flag />
                                </button>
                            ))}
                            <button className="alt" onClick={() => finish('block')}>
                                <Ban />
                                Block only
                            </button>
                        </Dialog>
                    )}
                </>
            )}
        </main>
    )
}
