# Rafiq — Deployment, Operations & Scaling Guide (Vercel + Neon)

This guide covers production deployment on **Vercel** + **Neon PostgreSQL**, safe branch-first schema migrations, observability and backups, and the capacity/scaling roadmap.

---

## 1. Production Deployment (Vercel + Neon)

### Step 1: Prepare Neon PostgreSQL
1. Ensure your Neon project is provisioned in the [Neon Console](https://console.neon.tech/) (ideally in a region close to your Vercel function region, e.g., `aws-eu-central-1` Frankfurt).
2. Push the Drizzle schema and seed the verified core catalog once against your `production` branch:
   ```powershell
   cd frontend
   bun run db:push
   bun run db:seed
   ```
3. Copy the **Pooled** connection string (`-pooler` hostname with `?sslmode=require`) for runtime traffic.

### Step 2: Generate a Production `JWT_SECRET`
Generate a cryptographically strong 64-character hex secret locally:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Step 3: Deploy on Vercel
1. Push the repository to **GitHub**.
2. In **Vercel**, click **Add New → Project** and import the `Rafiq` repository.
3. Set **Root Directory** to **`frontend`**.
4. Configure the following **Environment Variables** in Vercel (`Production` and `Preview`):

| Variable | Value | Notes |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://...-pooler.../neondb?sslmode=require` | Pooled Neon connection string |
| `JWT_SECRET` | `<64-char random hex secret>` | Keep secret; rotating invalidates active sessions |
| `DEFAULT_TIMEZONE` | `Africa/Cairo` | Optional fallback for solo users outside groups |

5. Click **Deploy**.
6. Verify the live deployment by visiting:
   `https://<your-domain>.vercel.app/api/v1/health`
   Expected response:
   ```json
   {
     "status": "ok",
     "database_backend": "postgresql"
   }
   ```

---

## 2. Branch-First Schema Migrations Workflow

Once real users are active in production, always test schema changes in `src/server/db/schema.ts` on an isolated copy-on-write **Neon branch** before applying them to `production`:

1. **Create an isolated development branch on Neon**:
   ```powershell
   neon checkout dev-migration --create
   ```
   *(This automatically updates `.env.local` to point at the new branch).*
2. **Push and test changes against the branch**:
   ```powershell
   cd frontend
   bun run db:push
   bunx tsc --noEmit
   bun run build
   ```
3. **Inspect the SQL schema diff against parent**:
   ```powershell
   neon diff
   ```
4. **Promote to Production**:
   - Switch back to production (`neon checkout production`).
   - Run `bun run db:push` (which uses `DATABASE_URL_UNPOOLED` via `drizzle.config.ts`).
   - Merge/push your Git branch so Vercel deploys the matching application code.

---

## 3. Observability, Diagnostics & Point-in-Time Restore

### Neon Database Diagnostics (CLI)
Run predefined read-only health and performance checks using the Neon CLI:
```powershell
# Inspect relation and index storage footprint
neon inspect db table-sizes
neon inspect db index-sizes

# Identify slowest or most frequently executed queries
neon inspect db outliers
neon inspect db calls

# Check cache efficiency and unused indexes
neon inspect db lfc-hit-rate
neon inspect db unused-indexes
```

### Backups & Instant Point-in-Time Restore (PITR)
Neon continuously retains write history within your plan's restore window. To recover from accidental data corruption or human error:
- Open the **Neon Console → Branches → Restore** to roll back `production` or spin up a recovery branch from any exact timestamp down to the second, without downtime.

---

## 4. Capacity & Scaling Roadmap

| Stage | Approximate Capacity | Recommended Action |
| --- | --- | --- |
| **MVP / Launch (`0 – 1,500 DAU`)** | Runs comfortably on **Vercel Hobby Free + Neon Free (`$0/mo`)** | No infrastructure changes needed; Neon scales to zero during idle hours to conserve compute quota. |
| **Growth (`1,500 – 30,000+ DAU`)** | Upgrade to **Vercel Pro + Neon Launch** | Removes Free-tier CU-hour and egress ceilings and enables higher compute autoscaling limits. |
| **Large Communities (`100+ members in a single group`)** | Query optimization | Refactor `evaluateGroupGoalsAggregateProgress` in `src/server/modules/goals.ts` from per-member snapshot evaluation into a single SQL `GROUP BY` aggregation query to minimize per-request query count and egress. |
