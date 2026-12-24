// ============================================================
// notif-service — Realtime notification mini service (port 3003)
// ============================================================
// Socket.io server untuk notifikasi realtime Darrell Soft.
//
// Frontend connect:  io('/?XTransformPort=3003')  — path SELALU '/'
//                   (Caddy meneruskan via query XTransformPort)
//
// Room:
//   - 'admins'      : SEMUA client yang role admin/superadmin TERVERIFIKASI
//                     oleh BACKEND (POST /api/internal/socket-auth di Next.js
//                     — role diambil dari database + bind DeviceSession;
//                     role dari browser TIDAK dipercaya).
//   - 'user:<id>'   : room pribadi per pengguna (sinkronisasi data grup)
//
// Client auth setelah connect:
//   socket.emit('auth', { userId, role, username, deviceToken })
//
// Broadcast event 'notif:new' dengan payload:
//   { id, type, title, body, link, createdAt, userId? }
//   - userId ada    → dikirim ke room user:<id> (targeted)
//   - userId kosong → dikirim ke room admins (broadcast admin)
//
// Broadcast event 'data-change' (sinkronisasi realtime data perusahaan):
//   POST /emit { kind:'data-change', entities:[...], userIds:[...], actorId }
//   → event 'data-change' { entities, actorId, at } ke room user:<id>
//     untuk setiap userId. Dipanggil API Next.js setelah mutasi data bisnis
//     (lihat src/lib/realtime-data.ts) — client meng-respawn refetch tanpa
//     polling database (hemat kuota Supabase).
//
// Endpoint internal (dipakai server Next.js, BUKAN browser):
//   POST http://127.0.0.1:3004/emit   header x-notif-secret
//   GET  http://127.0.0.1:3004/health
//
// PENTING: endpoint internal berada di port TERPISAH (3004) karena
// engine.io (socket.io path '/') menangkap SEMUA request di port 3003.
// Port 3004 tidak boleh diakses browser — selalu cek secret header.
import { createServer } from 'http'
import { Server } from 'socket.io'

const PORT = 3003        // socket.io (browser via Caddy XTransformPort)
const INTERNAL_PORT = 3005 // internal emit endpoint (Next.js server saja)
const SECRET = process.env.NOTIF_WS_SECRET || 'ds-notif-internal-v1'
// URL aplikasi Next.js untuk validasi role admin (backend authority).
const VERIFY_URL = (process.env.NOTIF_VERIFY_URL || 'http://127.0.0.1:3000').replace(/\/$/, '')

// ---- Validasi admin via backend (fail-closed, cache kecil utk hemat query) ----
// Cache positif 60 dtk / negatif 15 dtk per (userId|deviceToken) — heartbeat
// reconnect tidak menambah beban DB; perubahan role/cabut sesi menyebar ≤60 dtk.
const verifyCache = new Map<string, { ok: boolean; exp: number }>()

async function verifyAdminFromBackend(
  userId: string,
  username: string,
  deviceToken: string
): Promise<boolean> {
  const key = `${userId}|${deviceToken.slice(0, 40)}`
  const cached = verifyCache.get(key)
  const now = Date.now()
  if (cached && cached.exp > now) return cached.ok
  let ok = false
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2500)
    const res = await fetch(`${VERIFY_URL}/api/internal/socket-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-notif-secret': SECRET },
      body: JSON.stringify({ userId, username, deviceToken }),
      signal: controller.signal,
    })
    clearTimeout(timer)
    if (res.ok) {
      const json = (await res.json()) as { isAdmin?: boolean }
      ok = json.isAdmin === true
    }
  } catch {
    ok = false // Next.js tidak terjangkau → fail-closed
  }
  verifyCache.set(key, { ok, exp: now + (ok ? 60_000 : 15_000) })
  if (verifyCache.size > 500) {
    for (const [k, v] of verifyCache) {
      if (v.exp <= now) verifyCache.delete(k)
    }
  }
  return ok
}

// ---- Socket.io (port 3003) ----
const httpServer = createServer()

const io = new Server(httpServer, {
  // DO NOT change the path — it is used by Caddy to forward the request
  path: '/',
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  pingTimeout: 60000,
  pingInterval: 25000,
})

io.on('connection', (socket) => {
  console.log(`[conn] ${socket.id} (${io.engine.clientsCount} clients)`)
  socket.on('auth', (data: { userId?: string; role?: string; username?: string; deviceToken?: string } = {}) => {
    try {
      // Role/klaim dari browser HANYA sebagai hint log — keputusan room admins
      // selalu dari backend (database + DeviceSession).
      const role = String(data?.role || 'user')
      const userId = data?.userId ? String(data.userId).slice(0, 64) : ''
      const username = data?.username ? String(data.username).slice(0, 64) : ''
      const deviceToken = data?.deviceToken ? String(data.deviceToken).slice(0, 200) : ''
      if (userId) {
        socket.join(`user:${userId}`)
        console.log(`[auth] ${socket.id} → user:${userId} (role=${role})`)
      }
      if (role === 'admin' || role === 'superadmin') {
        void verifyAdminFromBackend(userId, username, deviceToken).then((ok) => {
          if (ok) {
            socket.join('admins')
            console.log(`[auth] ${socket.id} → admins (verified ${userId})`)
          } else {
            socket.leave('admins')
            console.log(`[auth] ${socket.id} → admin DITOLAK (verify gagal) ${userId}`)
          }
        })
      }
    } catch (err) {
      console.error('auth error:', err)
    }
  })

  socket.on('ping-rt', (cb) => {
    if (typeof cb === 'function') cb(Date.now())
  })
})

httpServer.listen(PORT, () => {
  console.log(`✅ notif-service (socket.io) running on port ${PORT}`)
})

// ---- Internal HTTP API (port 3004, localhost only) ----
const internalServer = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true, clients: io.engine.clientsCount }))
    return
  }

  if (req.method === 'POST' && req.url === '/emit') {
    if (req.headers['x-notif-secret'] !== SECRET) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Secret tidak valid' }))
      return
    }
    let body = ''
    let oversized = false
    req.on('data', (chunk) => {
      body += chunk
      if (body.length > 64_000) {
        oversized = true
        req.destroy()
      }
    })
    req.on('end', () => {
      if (oversized) return
      try {
        const data = JSON.parse(body || '{}')

        // ---- data-change: sinkronisasi realtime data perusahaan ----
        if (data.kind === 'data-change') {
          const entities = Array.isArray(data.entities)
            ? data.entities.map((e: unknown) => String(e).slice(0, 40)).slice(0, 10)
            : []
          const userIds = Array.isArray(data.userIds)
            ? data.userIds.map((u: unknown) => String(u).slice(0, 64)).slice(0, 64)
            : []
          if (entities.length === 0 || userIds.length === 0) {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: 'entities & userIds wajib' }))
            return
          }
          const payload = {
            entities,
            actorId: data.actorId ? String(data.actorId).slice(0, 64) : '',
            at: Date.now(),
          }
          let delivered = 0
          for (const uid of userIds) {
            io.to(`user:${uid}`).emit('data-change', payload)
            delivered++
          }
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true, delivered }))
          return
        }

        // ---- notif:new (jalur lama + ringkasan pendaftaran terstruktur) ----
        const title = String(data.title || '').slice(0, 120)
        if (!title) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: 'title wajib' }))
          return
        }
        // reg — ringkasan MINIMAL pendaftaran akun baru (tanpa data rahasia)
        // untuk popup terstruktur di NotificationPopupHost. Field di-slice
        // ketat; field tak dikenal dibuang.
        let reg: Record<string, string> | undefined
        if (data.reg && typeof data.reg === 'object' && !Array.isArray(data.reg)) {
          const src = data.reg as Record<string, unknown>
          const out: Record<string, string> = {}
          for (const k of ['regId', 'nama', 'username', 'perusahaan', 'email', 'wa', 'tanggal', 'paket', 'status']) {
            const v = src[k]
            if (v !== undefined && v !== null && String(v).length > 0) {
              out[k] = String(v).slice(0, 200)
            }
          }
          if (Object.keys(out).length > 0) reg = out
        }
        const payload = {
          // notifId dari fanout = id baris Notification DB penerima — bukan
          // random — agar dedupe antar kanal (socket/push/poll) konsisten.
          id: data.notifId
            ? String(data.notifId).slice(0, 64)
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          type: String(data.type || 'info').slice(0, 32),
          title,
          body: String(data.body || '').slice(0, 300),
          link: String(data.link || '').slice(0, 200),
          userId: data.userId ? String(data.userId).slice(0, 64) : '',
          createdAt: new Date().toISOString(),
          ...(reg ? { reg } : {}),
        }
        if (payload.userId) {
          io.to(`user:${payload.userId}`).emit('notif:new', payload)
        } else {
          io.to('admins').emit('notif:new', payload)
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true, delivered: payload.userId ? 'user' : 'admins' }))
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Body JSON tidak valid' }))
      }
    })
    return
  }

  res.writeHead(404, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ error: 'Not found' }))
})

internalServer.listen(INTERNAL_PORT, '127.0.0.1', () => {
  console.log(`✅ notif-service internal emit API on 127.0.0.1:${INTERNAL_PORT}`)
})

process.on('SIGTERM', () => {
  console.log('notif-service: SIGTERM — shutting down...')
  httpServer.close(() => process.exit(0))
  internalServer.close()
  setTimeout(() => process.exit(0), 3000)
})
