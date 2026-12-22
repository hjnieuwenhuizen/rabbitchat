import { reasons, type Contact, type SocialCommand, type Reason, type Topic } from './contracts.ts'
import { clean, Invalid } from './discovery.ts'

export interface Link extends Contact {
    peer: string
}

export interface SocialStore {
    list(uid: string): Promise<Link[]>
    link(uid: string, room: string): Promise<Link | undefined>
    save(uid: string, link: Link): void
    remove(uid: string, room: string): void
    blocked(a: string, b: string): Promise<boolean>
    suspended(uid: string): Promise<boolean>
    block(a: string, b: string): void
    report(a: string, b: string, room: string, reason: string): void
}

export function encounter(
    room: string,
    peer: string,
    name: string,
    shared: Topic[],
    time: number,
): Link {
    return { room, peer, name, shared, time, choice: '', connected: false, messages: [] }
}

export function socialCommand(input: unknown): SocialCommand {
    const raw = input as Record<string, unknown>
    if (raw?.type === 'list') return { type: 'list' }
    const room = clean(raw?.room, 36, true)
    if (!/^[a-f0-9-]{36}$/.test(room)) throw new Invalid('Invalid room')
    if (raw.type === 'thread') return { type: 'thread', room }
    if (
        raw.type === 'decide' &&
        (raw.choice === 'keep' || raw.choice === 'later' || raw.choice === 'pass')
    )
        return { type: 'decide', room, choice: raw.choice }
    if (raw.type === 'message') return { type: 'message', room, text: clean(raw.text, 400, true) }
    if (raw.type === 'remove' && (raw.reason === undefined || reasons.includes(raw.reason as Reason)))
        return { type: 'remove', room, reason: raw.reason as Reason | undefined }
    throw new Invalid('Unknown action')
}

export async function social(
    db: SocialStore,
    uid: string,
    cmd: SocialCommand,
    now: number,
): Promise<Contact[]> {
    if (cmd.type === 'list' || cmd.type === 'thread') {
        const active = cmd.type === 'thread' ? await db.link(uid, cmd.room) : null
        const source = cmd.type === 'list' ? await db.list(uid) : active ? [active] : []
        const items = source.filter((c) => c.connected || c.time > now - 86400000)
        return items.map(({ name, room, shared, choice, connected, time, messages }) => ({
            name,
            room,
            shared,
            choice,
            connected,
            time,
            messages: cmd.type === 'thread' ? messages : [],
        }))
    }
    const mine = await db.link(uid, cmd.room)
    if (!mine) throw new Invalid('This connection is unavailable')
    const peer = mine.peer
    const theirs = await db.link(peer, cmd.room)
    if (cmd.type === 'remove') {
        db.block(uid, peer)
        if (cmd.reason) db.report(uid, peer, cmd.room, cmd.reason)
        db.remove(uid, cmd.room)
        db.remove(peer, cmd.room)
        return []
    }
    if (!theirs || theirs.peer !== uid || (await db.blocked(uid, peer)) || (await db.suspended(peer)))
        throw new Invalid('This connection is unavailable')
    if (cmd.type === 'decide') {
        if (mine.connected || now - mine.time >= 86400000) throw new Invalid('Decision expired')
        mine.choice = cmd.choice
        if (cmd.choice === 'keep' && theirs.choice === 'keep') mine.connected = theirs.connected = true
    } else {
        if (!mine.connected || !theirs.connected) throw new Invalid('Both people need to connect first')
        if (mine.messages.some((m) => m.mine && now - m.time < 500)) throw new Invalid('Slow down')
        for (const entry of [mine, theirs]) {
            entry.messages = [
                ...entry.messages.slice(-29),
                { mine: entry === mine, text: cmd.text, time: now },
            ]
            entry.time = now
        }
    }
    db.save(uid, mine)
    db.save(peer, theirs)
    return []
}
