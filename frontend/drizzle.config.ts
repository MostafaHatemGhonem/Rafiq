import { config as loadEnv } from "dotenv";
import { defineConfig } from "drizzle-kit";
import path from "node:path";

// Load environment from frontend/.env.local or repo root .env.local
loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), "../.env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

// Prefer direct (unpooled) connection for schema migrations per Neon best practices
const migrationUrl =
  process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "";

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: migrationUrl,
  },
  tablesFilter: ["rafiq_*"],
});
