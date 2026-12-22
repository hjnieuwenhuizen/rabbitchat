import { useState } from 'react'
import {
    Check,
    Heart,
    Earth,
    MessagesSquare,
    Users,
    Brain,
    Gamepad2,
    Dices,
    Bookmark,
    Trash2,
} from 'lucide-react'
import {
    defaults,
    search,
    genders,
    goals,
    statuses,
    fields,
    type Search,
    type Field,
} from '../functions/src/discovery.ts'
import type { Topic } from '../functions/src/contracts.ts'
import { FieldLabel, choices } from './Fields.tsx'

export interface Preset {
    name: string
    filters: Search
    topics: Topic[]
}

const icons = [Users, Heart, Gamepad2, Earth, MessagesSquare, Brain, Dices]

export function Filters({
    initial,
    topics,
    presets,
    savePresets,
    apply,
}: {
    initial: Search
    topics: Topic[]
    presets: Preset[]
    savePresets: (presets: Preset[]) => void
    apply: (filters: Search, topics: Topic[]) => void
}) {
    const [filters, setFilters] = useState(initial)
    const [error, setError] = useState('')
    const [title, setTitle] = useState('')
    const [selected, setSelected] = useState(topics)
    const patch = (key: keyof Search, value: string | number) => setFilters({ ...filters, [key]: value })
    const toggle = (f: Field) =>
        setFilters({
            ...filters,
            required: filters.required.includes(f)
                ? filters.required.filter((x) => x !== f)
                : [...filters.required, f],
        })

    function validated(fn: (valid: Search) => void) {
        try {
            fn(search(filters))
            setError('')
        } catch {
            setError('Choose an age range from 18 to 120 with the lower age first.')
        }
    }
    return (
        <form
            className="editor filters"
            onSubmit={(e) => {
                e.preventDefault()
                validated((valid) => apply(valid, selected))
            }}
        >
            <div className="fields">
                <b>What are you here for?</b>
                <div className="goals chips">
                    {goals.map((g, i) => {
                        const Icon = icons[i]
                        return (
                            <button
                                key={g}
                                type="button"
                                aria-pressed={g === filters.goal}
                                onClick={() => patch('goal', g)}
                            >
                                <Icon />
                                {g}
                            </button>
                        )
                    })}
                </div>
                <small>Dating requires two explicit choices. Surprise me covers all other modes.</small>
                <div className="two">
                    <FieldLabel label="Minimum age">
                        <input
                            type="number"
                            required
                            min="18"
                            max="120"
                            value={filters.min || ''}
                            onChange={(e) => patch('min', +e.target.value)}
                        />
                    </FieldLabel>
                    <FieldLabel label="Maximum age">
                        <input
                            type="number"
                            required
                            min="18"
                            max="120"
                            value={filters.max || ''}
                            onChange={(e) => patch('max', +e.target.value)}
                        />
                    </FieldLabel>
                </div>
                <small>
                    Both age ranges always apply. Required filters must match. Preferred filters improve
                    your chances.
                </small>
                <div className="criteria">
                    {fields.map((f) => (
                        <div key={f}>
                            <FieldLabel
                                label={f === 'status' ? 'Relationship' : f[0].toUpperCase() + f.slice(1)}
                            >
                                {f === 'gender' || f === 'status' ? (
                                    <select
                                        value={filters[f]}
                                        onChange={(e) => patch(f, e.target.value)}
                                    >
                                        <option value="">Any</option>
                                        {choices(f === 'gender' ? genders : statuses)}
                                    </select>
                                ) : (
                                    <input
                                        placeholder="Any"
                                        maxLength={40}
                                        value={filters[f]}
                                        onChange={(e) => patch(f, e.target.value)}
                                    />
                                )}
                            </FieldLabel>
                            <button
                                type="button"
                                className="strict"
                                aria-label={'Require ' + f}
                                disabled={!filters[f]}
                                aria-pressed={filters.required.includes(f)}
                                onClick={() => toggle(f)}
                            >
                                {filters.required.includes(f) ? (
                                    <>
                                        <Check />
                                        Required
                                    </>
                                ) : (
                                    'Preferred'
                                )}
                            </button>
                        </div>
                    ))}
                </div>
                <details>
                    <summary>
                        <Bookmark /> Saved searches · {presets.length}
                    </summary>
                    {presets.map((preset) => (
                        <div className="preset" key={preset.name}>
                            <button
                                type="button"
                                onClick={() => {
                                    setFilters(preset.filters)
                                    setSelected(preset.topics)
                                }}
                            >
                                {preset.name} · {preset.filters.goal}
                            </button>
                            <button
                                aria-label={'Delete ' + preset.name}
                                type="button"
                                onClick={() =>
                                    savePresets(presets.filter((x) => x.name !== preset.name))
                                }
                            >
                                <Trash2 />
                            </button>
                        </div>
                    ))}
                    <div className="preset">
                        <input
                            aria-label="Search name"
                            placeholder="Name this search"
                            maxLength={28}
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                        />
                        <button
                            type="button"
                            disabled={!title.trim() || !selected.length}
                            onClick={() =>
                                validated((filters) => {
                                    savePresets(
                                        [
                                            { name: title.trim(), filters, topics: selected },
                                            ...presets.filter((x) => x.name !== title.trim()),
                                        ].slice(0, 10),
                                    )
                                    setTitle('')
                                })
                            }
                        >
                            Save search
                        </button>
                    </div>
                    <small>Includes {selected.join(', ') || 'no stickers'} · Last 10 in this tab</small>
                </details>
                {error && <strong role="alert">{error}</strong>}
            </div>
            <div className="actions">
                <button
                    className="plain"
                    type="button"
                    onClick={() => {
                        setFilters(defaults)
                        setSelected(topics)
                    }}
                >
                    Reset
                </button>
                <button className="go">
                    Apply filters <Check />
                </button>
            </div>
        </form>
    )
}
