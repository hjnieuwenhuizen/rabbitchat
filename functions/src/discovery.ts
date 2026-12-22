export const goals = [
    'Friendship',
    'Dating',
    'Activity buddies',
    'Explore',
    'Just chatting',
    'Deep talks',
    'Surprise me',
] as const
export const genders = ['Woman', 'Man', 'Non-binary', 'Another gender', 'Prefer not to say'] as const
export const statuses = [
    'Single',
    'In a relationship',
    'Married',
    'It’s complicated',
    'Prefer not to say',
] as const
export const traits = [
    'Night owl',
    'Early bird',
    'Curious',
    'Quiet',
    'Adventurous',
    'Creative',
    'Playful',
    'Bookworm',
] as const
export const fields = ['gender', 'country', 'language', 'status'] as const
export type Field = (typeof fields)[number]
export type Goal = (typeof goals)[number]

export interface Profile {
    name: string
    age: number
    gender: (typeof genders)[number]
    pronouns: string
    country: string
    language: string
    status: (typeof statuses)[number]
    bio: string
    traits: string[]
    favourites?: string[]
}

export type Card = Pick<Profile, 'name' | 'age' | 'gender' | 'pronouns'> & Partial<Profile>

export interface Search {
    goal: Goal
    min: number
    max: number
    gender: string
    country: string
    language: string
    status: string
    required: Field[]
}

export const defaults: Search = {
    goal: 'Friendship',
    min: 18,
    max: 120,
    gender: '',
    country: '',
    language: '',
    status: '',
    required: ['gender', 'language'],
}

export class Invalid extends Error {}

export function clean(value: unknown, max = 40, required = false): string {
    if (
        typeof value !== 'string' ||
        value.length > max ||
        /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(value) ||
        (required && !value.trim())
    )
        throw new Invalid('Check your profile fields')
    return value.trim()
}

function option<T extends string>(value: unknown, options: readonly T[]): T {
    if (!options.includes(value as T)) throw new Invalid('Choose one of the listed options')
    return value as T
}

function age(value: unknown): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 18 || value > 120)
        throw new Invalid('RabbitChat is only for adults aged 18 or older.')
    return value
}

export function profile(raw: unknown): Profile {
    const p = raw as Partial<Profile>
    if (!p || !Array.isArray(p.traits) || p.traits.length > 3)
        throw new Invalid('Pick up to three personality stickers')
    const favourites = p.favourites ?? ['', '', '']
    if (!Array.isArray(favourites) || favourites.length !== 3) throw new Invalid('Check your favourites')
    return {
        favourites: favourites.map((value) => clean(value, 48)),
        name: clean(p.name, 22, true),
        age: age(p.age),
        gender: option(p.gender, genders),
        pronouns: clean(p.pronouns, 18),
        country: clean(p.country),
        language: clean(p.language, 40, true),
        status: option(p.status, statuses),
        bio: clean(p.bio, 140),
        traits: [...new Set(p.traits.map((t) => option(t, traits)))],
    }
}

export function search(raw: unknown): Search {
    const s = raw as Partial<Search>
    if (!s || !Array.isArray(s.required) || s.required.length > fields.length)
        throw new Invalid('Check your filters')
    const min = age(s.min),
        max = age(s.max)
    if (min > max) throw new Invalid('Minimum age must be at most the maximum age.')
    return {
        goal: option(s.goal, goals),
        min,
        max,
        gender: option(s.gender, ['', ...genders]),
        country: clean(s.country),
        language: clean(s.language),
        status: option(s.status, ['', ...statuses]),
        required: [...new Set(s.required.map((f) => option(f, fields)))],
    }
}

export function preview({ name, age, gender, pronouns }: Profile): Card {
    return { name, age, gender, pronouns }
}

export function intention(a: Goal, b: Goal): Goal | null {
    if (a === b) return a
    if (a === 'Dating' || b === 'Dating') return null
    return a === 'Surprise me' ? b : b === 'Surprise me' ? a : null
}

export function score(want: Search, other: Profile): number {
    if (other.age < want.min || other.age > want.max) return -1
    let points = 0
    for (const key of fields) {
        if (!want[key]) continue
        if (other[key].toLowerCase() === want[key].toLowerCase()) points++
        else if (want.required.includes(key)) return -1
    }
    return points
}
