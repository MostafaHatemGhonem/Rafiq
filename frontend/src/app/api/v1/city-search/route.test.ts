import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import {
  requireAuth,
  type AuthenticatedUser,
} from "@/server/lib/auth";

vi.mock("@/server/lib/auth", () => ({
  requireAuth: vi.fn(),
}));

const authenticatedUser: AuthenticatedUser = {
  id: "user-1",
  email: "user@example.com",
  username: "test-user",
  fullName: "Test User",
  dateJoined: new Date("2026-01-01T00:00:00.000Z"),
  profile: {
    bio: "",
    avatarUrl: "",
    defaultTimezone: "UTC",
    showOnLeaderboard: false,
    preferredLanguage: "ar",
    dailyQuranTargetPages: 2,
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

beforeEach(() => {
  vi.mocked(requireAuth).mockResolvedValue(authenticatedUser);
});

describe("city search API route", () => {
  it("authenticates and forwards a bounded query to Photon", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ features: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(
      new Request(
        "https://app-rafiq.vercel.app/api/v1/city-search?q=%D8%A8%D9%86%D9%8A+%D8%B3%D9%88%D9%8A%D9%81"
      )
    );
    const requestedUrl = new URL(String(fetchMock.mock.calls[0][0]));

    expect(requireAuth).toHaveBeenCalledOnce();
    expect(requestedUrl.hostname).toBe("photon.komoot.io");
    expect(requestedUrl.searchParams.get("q")).toBe("بني سويف");
    expect(requestedUrl.searchParams.get("limit")).toBe("5");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("rejects invalid queries before contacting Photon", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(
      new Request("https://app-rafiq.vercel.app/api/v1/city-search?q=x")
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns a gateway error when Photon cannot be reached", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network unavailable"));
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(
      new Request("https://app-rafiq.vercel.app/api/v1/city-search?q=Cairo")
    );

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      detail: "The city search service is unavailable.",
    });
  });
});
