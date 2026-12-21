// @ts-nocheck
/**
 * =============================================================================
 * BACKEND — Live UI socket (instant refresh)                         (Dec 15 2026)
 * =============================================================================
 * REQUIRED §DQ · HANDOFF §112
 * Frontend: lib/realtime.ts
 *   Admin, Accounts, Dealer quotations, Calling data, HR
 *
 * Socket.IO is already on the API host at path `/socket.io`, default namespace `/`.
 *   https://api.inventory.chairbordsolar.com/socket.io   → 200
 *   https://api.inventory.chairbordsolar.com/api/socket.io → 404
 * Do NOT move the engine under `/api`. Do NOT emit on a namespace named `/api`.
 *
 * SPA connects to the origin (REST base URL with `/api` stripped), sends
 * `auth: { token }`, then emits:
 *   realtime:subscribe  "stream:backend"
 *   realtime:subscribe  ["stream:hr", "stream:admin", "stream:dealers"]
 *
 * After every successful POST / PUT / PATCH / DELETE, emit `backend:mutation`
 * to those four rooms. Also emit the matching named event below.
 * Emit only after the DB write has finished (res finish, status < 400) so the
 * SPA refetch sees the new row.
 *
 * Skip GET, /auth/*, /health, and /socket.io.
 * =============================================================================
 */

const LIVE_ROOMS = ["stream:backend", "stream:admin", "stream:hr", "stream:dealers"]

function livePath(req) {
  return String(req.originalUrl || req.url || "").split("?")[0]
}

function skipLiveEmit(req) {
  const method = String(req.method || "GET").toUpperCase()
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true
  const path = livePath(req).toLowerCase()
  if (path.includes("/auth/") || path.endsWith("/auth")) return true
  if (path.includes("/health") || path.includes("/socket.io")) return true
  return false
}

function domainForPath(path) {
  const p = String(path || "").toLowerCase()
  if (p.includes("sheet-source") || p.includes("/hr/")) return "hr"
  if (p.includes("calling")) return "dealer"
  if (p.includes("quotation") || p.includes("file-login") || p.includes("pi-upload")) return "quotations"
  if (p.includes("visit")) return "visitors"
  if (p.includes("office-outside") || p.includes("payment") || p.includes("ledger") || p.includes("account")) {
    return "accounts"
  }
  if (p.includes("bank")) return "banking"
  if (p.includes("install")) return "installation"
  if (p.includes("meter")) return "metering"
  if (p.includes("dealer") || p.includes("account-manager") || p.includes("/visitors") || p.includes("/users")) {
    return "dealers"
  }
  return "admin"
}

/**
 * Call once after `const io = new Server(httpServer, { path: "/socket.io", cors: { origin: true, credentials: true } })`.
 * `verifyAuthToken` should be the same JWT check as REST. Return the user or null.
 */
function attachLiveSocket(io, verifyAuthToken) {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token
      if (token && typeof verifyAuthToken === "function") {
        const user = await verifyAuthToken(token)
        if (!user) return next(new Error("unauthorized"))
        socket.data.user = user
      }
      return next()
    } catch (error) {
      return next(error)
    }
  })

  io.on("connection", (socket) => {
    socket.on("realtime:subscribe", (roomOrRooms) => {
      const rooms = Array.isArray(roomOrRooms) ? roomOrRooms : [roomOrRooms]
      for (const room of rooms) {
        if (typeof room === "string" && room.startsWith("stream:")) socket.join(room)
      }
    })
  })

  return io
}

/** Express middleware. Mount after `express.json()` and before routes. */
function liveUpdateMiddleware(io) {
  return function liveUpdate(req, res, next) {
    res.on("finish", () => {
      if (skipLiveEmit(req)) return
      if (res.statusCode >= 400) return
      const path = livePath(req)
      const payload = {
        domain: domainForPath(path),
        path,
        method: req.method,
        reason: "mutation",
        at: new Date().toISOString(),
      }
      emitLiveUpdate(io, path, payload)
    })
    next()
  }
}

function emitLiveUpdate(io, path, payload) {
  if (!io) return
  let target = io
  for (const room of LIVE_ROOMS) target = target.to(room)
  target.emit("backend:mutation", payload)

  const p = String(path || "").toLowerCase()
  const again = () => {
    let t = io
    for (const room of LIVE_ROOMS) t = t.to(room)
    return t
  }

  if (
    p.includes("quotation") ||
    p.includes("file-login") ||
    p.includes("pi-upload") ||
    p.includes("install") ||
    p.includes("office-outside") ||
    p.includes("payment")
  ) {
    again().emit("quotation:updated", payload)
    again().emit("quotations:updated", payload)
  }
  if (p.includes("dealer") || p.includes("account-manager") || p.includes("/visitors") || p.includes("/users")) {
    again().emit("dealer:directory-updated", payload)
  }
  if (p.includes("calling")) {
    again().emit("calling:actions-updated", payload)
  }
  if (p.includes("sheet") || p.includes("upload-csv") || p.includes("leads/upload")) {
    again().emit("calling:uploads-updated", payload)
  }
}

module.exports = {
  attachLiveSocket,
  liveUpdateMiddleware,
  emitLiveUpdate,
  domainForPath,
}

/*
Example wire-up (Express):

const http = require("http")
const { Server } = require("socket.io")
const { attachLiveSocket, liveUpdateMiddleware } = require("./BACKEND_REALTIME_UI")

const server = http.createServer(app)
const io = new Server(server, {
  path: "/socket.io",
  cors: { origin: true, credentials: true },
})
attachLiveSocket(io, verifyAuthToken)
app.use(liveUpdateMiddleware(io))
// existing routes stay mounted at /api
server.listen(PORT)
*/
