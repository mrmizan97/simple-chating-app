# simple-chating-app

> A full-stack real-time chat platform — direct messages, group chats, 1:1 and group video calls, screen sharing. Built with Next.js, Express, Socket.IO, WebRTC, and MySQL.

What started as a Socket.IO "hello world" grew into a feature-complete chat product: authenticated users, persistent groups, message history, peer-to-peer audio/video calls, screen sharing, and group calls — all backed by a tested REST + WebSocket API.

---

## What this codebase demonstrates

Skills a full-stack / real-time backend role asks for:

- **Real-time systems** — Socket.IO server with JWT-authenticated sockets, per-user and per-group rooms, presence tracking, typing indicators
- **WebRTC signaling** — 1:1 audio/video calls, group calls, screen sharing, ICE candidate exchange, call lifecycle (request → accept → ICE → end)
- **REST API design** — 19 endpoints across auth, users, groups, and messaging with Joi request validation and JWT middleware
- **Database design** — Sequelize ORM over MySQL with proper migrations, seeders, and many-to-many group membership
- **Auth** — JWT access tokens with refresh-token rotation, login/logout/profile/validate flow, password hashing with bcrypt
- **File uploads** — multer-backed avatar upload pipeline with served static directory
- **Testing** — 70 tests across auth, groups, messaging, calls, and realtime flows using Jest + supertest + socket.io-client
- **DevOps** — Dockerfile + docker-compose, local HTTPS dev with self-signed certs (so `getUserMedia` and WebRTC work in development)

---

## Features

| Feature | Where it lives |
|---|---|
| Register / login / logout / refresh / profile | [server/routes/authRoutes.js](server/routes/authRoutes.js), [server/controllers/authController.js](server/controllers/authController.js) |
| Avatar upload (multer + static serve) | [server/controllers/authController.js](server/controllers/authController.js), [server/middlewares/](server/middlewares/) |
| Create / list / view groups, add / remove members | [server/routes/groupRoutes.js](server/routes/groupRoutes.js), [server/services/groupService.js](server/services/groupService.js) |
| Direct messages (1:1) | [server/routes/messageRoutes.js](server/routes/messageRoutes.js), [server/services/messageService.js](server/services/messageService.js) |
| Group messages with persistence | [server/services/messageService.js](server/services/messageService.js), [server/models/Message.js](server/models/Message.js) |
| Real-time message broadcast | [server/server.js](server/server.js) Socket.IO `message` event |
| Typing indicators + presence | [server/server.js](server/server.js) `typing` / `user-joined` |
| 1:1 audio/video calls (WebRTC) | [server/server.js](server/server.js) `call_request` / `call_accepted` / `call_rejected` / `ice_candidate` / `call_end` |
| Screen sharing | [server/server.js](server/server.js) `screen_share_started` / `screen_share_stopped` |
| Group calls | [server/server.js](server/server.js) `group_call_start` |
| Joi validation per route | [server/validators/](server/validators/) |
| JWT auth middleware | [server/middlewares/](server/middlewares/) |
| Database migrations + seeders | [server/migrations/](server/migrations/), [server/seeders/](server/seeders/) |
| Test suite (70 tests) | [server/tests/](server/tests/) |
| Frontend chat UI | [app/page.js](app/page.js), [app/sounds.js](app/sounds.js) |
| HTTPS local dev (so WebRTC works) | [https-dev.js](https-dev.js), [https-proxy.js](https-proxy.js), [generate-cert.js](generate-cert.js) |

---

## Architecture

```
                  ┌──────────────────────────┐
                  │   Next.js client         │
                  │   (app/, React 18)       │
                  └──────┬────────────┬──────┘
                         │            │
              HTTPS REST │            │ WSS Socket.IO
                         ▼            ▼
                  ┌──────────────────────────┐
                  │   Express server         │
                  │   (server/server.js)     │
                  ├──────────────────────────┤
                  │   /api/auth/*            │
                  │   /api/auth/groups/*     │
                  │   /api/auth/messages/*   │
                  │                          │
                  │   Socket.IO events       │
                  │   ─ message / typing     │
                  │   ─ call_request / ICE   │
                  │   ─ screen_share_*       │
                  │   ─ group_call_*         │
                  ├──────────────────────────┤
                  │   JWT auth middleware    │
                  │   Joi validators         │
                  │   multer file upload     │
                  └────────────┬─────────────┘
                               │ Sequelize
                               ▼
                       ┌───────────────┐
                       │     MySQL     │
                       │  users        │
                       │  groups       │
                       │  group_members│
                       │  messages     │
                       └───────────────┘
```

**Why HTTPS in dev?** `getUserMedia()` for the camera/mic only works on secure origins. The repo ships `generate-cert.js` and `https-dev.js` so you can run WebRTC features against `https://localhost:3443` without deploying anywhere.

---

## API surface (19 endpoints)

```
POST   /api/auth/register
POST   /api/auth/login
POST   /api/auth/logout
POST   /api/auth/refresh
GET    /api/auth/profile
GET    /api/auth/validate
GET    /api/auth/users
POST   /api/auth/avatar

POST   /api/auth/groups
GET    /api/auth/groups
GET    /api/auth/groups/:id
POST   /api/auth/groups/:id/members
DELETE /api/auth/groups/:id/members/:userId

POST   /api/auth/messages
POST   /api/auth/messages/:userId
GET    /api/auth/messages/:userId
GET    /api/auth/groups/:groupId/messages
```

Every mutating endpoint is gated by JWT and validated with a Joi schema before it reaches the controller.

---

## Socket.IO events

| Event | Direction | Purpose |
|---|---|---|
| `join` | client → server | announce username, join presence map |
| `user-joined` | server → all | presence broadcast |
| `message` | both ways | real-time message delivery |
| `typing` | both ways | typing indicator broadcast |
| `call_request` | client → server | initiate WebRTC call with SDP offer |
| `incoming_call` | server → callee | deliver offer to ringing party |
| `call_accepted` | both ways | exchange SDP answer |
| `call_rejected` | both ways | reject signaling |
| `ice_candidate` | both ways | ICE candidate exchange for NAT traversal |
| `call_end` / `call_ended` | both ways | hang up |
| `screen_share_started` / `_stopped` | both ways | screen-share lifecycle |
| `group_call_start` | client → server | start a group call in a group room |

The socket layer enforces auth via JWT in the handshake — unauthenticated sockets are rejected before any event fires.

---

## Stack

- **Frontend:** Next.js 14, React 18, Tailwind CSS, socket.io-client
- **Backend:** Node.js (ES modules), Express 4, Socket.IO 4
- **Database:** MySQL 8 with Sequelize 6
- **Auth:** JWT (access + refresh), bcryptjs
- **Validation:** Joi
- **Uploads:** multer
- **Testing:** Jest 30, supertest, socket.io-client (70 tests, 6 files)
- **Infra:** Docker, docker-compose, local HTTPS dev certs

---

## Quick start

```bash
# 1. Install
npm install                    # client deps (Next.js)
cd server && npm install       # server deps

# 2. Configure
cp server/.env.example server/.env
# set DB_HOST, DB_USER, DB_PASS, DB_NAME, JWT_SECRET, JWT_REFRESH_SECRET, CLIENT_URL

# 3. Database
npm run migrate                # run migrations (from server/)
npm run seed                   # optional seed data

# 4. Run dev servers
npm run dev                    # server -> http://localhost:3001
cd ..                          # back to repo root
npm run dev                    # client -> http://localhost:3000
```

For WebRTC / call features, run the HTTPS dev setup:

```bash
node generate-cert.js          # one-time: create local self-signed cert
node https-dev.js              # client over HTTPS -> https://localhost:3443
node https-proxy.js            # server proxy with the same cert
```

Run the test suite:

```bash
cd server
npm test                       # 70 tests across auth / users / groups / messages / calls / realtime
```

---

## Test coverage

| File | Tests | Covers |
|---|---|---|
| [auth.test.js](server/tests/auth.test.js) | 14 | register, login, refresh, logout, profile, validate, password hashing |
| [users.test.js](server/tests/users.test.js) | 4 | list users, profile lookup, avatar upload |
| [groups.test.js](server/tests/groups.test.js) | 16 | create, list, show, add/remove members, membership rules |
| [messages.test.js](server/tests/messages.test.js) | 14 | direct messages, group messages, history pagination |
| [calls.test.js](server/tests/calls.test.js) | 13 | call signaling lifecycle, accept/reject, screen share |
| [realtime.test.js](server/tests/realtime.test.js) | 9 | socket auth, room joins, broadcast semantics |

---

## What I'd build next

Honest list of what's missing for a production deployment:

- **TURN server** for WebRTC traversal across symmetric NATs (currently relies on STUN only)
- **Message persistence guarantees** — every broadcast message should commit to DB before fan-out
- **Read receipts and delivery acknowledgments**
- **End-to-end encryption** for direct messages (Signal protocol or libsodium)
- **Push notifications** for offline users (web push + service worker)
- **Rate limiting** on Socket.IO events (the REST layer is the easy part; sockets need throttling too)
- **Horizontal scale** — Socket.IO Redis adapter so multiple server instances share rooms

---

## License

MIT.
