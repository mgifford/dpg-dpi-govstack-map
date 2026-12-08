/**
 * Typed collection outcomes.
 *
 * A nullable value alone cannot tell a genuine zero from a missing measurement, a cached value from
 * a fresh one, or a failed refresh from a first attempt. These types keep the value, its observation
 * date, the attempt date and the failure state separate.
 */

export const COLLECTION_STATES = [
  "fresh",
  "cached",
  "stale",
  "partial",
  "rate_limited",
  "timeout",
  "pending",
  "not_found",
  "permission_denied",
  "invalid_url",
  "unsupported",
  "not_applicable",
  "not_measured",
  "error"
] as const;

export type CollectionState = (typeof COLLECTION_STATES)[number];

export type FailureState = Exclude<CollectionState, "fresh" | "cached" | "stale" | "partial">;

export interface Observation<T> {
  value: T | null;
  state: CollectionState;
  /** When the value was successfully observed. Never set from a cached or failed attempt. */
  observedAt: string | null;
  /** When this collection attempt started or finished. */
  attemptedAt: string;
  sourceUrl: string;
  httpStatus?: number;
  errorCode?: string;
  retryAfter?: string;
  method: string;
}

/** Serializable observation status stored on repository records (without the value). */
export interface CollectionStatus {
  state: CollectionState;
  observedAt: string | null;
  attemptedAt: string;
  sourceUrl: string;
  httpStatus?: number;
  errorCode?: string;
  retryAfter?: string;
  method: string;
}

export function statusFromObservation<T>(observation: Observation<T>): CollectionStatus {
  return {
    state: observation.state,
    observedAt: observation.observedAt,
    attemptedAt: observation.attemptedAt,
    sourceUrl: observation.sourceUrl,
    httpStatus: observation.httpStatus,
    errorCode: observation.errorCode,
    retryAfter: observation.retryAfter,
    method: observation.method
  };
}

export function isSuccessfulState(state: CollectionState): boolean {
  return state === "fresh" || state === "cached" || state === "stale" || state === "partial";
}

export function isFailureState(state: CollectionState): boolean {
  return !isSuccessfulState(state) && state !== "pending";
}

export function hasValue<T>(observation: Observation<T>): boolean {
  return observation.value !== null && observation.value !== undefined;
}

export function observed<T>(input: {
  value: T;
  observedAt: string;
  attemptedAt: string;
  sourceUrl: string;
  method?: string;
  state?: "fresh" | "partial";
}): Observation<T> {
  return {
    value: input.value,
    state: input.state ?? "fresh",
    observedAt: input.observedAt,
    attemptedAt: input.attemptedAt,
    sourceUrl: input.sourceUrl,
    method: input.method ?? "GET"
  };
}

export function cached<T>(input: {
  value: T;
  observedAt: string;
  attemptedAt: string;
  sourceUrl: string;
  method?: string;
}): Observation<T> {
  return {
    value: input.value,
    state: "cached",
    observedAt: input.observedAt,
    attemptedAt: input.attemptedAt,
    sourceUrl: input.sourceUrl,
    method: input.method ?? "GET"
  };
}

export function failed<T>(input: {
  state: FailureState;
  attemptedAt: string;
  sourceUrl: string;
  method?: string;
  httpStatus?: number;
  errorCode?: string;
  retryAfter?: string;
}): Observation<T> {
  return {
    value: null,
    state: input.state,
    observedAt: null,
    attemptedAt: input.attemptedAt,
    sourceUrl: input.sourceUrl,
    method: input.method ?? "GET",
    httpStatus: input.httpStatus,
    errorCode: input.errorCode,
    retryAfter: input.retryAfter
  };
}

/**
 * Never let a failed refresh replace a successful observation with null.
 *
 * The previous value and its original observedAt are retained; the state becomes `stale`, and the
 * failed attempt's status/error/retry information is attached. A genuine zero is a value and is
 * never treated as missing.
 */
export function keepPreviousOnFailure<T>(
  previous: Observation<T> | undefined,
  next: Observation<T>
): Observation<T> {
  if (hasValue(next) && isSuccessfulState(next.state)) return next;
  if (!previous || !hasValue(previous)) return next;
  return {
    ...previous,
    state: "stale",
    attemptedAt: next.attemptedAt,
    httpStatus: next.httpStatus,
    errorCode: next.errorCode,
    retryAfter: next.retryAfter
  };
}

export function stateLabel(state: CollectionState): string {
  switch (state) {
    case "fresh":
      return "Fresh";
    case "cached":
      return "Cached";
    case "stale":
      return "Stale";
    case "partial":
      return "Partial";
    case "rate_limited":
      return "Rate limited";
    case "timeout":
      return "Timed out";
    case "pending":
      return "Pending";
    case "not_found":
      return "Not found";
    case "permission_denied":
      return "Permission denied";
    case "invalid_url":
      return "Invalid URL";
    case "unsupported":
      return "Unsupported";
    case "not_applicable":
      return "Not applicable";
    case "not_measured":
      return "Not measured";
    default:
      return "Error";
  }
}
