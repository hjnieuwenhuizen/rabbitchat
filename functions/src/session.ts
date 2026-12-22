import {
  Invalid,
  profile,
  search,
  preview,
  score,
  intention,
  type Profile,
  type Search,
} from './discovery.ts'
import { encounter, type SocialStore } from './social.ts'
export { Invalid } from './discovery.ts'
import { reasons, topics, type Command, type Reason, type Session, type Topic } from './contracts.ts'
import { randomInt, randomUUID } from 'node:crypto'

const WAIT = 45_000
const CONSENT = 45_000
const CALL = 15 * 60_000
export interface Ticket {
  uid: string
  profile: Profile
  search: Search
  direct: string
  interests: Topic[]
  partner: string
  recent: Record<string, number>
  lastJoin: number
  relayIssued: boolean
  reported?: boolean
  state: Session
}
export interface Store extends SocialStore {
  read(uid: string): Promise<Ticket | undefined>
  candidates(topics: Topic[]): Promise<Ticket[]>
  write(t: Ticket): void
}
export function parse(raw: unknown): Command {
  if (!raw || typeof raw !== 'object') throw new Invalid('Invalid action')
  const obj = raw as Record<string, unknown>
  const { id, type, room } = obj
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw new Invalid('Invalid ticket')
  if (type === 'join') {
    const list = obj.topics
    if (!Array.isArray(list) || !list.length || list.length > 5 || list.some((t) => !topics.includes(t)))
      throw new Invalid('Pick one to five interests')
    const reconnect = obj.reconnect
    if (reconnect !== undefined && (typeof reconnect !== 'string' || !/^[a-f0-9-]{36}$/.test(reconnect)))
      throw new Invalid('Invalid connection')
    return {
      type,
      id,
      topics: [...new Set<Topic>(list)],
      profile: profile(obj.profile),
      search: search(obj.search),
      reconnect,
    }
  }
  if (typeof room !== 'string' || room.length > 36) throw new Invalid('Invalid room')
  if (type === 'report' && reasons.includes(obj.reason as Reason))
    return { type, id, room, reason: obj.reason as Reason }
  if (
    type === 'signal' &&
    typeof obj.sdp === 'string' &&
    obj.sdp.startsWith('v=0') &&
    obj.sdp.length < 48000
  )
    return { type, id, room, sdp: obj.sdp }
  if (type === 'leave' || type === 'refresh' || type === 'block' || type === 'accept' || type === 'ice')
    return { type, id, room }
  throw new Invalid('Invalid action')
}

function end(ticket: Ticket, now: number): void {
  const s = ticket.state
  if (ticket.partner) ticket.recent[ticket.partner] = now + 60_000
  // Keep the private partner reference briefly for a report racing a disconnect.
  delete s.card
  Object.assign(s, { phase: 'ended', remoteSDP: '', expires: now })
  s.revision++
}

async function pair(db: Store, me: Ticket, now: number): Promise<void> {
  const direct = me.direct ? await db.link(me.uid, me.direct) : null
  if (me.direct && !direct?.connected) throw new Invalid('Connection unavailable')
  const candidate = direct ? await db.read(direct.peer) : null
  const pool = direct ? (candidate ? [candidate] : []) : await db.candidates(me.interests)
  const ranked = pool
    .flatMap((t) => {
      if (
        !t.profile ||
        !t.search ||
        t.uid === me.uid ||
        t.state.phase !== 'waiting' ||
        t.state.expires <= now ||
        t.direct !== me.direct
      )
        return []
      if (direct) return [{ t, points: 0 }]
      if (
        me.recent[t.uid] > now ||
        t.recent[me.uid] > now ||
        !intention(me.search.goal, t.search.goal) ||
        !t.interests.some((topic) => me.interests.includes(topic))
      )
        return []
      const a = score(me.search, t.profile),
        b = score(t.search, me.profile)
      return a < 0 || b < 0 ? [] : [{ t, points: a + b }]
    })
    .sort((a, b) => b.points - a.points)
  while (ranked.length) {
    const top = ranked.filter((row) => row.points === ranked[0].points).length
    const [{ t: peer }] = ranked.splice(randomInt(top), 1)
    if ((await db.blocked(me.uid, peer.uid)) || (await db.suspended(peer.uid))) continue
    const room = randomUUID()
    const shared = direct?.shared ?? me.interests.filter((t) => peer.interests.includes(t))
    for (const [a, b] of [
      [me, peer],
      [peer, me],
    ]) {
      a.partner = b.uid
      Object.assign(a.state, {
        phase: 'found',
        shared,
        other: b.profile.name,
        card: preview(b.profile),
        goal: direct ? 'Just chatting' : intention(me.search.goal, peer.search.goal),
        room,
        offerer: a === me,
        expires: now + CONSENT,
      })
      a.state.revision++
    }
    db.write(peer)
    break
  }
  db.write(me)
}

function recordSafety(db: Store, me: Ticket, cmd: Command): void {
  db.block(me.uid, me.partner)
  for (const id of [me.uid, me.partner]) db.remove(id, me.direct || me.state.room)
  if (cmd.type === 'report' && !me.reported) {
    db.report(me.uid, me.partner, me.state.room, cmd.reason)
    me.reported = true
  }
}

// One store transaction per action. All reads precede writes, including the two-sided match.
export async function execute(db: Store, uid: string, cmd: Command, now: number): Promise<Session> {
  if (!['block', 'report', 'leave'].includes(cmd.type) && (await db.suspended(uid)))
    throw new Invalid('Account unavailable')
  const me = await db.read(uid)
  if (cmd.type === 'join') {
    if (me?.state.id === cmd.id) return me.state
    if (me && me.state.phase !== 'ended' && me.state.expires > now)
      throw new Invalid('A search is already open. Close it or wait for it to expire.')
    if (me && now - me.lastJoin < 1000) throw new Invalid('Wait a moment before searching again.')
    const recent = Object.fromEntries(
      Object.entries(me?.recent ?? {}).filter(([, until]) => until > now),
    )
    const state: Session = {
      id: cmd.id,
      phase: 'waiting',
      room: '',
      accepted: false,
      offerer: false,
      shared: [],
      other: '',
      remoteSDP: '',
      expires: now + WAIT,
      revision: 1,
    }
    const t: Ticket = {
      uid,
      profile: cmd.profile,
      search: cmd.search,
      direct: cmd.reconnect ?? '',
      interests: cmd.topics,
      partner: '',
      recent,
      lastJoin: now,
      relayIssued: false,
      state,
    }
    await pair(db, t, now)
    return state
  }
  if (!me || me.state.id !== cmd.id) throw new Invalid('This search has ended.')
  const s = me.state
  const safety = cmd.type === 'block' || cmd.type === 'report'
  if (safety && (!me.partner || cmd.room !== s.room || !s.room)) throw new Invalid('No such match')
  if (s.phase === 'ended') {
    if (safety) {
      if (now - s.expires > 60_000) throw new Invalid('Report window closed')
      recordSafety(db, me, cmd)
      db.write(me)
    }
    return s
  }
  // A cancellation can cross the initial match notification, but only within this attempt.
  if (cmd.room !== s.room && !(cmd.room === '' && cmd.type === 'leave')) {
    if (cmd.type === 'refresh') return s
    throw new Invalid('This room is no longer available.')
  }
  if (cmd.type === 'refresh' && s.phase === 'waiting' && s.expires > now) {
    if (s.expires - now > WAIT - 10000) return s
    s.expires = now + WAIT
    s.revision++
    await pair(db, me, now)
    return s
  }
  const peer = me.partner ? await db.read(me.partner) : undefined
  const paired =
    peer && peer.state.phase !== 'ended' && peer.partner === uid && peer.state.room === s.room
  if (
    cmd.type === 'leave' ||
    cmd.type === 'block' ||
    cmd.type === 'report' ||
    !paired ||
    s.expires <= now
  ) {
    if (safety) recordSafety(db, me, cmd)
    if (paired) {
      end(peer, now)
      db.write(peer)
    }
    end(me, now)
    db.write(me)
    return s
  }
  if (cmd.type === 'accept' && s.phase === 'found' && !s.accepted) {
    s.accepted = true
    if (peer.state.accepted) {
      if (await db.suspended(peer.uid)) throw new Invalid('Match unavailable')
      for (const [a, b] of [
        [me, peer],
        [peer, me],
      ]) {
        a.state.card = b.profile
        if (!me.direct) db.save(a.uid, encounter(s.room, b.uid, b.profile.name, s.shared, now))
      }
      s.phase = peer.state.phase = 'live'
      s.expires = peer.state.expires = now + CALL
      peer.state.revision++
      db.write(peer)
    }
  } else if (cmd.type === 'signal') {
    if (s.phase !== 'live' || peer.state.remoteSDP || (!s.offerer && !s.remoteSDP))
      throw new Invalid('Signal out of order')
    peer.state.remoteSDP = cmd.sdp
    peer.state.revision++
    db.write(peer)
    return s
  } else if (cmd.type === 'ice') {
    if (s.phase !== 'live' || me.relayIssued) throw new Invalid('Relay unavailable')
    me.relayIssued = true
  } else return s
  s.revision++
  db.write(me)
  return s
}
