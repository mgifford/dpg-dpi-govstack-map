import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  cached as cachedObservation,
  failed,
  keepPreviousOnFailure,
  observed,
  type FailureState,
  type Observation
} from "../../src/lib/collection.js";

const RAW_DIR = path.resolve("data/raw");
const DEFAULT_MAX_ATTEMPTS = 4;
const DEFAULT_BASE_DELAY_MS = 500;
const DEFAULT_MAX_DELAY_MS = 8_000;

interface FetchJsonOptions {
  cacheKey: string;
  headers?: HeadersInit;
  timeoutMs?: number;
  allowStale?: boolean;
  /** "POST" with a JSON `body`, for GraphQL. Defaults to GET. */
  method?: "GET" | "POST";
  body?: string;
  /**
   * How many times to ask again when the server answers 202 Accepted. GitHub's statistics
   * endpoints answer 202 with an empty body while they compute; that body is not the data.
   */
  retryOnAccepted?: number;
  retryDelayMs?: number;
  /** Directory for the cache. Defaults to data/raw; tests use an isolated directory. */
  cacheDir?: string;
  /** Total request attempts for retryable HTTP errors. Defaults to 4. */
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Conditional requests are enabled by default for GET requests with a cached ETag/date. */
  conditional?: boolean;
}

interface CacheMetadata {
  etag?: string;
  lastModified?: string;
  observedAt: string;
  httpStatus: number;
  url: string;
  method: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function sanitiseCacheKey(cacheKey: string): string {
  return cacheKey
    .split("/")
    .map((segment) => segment.replace(/[^A-Za-z0-9_.-]+/g, "-"))
    .filter(Boolean)
    .join("/");
}

function cachePath(cacheKey: string, cacheDir = RAW_DIR): string {
  return path.join(cacheDir, `${sanitiseCacheKey(cacheKey)}.json`);
}

async function readCachedJson<T>(filePath: string): Promise<{
  value: T | null;
  metadata: CacheMetadata | null;
}> {
  try {
    const raw = await readFile(filePath, "utf8");
    const value = JSON.parse(raw) as T;
    let metadata: CacheMetadata | null = null;
    try {
      metadata = JSON.parse(await readFile(`${filePath}.meta.json`, "utf8")) as CacheMetadata;
    } catch {
      const info = await stat(filePath);
      metadata = {
        observedAt: info.mtime.toISOString(),
        httpStatus: 200,
        url: "",
        method: "GET"
      };
    }
    return { value, metadata };
  } catch {
    return { value: null, metadata: null };
  }
}

/* ── Shared request concurrency ──────────────────────────────────────────── */

let activeRequests = 0;
const waiters: (() => void)[] = [];

function maxConcurrentRequests(): number {
  const configured = Number(process.env.ATLAS_FETCH_CONCURRENCY ?? 4);
  return Number.isFinite(configured) && configured > 0 ? configured : 4;
}

async function acquireRequestSlot(): Promise<() => void> {
  if (activeRequests < maxConcurrentRequests()) {
    activeRequests += 1;
    return releaseRequestSlot;
  }
  await new Promise<void>((resolve) => waiters.push(resolve));
  activeRequests += 1;
  return releaseRequestSlot;
}

function releaseRequestSlot(): void {
  activeRequests = Math.max(0, activeRequests - 1);
  const next = waiters.shift();
  if (next) next();
}

/* ── Request accounting ──────────────────────────────────────────────────── */

export interface RateLimitReading {
  limit: number;
  remaining: number;
  /** When the window resets, in seconds since the epoch. */
  reset: number;
}

const requestCounts = new Map<string, number>();
const rateLimits = new Map<string, RateLimitReading>();

/** Count one request attempt, retries included, by host and method; note any rate-limit headers. */
function countRequest(url: string, method: string, response?: Response): void {
  let host = "unknown";
  try {
    host = new URL(url).host;
  } catch {
    // counted as unknown
  }
  const key = `${host} ${method}`;
  requestCounts.set(key, (requestCounts.get(key) ?? 0) + 1);

  const resource = response?.headers.get("x-ratelimit-resource");
  const limit = Number(response?.headers.get("x-ratelimit-limit"));
  const remaining = Number(response?.headers.get("x-ratelimit-remaining"));
  const reset = Number(response?.headers.get("x-ratelimit-reset"));
  if (!resource || !Number.isFinite(limit) || !Number.isFinite(remaining)) return;
  const readingKey = `${host} ${resource}`;
  const previous = rateLimits.get(readingKey);
  // Responses arrive out of order: within one window keep the lowest remaining count seen.
  if (!previous || reset > previous.reset || remaining < previous.remaining) {
    rateLimits.set(readingKey, { limit, remaining, reset: Number.isFinite(reset) ? reset : 0 });
  }
}

/** Requests made so far in this process, and the latest rate-limit reading per host and resource. */
export function requestSummary(): {
  requests: Record<string, number>;
  rateLimits: Record<string, RateLimitReading>;
} {
  return {
    requests: Object.fromEntries(requestCounts),
    rateLimits: Object.fromEntries(rateLimits)
  };
}

/* ── Retry and rate-limit helpers ────────────────────────────────────────── */

function parseRetryAfterSeconds(response: Response): number | null {
  const header = response.headers.get("retry-after");
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const date = Date.parse(header);
  if (Number.isNaN(date)) return null;
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

function retryDelayMs(response: Response, attempt: number, options: FetchJsonOptions): number {
  const retryAfter = parseRetryAfterSeconds(response);
  if (retryAfter != null)
    return Math.min(options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS, retryAfter * 1000);

  const reset = Number(response.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset > 0) {
    const untilReset = reset * 1000 - Date.now();
    if (untilReset > 0) {
      return Math.min(options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS, untilReset + 250);
    }
  }

  const base = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const exponential = Math.min(
    options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS,
    base * 2 ** (attempt - 1)
  );
  // Jitter prevents a fleet of CI jobs from retrying on the same schedule.
  return Math.round(exponential * (0.5 + Math.random() * 0.5));
}

function retryAfterLabel(response: Response): string | undefined {
  const header = response.headers.get("retry-after");
  if (header) return header;
  const reset = response.headers.get("x-ratelimit-reset");
  return reset ?? undefined;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function isRateLimited(response: Response): boolean {
  return (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get("x-ratelimit-remaining") === "0" ||
        response.headers.has("retry-after") ||
        response.headers.has("x-ratelimit-reset")))
  );
}

function failureStateFor(response: Response): FailureState {
  if (isRateLimited(response)) return "rate_limited";
  if (response.status === 401 || response.status === 403) return "permission_denied";
  if (response.status === 404) return "not_found";
  if (response.status === 202) return "pending";
  if (response.status === 204) return "not_applicable";
  if (response.status === 422) return "not_applicable";
  return "error";
}

function nowIso(): string {
  return new Date().toISOString();
}

/* ── Observation API ─────────────────────────────────────────────────────── */

/**
 * Fetch JSON and return a typed observation. A cached value is marked `cached`, never `fresh`.
 * A failed refresh never replaces a successful value: the previous value and its original date are
 * retained with state `stale`.
 */
export async function fetchJsonObservation<T>(
  url: string,
  options: FetchJsonOptions
): Promise<Observation<T>> {
  const startedAt = nowIso();
  const attemptedAt = startedAt;
  const filePath = cachePath(options.cacheKey, options.cacheDir);
  const cached = await readCachedJson<T>(filePath);
  const method = options.method ?? "GET";
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);

  const conditionalHeaders: Record<string, string> = {};
  if (method === "GET" && options.conditional !== false && cached.metadata?.etag) {
    conditionalHeaders["If-None-Match"] = cached.metadata.etag;
  }
  if (method === "GET" && options.conditional !== false && cached.metadata?.lastModified) {
    conditionalHeaders["If-Modified-Since"] = cached.metadata.lastModified;
  }

  let lastFailure: Observation<T> | null = null;
  let acceptedAttempts = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
    const release = await acquireRequestSlot();
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        body: options.body,
        headers: {
          ...Object.fromEntries(new Headers(options.headers ?? {}).entries()),
          ...conditionalHeaders
        },
        signal: controller.signal
      });
      countRequest(url, method, response);
    } catch (error) {
      countRequest(url, method);
      const timedOut =
        error instanceof Error && (error.name === "AbortError" || /aborted/i.test(error.message));
      const invalidUrl = error instanceof TypeError && !URL.canParse(url);
      lastFailure = failed<T>({
        state: timedOut ? "timeout" : invalidUrl ? "invalid_url" : "error",
        attemptedAt: nowIso(),
        sourceUrl: url,
        method,
        errorCode: error instanceof Error ? error.name : "fetch_error"
      });
      if (timedOut || invalidUrl) break;
      if (attempt < maxAttempts) {
        await sleep(retryDelayMs(new Response(null, { status: 503 }), attempt, options));
        continue;
      }
      break;
    } finally {
      release();
      clearTimeout(timer);
    }

    if (response.status === 304 && cached.value != null) {
      return cachedObservation({
        value: cached.value,
        observedAt: cached.metadata?.observedAt ?? nowIso(),
        attemptedAt: nowIso(),
        sourceUrl: url,
        method
      });
    }

    if (response.status === 202) {
      acceptedAttempts += 1;
      lastFailure = failed<T>({
        state: "pending",
        attemptedAt: nowIso(),
        sourceUrl: url,
        method,
        httpStatus: 202
      });
      if (acceptedAttempts <= (options.retryOnAccepted ?? 0)) {
        await sleep(options.retryDelayMs ?? 3_000);
        continue;
      }
      break;
    }

    if (response.status === 204) {
      lastFailure = failed<T>({
        state: "not_applicable",
        attemptedAt: nowIso(),
        sourceUrl: url,
        method,
        httpStatus: 204
      });
      break;
    }

    if (!response.ok) {
      const state = failureStateFor(response);
      lastFailure = failed<T>({
        state,
        attemptedAt: nowIso(),
        sourceUrl: url,
        method,
        httpStatus: response.status,
        errorCode: `HTTP_${response.status}`,
        retryAfter: retryAfterLabel(response)
      });
      if (isRetryableStatus(response.status) && attempt < maxAttempts) {
        await sleep(retryDelayMs(response, attempt, options));
        continue;
      }
      break;
    }

    let value: T;
    try {
      value = (await response.json()) as T;
    } catch (error) {
      lastFailure = failed<T>({
        state: "error",
        attemptedAt: nowIso(),
        sourceUrl: url,
        method,
        httpStatus: response.status,
        errorCode: error instanceof Error ? error.name : "invalid_json"
      });
      break;
    }

    const observedAt = nowIso();
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
    await writeFile(
      `${filePath}.meta.json`,
      `${JSON.stringify(
        {
          etag: response.headers.get("etag") ?? undefined,
          lastModified: response.headers.get("last-modified") ?? undefined,
          observedAt,
          httpStatus: response.status,
          url,
          method
        } satisfies CacheMetadata,
        null,
        2
      )}\n`,
      "utf8"
    );
    return observed({
      value,
      observedAt,
      attemptedAt,
      sourceUrl: url,
      method
    });
  }

  const failure =
    lastFailure ?? failed<T>({ state: "error", attemptedAt: nowIso(), sourceUrl: url, method });
  if (options.allowStale !== false && cached.value != null) {
    const previous = cachedObservation({
      value: cached.value,
      observedAt: cached.metadata?.observedAt ?? nowIso(),
      attemptedAt: nowIso(),
      sourceUrl: url,
      method
    });
    return keepPreviousOnFailure(previous, failure);
  }
  return failure;
}

/**
 * Backwards-compatible value API. New collectors should use `fetchJsonObservation` so they can
 * distinguish cached, stale, pending and missing values.
 */
export async function fetchJsonWithCache<T>(
  url: string,
  options: FetchJsonOptions
): Promise<T | null> {
  const observation = await fetchJsonObservation<T>(url, options);
  if (observation.value != null) return observation.value;
  if (observation.state !== "not_found" && observation.state !== "not_applicable") {
    console.warn(
      `[fetch] ${url} — ${observation.state}${observation.errorCode ? ` (${observation.errorCode})` : ""}`
    );
  }
  return null;
}

/**
 * Fetch a text resource (an HTML page), caching the last good copy under data/raw/<cacheKey>.txt.
 * Kept for the existing HTML intake scripts; JSON collectors use `fetchJsonObservation`.
 */
export async function fetchTextWithCache(
  url: string,
  options: FetchJsonOptions
): Promise<string | null> {
  const { cacheKey, headers, timeoutMs = 15_000, allowStale = true, cacheDir = RAW_DIR } = options;
  const filePath = path.join(cacheDir, `${sanitiseCacheKey(cacheKey)}.txt`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    countRequest(url, "GET", response);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, text, "utf8");
    return text;
  } catch (error) {
    if (allowStale) {
      try {
        const cached = await readFile(filePath, "utf8");
        console.warn(
          `[fetch] ${url} failed (${(error as Error).message}); using cached ${cacheKey}`
        );
        return cached;
      } catch {
        // no cached copy
      }
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type { FetchJsonOptions, Observation };
