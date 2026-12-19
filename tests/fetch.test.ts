import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fetchJsonObservation, requestSummary } from "../scripts/lib/fetch";

const cacheDir = path.resolve("data/raw-test");
const url = "https://api.github.com/repos/owner/repo";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn(async (input: string, init?: RequestInit) => handler(input, init));
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("fetchJsonObservation", () => {
  beforeEach(() => {
    vi.stubEnv("ATLAS_FETCH_CONCURRENCY", "2");
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await rm(cacheDir, { recursive: true, force: true });
  });

  it("returns a fresh observation and reuses a 304 cache with its original date", async () => {
    const fetchMock = mockFetch(() =>
      json({ ok: true }, 200, { etag: '"v1"', "last-modified": "Mon, 01 Dec 2026 00:00:00 GMT" })
    );
    const first = await fetchJsonObservation<{ ok: boolean }>(url, {
      cacheKey: "github/test-repo",
      cacheDir
    });
    expect(first.state).toBe("fresh");
    expect(first.value).toEqual({ ok: true });
    expect(first.observedAt).not.toBeNull();

    fetchMock.mockImplementation(async () => new Response(null, { status: 304 }));
    const second = await fetchJsonObservation<{ ok: boolean }>(url, {
      cacheKey: "github/test-repo",
      cacheDir
    });
    expect(second.state).toBe("cached");
    expect(second.value).toEqual({ ok: true });
    expect(second.observedAt).toBe(first.observedAt);
    const conditional = fetchMock.mock.calls.at(-1)?.[1]?.headers as Record<string, string>;
    expect(conditional["If-None-Match"]).toBe('"v1"');
  });

  it("treats 202 as pending and retries until a value is ready", async () => {
    let calls = 0;
    mockFetch(() => {
      calls += 1;
      return calls === 1 ? new Response(null, { status: 202 }) : json({ ready: true });
    });
    const observation = await fetchJsonObservation<{ ready: boolean }>(url, {
      cacheKey: "github/stats",
      cacheDir,
      retryOnAccepted: 1,
      retryDelayMs: 0
    });
    expect(observation.state).toBe("fresh");
    expect(observation.value).toEqual({ ready: true });
  });

  it("reports pending when GitHub never finishes computing", async () => {
    mockFetch(() => new Response(null, { status: 202 }));
    const observation = await fetchJsonObservation(url, {
      cacheKey: "github/stats",
      cacheDir,
      retryOnAccepted: 0
    });
    expect(observation.state).toBe("pending");
    expect(observation.value).toBeNull();
  });

  it("respects Retry-After and retries a rate limit", async () => {
    let calls = 0;
    mockFetch(() => {
      calls += 1;
      return calls === 1
        ? new Response(null, { status: 429, headers: { "retry-after": "0" } })
        : json({ ok: true });
    });
    const observation = await fetchJsonObservation<{ ok: boolean }>(url, {
      cacheKey: "github/rate-limited",
      cacheDir,
      maxAttempts: 2
    });
    expect(observation.state).toBe("fresh");
    expect(calls).toBe(2);
  });

  it("keeps a previous value when a later request fails", async () => {
    const fetchMock = mockFetch(() => json({ count: 42 }));
    const first = await fetchJsonObservation<{ count: number }>(url, {
      cacheKey: "github/stale",
      cacheDir
    });
    fetchMock.mockImplementation(async () => new Response(null, { status: 404 }));
    const second = await fetchJsonObservation<{ count: number }>(url, {
      cacheKey: "github/stale",
      cacheDir
    });
    expect(second.state).toBe("stale");
    expect(second.value).toEqual({ count: 42 });
    expect(second.observedAt).toBe(first.observedAt);
    expect(second.httpStatus).toBe(404);
  });

  it("handles 204 and 422 as not applicable", async () => {
    for (const status of [204, 422]) {
      mockFetch(() => new Response(null, { status }));
      const observation = await fetchJsonObservation(url, {
        cacheKey: `github/status-${status}`,
        cacheDir
      });
      expect(observation.state).toBe("not_applicable");
      expect(observation.value).toBeNull();
    }
  });

  it("distinguishes a genuine zero from missing data", async () => {
    mockFetch(() => json({ count: 0 }));
    const observation = await fetchJsonObservation<{ count: number }>(url, {
      cacheKey: "github/zero",
      cacheDir
    });
    expect(observation.value?.count).toBe(0);
    expect(observation.state).toBe("fresh");
  });

  it("reports a timeout", async () => {
    mockFetch(() => Promise.reject(new DOMException("Aborted", "AbortError")));
    const observation = await fetchJsonObservation(url, {
      cacheKey: "github/timeout",
      cacheDir,
      timeoutMs: 1,
      maxAttempts: 1
    });
    expect(observation.state).toBe("timeout");
    expect(observation.value).toBeNull();
  });

  it("counts requests by host and method, and keeps the lowest rate limit left", async () => {
    const before = requestSummary().requests["api.github.com GET"] ?? 0;
    let remaining = 4_000;
    mockFetch(() =>
      json({ ok: true }, 200, {
        "x-ratelimit-resource": "core",
        "x-ratelimit-limit": "5000",
        "x-ratelimit-remaining": String((remaining -= 1)),
        "x-ratelimit-reset": "4102444800"
      })
    );
    for (const key of ["github/count-1", "github/count-2", "github/count-3"]) {
      await fetchJsonObservation(url, { cacheKey: key, cacheDir });
    }
    const { requests, rateLimits } = requestSummary();
    expect(requests["api.github.com GET"] - before).toBe(3);
    expect(rateLimits["api.github.com core"]).toEqual({
      limit: 5000,
      remaining: 3_997,
      reset: 4102444800
    });
  });
});
