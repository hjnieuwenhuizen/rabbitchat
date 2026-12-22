import type { Profile } from '../functions/src/discovery.ts'
import { initializeApp, getApps } from 'firebase/app'
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth'
import { getFirestore, doc, onSnapshot } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import type { Command, Session, Contact, SocialCommand } from '../functions/src/contracts.ts'
import type { Reply, Transport, Verification } from './transport.ts'

let initialized = false

export async function firebase(): Promise<Transport> {
    const env = import.meta.env
    const app =
        getApps()[0] ??
        initializeApp({
            apiKey: env.VITE_FIREBASE_API_KEY,
            projectId: env.VITE_FIREBASE_PROJECT_ID,
            appId: env.VITE_FIREBASE_APP_ID,
        })
    if (!initialized)
        initializeAppCheck(app, {
            provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_SITE_KEY),
            isTokenAutoRefreshEnabled: true,
        })
    initialized = true
    const auth = getAuth(app)
    await auth.authStateReady()
    const user =
        auth.currentUser && !auth.currentUser.isAnonymous
            ? auth.currentUser
            : (await signInWithPopup(auth, new GoogleAuthProvider())).user
    const service = getFunctions(app, 'europe-west1')
    const account = httpsCallable<{ type: 'profile'; card: Profile | null }, { card: Profile | null }>(
        service,
        'session',
    )
    const verify = httpsCallable<{ start: boolean }, Verification>(service, 'verifyAdult')
    const social = httpsCallable<{ type: 'social'; action: SocialCommand }, { contacts: Contact[] }>(
        service,
        'session',
    )
    const ref = doc(getFirestore(app), 'sessions', user.uid)
    const call = httpsCallable<Command, Reply>(getFunctions(app, 'europe-west1'), 'session', {
        timeout: 15000,
    })
    return {
        uid: user.uid,
        async card(card) {
            return (await account({ type: 'profile', card: card ?? null })).data.card
        },
        logout: () => signOut(auth),
        async verify(start) {
            return (await verify({ start })).data
        },
        async social(action) {
            return (await social({ type: 'social', action })).data.contacts
        },
        async send(cmd) {
            return (await call(cmd)).data
        },
        listen(update, fail) {
            return onSnapshot(
                ref,
                (snapshot) => {
                    if (snapshot.exists()) update(snapshot.data() as Session)
                    else if (!snapshot.metadata.fromCache) fail()
                },
                fail,
            )
        },
    }
}
