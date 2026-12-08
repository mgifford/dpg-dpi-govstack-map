import { describe, expect, it } from "vitest";
import {
  cached,
  failed,
  hasValue,
  isFailureState,
  isSuccessfulState,
  keepPreviousOnFailure,
  observed,
  stateLabel
} from "../src/lib/collection";

const at = "2026-12-08T00:00:00.000Z";

describe("typed collection observations", () => {
  it("distinguishes a genuine zero from a missing value", () => {
    const zero = observed({ value: 0, observedAt: at, attemptedAt: at, sourceUrl: "u" });
    const missing = failed<number>({
      state: "not_measured",
      attemptedAt: at,
      sourceUrl: "u"
    });
    expect(hasValue(zero)).toBe(true);
    expect(zero.value).toBe(0);
    expect(hasValue(missing)).toBe(false);
    expect(missing.value).toBeNull();
  });

  it("keeps the previous value and date when a refresh fails", () => {
    const previous = observed({
      value: 42,
      observedAt: "2026-12-01T00:00:00.000Z",
      attemptedAt: "2026-12-01T00:00:00.000Z",
      sourceUrl: "u"
    });
    const next = failed<number>({
      state: "rate_limited",
      attemptedAt: at,
      sourceUrl: "u",
      httpStatus: 429,
      retryAfter: "60"
    });
    const merged = keepPreviousOnFailure(previous, next);
    expect(merged.value).toBe(42);
    expect(merged.observedAt).toBe("2026-12-01T00:00:00.000Z");
    expect(merged.state).toBe("stale");
    expect(merged.attemptedAt).toBe(at);
    expect(merged.httpStatus).toBe(429);
  });

  it("does not mark cached data as newly observed", () => {
    const previous = cached({
      value: 1,
      observedAt: "2026-12-01T00:00:00.000Z",
      attemptedAt: at,
      sourceUrl: "u"
    });
    expect(previous.state).toBe("cached");
    expect(previous.observedAt).toBe("2026-12-01T00:00:00.000Z");
    expect(previous.attemptedAt).toBe(at);
  });

  it("classifies states for publication guards", () => {
    expect(isSuccessfulState("fresh")).toBe(true);
    expect(isSuccessfulState("cached")).toBe(true);
    expect(isFailureState("rate_limited")).toBe(true);
    expect(isFailureState("pending")).toBe(false);
    expect(stateLabel("permission_denied")).toBe("Permission denied");
  });
});
