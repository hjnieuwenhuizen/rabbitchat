import { initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp, type Transaction } from 'firebase-admin/firestore'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { defineSecret, defineString } from 'firebase-functions/params'
import { execute, parse, Invalid, type Ticket, type Store } from './session.ts'
import { createHash } from 'node:crypto'

initializeApp()
const db = getFirestore()
const key = defineSecret('TURN_KEY_ID')
const token = defineSecret('TURN_KEY_TOKEN')
const enabled = defineString('MATCHING_ENABLED', { default: 'false' })
const tickets = db.collection('tickets')
const blockId = (a: string, b: string) =>
  createHash('sha256')
    .update(JSON.stringify([a, b].sort()))
    .digest('hex')

function store(tx: Transaction, now: number): Store {
  return {
    async read(uid) {
      return (await tx.get(tickets.doc(uid))).data() as Ticket | undefined
    },
    async candidates(topics) {
      const query = tickets
        .where('state.phase', '==', 'waiting')
        .where('interests', 'array-contains-any', topics)
        .where('state.expires', '>', now)
        .orderBy('state.expires')
        .limit(24)
      return (await tx.get(query)).docs.map((d) => d.data() as Ticket)
    },
    async blocked(a, b) {
      return (await tx.get(db.collection('blocks').doc(blockId(a, b)))).exists
    },
    block(a, b) {
      tx.set(db.collection('blocks').doc(blockId(a, b)), { created: now })
    },
    report(a, b, room, reason) {
      tx.create(db.collection('reports').doc(blockId(a, room)), {
        room,
        reporter: a,
        subject: b,
        reason,
        created: now,
      })
    },
    write(ticket) {
      const ttl = Timestamp.fromMillis(ticket.state.expires + 120000)
      tx.set(tickets.doc(ticket.uid), { ...ticket, ttl })
      tx.set(db.collection('sessions').doc(ticket.uid), { ...ticket.state, ttl })
    },
  }
}

export const session = onCall(
  {
    enforceAppCheck: true,
    minInstances: 0,
    maxInstances: 3,
    concurrency: 24,
    secrets: [key, token],
    region: 'europe-west1',
  },
  async (req) => {
    const uid = req.auth?.uid
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in again.')
    try {
      const cmd = parse(req.data)
      if (enabled.value() !== 'true' && !['leave', 'block', 'report'].includes(cmd.type))
        throw new HttpsError('unavailable', 'Matching is paused.')
      const state = await db.runTransaction((tx) => {
        const now = Date.now()
        return execute(store(tx, now), uid, cmd, now)
      })
      if (cmd.type !== 'ice' || state.phase !== 'live') return { state }
      const url =
        'https://rtc.live.cloudflare.com/v1/turn/keys/' +
        key.value() +
        '/credentials/generate-ice-servers'
      const response = await fetch(url, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token.value(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 960 }),
        signal: AbortSignal.timeout(7000),
      })
      if (!response.ok) throw new HttpsError('unavailable', 'Video relay unavailable')
      const { iceServers } = (await response.json()) as { iceServers: unknown[] }
      return { state, iceServers }
    } catch (e) {
      if (e instanceof Invalid) throw new HttpsError('failed-precondition', e.message)
      throw e
    }
  },
)
