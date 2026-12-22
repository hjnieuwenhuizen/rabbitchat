import { useState, type ReactNode } from 'react'
import {
  Check,
  Heart,
  Earth,
  MessagesSquare,
  Users,
  Brain,
  Gamepad2,
  Dices,
  ShieldCheck,
  ArrowRight,
  Bookmark,
  Trash2,
  LockKeyhole,
  LogOut,
} from 'lucide-react'
import {
  defaults,
  profile,
  search,
  traits,
  genders,
  goals,
  statuses,
  fields,
  type Card,
  type Profile,
  type Search,
  type Field,
} from '../functions/src/discovery.ts'
import { local, connect } from './transport.ts'
import { peelLabels } from './conversation.ts'
import type { Topic } from '../functions/src/contracts.ts'

export interface Identity {
  profile: Profile
  answers: string[]
}
export interface Preset {
  name: string
  filters: Search
  topics: Topic[]
}
const favourites = ['Music', 'Film', 'Game']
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
const icons = [Users, Heart, Gamepad2, Earth, MessagesSquare, Brain, Dices]
export function FieldLabel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      {label}
      {children}
    </label>
  )
}
function choices(values: readonly string[]) {
  return values.map((v) => (
    <option key={v} value={v}>
      {v}
    </option>
  ))
}
export function RabbitCard({ card, topic }: { card: Card; topic?: Topic }) {
  const details = [card.gender, card.pronouns, card.status, card.country, card.language].filter(
    (v) => v && v !== 'Prefer not to say',
  )
  return (
    <section className="rabbitCard">
      <div className="cardArt">
        <svg
          viewBox="0 0 220 112"
          aria-hidden="true"
          fill="none"
          stroke="#191824"
          strokeWidth="4"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path
            fill="#ffdb36"
            d="M23 16L27 34L43 39L27 43L23 60L19 43L3 39L19 34ZM186 7L189 18L201 21L189 25L186 37L182 25L171 21L182 18Z"
          />
          <g transform="rotate(-8 106 67)">
            <path
              fill="#fffaeb"
              d="M76 56C36 -5 85 -14 99 47L110 47C128 -19 170 5 134 56C187 92 128 121 105 107C37 119 30 73 76 56Z"
            />
            <path stroke="#fb84a7" strokeWidth="7" d="M78 26l8 16M130 24l-8 16" />
            <path fill="#191824" d="M57 67H147Q138 102 107 74H101Q73 104 57 67Z" />
            <path stroke="white" d="M76 71l-4 6M83 71l-3 5M123 71l-4 6" />
            <path d="M94 88q8 10 11 0q6 9 12 0" />
          </g>
          {topic && (
            <g transform="translate(136 52) scale(.55) rotate(9)">
              <use href={'#rs-' + topic} />
            </g>
          )}
        </svg>
      </div>
      <h3>
        {card.name || 'Your alias'}
        {card.age ? ', ' + card.age : ''}
      </h3>
      <small>{details.join(' · ')}</small>
      {card.bio && <p>{card.bio}</p>}
      {card.favourites?.map(
        (v, i) =>
          v && (
            <div className="favourite" key={i}>
              <b>{favourites[i]}</b> {v}
            </div>
          ),
      )}
      <div className="miniTags">
        {card.traits?.map((t) => (
          <b key={t}>{t}</b>
        ))}
      </div>
    </section>
  )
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
  const [p, set] = useState<Profile>(identity?.profile ?? blank)
  const [answers, setAnswers] = useState(identity?.answers ?? ['', '', ''])
  const [verified, setVerified] = useState(local)
  const [signed, setSigned] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [more, expand] = useState(false)
  async function verify(start: boolean) {
    setBusy(true)
    setError('')
    try {
      const client = await connect()
      setSigned(true)
      const check = await client.verify(start)
      if (check.url) {
        window.location.assign(check.url)
        return
      }
      if (check.age) {
        const card = await client.card()
        setVerified(true)
        set({ ...(card ?? p), age: check.age })
      } else if (check.pending) setError('Your check is still processing. Check again shortly.')
    } catch {
      setError('Adult verification is unavailable. Matching stays locked.')
    } finally {
      setBusy(false)
    }
  }
  if (!verified)
    return (
      <section className="verification">
        <ShieldCheck />
        <h3>Adults only</h3>
        <p>
          Sign in with Google. Stripe Identity checks your ID and selfie. RabbitChat uses the verified
          birth date to calculate your age, then saves your age and check status.
        </p>
        {error && <p role="alert">{error}</p>}
        <button className="go" disabled={busy} onClick={() => verify(false)}>
          {signed ? 'Check status' : 'Sign in & check status'}
        </button>
        {signed && (
          <>
            <button className="alt" disabled={busy} onClick={() => verify(true)}>
              Start ID check
            </button>
            <button className="plain" onClick={signout}>
              Sign out
            </button>
          </>
        )}
      </section>
    )
  const update = (key: keyof Profile, value: string | number) => set({ ...p, [key]: value })
  return (
    <form
      className="editor"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          const card = profile(p)
          if (!local) await (await connect()).card(card)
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
          <RabbitCard card={p} topic={topic} />
          <p>
            <ShieldCheck /> Your name, age, gender and pronouns show before you accept. The remaining
            card appears in the call.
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
                value={p.name}
                onChange={(e) => update('name', e.target.value)}
              />
            </FieldLabel>
            <FieldLabel label="Age · 18+">
              <input
                type="number"
                required
                min={18}
                max={120}
                readOnly={!local}
                placeholder="18+"
                value={p.age || ''}
                onChange={(e) => update('age', Number(e.target.value))}
              />
            </FieldLabel>
          </div>
          {p.age > 0 && p.age < 18 && <strong role="alert">Under 18? You can’t use RabbitChat.</strong>}
          <div className="two">
            <FieldLabel label="Gender">
              <select value={p.gender} onChange={(e) => update('gender', e.target.value)}>
                {choices(genders)}
              </select>
            </FieldLabel>
            <FieldLabel label="Pronouns">
              <input
                maxLength={18}
                placeholder="Optional"
                value={p.pronouns}
                onChange={(e) => update('pronouns', e.target.value)}
              />
            </FieldLabel>
            <FieldLabel label="Country">
              <input
                maxLength={40}
                placeholder="Optional"
                value={p.country}
                onChange={(e) => update('country', e.target.value)}
              />
            </FieldLabel>
            <FieldLabel label="Language">
              <input
                maxLength={40}
                required
                value={p.language}
                onChange={(e) => update('language', e.target.value)}
              />
            </FieldLabel>
          </div>
          <FieldLabel label="Relationship status">
            <select value={p.status} onChange={(e) => update('status', e.target.value)}>
              {choices(statuses)}
            </select>
          </FieldLabel>
          <FieldLabel label="A little about you">
            <input
              placeholder="Currently obsessed with…"
              maxLength={140}
              value={p.bio}
              onChange={(e) => update('bio', e.target.value)}
            />
          </FieldLabel>
          <b>Personality · up to 3</b>
          <div className="chips">
            {traits.map((t) => {
              const on = p.traits.includes(t)
              return (
                <button
                  type="button"
                  disabled={!on && p.traits.length >= 3}
                  aria-pressed={on}
                  key={t}
                  onClick={() =>
                    set({ ...p, traits: on ? p.traits.filter((x) => x !== t) : [...p.traits, t] })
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
                  value={p.favourites?.[i] ?? ''}
                  onChange={(e) =>
                    set({
                      ...p,
                      favourites: favourites.map((_, j) =>
                        j === i ? e.target.value : (p.favourites?.[j] ?? ''),
                      ),
                    })
                  }
                />
              </FieldLabel>
            ))}
          </details>
          <button type="button" className="fold" aria-expanded={more} onClick={() => expand(!more)}>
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
                    onChange={(e) => setAnswers(answers.map((a, j) => (j === i ? e.target.value : a)))}
                  />
                </FieldLabel>
              ))}
            </>
          )}
        </div>
      </div>
      {error && <div role="alert">{error}</div>}
      <div className="actions">
        {identity && (
          <button type="button" className="plain" onClick={signout}>
            <LogOut />
            Sign out
          </button>
        )}
        <small>{local ? 'Local review · self-declared age' : 'Adult check complete'}</small>
        <button className="go" disabled={busy || (!!p.age && p.age < 18)}>
          Save card <ArrowRight />
        </button>
      </div>
    </form>
  )
}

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
  savePresets: (p: Preset[]) => void
  apply: (s: Search, t: Topic[]) => void
}) {
  const [s, set] = useState(initial),
    [error, setError] = useState(''),
    [title, name] = useState('')
  const [selected, choose] = useState(topics)
  const patch = (key: keyof Search, value: string | number) => set({ ...s, [key]: value })
  const toggle = (f: Field) =>
    set({
      ...s,
      required: s.required.includes(f) ? s.required.filter((x) => x !== f) : [...s.required, f],
    })
  function validated(fn: (valid: Search) => void) {
    try {
      fn(search(s))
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
              <button key={g} type="button" aria-pressed={g === s.goal} onClick={() => patch('goal', g)}>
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
              value={s.min || ''}
              onChange={(e) => patch('min', +e.target.value)}
            />
          </FieldLabel>
          <FieldLabel label="Maximum age">
            <input
              type="number"
              required
              min="18"
              max="120"
              value={s.max || ''}
              onChange={(e) => patch('max', +e.target.value)}
            />
          </FieldLabel>
        </div>
        <small>
          Both age ranges always apply. Required filters must match. Preferred filters improve your
          chances.
        </small>
        <div className="criteria">
          {fields.map((f) => (
            <div key={f}>
              <FieldLabel label={f === 'status' ? 'Relationship' : f[0].toUpperCase() + f.slice(1)}>
                {f === 'gender' || f === 'status' ? (
                  <select value={s[f]} onChange={(e) => patch(f, e.target.value)}>
                    <option value="">Any</option>
                    {choices(f === 'gender' ? genders : statuses)}
                  </select>
                ) : (
                  <input
                    placeholder="Any"
                    maxLength={40}
                    value={s[f]}
                    onChange={(e) => patch(f, e.target.value)}
                  />
                )}
              </FieldLabel>
              <button
                type="button"
                className="strict"
                aria-label={'Require ' + f}
                disabled={!s[f]}
                aria-pressed={s.required.includes(f)}
                onClick={() => toggle(f)}
              >
                {s.required.includes(f) ? (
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
          {presets.map((p) => (
            <div className="preset" key={p.name}>
              <button
                type="button"
                onClick={() => {
                  set(p.filters)
                  choose(p.topics)
                }}
              >
                {p.name} · {p.filters.goal}
              </button>
              <button
                aria-label={'Delete ' + p.name}
                type="button"
                onClick={() => savePresets(presets.filter((x) => x.name !== p.name))}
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
              onChange={(e) => name(e.target.value)}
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
                  name('')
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
            set(defaults)
            choose(topics)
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
