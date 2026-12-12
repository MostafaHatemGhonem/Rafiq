# Rafiq — Developer & Architecture Guide (v2.0)

This document describes the architecture, tech stack, repository layout, core domain invariants, and feature-development workflow for **Rafiq** — a privacy-first daily worship tracking and private companionship platform built as a **Next.js 15 Full-Stack Modular Monolith** backed by **Neon Serverless PostgreSQL** and **Drizzle ORM**.

---

## 1. High-Level Architecture

```mermaid
flowchart TD
    Client["Client (Browser / Installed Mobile & Desktop PWA)"]
    SW["Service Worker (sw.js) + Web App Manifest"]
    UI["Next.js 15 App Router UI (React 19 + Tailwind RTL + TanStack Query)"]
    API["Next.js Route Handlers (/api/v1/*)"]
    Auth["Auth & Validation Layer (JWT jose + bcryptjs + Zod)"]
    Modules["Isolated Domain Modules (src/server/modules/*)"]
    Drizzle["Drizzle ORM (@neondatabase/serverless HTTP Driver)"]
    Neon[("Neon PostgreSQL (rafiq_* tables)")]

    Client --> SW
    SW --> UI
    UI -->|"Same-Origin JSON (/api/v1/*)"| API
    API --> Auth
    Auth --> Modules
    Modules --> Drizzle
    Drizzle -->|"HTTPS Pooled Connection"| Neon
```

### Key Architectural Decisions
1. **Full-Stack Modular Monolith**: The frontend PWA and backend REST API coexist in a single Next.js 15 deployment on **Vercel**, eliminating separate backend cold-start delays and cross-origin CORS overhead while maintaining strict domain boundaries under `src/server/modules/`.
2. **Neon Serverless HTTP Transport**: Runtime database queries use `@neondatabase/serverless` over HTTPS (`neon()`), avoiding connection-pool exhaustion across serverless invocations.
3. **Server-Side Integrity & Privacy by Design**: All 12-hour grace-window checks, XP calculations, idempotency enforcement, and group privacy filters execute strictly on the server.

---

## 2. Technology Stack

| Layer | Technology | Responsibility |
| --- | --- | --- |
| **Framework** | Next.js 15.5 (App Router) | Renders UI pages (`src/app/*`) and serves REST endpoints (`src/app/api/v1/*`). |
| **Language** | TypeScript 5 (Strict) | End-to-end type safety across DB schema, domain services, API handlers, and UI. |
| **Database** | Neon PostgreSQL 16 | Relational persistence, constraints, copy-on-write branching, and point-in-time restore. |
| **ORM & Migrations** | Drizzle ORM + `drizzle-kit` | Schema-as-code (`src/server/db/schema.ts`) and migration management. |
| **Authentication** | `jose` (HS256 JWT) + `bcryptjs` | Issues `access` (2h) and `refresh` (14d) tokens with token rotation and DB revocation (`rafiq_revoked_tokens`). |
| **Validation** | `zod` | Runtime schema validation for all API request payloads. |
| **Server State** | TanStack React Query v5 | Client caching, background refetching, and cache invalidation on mutations. |
| **Styling & Fonts** | Tailwind CSS v4 + `Cairo` & `Amiri` | Responsive Arabic-first `RTL` interface with zero horizontal overflow. |
| **PWA** | `src/app/manifest.ts` + `public/sw.js` | Standalone installability on Android, iOS, and desktop browsers. |

---

## 3. Repository & Directory Structure (`frontend/`)

```text
frontend/
├── drizzle.config.ts               # Drizzle Kit config (uses unpooled direct URL for schema push)
├── next.config.ts                  # Next.js config & Service Worker cache headers
├── public/
│   ├── sw.js                       # Service Worker for offline shell caching & PWA installability
│   └── icons/                      # Vector app icons (192x192 and 512x512)
└── src/
    ├── types/
    │   └── api.ts                  # Shared TypeScript DTO interfaces for API payloads
    ├── lib/
    │   └── api.ts                  # Typed API client with automatic silent JWT refresh on 401
    ├── context/
    │   └── AuthContext.tsx         # Authenticated user session & active group context
    ├── components/
    │   ├── AppShell.tsx            # Responsive RTL layout (desktop right sidebar + mobile bottom nav)
    │   ├── Providers.tsx           # QueryClientProvider + PwaProvider + AuthProvider
    │   └── PwaRegistrar.tsx        # Service Worker registration & beforeinstallprompt capture
    ├── server/                     # ★ Server-only backend layer
    │   ├── db/
    │   │   ├── schema.ts           # All 19 rafiq_* PostgreSQL tables, indexes, and constraints
    │   │   ├── index.ts            # Drizzle client initialized with @neondatabase/serverless
    │   │   └── seed.ts             # Idempotent seeder (17 GoalDefinitions, 6 Badges, 10 Reminders)
    │   ├── lib/
    │   │   ├── auth.ts             # Password hashing, JWT issue/verify/revoke, requireAuth guard
    │   │   ├── http.ts             # AppError class & unified JSON error formatter
    │   │   └── timezones.ts        # IANA timezone helpers & 12-hour grace-window evaluator
    │   └── modules/                # ★ Isolated domain modules (Modular Monolith boundaries)
    │       ├── groups.ts           # Private groups, memberships, roles, invitations, RBAC helpers
    │       ├── goals.ts            # Goal definitions, shared group goals, private personal goals
    │       ├── tracking.ts         # Prayers, Quran, Adhkar, custom habits, and stats aggregation
    │       ├── daily-review.ts     # 3-bucket daily review orchestration & completion workflow
    │       ├── points.ts           # Positive-only idempotent XP ledger, badges, opt-in leaderboard
    │       ├── reminders.ts        # Verified Quran/Hadith queries & deterministic daily reminder
    │       └── notifications.ts    # In-app notifications filtered by user preferences
    └── app/
        ├── api/v1/                 # ★ 41 REST API Route Handlers
        ├── page.tsx                # Today's Worship Tracking Dashboard ("/“)
        ├── daily-review/page.tsx   # Private Daily Review screen
        ├── groups/                 # Groups list, create/join, and [id] detail tabs
        ├── goals/page.tsx          # Private Personal Goals manager
        ├── points/page.tsx         # XP summary, Badges, Points Ledger, and private analytics
        ├── reminders/page.tsx      # Verified Islamic Reminders explorer
        ├── notifications/page.tsx  # Notifications inbox & preference toggles
        ├── settings/page.tsx       # Profile, privacy settings, password change, PWA install
        ├── login/page.tsx          # Login page
        └── register/page.tsx       # Registration page
```

---

## 4. Core Domain Invariants

Every change to the codebase **must** preserve these five system-wide invariants:

1. **Personal Ownership of Worship Records (No `group_id` on Tracking)**:
   - `rafiq_prayer_records`, `rafiq_quran_records`, `rafiq_adhkar_records`, and `rafiq_habit_records` belong strictly to `user_id` without a `group_id`. Joining multiple groups never duplicates a user's worship records.
2. **Strict Separation of `not_recorded` vs. `missed / not_performed`**:
   - Absence of a database row is always synthesized as `"not_recorded"` in `buildUserDayTrackingSnapshot`. Missing logs must never be interpreted or counted as missed worship.
3. **Group-Level Timezone & 12-Hour Grace Period**:
   - Each group defines an IANA `timezone` (`rafiq_groups.timezone`).
   - All tracking writes and daily-review completions pass through `assertDateEditableForUser` (`src/server/modules/tracking.ts`):
     - `targetDate === localToday`: **Editable**.
     - `targetDate === localToday - 1 day` AND `localTime < 12:00:00`: **Editable** (within the 12-hour grace window).
     - `targetDate > localToday` (future) or past the 12:00 PM grace deadline: **Rejected** (`400 Bad Request`, `is_read_only: true`).
4. **Privacy by Design**:
   - No endpoint under `/api/v1/groups/*` may ever expose individual missed prayers, unrecorded counts, personal goals, or daily review reflection notes. Group dashboards expose aggregate group-wide counts and percentages only.
   - Group leaderboards automatically exclude any member who disabled either `userProfiles.showOnLeaderboard` (global) or `groupMemberships.showInGroupLeaderboard` (per-group).
5. **Strictly Positive, Idempotent Points Ledger**:
   - `rafiq_point_transactions` enforces `CHECK (points > 0)` at the PostgreSQL level and `UNIQUE (idempotency_key)` (e.g., `${userId}:prayer:${date}:${prayer}`).
   - Penalties or negative point deductions are forbidden. If an accidental entry is reverted to `not_recorded` within the 12-hour edit window, the transaction is marked `is_voided = true`.

---

## 5. Local Development Setup

### Prerequisites
- **Node.js 20+** and **Bun 1.3+** (or `npm`)
- A Neon PostgreSQL `DATABASE_URL` in `.env.local`

### Commands
```powershell
cd frontend
bun install
bun run db:push   # Push Drizzle schema to Neon PostgreSQL
bun run db:seed   # Seed 17 GoalDefinitions, 6 Badges, and 10 verified Reminders
bun run dev       # Start full-stack dev server on http://localhost:3000
```

### Pre-Commit Verification
```powershell
bunx tsc --noEmit
bun run build
```

---

## 6. How to Add a New Feature (Step-by-Step)

1. **Database Schema**: Add or update tables/columns in `src/server/db/schema.ts` (using the `rafiq_` table prefix) and test on a Neon development branch with `bun run db:push`.
2. **Domain Module**: Implement business rules and queries inside `src/server/modules/<domain>.ts`. Keep SQL logic out of route handlers.
3. **API Route Handler**: Create `src/app/api/v1/<domain>/.../route.ts`:
   - Authenticate via `requireAuth(request)` (or `optionalAuth(request)` for public-aware endpoints).
   - Validate request bodies with `zod`.
   - Wrap handler logic in `try { ... } catch (err) { return handleRouteError(err); }`.
4. **Frontend Integration**: Add TypeScript interfaces to `src/types/api.ts`, add client methods to `src/lib/api.ts`, and consume via TanStack Query (`useQuery` / `useMutation`) while preserving `RTL` layout responsiveness (`min-w-0`, `flex-wrap`, no horizontal overflow).
