import React, { useState, useRef, useEffect, type CSSProperties, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Check,
  Plus,
  Shuffle,
  CircleHelp,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Flag,
  Ban,
  Send,
  SkipForward,
  X,
  PhoneOff,
  Play,
  Volume2,
} from 'lucide-react'
import { topics, reasons, type Topic } from '../functions/src/contracts.ts'
import { prompt } from './prompts.ts'
import { local } from './transport.ts'
import { useRoom } from './useRoom.ts'
import '@fontsource/bowlby-one-sc/latin-400.css'
import '@fontsource-variable/dm-sans'
import './style.css'

function Sticker({ topic }: { topic: Topic }) {
  return (
    <svg
      className="art"
      aria-hidden="true"
      viewBox="-5 -7 150 112"
      stroke="#191824"
      strokeLinejoin="round"
      strokeLinecap="round"
      strokeWidth="3.3"
    >
      <use href={'#rs-' + topic} />
    </svg>
  )
}
function Title({ children, accent }: { children: ReactNode; accent: string }) {
  return (
    <h1>
      {children}{' '}
      <em>
        {accent}
        <svg viewBox="0 0 220 20" aria-hidden="true">
          <path
            d="M3 13Q110 -1 215 10Q149 8 87 17"
            stroke="currentColor"
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </em>
    </h1>
  )
}
function Picker({
  chosen,
  select,
  start,
}: {
  chosen: Topic[]
  select: (next: Topic[]) => void
  start: () => void
}) {
  return (
    <main className="picker enter">
      <Title accent="thing?">What’s your</Title>
      <div className="sub">
        <span>
          Pick a few stickers. <span>Meet someone who gets it.</span>
        </span>{' '}
        <output aria-label="Interests selected">{chosen.length} / 5</output>
      </div>
      <div className="grid" role="group" aria-label="Pick up to five interests">
        {topics.map((topic, i) => {
          const on = chosen.includes(topic)
          return (
            <button
              key={topic}
              aria-pressed={on}
              disabled={!on && chosen.length === 5}
              className="sticker"
              style={{ '--tilt': [-8, 6, -5, 7, 6, -7, 7, -8][i] + 'deg', '--i': i } as CSSProperties}
              onClick={() => select(on ? chosen.filter((t) => t !== topic) : [...chosen, topic])}
            >
              <Sticker topic={topic} />
              <span className="tag">
                {topic}
                {on ? <Check /> : <Plus />}
              </span>
            </button>
          )
        })}
      </div>
      <div className="hop">
        <svg
          className="left"
          viewBox="0 0 110 80"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M2 15C13 72 70 57 55 30C43 6 1 75 101 54M83 43L103 54L89 69" />
        </svg>
        <button className="go" disabled={!chosen.length} onClick={start}>
          Let’s hop in <Shuffle />
        </button>
        <svg
          className="right"
          viewBox="0 0 110 80"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path
            d="M27 8L32 35L58 39L34 45L29 73L22 46L1 39L22 36ZM76 2L80 16L93 19L81 23L77 38L73 23L59 19L73 15Z"
            fill="#ffc829"
          />
        </svg>
      </div>
      <p className="note">
        <ShieldCheck />{' '}
        {chosen.length
          ? 'Video starts only when you both agree.'
          : 'Pick at least one sticker to continue.'}
      </p>
    </main>
  )
}
function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} onClose={close} aria-labelledby="dialog-title">
      <button aria-label="Close" className="close" onClick={close}>
        <X />
      </button>
      <h2 id="dialog-title">{title}</h2>
      {children}
    </dialog>
  )
}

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
  const stream = React.useMemo(() => (track ? new MediaStream([track]) : null), [track])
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
function Room({
  chosen,
  solo,
  exit,
}: {
  chosen: Topic[]
  solo: boolean
  exit: (message: string) => void
}) {
  const {
    state,
    media,
    remote,
    seconds,
    problem,
    busy,
    ready,
    messages,
    toggle,
    join,
    accept,
    finish,
    send,
  } = useRoom(chosen, solo, exit)
  const [safety, setSafety] = useState(false)
  const [draft, setDraft] = useState('')
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [messages])
  useEffect(() => {
    setDraft('')
    setSafety(false)
  }, [state?.id])
  const live = state?.phase === 'live'
  const devices = (
    <div className="row devices">
      <button className="alt" aria-pressed={!!media.audio} onClick={() => toggle('audio')}>
        {media.audio ? <Mic /> : <MicOff />}Mic {media.audio ? 'on' : 'off'}
      </button>
      <button className="alt" aria-pressed={!!media.video} onClick={() => toggle('video')}>
        {media.video ? <Video /> : <VideoOff />}Camera {media.video ? 'on' : 'off'}
      </button>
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
            <p>Only you can see this preview. You can also chat with both devices off.</p>
            <Self track={media.video} />
            {devices}
            <button className="go" onClick={join}>
              Join queue <Shuffle />
            </button>
            {local && <p className="note">Local queue · Open another tab to match on this device.</p>}
            {back}
          </>
        ))}
      {state?.phase === 'waiting' && (
        <>
          <Title accent="match…">Finding a</Title>
          <div className="search">
            <Stack list={chosen} />
          </div>
          <p role="status">Looking for someone who shares at least one sticker.</p>
          {local && <p className="note">Local queue · Pick a matching sticker in a second tab.</p>}
          {devices}
          <button className="alt" onClick={() => finish()}>
            <X />
            Cancel search
          </button>
        </>
      )}
      {state?.phase === 'found' && (
        <>
          <Title accent={state.other + '!'}>Meet</Title>
          <p>{solo ? 'Practice with a simulated partner.' : 'Here’s what you have in common.'}</p>
          <Stack list={state.shared} />
          <div className="prompt">{prompt[state.shared[0]]}</div>
          {!solo && devices}
          <div className="row">
            {next}
            <button className="go" disabled={busy || state.accepted} onClick={accept}>
              {state.accepted ? 'Waiting for them…' : 'Join call'}
              <ArrowRight />
            </button>
          </div>
          <p className="note" role="status">
            <ShieldCheck /> {solo ? 'Camera and mic off · ' : ''}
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
            <aside>
              <div className="log" ref={log} role="log" aria-label="Conversation">
                <div className="ice">
                  <Sticker topic={state.shared[0]} />
                  {solo ? 'Practice with ' + state.other : prompt[state.shared[0]]}
                </div>
                {messages.map((message, i) => (
                  <div key={i} className={message.mine ? 'mine bubble' : 'bubble'}>
                    {message.text}
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (send(draft.trim())) setDraft('')
                }}
              >
                <input
                  maxLength={400}
                  aria-label="Message"
                  placeholder="Say something…"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button aria-label="Send message" disabled={!ready || !draft.trim()}>
                  <Send />
                </button>
              </form>
            </aside>
          </div>
          <div className="row controls">
            {devices}
            {next}
            {leave}
          </div>
          <button className="plain" onClick={() => setSafety(true)}>
            <Flag />
            Block or report
          </button>
          {safety && (
            <Dialog title="End this call?" close={() => setSafety(false)}>
              <p>Choose a reason to report and block, or just block. Either ends the call.</p>
              <p>
                {solo
                  ? 'Practice only. No reports will be sent.'
                  : local
                    ? 'Local reports stay in memory until the review server stops.'
                    : 'Reports include the room, guest IDs and reason. Blocks apply to this guest session.'}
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

function App() {
  const [chosen, select] = useState<Topic[]>(['Music', 'Art'])
  const [mode, setMode] = useState<'home' | 'solo' | 'queue'>('home')
  const [help, setHelp] = useState(false)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    window.scrollTo(0, 0)
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 5500)
    return () => clearTimeout(t)
  }, [mode, notice])
  return (
    <>
      <header>
        <div className="logo">
          <img src="/rabbit.svg" alt="" />
          RabbitChat
        </div>
        <nav>
          {mode === 'home' ? (
            <button className="practice" disabled={!chosen.length} onClick={() => setMode('solo')}>
              <Play />
              Try solo
            </button>
          ) : (
            <b className="mode">{mode === 'solo' ? 'Practice' : local ? 'Local queue' : 'Guest'}</b>
          )}
          <button className="plain" aria-label="How it works" onClick={() => setHelp(true)}>
            <CircleHelp />
            <span>How it works</span>
          </button>
        </nav>
      </header>
      {notice && (
        <div role="status" className="notice">
          {notice}
        </div>
      )}
      {mode === 'home' ? (
        <Picker chosen={chosen} select={select} start={() => setMode('queue')} />
      ) : (
        <Room
          chosen={chosen}
          solo={mode === 'solo'}
          exit={(message) => {
            setNotice(message)
            setMode('home')
          }}
        />
      )}
      {help && (
        <Dialog title="How it works" close={() => setHelp(false)}>
          <ol>
            <li>
              Pick up to five interests. We randomly pair you with someone who shares at least one.
            </li>
            <li>Preview your devices. Both of you must accept before the call starts.</li>
            <li>
              Use Next to search again or Leave to stop. Keep personal details private. You can block or
              report during a call.
            </li>
          </ol>
          <p>Try solo pairs you with a scripted rabbit inside this tab. Calls last up to 15 minutes.</p>
          <button className="go" onClick={() => setHelp(false)}>
            Got it <Check />
          </button>
        </Dialog>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
