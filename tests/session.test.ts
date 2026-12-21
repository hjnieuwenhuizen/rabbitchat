import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execute, Invalid, parse, type Store, type Ticket } from '../functions/src/session.ts'
import type { Command, Topic } from '../functions/src/contracts.ts'

function fixture() {
  const tickets = new Map<string, Ticket>()
  const blocks = new Set<string>()
  const reports: string[][] = []
  const pair = (a: string, b: string) => [a, b].sort().join(':')
  const store: Store = {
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
      reports.push(info)
    },
  }
  let now = 100000
  const send = (who: string, cmd: Command) => execute(store, who, parse(cmd), now)
  const join = (who: string, topics: Topic[] = ['Music']) =>
    send(who, { type: 'join', id: randomUUID(), topics })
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
