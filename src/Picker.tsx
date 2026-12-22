import type { CSSProperties } from 'react'
import { Check, Plus, Shuffle, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { topics, type Topic } from '../functions/src/contracts.ts'
import type { Search } from '../functions/src/discovery.ts'
import { Sticker, Title } from './ui.tsx'

export function Picker({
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
                            style={
                                {
                                    '--tilt': [-8, 6, -5, 7, 6, -7, 7, -8][i] + 'deg',
                                    '--i': i,
                                } as CSSProperties
                            }
                            onClick={() =>
                                select(on ? chosen.filter((t) => t !== topic) : [...chosen, topic])
                            }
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
