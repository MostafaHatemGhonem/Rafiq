import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError } from "@/server/lib/http";

const PHOTON_SEARCH_URL = "https://photon.komoot.io/api/";
const UPSTREAM_TIMEOUT_MS = 8_000;
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    await requireAuth(request);

    const requestUrl = new URL(request.url);
    const query = z
      .string()
      .trim()
      .min(2)
      .max(120)
      .parse(requestUrl.searchParams.get("q"));

    const upstreamUrl = new URL(PHOTON_SEARCH_URL);
    upstreamUrl.searchParams.set("q", query);
    upstreamUrl.searchParams.set("limit", "5");

    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, UPSTREAM_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(upstreamUrl, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });
    } catch {
      return NextResponse.json(
        {
          detail: timedOut
            ? "The city search service timed out."
            : "The city search service is unavailable.",
        },
        {
          status: timedOut ? 504 : 502,
          headers: NO_STORE_HEADERS,
        }
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      return NextResponse.json(
        { detail: "The city search service is unavailable." },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return NextResponse.json(
        { detail: "The city search service returned an invalid response." },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(payload, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return handleRouteError(error);
  }
}
