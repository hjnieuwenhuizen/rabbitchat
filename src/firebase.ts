import type { Profile } from '../functions/src/discovery.ts'
import { initializeApp, getApps, type FirebaseOptions } from 'firebase/app'
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth'
import { getFirestore, doc, onSnapshot } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import type { Command, Session, Contact, SocialCommand } from '../functions/src/contracts.ts'
import type { Reply, Transport, Verification } from './transport.ts'

interface WebConfig {
    firebase: FirebaseOptions
    siteKey: string
}

async function webConfig(): Promise<WebConfig> {
    const env = import.meta.env
    if (env.VITE_FIREBASE_PROJECT_ID) {
        return {
            firebase: {
                apiKey: env.VITE_FIREBASE_API_KEY,
                projectId: env.VITE_FIREBASE_PROJECT_ID,
                appId: env.VITE_FIREBASE_APP_ID,
                authDomain: env.VITE_FIREBASE_PROJECT_ID + '.firebaseapp.com',
            },
            siteKey: env.VITE_RECAPTCHA_SITE_KEY,
        }
    }

    // Hosting supplies its own web app settings, so the CI bundle is project-independent.
    const [settings, check] = await Promise.all([
        fetch('/__/firebase/init.json'),
        fetch('/app-check.json', { cache: 'no-store' }),
    ])
    if (!settings.ok || !check.ok) throw new Error('Missing Firebase web settings')
    const firebase: FirebaseOptions = await settings.json()
    const { siteKey } = await check.json()
    if (
        !firebase.appId ||
        !firebase.projectId ||
        !firebase.apiKey ||
        typeof siteKey !== 'string' ||
        !siteKey
    )
        throw new Error('Incomplete Firebase web settings')
    return { firebase, siteKey }
}

let initialized = false

export async function firebase(): Promise<Transport> {
    const config = await webConfig()
    const app = getApps()[0] ?? initializeApp(config.firebase)
    if (!initialized) {
        initializeAppCheck(app, {
            provider: new ReCaptchaEnterpriseProvider(config.siteKey),
            isTokenAutoRefreshEnabled: true,
        })
        initialized = true
    }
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
