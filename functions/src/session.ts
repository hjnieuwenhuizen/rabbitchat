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
import {
    queueLeaseMs,
    consentWindowMs,
    callDurationMs,
    reasons,
    topics,
    type Command,
    type Reason,
    type Session,
    type Topic,
} from './contracts.ts'
import { randomInt, randomUUID } from 'node:crypto'

export { Invalid } from './discovery.ts'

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
        if (
            !Array.isArray(list) ||
            !list.length ||
            list.length > 5 ||
            list.some((t) => !topics.includes(t))
        )
            throw new Invalid('Pick one to five interests')
        const reconnect = obj.reconnect
        if (
            reconnect !== undefined &&
            (typeof reconnect !== 'string' || !/^[a-f0-9-]{36}$/.test(reconnect))
        )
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
    if (
        type === 'leave' ||
        type === 'refresh' ||
        type === 'block' ||
        type === 'accept' ||
        type === 'ice'
    )
        return { type, id, room }
    throw new Invalid('Invalid action')
}

function end(ticket: Ticket, now: number): void {
    const state = ticket.state
    if (ticket.partner) ticket.recent[ticket.partner] = now + 60_000
    // Keep the private partner reference briefly for a report racing a disconnect.
    delete state.card
    Object.assign(state, { phase: 'ended', remoteSDP: '', expires: now })
    state.revision++
}

interface Candidate {
    ticket: Ticket
    points: number
}

function rankCandidate(me: Ticket, ticket: Ticket, now: number): Candidate | null {
    if (
        !ticket.profile ||
        !ticket.search ||
        ticket.uid === me.uid ||
        ticket.state.phase !== 'waiting' ||
        ticket.state.expires <= now ||
        ticket.direct !== me.direct
    )
        return null

    // A reconnect requires the same saved connection on both tickets, regardless of current filters.
    if (me.direct) return { ticket, points: 0 }
    if (
        me.recent[ticket.uid] > now ||
        ticket.recent[me.uid] > now ||
        !intention(me.search.goal, ticket.search.goal) ||
        !ticket.interests.some((topic) => me.interests.includes(topic))
    )
        return null

    const mine = score(me.search, ticket.profile)
    const theirs = score(ticket.search, me.profile)
    if (mine < 0 || theirs < 0) return null
    return { ticket, points: mine + theirs }
}

async function findPartner(
    db: Store,
    me: Ticket,
    pool: Ticket[],
    now: number,
): Promise<Ticket | undefined> {
    const ranked = pool
        .map((ticket) => rankCandidate(me, ticket, now))
        .filter((candidate) => candidate !== null)
        .sort((a, b) => b.points - a.points)

    // Break ties randomly and defer account reads until a candidate could actually win.
    while (ranked.length) {
        const tied = ranked.filter((candidate) => candidate.points === ranked[0].points)
        const [{ ticket }] = ranked.splice(randomInt(tied.length), 1)
        if (await db.blocked(me.uid, ticket.uid)) continue
        if (await db.suspended(ticket.uid)) continue
        return ticket
    }
}

async function pair(db: Store, me: Ticket, now: number): Promise<void> {
    const direct = me.direct ? await db.link(me.uid, me.direct) : null
    if (me.direct && !direct?.connected) throw new Invalid('Connection unavailable')

    let pool: Ticket[]
    if (direct) {
        const ticket = await db.read(direct.peer)
        pool = ticket ? [ticket] : []
    } else {
        pool = await db.candidates(me.interests)
    }

    const peer = await findPartner(db, me, pool, now)
    if (peer) {
        const room = randomUUID()
        const shared = direct?.shared ?? me.interests.filter((topic) => peer.interests.includes(topic))
        const goal = direct ? 'Just chatting' : intention(me.search.goal, peer.search.goal)
        for (const [owner, partner] of [
            [me, peer],
            [peer, me],
        ]) {
            owner.partner = partner.uid
            Object.assign(owner.state, {
                phase: 'found',
                shared,
                other: partner.profile.name,
                card: preview(partner.profile),
                goal,
                room,
                offerer: owner === me,
                expires: now + consentWindowMs,
            })
            owner.state.revision++
        }
        db.write(peer)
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

async function join(
    db: Store,
    uid: string,
    cmd: Extract<Command, { type: 'join' }>,
    previous: Ticket | undefined,
    now: number,
): Promise<Session> {
    if (previous?.state.id === cmd.id) return previous.state
    if (previous && previous.state.phase !== 'ended' && previous.state.expires > now)
        throw new Invalid('A search is already open. Close it or wait for it to expire.')
    if (previous && now - previous.lastJoin < 1000)
        throw new Invalid('Wait a moment before searching again.')
    const recent = Object.fromEntries(
        Object.entries(previous?.recent ?? {}).filter(([, until]) => until > now),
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
        expires: now + queueLeaseMs,
        revision: 1,
    }
    const ticket: Ticket = {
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
    await pair(db, ticket, now)
    return state
}

// One store transaction per action. All reads precede writes, including the two-sided match.
export async function execute(db: Store, uid: string, cmd: Command, now: number): Promise<Session> {
    if (!['block', 'report', 'leave'].includes(cmd.type) && (await db.suspended(uid)))
        throw new Invalid('Account unavailable')
    const me = await db.read(uid)
    if (cmd.type === 'join') return join(db, uid, cmd, me, now)
    if (!me || me.state.id !== cmd.id) throw new Invalid('This search has ended.')
    const state = me.state
    const safety = cmd.type === 'block' || cmd.type === 'report'
    if (safety && (!me.partner || cmd.room !== state.room || !state.room))
        throw new Invalid('No such match')
    if (state.phase === 'ended') {
        if (safety) {
            if (now - state.expires > 60_000) throw new Invalid('Report window closed')
            recordSafety(db, me, cmd)
            db.write(me)
        }
        return state
    }
    // A cancellation can cross the initial match notification, but only within this attempt.
    if (cmd.room !== state.room && !(cmd.room === '' && cmd.type === 'leave')) {
        if (cmd.type === 'refresh') return state
        throw new Invalid('This room is no longer available.')
    }
    if (cmd.type === 'refresh' && state.phase === 'waiting' && state.expires > now) {
        if (state.expires - now > queueLeaseMs - 10000) return state
        state.expires = now + queueLeaseMs
        state.revision++
        await pair(db, me, now)
        return state
    }
    const peer = me.partner ? await db.read(me.partner) : undefined
    const paired =
        peer && peer.state.phase !== 'ended' && peer.partner === uid && peer.state.room === state.room
    if (
        cmd.type === 'leave' ||
        cmd.type === 'block' ||
        cmd.type === 'report' ||
        !paired ||
        state.expires <= now
    ) {
        if (safety) recordSafety(db, me, cmd)
        if (paired) {
            end(peer, now)
            db.write(peer)
        }
        end(me, now)
        db.write(me)
        return state
    }
    if (cmd.type === 'accept' && state.phase === 'found' && !state.accepted) {
        state.accepted = true
        if (peer.state.accepted) {
            if (await db.suspended(peer.uid)) throw new Invalid('Match unavailable')
            for (const [owner, partner] of [
                [me, peer],
                [peer, me],
            ]) {
                owner.state.card = partner.profile
                if (!me.direct)
                    db.save(
                        owner.uid,
                        encounter(state.room, partner.uid, partner.profile.name, state.shared, now),
                    )
            }
            state.phase = peer.state.phase = 'live'
            state.expires = peer.state.expires = now + callDurationMs
            peer.state.revision++
            db.write(peer)
        }
    } else if (cmd.type === 'signal') {
        if (state.phase !== 'live' || peer.state.remoteSDP || (!state.offerer && !state.remoteSDP))
            throw new Invalid('Signal out of order')
        peer.state.remoteSDP = cmd.sdp
        peer.state.revision++
        db.write(peer)
        return state
    } else if (cmd.type === 'ice') {
        if (state.phase !== 'live' || me.relayIssued) throw new Invalid('Relay unavailable')
        me.relayIssued = true
    } else return state
    state.revision++
    db.write(me)
    return state
}
