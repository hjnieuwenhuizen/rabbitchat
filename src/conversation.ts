export const peelLabels = ['My current obsession', 'A place I’d revisit', 'A surprising talent']
export const questions = [
    ['Live gig', 'Vinyl at home'],
    ['Ocean', 'Mountains'],
    ['Plan ahead', 'Wing it'],
    ['Sunrise', 'Midnight'],
    ['Road trip', 'Train ride'],
    ['Cook together', 'Order in'],
]
export const decks = {
    Funny: [
        'What would your pet put in your performance review?',
        'What’s the worst slogan for your hometown?',
        'Which song would ruin a first dance?',
    ],
    Deep: [
        'When did a stranger change your mind?',
        'What would a perfect ordinary Tuesday look like?',
        'What do you want to make more time for?',
    ],
    Playful: [
        'What would our team name be?',
        'If we had two hours and twenty bucks, what would we do?',
        'What would you teach me in ten minutes?',
    ],
    Flirty: [
        'What’s a small gesture that wins you over?',
        'Describe your ideal first date in three words.',
        'What’s your most underrated green flag?',
    ],
}

export type Packet =
    | { kind: 'text'; text: string }
    | { kind: 'ask'; index: number }
    | { kind: 'share'; index: number; text: string }
    | { kind: 'pick'; index: number; value: number }
    | { kind: 'quiz'; lines: string[] }
    | { kind: 'guess'; value: number }
    | { kind: 'answer'; value: number }

export function decode(wire: string): Packet | null {
    try {
        const p = JSON.parse(wire)
        const valid = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n < max
        const text = (s: unknown, max: number) =>
            typeof s === 'string' && s.trim().length > 0 && s.length <= max
        if (p.kind === 'text' && text(p.text, 400)) return { kind: 'text', text: p.text }
        if (p.kind === 'ask' && valid(p.index, 3)) return { kind: 'ask', index: p.index }
        if (p.kind === 'share' && valid(p.index, 3) && text(p.text, 110))
            return { kind: 'share', index: p.index, text: p.text }
        if (p.kind === 'pick' && valid(p.index, questions.length) && valid(p.value, 2))
            return { kind: 'pick', index: p.index, value: p.value }
        if (
            p.kind === 'quiz' &&
            Array.isArray(p.lines) &&
            p.lines.length === 3 &&
            p.lines.every((s: unknown) => text(s, 60))
        )
            return { kind: 'quiz', lines: p.lines }
        if ((p.kind === 'guess' || p.kind === 'answer') && valid(p.value, 3))
            return { kind: p.kind, value: p.value }
    } catch {
        return null
    }
    return null
}
