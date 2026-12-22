import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Check, CircleHelp, Sun, Moon, ContactRound, Heart, Play } from 'lucide-react'
import { topics, type Topic } from '../functions/src/contracts.ts'
import { Setup, type Identity } from './Setup.tsx'
import { Contacts } from './Contacts.tsx'
import { defaults, profile, search, type Search } from '../functions/src/discovery.ts'
import { local, connect } from './transport.ts'
import type { End } from './useRoom.ts'
import { Filters, type Preset } from './Filters.tsx'
import { Dialog } from './ui.tsx'
import { Picker } from './Picker.tsx'
import { Room } from './Room.tsx'
import '@fontsource/bowlby-one-sc/latin-400.css'
import '@fontsource-variable/dm-sans'
import './style.css'
import './club.css'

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
    } catch {
        // A previous version may have saved a card that no longer passes validation.
    }
    return initial
}

function App() {
    const [settings, setSettings] = useState(restore)
    const { identity, chosen, filters, presets } = settings
    const [mode, setMode] = useState<Mode>('home')
    const [pending, setPending] = useState<Mode>('home')
    const [reconnect, setReconnect] = useState<string>()
    const [end, setEnd] = useState<End>()
    const [popup, setPopup] = useState<Popup>()
    const [dark, setDark] = useState(() => localStorage.getItem('rc-theme') === 'dark')
    const [notice, setNotice] = useState('')
    const close = () => {
        setPopup(undefined)
        setPending('home')
        setEnd(undefined)
    }

    function edit(fields: Partial<Settings>) {
        const next = { ...settings, ...fields }
        sessionStorage.setItem('rc-settings', JSON.stringify(next))
        setSettings(next)
    }

    function start(next: Mode) {
        if (!identity) {
            setPending(next)
            setPopup('card')
            return
        }
        setMode(next)
    }

    function back(message: string, after?: End) {
        setMode('home')
        setReconnect(undefined)
        close()
        if (after) {
            setEnd({ ...after, note: message })
            setPopup('contacts')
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
                            <button
                                className="plain"
                                aria-label="My Rabbit Card"
                                onClick={() => setPopup('card')}
                            >
                                <ContactRound />
                                <span>{identity?.profile.name ?? 'My card'}</span>
                            </button>
                            {identity && (
                                <button
                                    className="plain"
                                    aria-label="Connections"
                                    onClick={() => setPopup('contacts')}
                                >
                                    <Heart />
                                    <span>Connections</span>
                                </button>
                            )}
                            {local && (
                                <button
                                    className="practice"
                                    disabled={!chosen.length}
                                    onClick={() => start('solo')}
                                >
                                    <Play />
                                    Try solo
                                </button>
                            )}
                        </>
                    ) : (
                        <b className="mode">
                            {mode === 'solo' ? 'Practice' : local ? 'Local · 18+' : '18+'}
                        </b>
                    )}
                    <button
                        className="plain theme"
                        aria-label={dark ? 'Light mode' : 'Dark mode'}
                        onClick={() => setDark(!dark)}
                    >
                        {dark ? <Sun /> : <Moon />}
                    </button>
                    <button className="plain" aria-label="How it works" onClick={() => setPopup('help')}>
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
                    edit={() => setPopup('filters')}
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
                    solo={local && mode === 'solo'}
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
                            setReconnect(c.room)
                            setMode('queue')
                        }}
                    />
                </Dialog>
            )}
            {popup === 'help' && (
                <Dialog title="How it works" close={close}>
                    <ol>
                        <li>
                            Adults only. Set up your card and pick up to five interests. Filters apply
                            both ways.
                        </li>
                        <li>
                            Preview your camera. Video starts after both agree. Stopping video ends the
                            call. Mic is optional.
                        </li>
                        <li>
                            Use Card to request a sticker or Play for a game. Only share what you’re
                            comfortable showing. Someone can record a call.
                        </li>
                        <li>
                            Leave to decide whether to reconnect. You can report people from Connections
                            for 24 hours after a call.
                        </li>
                    </ol>
                    <p>Calls last up to 15 minutes.</p>
                    {local && (
                        <p>
                            Local review only. Ages are self-declared. Use two tabs for two guests or Try
                            solo for two animated video feeds.
                        </p>
                    )}
                    <button className="go" onClick={close}>
                        Got it <Check />
                    </button>
                </Dialog>
            )}
        </>
    )
}

createRoot(document.getElementById('root')!).render(<App />)
