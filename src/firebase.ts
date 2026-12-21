import { initializeApp, getApps } from 'firebase/app'
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { initializeAuth, inMemoryPersistence, signInAnonymously } from 'firebase/auth'
import { getFirestore, doc, onSnapshot } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import type { Command, Session } from '../functions/src/contracts.ts'
import type { Reply, Transport } from './transport.ts'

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
  const auth = initializeAuth(app, { persistence: inMemoryPersistence })
  const { user } = await signInAnonymously(auth)
  const ref = doc(getFirestore(app), 'sessions', user.uid)
  const call = httpsCallable<Command, Reply>(getFunctions(app, 'europe-west1'), 'session', {
    timeout: 15000,
  })
  return {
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
