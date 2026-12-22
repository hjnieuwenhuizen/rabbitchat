import { declareAge, declaredAge } from '../functions/src/adult.ts'
import { defaults, type Profile, type Search } from '../functions/src/discovery.ts'
import { social, socialCommand, type Link } from '../functions/src/social.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execute, Invalid, parse, type Store, type Ticket } from '../functions/src/session.ts'
import type { Command, Topic } from '../functions/src/contracts.ts'

const card: Profile = {
    name: 'Demo',
    age: 28,
    pronouns: '',
    gender: 'Woman',
    country: 'Ireland',
    language: 'English',
    status: 'Single',
    bio: 'I like dogs',
    traits: ['Curious'],
}

function fixture() {
    const links = new Map<string, Link>()
    const suspended = new Set<string>()

    const tickets = new Map<string, Ticket>()
    const blocks = new Set<string>()
    const reports: string[][] = []
    const pair = (a: string, b: string) => [a, b].sort().join(':')
    const store: Store = {
        async suspended(uid) {
            return suspended.has(uid)
        },
        async link(uid, room) {
            return structuredClone(links.get(uid + room))
        },
        async list(uid) {
            return [...links]
                .filter(([key, link]) => key === uid + link.room)
                .map(([, link]) => structuredClone(link))
        },
        save(uid, link) {
            links.set(uid + link.room, structuredClone(link))
        },
        remove(uid, room) {
            links.delete(uid + room)
        },
        async read(uid) {
            return structuredClone(tickets.get(uid))
        },
        async candidates() {
            return structuredClone([...tickets.values()])
        },
        async blocked(a, b) {
            return blocks.has(pair(a, b))
        },
        write(t) {
            tickets.set(t.uid, structuredClone(t))
        },
        block(a, b) {
            blocks.add(pair(a, b))
        },
        report(...info) {
            if (info[3] === 'Possibly under 18') suspended.add(info[1])
            reports.push(info)
        },
    }
    let now = 100000
    const send = async (who: string, cmd: Command) => execute(store, who, parse(cmd), now)
    const join = (
        who: string,
        topics: Topic[] = ['Music'],
        profile: Profile = card,
        search: Search = defaults,
        reconnect?: string,
    ) => send(who, { type: 'join', id: randomUUID(), topics, profile, search, reconnect })
    const status = (who: string) => tickets.get(who)!.state
    const ref = (who: string) => ({ id: status(who).id, room: status(who).room })
    const accept = (who: string) => send(who, { type: 'accept', ...ref(who) })
    return {
        send,
        join,
        status,
        ref,
        accept,
        reports,
        suspend: (uid: string) => suspended.add(uid),
        action: (id: string, input: unknown) => social(store, id, socialCommand(input), now),
        advance(ms: number) {
            now += ms
        },
    }
}

test('rejects empty, unknown and oversized sticker lists', () => {
    for (const topics of [[], ['Unknown'], Array(6).fill('Art')]) {
        assert.throws(() => parse({ type: 'join', id: randomUUID(), topics }), Invalid)
    }
})

test('only shares the intersection and claims each waiting guest once', async () => {
    const f = fixture()
    await f.join('a', ['Art', 'Music'])
    assert.equal((await f.join('b', ['Travel'])).phase, 'waiting')
    const c = await f.join('c', ['Music', 'Film'])
    assert.deepEqual(c.shared, ['Music'])
    assert.equal(c.room, f.status('a').room)
    assert.equal((await f.join('d')).phase, 'waiting')
    assert.equal(f.status('b').phase, 'waiting')
    await assert.rejects(f.join('c'), Invalid)
})

test('two consents before signalling, one offer, one answer and one TURN grant per participant', async () => {
    const f = fixture()
    await f.join('a')
    await f.join('b')
    const signal = (who: string) => f.send(who, { ...f.ref(who), type: 'signal', sdp: 'v=0\r\n' })
    const ice = () => f.send('b', { ...f.ref('b'), type: 'ice' })
    assert.equal((await f.accept('a')).phase, 'found')
    await assert.rejects(ice(), Invalid)
    await assert.rejects(signal('b'), Invalid)
    assert.equal((await f.accept('b')).phase, 'live')
    assert.equal(f.status('a').phase, 'live')
    await ice()
    await assert.rejects(ice(), Invalid)
    await assert.rejects(signal('a'), Invalid)
    await signal('b')
    await signal('a')
    await assert.rejects(signal('b'), Invalid)
    assert.equal(f.status('a').remoteSDP, 'v=0\r\n')
    f.advance(900001)
    assert.equal((await f.accept('a')).phase, 'ended')
    assert.equal(f.status('b').remoteSDP, '')
})

test('a cancellation crossing a match releases both, a stale leave cannot close a new attempt', async () => {
    const f = fixture()
    const a = await f.join('a')
    await f.join('b')
    const leave = () => f.send('a', { id: a.id, type: 'leave', room: '' })
    await leave()
    assert.equal(f.status('b').phase, 'ended')
    f.advance(2000)
    await f.join('a')
    assert.equal((await f.join('b')).phase, 'waiting')
    await assert.rejects(leave(), Invalid)
    assert.equal(f.status('a').phase, 'waiting')
})

test('a report racing a disconnect is scoped to that room and blocks both directions', async () => {
    const f = fixture()
    await f.join('a')
    await f.join('b')
    const report = () => f.send('a', { ...f.ref('a'), type: 'report', reason: 'Spam' })
    await f.send('b', { ...f.ref('b'), type: 'leave' })
    await report()
    await report()
    assert.deepEqual(f.reports, [['a', 'b', f.ref('a').room, 'Spam']])
    f.advance(61000)
    await f.join('b')
    assert.equal((await f.join('a')).phase, 'waiting')
})

test('expired leases are ignored and consent expires even on a delayed accept', async () => {
    const f = fixture()
    await f.join('a')
    f.advance(45001)
    assert.equal((await f.join('b')).phase, 'waiting')
    await f.join('c')
    await f.accept('c')
    f.advance(45001)
    assert.equal((await f.accept('b')).phase, 'ended')
    assert.equal(f.status('c').phase, 'ended')
})

test('adult ages and filter boundaries are validated on the server', async () => {
    const f = fixture()
    for (const age of [17, 18.5, NaN, 121])
        await assert.rejects(f.join('a', undefined, { ...card, age }), Invalid)
    await assert.rejects(f.join('a', undefined, card, { ...defaults, min: 17 }), Invalid)
    await assert.rejects(f.join('a', undefined, card, { ...defaults, min: 45, max: 25 }), Invalid)
    await assert.rejects(f.join('a', undefined, card, { ...defaults, gender: 'other' }), Invalid)
})

test('both sets of required filters apply and dating requires explicit agreement', async () => {
    const f = fixture()
    await f.join('a', undefined, card, { ...defaults, goal: 'Dating', gender: 'Man', min: 26 })
    const other: Profile = { ...card, gender: 'Man' }
    assert.equal(
        (await f.join('b', undefined, other, { ...defaults, goal: 'Surprise me' })).phase,
        'waiting',
    )
    assert.equal(
        (await f.join('c', undefined, { ...other, age: 24 }, { ...defaults, goal: 'Dating' })).phase,
        'waiting',
    )
    assert.equal(
        (await f.join('d', undefined, other, { ...defaults, goal: 'Dating', min: 35 })).phase,
        'waiting',
    )
    assert.equal(
        (await f.join('e', undefined, other, { ...defaults, goal: 'Dating', gender: 'Woman' })).room,
        f.status('a').room,
    )
})

test('prefers a closer match and releases only a small card before mutual consent', async () => {
    const f = fixture()
    await f.join('a', ['Art'], { ...card, country: 'France' })
    await f.join('b', ['Film'], { ...card, name: 'Second' })
    const c = await f.join('c', ['Art', 'Film'], card, { ...defaults, country: 'Ireland' })
    assert.equal(c.other, 'Second')
    assert.deepEqual(Object.keys(c.card!).sort(), ['age', 'gender', 'name', 'pronouns'])
    await f.accept('c')
    await f.accept('b')
    assert.equal(f.status('c').card?.bio, card.bio)
})

test('skips a suspended top candidate without losing the next eligible match', async () => {
    const queue = fixture()
    await queue.join('first', ['Art'], { ...card, name: 'First' })
    await queue.join('second', ['Music'], { ...card, country: 'France', name: 'Second' })
    queue.suspend('first')

    const match = await queue.join('third', ['Music', 'Art'], card, { ...defaults, country: 'Ireland' })
    assert.equal(match.other, 'Second')
    assert.equal(match.room, queue.status('second').room)
    assert.equal(queue.status('first').phase, 'waiting')
})

test('contacts require mutual interest, support private calls and stop communication on block', async () => {
    const f = fixture()
    await f.join('a')
    const { room } = await f.join('b')
    await f.accept('a')
    await f.accept('b')
    await f.send('a', { type: 'leave', ...f.ref('a') })
    const keep = { type: 'decide', room, choice: 'keep' }
    const text = { type: 'message', room, text: 'hi' }
    await f.action('a', keep)
    const [pending] = await f.action('b', { type: 'list' })
    assert.ok(!('peer' in pending))
    assert.equal(pending.choice, '')
    await assert.rejects(f.action('b', text), Invalid)
    await assert.rejects(f.action('stranger', keep), Invalid)
    await f.action('b', keep)
    await f.action('b', text)
    assert.equal((await f.action('a', { type: 'list' }))[0].messages.length, 0)
    assert.equal((await f.action('a', { type: 'thread', room }))[0].messages[0].mine, false)
    assert.deepEqual(await f.action('stranger', { type: 'thread', room }), [])
    f.advance(2000)
    await f.join('a', undefined, card, defaults, room)
    assert.equal((await f.join('stranger')).phase, 'waiting')
    assert.equal((await f.join('b', undefined, card, defaults, room)).phase, 'found')
    await f.send('a', { type: 'leave', ...f.ref('a') })
    await f.action('a', { type: 'remove', room, reason: 'Possibly under 18' })
    await assert.rejects(f.action('b', text), Invalid)
    f.advance(61000)
    await assert.rejects(f.join('b'), Invalid)
})

test('a passed or expired contact never authorizes a message or a private room', async () => {
    const f = fixture()
    await f.join('a')
    const { room } = await f.join('b')
    await f.accept('a')
    await f.accept('b')
    await f.send('a', { type: 'leave', ...f.ref('a') })
    await f.action('a', { type: 'decide', room, choice: 'keep' })
    await f.action('b', { type: 'decide', room, choice: 'pass' })
    f.advance(2000)
    await assert.rejects(f.join('a', undefined, card, defaults, room), Invalid)
    f.advance(86400000)
    await assert.rejects(f.action('b', { type: 'decide', room, choice: 'keep' }), Invalid)
    assert.equal((await f.action('a', { type: 'list' })).length, 0)
})

test('profile parsing strips private answers and rejects malformed favourites', async () => {
    const f = fixture()
    const secret = { ...card, answers: ['private'], favourites: ['Soul', 'Comedy', 'Chess'] }
    await f.join('a', undefined, secret)
    await f.join('b')
    await f.accept('a')
    const b = await f.accept('b')
    assert.deepEqual(b.card?.favourites, secret.favourites)
    assert.equal('answers' in b.card!, false)
    await assert.rejects(
        f.join('invalid', undefined, { ...card, favourites: ['x'.repeat(80), '', ''] }),
        Invalid,
    )
})

test('only an explicit adult declaration unlocks matching', () => {
    for (const age of [17, 18.5, NaN, 121])
        assert.throws(() => declareAge(undefined, age, true, 100), Invalid)
    for (const confirmation of [undefined, false, 'true', 1]) {
        assert.throws(() => declareAge(undefined, 18, confirmation, 100), Invalid)
    }
    const record = declareAge(undefined, 18, true, 100)
    assert.equal(declaredAge(record, 100), 18)
    assert.equal(declaredAge(undefined, 100), null)
    assert.equal(declaredAge({ ...record, suspended: true }, 100), null)
    assert.throws(() => declareAge({ ...record, suspended: true }, 18, true, 101), Invalid)
})

test('profile edits cannot change or extend a declaration and renewal requires fresh consent', () => {
    const first = declareAge(undefined, 33, true, 100)
    const renewal = first.until
    assert.equal(declareAge(first, 33, false, renewal - 1), first)
    assert.throws(() => declareAge(first, 34, true, renewal - 1), Invalid)
    assert.equal(declaredAge(first, renewal), null)
    assert.throws(() => declareAge(first, 34, false, renewal), Invalid)
    assert.throws(() => declareAge(first, 21, true, renewal), Invalid)
    assert.throws(() => declareAge(first, 35, true, renewal), Invalid)
    assert.equal(declareAge(first, 34, true, renewal).age, 34)
})
