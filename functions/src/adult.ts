import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { defineSecret, defineString } from 'firebase-functions/params'
import { getFirestore, type Transaction } from 'firebase-admin/firestore'
import { randomUUID } from 'node:crypto'

const secret = defineSecret('IDENTITY_KEY')
const destination = defineString('IDENTITY_RETURN_URL', { default: '' })
export const enabled = defineString('MATCHING_ENABLED', { default: 'false' })
const day = 86400000

interface Check {
    id: string
    status: string
    livemode: boolean
    url?: string
    verified_outputs?: { dob?: { year: number; month: number; day: number } }
}

function unavailable(): never {
    throw new HttpsError('failed-precondition', 'Adult verification unavailable.')
}

export async function adult(tx: Transaction, uid: string): Promise<number> {
    const data = (await tx.get(getFirestore().collection('eligibility').doc(uid))).data()
    if (
        !data ||
        data.denied ||
        data.suspended ||
        data.until <= Date.now() ||
        !Number.isFinite(data.until) ||
        !Number.isInteger(data.age) ||
        data.age < 18
    )
        throw new HttpsError('permission-denied', 'Adult verification required.')
    return data.age
}

// Only look up the session tied to the authenticated account. Never trust a redirect or client DOB.
export const verifyAdult = onCall(
    { region: 'europe-west1', enforceAppCheck: true, secrets: [secret], maxInstances: 2 },
    async (req) => {
        const uid = req.auth?.uid
        if (!uid || req.auth?.token.firebase.sign_in_provider !== 'google.com')
            throw new HttpsError('unauthenticated', 'Sign in first')
        if (enabled.value() !== 'true' || !destination.value().startsWith('https://')) unavailable()
        const db = getFirestore()
        const ref = db.collection('eligibility').doc(uid)
        const data = (await ref.get()).data()
        if (data?.suspended || data?.denied) unavailable()
        if (data?.until > Date.now() && data?.age >= 18) return { age: data!.age as number }
        const start = req.data?.start === true
        const existing = data?.session as string | undefined
        if (!existing && !start) return { pending: false }
        const headers: Record<string, string> = { Authorization: 'Bearer ' + secret.value() }
        const base = 'https://api.stripe.com/v1/identity/verification_sessions'
        const options: RequestInit = { headers, signal: AbortSignal.timeout(10000) }
        if (!existing) {
            headers['Idempotency-Key'] = 'adult-' + uid + '-' + (data?.version ?? 'first')
            options.method = 'POST'
            options.body = new URLSearchParams({
                type: 'document',
                'options[document][require_matching_selfie]': 'true',
                return_url: destination.value(),
            })
        }
        const response = await fetch(
            existing
                ? base + '/' + encodeURIComponent(existing) + '?expand[]=verified_outputs.dob'
                : base,
            options,
        )
        if (!response.ok) unavailable()
        const check = (await response.json()) as Check
        if (!check.livemode || !check.id || (existing && check.id !== existing)) unavailable()
        if (!existing) await ref.set({ session: check.id }, { merge: true })
        if (check.status === 'verified') {
            const dob = check.verified_outputs?.dob
            if (!dob) unavailable()
            const today = new Date()
            const born = new Date(Date.UTC(dob.year, dob.month - 1, dob.day))
            if (
                born.getUTCFullYear() !== dob.year ||
                born.getUTCMonth() + 1 !== dob.month ||
                born.getUTCDate() !== dob.day
            )
                unavailable()
            const years = today.getUTCFullYear() - dob.year
            const age =
                years - Number(Date.UTC(dob.year + years, dob.month - 1, dob.day) > today.getTime())
            if (age < 18 || age > 120) {
                await ref.set({ denied: true }, { merge: true })
                unavailable()
            }
            await ref.set(
                { age, until: Date.now() + day * 90, session: null, version: randomUUID() },
                { merge: true },
            )
            return { age }
        }
        if (check.status === 'canceled') {
            await ref.set({ session: null, version: randomUUID() }, { merge: true })
            return { pending: false }
        }
        if (
            start &&
            check.status === 'requires_input' &&
            check.url?.startsWith('https://verify.stripe.com/')
        )
            return { url: check.url }
        return { pending: check.status === 'processing' }
    },
)
