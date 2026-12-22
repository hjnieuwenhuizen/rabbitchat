import { Invalid } from './discovery.ts'

const yearMs = 365 * 24 * 60 * 60 * 1000

export interface Declaration {
    age: number
    declaredAt: number
    until: number
    suspended?: boolean
}

export function declaredAge(record: Declaration | undefined, now: number): number | null {
    if (!record || record.suspended || !Number.isFinite(record.declaredAt) || record.declaredAt > now)
        return null
    if (record.until !== record.declaredAt + yearMs || record.until <= now) return null
    return Number.isInteger(record.age) && record.age >= 18 && record.age <= 120 ? record.age : null
}

export function declareAge(
    previous: Declaration | undefined,
    age: number,
    confirmed: unknown,
    now: number,
): Declaration {
    if (previous?.suspended) throw new Invalid('Account unavailable')
    if (!Number.isInteger(age) || age < 18 || age > 120)
        throw new Invalid('RabbitChat is for adults only.')
    const current = declaredAge(previous, now)
    if (previous && current !== null) {
        if (current !== age) throw new Invalid('Your declared age is locked until renewal.')
        return previous
    }
    if (confirmed !== true) throw new Invalid('Confirm that you are at least 18.')
    if (previous) {
        // Keep annual renewals consistent without collecting a date of birth.
        const elapsed = Math.floor((now - previous.declaredAt) / yearMs)
        if (
            !Number.isFinite(elapsed) ||
            elapsed < 1 ||
            age < previous.age ||
            age > previous.age + elapsed
        )
            throw new Invalid('Check your age against your previous declaration.')
    }
    return { age, declaredAt: now, until: now + yearMs }
}
