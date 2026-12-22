import { social, socialCommand, type Link } from '../functions/src/social.ts'
import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { execute, parse, Invalid, type Ticket, type Store } from '../functions/src/session.ts'

const memory = new Map<string, Ticket>()
const blocked = new Set<string>()
const reports = new Map<string, { subject: string; reporter: string; reason: string }>()
const key = (a: string, b: string) => [a, b].sort().join(':')
const links = new Map<string, Map<string, Link>>()
const suspended = new Set<string>()
const store: Store = {
    async list(id) {
        return structuredClone(
            [...(links.get(id)?.values() ?? [])].sort((a, b) => b.time - a.time).slice(0, 40),
        )
    },
    async link(id, room) {
        return structuredClone(links.get(id)?.get(room))
    },
    save(id, link) {
        if (!links.has(id)) links.set(id, new Map())
        links.get(id)!.set(link.room, structuredClone(link))
    },
    remove(id, room) {
        links.get(id)?.delete(room)
    },
    async suspended(id) {
        return suspended.has(id)
    },
    async read(id) {
        return structuredClone(memory.get(id))
    },
    async candidates(interests) {
        return [...memory.values()]
            .filter(
                (t) =>
                    t.state.phase === 'waiting' &&
                    t.interests.some((topic) => interests.includes(topic)),
            )
            .map((t) => structuredClone(t))
    },
    async blocked(a, b) {
        return blocked.has(key(a, b))
    },
    block(a, b) {
        blocked.add(key(a, b))
    },
    report(a, b, room, reason) {
        if (reason === 'Possibly under 18') suspended.add(b)
        reports.set(key(a, room), { reporter: a, subject: b, reason })
    },
    write(t) {
        memory.set(t.uid, t)
    },
}
setInterval(() => {
    for (const [id, t] of memory) if (Date.now() - t.state.expires > 120000) memory.delete(id)
}, 60000).unref()

// Serialize async transitions so two local searches cannot claim the same partner.
let tail: Promise<unknown> = Promise.resolve()
const port = 4181
const server = await createServer({
    server: { host: '127.0.0.1', port, strictPort: true, watch: null, hmr: false, cors: false },
    plugins: [
        {
            name: 'review-matcher',
            configureServer(vite) {
                vite.middlewares.use('/api/session', async (req, res) => {
                    const token = req.headers.authorization?.slice(7)
                    res.setHeader('Content-Type', 'application/json')
                    res.setHeader('Cache-Control', 'no-store')
                    if (
                        req.method !== 'POST' ||
                        req.headers.origin !== 'http://127.0.0.1:' + port ||
                        !token ||
                        !/^[a-f0-9-]{36}$/.test(token)
                    ) {
                        res.statusCode = 403
                        res.end('{}')
                        return
                    }
                    const uid = createHash('sha256').update(token).digest('hex')
                    try {
                        let body = ''
                        for await (const chunk of req) {
                            body += chunk
                            if (body.length > 64000) throw new Invalid('Large request')
                        }
                        const input = JSON.parse(body)
                        if (input.type === 'read') {
                            res.end(JSON.stringify(memory.get(uid)?.state ?? null))
                            return
                        }
                        if (input.type === 'social') {
                            const action = socialCommand(input.action)
                            const job = tail.then(async () => {
                                if (suspended.has(uid) && action.type !== 'remove')
                                    throw new Invalid('Account unavailable')
                                return social(store, uid, action, Date.now())
                            })
                            tail = job.catch(() => {})
                            res.end(JSON.stringify(await job))
                            return
                        }
                        const cmd = parse(input)
                        const job = tail.then(() => execute(store, uid, cmd, Date.now()))
                        tail = job.catch(() => {})
                        const state = await job
                        res.end(JSON.stringify(state))
                    } catch (e) {
                        res.statusCode = 400
                        res.end(
                            JSON.stringify({
                                error: e instanceof Invalid ? e.message : 'Request failed',
                            }),
                        )
                    }
                })
            },
        },
    ],
})
await server.listen()
server.printUrls()
