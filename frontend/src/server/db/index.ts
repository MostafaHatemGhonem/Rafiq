import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

function resolveDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  // Local dev fallback: read root .env.local if Next.js is run from frontend/
  for (const candidate of [
    path.resolve(process.cwd(), ".env.local"),
    path.resolve(process.cwd(), "../.env.local"),
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../.env"),
  ]) {
    if (fs.existsSync(candidate)) {
      const content = fs.readFileSync(candidate, "utf-8");
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#") || !line.includes("=")) continue;
        const idx = line.indexOf("=");
        const key = line.slice(0, idx).trim();
        const val = line
          .slice(idx + 1)
          .trim()
          .replace(/^['"]|['"]$/g, "");
        if (key === "DATABASE_URL" && val) {
          process.env.DATABASE_URL = val;
          return val;
        }
      }
    }
  }
  throw new Error("DATABASE_URL is not configured.");
}

let cachedDb: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
  if (!cachedDb) {
    const sqlClient = neon(resolveDatabaseUrl());
    cachedDb = drizzle(sqlClient, { schema });
  }
  return cachedDb;
}

export { schema };
