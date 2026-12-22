import { useState, useRef, useEffect } from 'react'
import {
    Send,
    MessageCircle,
    Gamepad2,
    ContactRound,
    Dices,
    ArrowRight,
    LockKeyhole,
} from 'lucide-react'
import type { Session } from '../functions/src/contracts.ts'
import type { Message } from './useRoom.ts'
import { RabbitCard } from './RabbitCard.tsx'
import { questions, peelLabels, decks, type Packet } from './conversation.ts'
import { prompt } from './prompts.ts'

interface Props {
    vibe?: { current: string }
    state: Session
    ready: boolean
    messages: Message[]
    answers: string[]
    send: (p: Packet) => boolean
}

export function InCall({ state, ready, messages, answers, send, vibe }: Props) {
    const [feeling, setFeeling] = useState(vibe?.current ?? '')
    const [tab, setTab] = useState('Chat')
    const [draft, setDraft] = useState('')
    const [peek, setPeek] = useState(0)
    const [seen, setSeen] = useState<Message>()
    const [quiz, setQuiz] = useState(['', '', ''])
    const [lie, setLie] = useState(1)
    const [answer, setAnswer] = useState<number>()
    const [deck, setDeck] = useState<keyof typeof decks>('Funny')
    const [index, setIndex] = useState(0)
    const [error, setError] = useState('')
    const log = useRef<HTMLDivElement>(null)
    const last = messages.filter((m) => !m.mine).at(-1)

    useEffect(() => {
        if (tab === 'Chat' && log.current) {
            log.current.scrollTop = log.current.scrollHeight
            setSeen(last)
        }
    }, [messages, tab])

    function post(p: Packet) {
        if (!send(p)) {
            setError('Couldn’t send. Try again.')
            return false
        }
        setError('')
        setTab('Chat')
        return true
    }
    const say = (text: string) => post({ kind: 'text', text })

    function body(m: Message, i: number) {
        if (m.kind === 'text') return m.text
        if (m.kind === 'ask') {
            const idx = m.index
            const done = messages
                .slice(i + 1)
                .some((x) => x.mine && x.kind === 'share' && x.index === idx)
            return (
                <>
                    {m.mine ? 'You asked to peel' : 'Sticker request'} · {peelLabels[idx]}
                    {!m.mine && !done && (
                        <button
                            onClick={() => {
                                setPeek(idx)
                                setTab('Card')
                            }}
                        >
                            Review privately <LockKeyhole />
                        </button>
                    )}
                </>
            )
        }
        if (m.kind === 'share')
            return (
                <>
                    <strong>{peelLabels[m.index]}</strong>
                    <br />
                    {m.text}
                </>
            )
        if (m.kind === 'pick') {
            const pair = questions[m.index]
            const other = messages.find(
                (x) => x.mine !== m.mine && x.kind === 'pick' && x.index === m.index,
            )
            if (other?.kind === 'pick')
                return (
                    <>
                        {m.mine ? 'You' : state.other} picked {pair[m.value]}{' '}
                        {m.value === other.value ? '♥' : ''}
                    </>
                )
            return m.mine ? (
                'You picked ' + pair[m.value] + '. Waiting for their pick…'
            ) : (
                <>
                    <b>This or that?</b>
                    {pair.map((q, j) => (
                        <button key={q} onClick={() => post({ kind: 'pick', index: m.index, value: j })}>
                            {q}
                        </button>
                    ))}
                </>
            )
        }
        if (m.kind === 'quiz') {
            const canGuess = !m.mine && !messages.slice(i + 1).some((x) => x.kind === 'guess' && x.mine)
            return (
                <>
                    <b>Spot the lie</b>
                    {m.lines.map((line, j) => (
                        <button
                            key={j}
                            disabled={!canGuess}
                            onClick={() => post({ kind: 'guess', value: j })}
                        >
                            {j + 1}. {line}
                        </button>
                    ))}
                </>
            )
        }
        if (m.kind === 'guess')
            return (
                <>
                    {m.mine ? 'You guessed' : state.other + ' guessed'} #{m.value + 1}
                    {!m.mine && answer !== undefined && (
                        <button
                            onClick={() => {
                                if (post({ kind: 'answer', value: answer })) setAnswer(undefined)
                            }}
                        >
                            Reveal my lie
                        </button>
                    )}
                </>
            )
        return 'The lie was #' + (m.value + 1) + '!'
    }
    return (
        <aside>
            <div className="switcher">
                {['Chat', 'Card', 'Play'].map((name, i) => {
                    const Icon = [MessageCircle, ContactRound, Gamepad2][i]
                    return (
                        <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
                            <Icon />
                            {name}
                            {!i && last && seen !== last && <i aria-label="New message" />}
                        </button>
                    )
                })}
            </div>
            {error && <small role="alert">{error}</small>}
            {tab === 'Chat' ? (
                <>
                    <div className="log" role="log" ref={log} aria-label="Conversation">
                        {!messages.length && <div className="ice">{prompt[state.shared[0]]}</div>}
                        {messages.map((m, i) => (
                            <div key={i} className={(m.mine ? 'mine ' : '') + 'bubble'}>
                                {body(m, i)}
                            </div>
                        ))}
                    </div>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault()
                            if (draft.trim() && say(draft.trim())) setDraft('')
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
                </>
            ) : tab === 'Card' ? (
                <div className="drawer">
                    {state.card && <RabbitCard card={state.card} topic={state.shared[0]} />}
                    {vibe && (
                        <>
                            <h3>Vibe check</h3>
                            <small>Private reminder for after this call</small>
                            <div className="chips">
                                {['Great chemistry', 'Unsure', 'Move on'].map((label) => (
                                    <button
                                        key={label}
                                        aria-pressed={feeling === label}
                                        onClick={() => {
                                            vibe.current = feeling === label ? '' : label
                                            setFeeling(vibe.current)
                                        }}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </>
                    )}
                    <h3>Common ground</h3>
                    <div className="chips">
                        {state.shared.map((t) => (
                            <button
                                key={t}
                                disabled={!ready}
                                title={prompt[t]}
                                onClick={() => say(prompt[t])}
                            >
                                {t} <ArrowRight />
                            </button>
                        ))}
                    </div>
                    <small>Tap a topic to send a question.</small>
                    <h3>Peel a sticker</h3>
                    <select
                        aria-label="Sticker question"
                        value={peek}
                        onChange={(e) => setPeek(+e.target.value)}
                    >
                        {peelLabels.map((l, i) => (
                            <option key={l} value={i}>
                                {l}
                            </option>
                        ))}
                    </select>
                    <button
                        className="alt"
                        disabled={!ready}
                        onClick={() => post({ kind: 'ask', index: peek })}
                    >
                        Ask {state.other}
                    </button>
                    <small>
                        Only you see this draft until you share it. You can ignore any request.
                    </small>
                    <Peel
                        key={peek}
                        initial={answers[peek]}
                        share={(text) => post({ kind: 'share', index: peek, text })}
                    />
                </div>
            ) : (
                <div className="drawer">
                    <h3>Rabbit questions</h3>
                    <div className="chips">
                        {(Object.keys(decks) as (keyof typeof decks)[])
                            .filter((d) => d !== 'Flirty' || state.goal === 'Dating')
                            .map((d) => (
                                <button
                                    key={d}
                                    aria-pressed={d === deck}
                                    onClick={() => {
                                        setDeck(d)
                                        setIndex(0)
                                    }}
                                >
                                    {d}
                                </button>
                            ))}
                    </div>
                    <b className="draw">{decks[deck][index]}</b>
                    <div className="pair">
                        <button
                            className="alt"
                            onClick={() => setIndex((index + 1) % decks[deck].length)}
                        >
                            <Dices />
                            Draw
                        </button>
                        <button className="go" disabled={!ready} onClick={() => say(decks[deck][index])}>
                            Ask
                        </button>
                    </div>
                    <h3>This or that?</h3>
                    <small>Choices show in chat once you’ve both picked.</small>
                    {questions.map((pair, i) =>
                        messages.some((m) => m.kind === 'pick' && m.index === i) ? null : (
                            <div className="pair" key={i}>
                                {pair.map((q, j) => (
                                    <button
                                        className="alt"
                                        key={j}
                                        disabled={!ready}
                                        onClick={() => post({ kind: 'pick', index: i, value: j })}
                                    >
                                        {q}
                                    </button>
                                ))}
                            </div>
                        ),
                    )}
                    <h3>Two truths & a lie</h3>
                    <small>
                        Write three statements. Mark the lie privately, then reveal it after their guess.
                    </small>
                    {quiz.map((line, i) => (
                        <label className="quiz" key={i}>
                            <input
                                type="radio"
                                name="lie"
                                aria-label={'Lie ' + (i + 1)}
                                checked={lie === i}
                                onChange={() => setLie(i)}
                            />
                            <input
                                maxLength={60}
                                aria-label={'Statement ' + (i + 1)}
                                placeholder={'Statement ' + (i + 1)}
                                value={line}
                                onChange={(e) =>
                                    setQuiz(quiz.map((l, j) => (j === i ? e.target.value : l)))
                                }
                            />
                        </label>
                    ))}
                    <button
                        className="alt"
                        disabled={!ready || answer !== undefined || quiz.some((q) => !q.trim())}
                        onClick={() => {
                            if (post({ kind: 'quiz', lines: quiz })) {
                                setAnswer(lie)
                                setQuiz(['', '', ''])
                            }
                        }}
                    >
                        {answer === undefined ? 'Send challenge' : 'Waiting for a guess…'}
                    </button>
                </div>
            )}
        </aside>
    )
}

function Peel({ initial, share }: { initial: string; share: (text: string) => boolean }) {
    const [value, setValue] = useState(initial)
    return (
        <>
            <input
                aria-label="Private answer"
                placeholder="Write your answer…"
                maxLength={110}
                value={value}
                onChange={(e) => setValue(e.target.value)}
            />
            <button disabled={!value.trim()} className="go" onClick={() => share(value)}>
                Share my answer
            </button>
        </>
    )
}
