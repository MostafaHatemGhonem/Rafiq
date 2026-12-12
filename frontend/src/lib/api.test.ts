import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiRequest", () => {
  it("normalizes local API trailing slashes without changing query parameters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("[]", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/reminders/?topic=prayer", { auth: false });

    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/reminders?topic=prayer");
  });
});
