import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class AppError extends Error {
  status: number;
  payload?: Record<string, unknown>;

  constructor(message: string, status = 400, payload?: Record<string, unknown>) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.payload = payload;
  }
}

export function handleRouteError(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json(
      { detail: err.message, ...(err.payload || {}) },
      { status: err.status }
    );
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return NextResponse.json(
      {
        detail: first?.message || "البيانات المدخلة غير صالحة.",
        issues: err.issues,
      },
      { status: 400 }
    );
  }
  console.error("[Rafiq API Error]", err);
  return NextResponse.json(
    { detail: "حدث خطأ غير متوقع في الخادم." },
    { status: 500 }
  );
}

export async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new AppError("صيغة البيانات المرسلة (JSON) غير صالحة.", 400);
  }
}
