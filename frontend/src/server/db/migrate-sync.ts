import { neon } from "@neondatabase/serverless";
import { config as loadEnv } from "dotenv";
import path from "node:path";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), "../.env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

async function runSyncMigration() {
  const migrationUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!migrationUrl) {
    throw new Error("Missing DATABASE_URL_UNPOOLED / DATABASE_URL");
  }

  const sql = neon(migrationUrl);

  await sql`
    CREATE TABLE IF NOT EXISTS rafiq_user_sync_counters (
      user_id uuid PRIMARY KEY REFERENCES rafiq_users(id) ON DELETE CASCADE,
      last_revision integer NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS rafiq_user_data_entries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES rafiq_users(id) ON DELETE CASCADE,
      key varchar(160) NOT NULL,
      value jsonb,
      is_deleted boolean NOT NULL DEFAULT false,
      server_revision integer NOT NULL,
      client_updated_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_rafiq_user_data_user_key
      ON rafiq_user_data_entries (user_id, key)
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_rafiq_user_data_user_rev
      ON rafiq_user_data_entries (user_id, server_revision)
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS rafiq_offline_habit_entries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES rafiq_users(id) ON DELETE CASCADE,
      goal_key varchar(120) NOT NULL,
      date date NOT NULL,
      completed boolean NOT NULL DEFAULT false,
      achieved_value integer NOT NULL DEFAULT 0,
      notes varchar(255) NOT NULL DEFAULT '',
      server_revision integer NOT NULL,
      client_updated_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_rafiq_offline_habit_user_goal_date
      ON rafiq_offline_habit_entries (user_id, goal_key, date)
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_rafiq_offline_habit_user_rev
      ON rafiq_offline_habit_entries (user_id, server_revision)
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS rafiq_sync_receipts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES rafiq_users(id) ON DELETE CASCADE,
      idempotency_key varchar(220) NOT NULL,
      entity varchar(64) NOT NULL,
      entity_id varchar(160) NOT NULL,
      operation varchar(24) NOT NULL,
      server_revision integer NOT NULL,
      response_snapshot jsonb,
      processed_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_rafiq_sync_receipt_user_idem
      ON rafiq_sync_receipts (user_id, idempotency_key)
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_rafiq_sync_receipt_processed
      ON rafiq_sync_receipts (user_id, processed_at)
  `;

  const tables = await sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN (
        'rafiq_user_sync_counters',
        'rafiq_user_data_entries',
        'rafiq_offline_habit_entries',
        'rafiq_sync_receipts'
      )
    ORDER BY table_name
  `;

  console.log(
    "Verified sync tables on Neon:",
    tables.map((t) => t.table_name)
  );
}

runSyncMigration().catch((err) => {
  console.error("Sync migration failed:", err instanceof Error ? err.message : "unknown error");
  process.exit(1);
});
