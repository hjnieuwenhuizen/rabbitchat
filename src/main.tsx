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
  SlidersHorizontal,
  Sun,
  Moon,
  ContactRound,
  Heart,
  SkipForward,
  X,
  PhoneOff,
  Play,
  Volume2,
} from 'lucide-react'
import { topics, reasons, type Topic } from '../functions/src/contracts.ts'
import { prompt } from './prompts.ts'
import { Setup, Filters, type Identity, type Preset } from './Setup.tsx'
import { InCall } from './InCall.tsx'
import { Contacts } from './Contacts.tsx'
import { defaults, profile, search, type Search } from '../functions/src/discovery.ts'
import { local, connect } from './transport.ts'
import { useRoom, type Options, type End } from './useRoom.ts'
import '@fontsource/bowlby-one-sc/latin-400.css'
import '@fontsource-variable/dm-sans'
import './style.css'
import './club.css'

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
  filters,
  edit,
}: {
  filters: Search
  edit: () => void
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
      <button className="searchBar" onClick={edit} aria-label="Match filters">
        <SlidersHorizontal /> <b>{filters.goal}</b>
        <span>
          {filters.min}
          {filters.max === 120 ? '+' : '–' + filters.max} · {filters.gender || 'Any gender'}
        </span>
        <b>Filters</b>
      </button>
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
          ? '18+ · Camera required · Both must agree.'
          : 'Pick at least one sticker to continue.'}
      </p>
    </main>
  )
}
function Dialog({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog className={wide ? 'wide' : ''} ref={ref} onClose={close} aria-labelledby="dialog-title">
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
function Room(props: Options & { answers: string[] }) {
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
            <p>Start your camera to join. This preview stays private until you both accept.</p>
            <Self track={media.video} />
            {devices}
            <button className="go" disabled={!media.video} onClick={join}>
              {reconnect ? 'Start private room' : 'Join queue'} <Shuffle />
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
          <p role="status">
            {reconnect
              ? 'Waiting for your connection to join the private room.'
              : 'Looking for a ' + props.search.goal.toLowerCase() + ' match with a shared sticker.'}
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
          <p>{solo ? 'Practice with a simulated partner.' : 'Here’s what you have in common.'}</p>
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
            <ShieldCheck /> {solo ? 'Simulated video · ' : 'Camera ready · '}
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
              <button className="alt" aria-pressed={!!media.audio} onClick={() => toggle('audio')}>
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
              <p>Choose a reason to report and block, or just block. Either ends the call.</p>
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

type Mode = 'home' | 'solo' | 'queue'
type Popup = 'card' | 'filters' | 'help' | 'contacts'
interface Settings {
  identity?: Identity
  filters: Search
  presets: Preset[]
  chosen: Topic[]
}
function restore(): Settings {
  const initial: Settings = { filters: defaults, presets: [], chosen: ['Music', 'Art'] }
  try {
    const saved = JSON.parse(sessionStorage.getItem('rc-settings') ?? 'null') as Settings | null
    if (saved && saved.chosen.every((t) => topics.includes(t)) && saved.chosen.length <= 5) {
      if (saved.identity) profile(saved.identity.profile)
      search(saved.filters)
      return saved
    }
  } catch {}
  return initial
}
function App() {
  const [settings, change] = useState(restore)
  const { identity, chosen, filters, presets } = settings
  const [mode, setMode] = useState<Mode>('home')
  const [pending, route] = useState<Mode>('home')
  const [reconnect, direct] = useState<string>()
  const [end, ended] = useState<End>()
  const [popup, open] = useState<Popup>()
  const [dark, theme] = useState(() => localStorage.getItem('rc-theme') === 'dark')
  const [notice, setNotice] = useState('')
  const close = () => {
    open(undefined)
    route('home')
    ended(undefined)
  }
  function edit(fields: Partial<Settings>) {
    const next = { ...settings, ...fields }
    sessionStorage.setItem('rc-settings', JSON.stringify(next))
    change(next)
  }
  function start(next: Mode) {
    if (!identity) {
      route(next)
      open('card')
      return
    }
    setMode(next)
  }
  function back(message: string, after?: End) {
    setMode('home')
    direct(undefined)
    close()
    if (after) {
      ended({ ...after, note: message })
      open('contacts')
    } else setNotice(message)
  }
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#181626' : '#fffaeb')
    localStorage.setItem('rc-theme', dark ? 'dark' : 'light')
  }, [dark])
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
            <>
              <button className="plain" aria-label="My Rabbit Card" onClick={() => open('card')}>
                <ContactRound />
                <span>{identity?.profile.name ?? 'My card'}</span>
              </button>
              {identity && (
                <button className="plain" aria-label="Connections" onClick={() => open('contacts')}>
                  <Heart />
                  <span>Connections</span>
                </button>
              )}
              <button className="practice" disabled={!chosen.length} onClick={() => start('solo')}>
                <Play />
                Try solo
              </button>
            </>
          ) : (
            <b className="mode">{mode === 'solo' ? 'Practice' : local ? 'Local · 18+' : '18+'}</b>
          )}
          <button
            className="plain theme"
            aria-label={dark ? 'Light mode' : 'Dark mode'}
            onClick={() => theme(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button className="plain" aria-label="How it works" onClick={() => open('help')}>
            <CircleHelp />
          </button>
        </nav>
      </header>
      {notice && (
        <div role="status" className="notice">
          {notice}
        </div>
      )}
      {mode === 'home' || !identity ? (
        <Picker
          chosen={chosen}
          filters={filters}
          edit={() => open('filters')}
          select={(chosen) => edit({ chosen })}
          start={() => start('queue')}
        />
      ) : (
        <Room
          topics={chosen}
          profile={identity.profile}
          answers={identity.answers}
          search={filters}
          reconnect={reconnect}
          solo={mode === 'solo'}
          exit={back}
        />
      )}
      {popup === 'card' && (
        <Dialog wide title="My Rabbit Card" close={close}>
          <Setup
            identity={identity}
            topic={chosen[0]}
            signout={async () => {
              await (await connect()).logout()
              sessionStorage.removeItem('rc-settings')
              location.reload()
            }}
            save={(identity) => {
              edit({ identity })
              setMode(pending)
              close()
            }}
          />
        </Dialog>
      )}
      {popup === 'filters' && (
        <Dialog wide title="Find my people" close={close}>
          <Filters
            initial={filters}
            topics={chosen}
            presets={presets}
            savePresets={(presets) => edit({ presets })}
            apply={(filters, chosen) => {
              edit({ filters, chosen })
              close()
            }}
          />
        </Dialog>
      )}
      {popup === 'contacts' && (
        <Dialog title={end ? 'Meet again?' : 'Connections'} close={close}>
          <Contacts
            end={end}
            close={close}
            call={(c) => {
              close()
              edit({ chosen: c.shared })
              direct(c.room)
              setMode('queue')
            }}
          />
        </Dialog>
      )}
      {popup === 'help' && (
        <Dialog title="How it works" close={close}>
          <ol>
            <li>
              Adults only. Set up your card and pick up to five interests. Filters apply both ways.
            </li>
            <li>
              Preview your camera. Video starts after both agree. Stopping video ends the call. Mic is
              optional.
            </li>
            <li>
              Use Card to request a sticker or Play for a game. Only share what you’re comfortable
              showing. Someone can record a call.
            </li>
            <li>
              Leave to decide whether to reconnect. You can report people from Connections for 24 hours
              after a call.
            </li>
          </ol>
          <p>Try solo uses two animated video feeds in this tab. Calls last up to 15 minutes.</p>
          {local && <p>Local review only. Ages are self-declared. Use separate tabs for two guests.</p>}
          <button className="go" onClick={close}>
            Got it <Check />
          </button>
        </Dialog>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
