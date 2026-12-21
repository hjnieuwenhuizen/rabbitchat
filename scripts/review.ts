import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { execute, parse, Invalid, type Ticket, type Store } from '../functions/src/session.ts'

const memory = new Map<string, Ticket>()
const blocked = new Set<string>()
const reports = new Map<string, { subject: string; reporter: string; reason: string }>()
const key = (a: string, b: string) => [a, b].sort().join(':')
const store: Store = {
  async read(id) {
    return structuredClone(memory.get(id))
  },
  async candidates(interests) {
    return [...memory.values()]
      .filter(
        (t) => t.state.phase === 'waiting' && t.interests.some((topic) => interests.includes(topic)),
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
    reports.set(key(a, room), { reporter: a, subject: b, reason })
  },
  write(t) {
    memory.set(t.uid, t)
  },
}
setInterval(() => {
  for (const [id, t] of memory) if (Date.now() - t.state.expires > 120000) memory.delete(id)
}, 60000).unref()

// Every HTTP request runs the same transition as a production transaction.
// Serialize writes, including awaits, on this single loopback process.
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
            const cmd = parse(input)
            const job = tail.then(() => execute(store, uid, cmd, Date.now()))
            tail = job.catch(() => {})
            const state = await job
            res.end(JSON.stringify(state))
          } catch (e) {
            res.statusCode = 400
            res.end(JSON.stringify({ error: e instanceof Invalid ? e.message : 'Request failed' }))
          }
        })
      },
    },
  ],
})
await server.listen()
server.printUrls()
