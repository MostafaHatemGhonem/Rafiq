import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { handleRouteError } from "@/server/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    await db.execute(sql`select 1`);
    return NextResponse.json({
      status: "ok",
      service: "Rafiq Full-Stack API (Next.js + Drizzle + Neon)",
      version: "2.0.0",
      architecture: "Modular Monolith (Next.js App Router + Drizzle ORM)",
      database_backend: "postgresql",
      principle: "نتعاون على الطاعة، ونذكر بعضنا بالآخرة، ونساعد بعضنا على الاستمرار",
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
