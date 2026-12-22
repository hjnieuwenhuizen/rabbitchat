import { useState } from 'react'
import { Heart, ShieldCheck, ArrowRight, LockKeyhole, LogOut } from 'lucide-react'
import { profile, traits, genders, statuses, type Profile } from '../functions/src/discovery.ts'
import { local, connect } from './transport.ts'
import { peelLabels } from './conversation.ts'
import type { Topic } from '../functions/src/contracts.ts'
import { FieldLabel, choices } from './Fields.tsx'
import { RabbitCard, favourites } from './RabbitCard.tsx'

export interface Identity {
    profile: Profile
    answers: string[]
}

const blank: Profile = {
    name: '',
    age: 0,
    gender: 'Prefer not to say',
    pronouns: '',
    country: '',
    language: 'English',
    bio: '',
    status: 'Prefer not to say',
    traits: [],
}

export function Setup({
    identity,
    topic,
    save,
    signout,
}: {
    identity?: Identity
    topic?: Topic
    save: (input: Identity) => void
    signout: () => void
}) {
    const [draft, setDraft] = useState<Profile>(identity?.profile ?? blank)
    const [answers, setAnswers] = useState(identity?.answers ?? ['', '', ''])
    const [loaded, setLoaded] = useState(local)
    const [ageLocked, setAgeLocked] = useState(false)
    const [confirmAdult, setConfirmAdult] = useState(false)
    const [signed, setSigned] = useState(false)
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const [more, setMore] = useState(false)

    async function signIn(): Promise<void> {
        setBusy(true)
        setError('')
        try {
            const client = await connect()
            setSigned(true)
            const account = await client.card()
            if (account.card) setDraft(account.card)
            setAgeLocked(account.ageLocked)
            setLoaded(true)
        } catch {
            setError('Couldn’t open your card. Try signing in again.')
        } finally {
            setBusy(false)
        }
    }

    if (!loaded)
        return (
            <section className="verification">
                <ShieldCheck />
                <h3>Adults only</h3>
                <p>
                    Sign in with Google to create or edit your card. You must be at least 18. Ages are
                    self-declared. If you suspect someone is under 18, end the call and report them.
                </p>
                {error && <p role="alert">{error}</p>}
                <button className="go" disabled={busy} onClick={signIn}>
                    {busy ? 'Opening your card…' : signed ? 'Retry' : 'Continue with Google'}
                </button>
                {signed && (
                    <button className="plain" onClick={signout}>
                        Sign out
                    </button>
                )}
            </section>
        )

    const update = (key: keyof Profile, value: string | number) => setDraft({ ...draft, [key]: value })
    return (
        <form
            className="editor"
            onSubmit={async (e) => {
                e.preventDefault()
                setBusy(true)
                try {
                    const card = profile(draft)
                    if (!local) await (await connect()).card(card, confirmAdult)
                    save({ profile: card, answers })
                } catch (e) {
                    setError(e instanceof Error ? e.message : 'Check your details')
                } finally {
                    setBusy(false)
                }
            }}
        >
            <div className="formBody">
                <div className="cardAside">
                    <RabbitCard card={draft} topic={topic} />
                    <p>
                        <ShieldCheck /> Your name, age, gender and pronouns show before you accept. The
                        remaining card appears in the call.
                    </p>
                </div>
                <div className="fields">
                    <div className="two alias">
                        <FieldLabel label="Display name">
                            <input
                                required
                                maxLength={22}
                                placeholder="Pick an alias"
                                autoComplete="off"
                                value={draft.name}
                                onChange={(e) => update('name', e.target.value)}
                            />
                        </FieldLabel>
                        <FieldLabel label="Age · 18+">
                            <input
                                type="number"
                                required
                                min={18}
                                max={120}
                                readOnly={ageLocked}
                                placeholder="18+"
                                value={draft.age || ''}
                                onChange={(e) => update('age', Number(e.target.value))}
                            />
                        </FieldLabel>
                    </div>
                    {draft.age > 0 && draft.age < 18 && (
                        <strong role="alert">Under 18? You can’t use RabbitChat.</strong>
                    )}
                    {ageLocked ? (
                        <small>Your declared age is locked until your annual renewal.</small>
                    ) : (
                        <label className="ageDeclaration">
                            <input
                                type="checkbox"
                                required
                                checked={confirmAdult}
                                onChange={(e) => setConfirmAdult(e.target.checked)}
                            />
                            <span>
                                I’m at least 18 and the age I entered is accurate.
                                {!local && ' My age will be locked for one year.'}
                            </span>
                        </label>
                    )}
                    <div className="two">
                        <FieldLabel label="Gender">
                            <select
                                value={draft.gender}
                                onChange={(e) => update('gender', e.target.value)}
                            >
                                {choices(genders)}
                            </select>
                        </FieldLabel>
                        <FieldLabel label="Pronouns">
                            <input
                                maxLength={18}
                                placeholder="Optional"
                                value={draft.pronouns}
                                onChange={(e) => update('pronouns', e.target.value)}
                            />
                        </FieldLabel>
                        <FieldLabel label="Country">
                            <input
                                maxLength={40}
                                placeholder="Optional"
                                value={draft.country}
                                onChange={(e) => update('country', e.target.value)}
                            />
                        </FieldLabel>
                        <FieldLabel label="Language">
                            <input
                                maxLength={40}
                                required
                                value={draft.language}
                                onChange={(e) => update('language', e.target.value)}
                            />
                        </FieldLabel>
                    </div>
                    <FieldLabel label="Relationship status">
                        <select value={draft.status} onChange={(e) => update('status', e.target.value)}>
                            {choices(statuses)}
                        </select>
                    </FieldLabel>
                    <FieldLabel label="A little about you">
                        <input
                            placeholder="Currently obsessed with…"
                            maxLength={140}
                            value={draft.bio}
                            onChange={(e) => update('bio', e.target.value)}
                        />
                    </FieldLabel>
                    <b>Personality · up to 3</b>
                    <div className="chips">
                        {traits.map((t) => {
                            const on = draft.traits.includes(t)
                            return (
                                <button
                                    type="button"
                                    disabled={!on && draft.traits.length >= 3}
                                    aria-pressed={on}
                                    key={t}
                                    onClick={() =>
                                        setDraft({
                                            ...draft,
                                            traits: on
                                                ? draft.traits.filter((x) => x !== t)
                                                : [...draft.traits, t],
                                        })
                                    }
                                >
                                    {t}
                                </button>
                            )
                        })}
                    </div>
                    <details className="favourites">
                        <summary>
                            <Heart /> Favourite music, film & game
                        </summary>
                        {favourites.map((label, i) => (
                            <FieldLabel key={label} label={label}>
                                <input
                                    maxLength={48}
                                    value={draft.favourites?.[i] ?? ''}
                                    onChange={(e) =>
                                        setDraft({
                                            ...draft,
                                            favourites: favourites.map((_, j) =>
                                                j === i ? e.target.value : (draft.favourites?.[j] ?? ''),
                                            ),
                                        })
                                    }
                                />
                            </FieldLabel>
                        ))}
                    </details>
                    <button
                        type="button"
                        className="fold"
                        aria-expanded={more}
                        onClick={() => setMore(!more)}
                    >
                        <LockKeyhole /> Private sticker answers <span>{more ? '−' : '+'}</span>
                    </button>
                    {more && (
                        <>
                            <small>Only you see these until you choose to share one in a call.</small>
                            {peelLabels.map((title, i) => (
                                <FieldLabel key={title} label={title}>
                                    <input
                                        maxLength={110}
                                        value={answers[i]}
                                        onChange={(e) =>
                                            setAnswers(
                                                answers.map((a, j) => (j === i ? e.target.value : a)),
                                            )
                                        }
                                    />
                                </FieldLabel>
                            ))}
                        </>
                    )}
                </div>
            </div>
            {error && <div role="alert">{error}</div>}
            <div className="actions">
                {(identity || signed) && (
                    <button type="button" className="plain" onClick={signout}>
                        <LogOut />
                        Sign out
                    </button>
                )}
                <small>{local ? 'Local review · self-declared age' : '18+ · Self-declared age'}</small>
                <button className="go" disabled={busy || (!!draft.age && draft.age < 18)}>
                    Save card <ArrowRight />
                </button>
            </div>
        </form>
    )
}
