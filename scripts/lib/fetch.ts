import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const RAW_DIR = path.resolve("data/raw");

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
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function cachePath(cacheKey: string): string {
  return path.join(RAW_DIR, `${cacheKey}.json`);
}

async function readCachedJson<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Fetch a text resource (an HTML page), caching the last good copy under data/raw/<cacheKey>.txt.
 * On failure, returns the cached copy when allowed, otherwise null.
 */
export async function fetchTextWithCache(
  url: string,
  options: FetchJsonOptions
): Promise<string | null> {
  const { cacheKey, headers, timeoutMs = 15_000, allowStale = true } = options;

  const filePath = path.join(RAW_DIR, `${cacheKey}.txt`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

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

export async function fetchJsonWithCache<T>(
  url: string,
  options: FetchJsonOptions
): Promise<T | null> {
  const {
    cacheKey,
    headers,
    timeoutMs = 15_000,
    allowStale = true,
    method = "GET",
    body,
    retryOnAccepted = 0,
    retryDelayMs = 3_000
  } = options;

  const filePath = cachePath(cacheKey);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs * (retryOnAccepted + 1));

  try {
    let response = await fetch(url, { method, body, headers, signal: controller.signal });
    for (let attempt = 0; response.status === 202 && attempt < retryOnAccepted; attempt += 1) {
      await sleep(retryDelayMs);
      response = await fetch(url, { method, body, headers, signal: controller.signal });
    }
    if (response.status === 202) {
      // Still computing: never cache or return the empty placeholder body.
      throw new Error("HTTP 202 (not ready)");
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as T;
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
    return data;
  } catch (error) {
    if (allowStale) {
      const cached = await readCachedJson<T>(filePath);
      if (cached != null) {
        console.warn(
          `[fetch] ${url} failed (${(error as Error).message}); using cached ${cacheKey}`
        );
        return cached;
      }
    }

    return null;
  } finally {
    clearTimeout(timer);
  }
}
