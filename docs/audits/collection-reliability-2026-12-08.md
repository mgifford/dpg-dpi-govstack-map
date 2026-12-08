# Collection reliability — Phase 1a (2026-12-08)

Status: **implemented for repository discovery, multi-repository collection and the collection
transport**. This is the first Phase 1 increment. It fixes the Bebbo regression and records the
remaining collection gaps instead of silently dropping repositories.

## The Bebbo regression

Bebbo Parenting App lists two repositories with trailing slashes:

```
https://github.com/UNICEFECAR/parenting-app-bebbo-mobile/
https://github.com/UNICEFECAR/parenting-app-bebbo-CMS/
```

Four collectors each had their own `ownerRepo()` regular expression:

```typescript
url.match(/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/);
```

The `$` anchor rejects the trailing slash, so Bebbo produced no repository record even though both
URLs are valid. `npm run audit:collection` showed Bebbo under “missing” before the fix.

## What changed

### Shared repository identity

`src/lib/repository.ts` is now the only GitHub URL parser. It accepts:

- trailing slashes, `.git`, query strings, fragments and repository subpaths;
- `github.com` and `www.github.com`, case-insensitive;
- the submitted URL is preserved in `originalUrl` for provenance.

It rejects organizations and GitHub feature paths (`/orgs/…`, `/users/…`, `/settings/…`), owner-only
paths, credentials, explicit ports, non-HTTPS URLs and invalid owner/repository characters. The
canonical identity is `github:owner/repo` (lower case).

`tests/repository.test.ts` covers both Bebbo URLs, trailing-slash duplicates, `.git`, subpaths,
queries, fragments, case differences, organization pages and invalid inputs.

### Multi-repository projects

`discoverProjectRepositories()` deduplicates a project’s submitted URLs by canonical identity and
assigns a deterministic role hint:

- core application
- frontend
- backend
- mobile application
- documentation
- deployment
- SDK
- auxiliary tooling
- unknown

`enrichProjectRepositories()` enriches every unique GitHub repository independently. The project-level
headline repository is selected by role priority (core, mobile, frontend, backend, SDK, deployment,
auxiliary, documentation, unknown); all repository records remain available. Counts are never summed
across repositories. The test fixture proves Bebbo’s mobile and CMS repositories produce two records
and that the project-level contributor count is not doubled.

### Typed collection outcomes

`src/lib/collection.ts` defines `CollectionState` and `Observation<T>` with separate `observedAt`
and `attemptedAt`. `keepPreviousOnFailure()` retains a successful value and its original date when a
later refresh fails, marks it `stale`, and attaches the failed attempt’s status/error/retry data. A
genuine zero is a value, not a missing measurement.

`scripts/lib/fetch.ts` now has `fetchJsonObservation()`:

- bounded retries with exponential backoff and jitter;
- `Retry-After` and `x-ratelimit-reset` handling;
- GitHub 202 statistics treated as `pending` with bounded retries;
- 204 and 422 treated as `not_applicable`;
- 401/403, 404 and 429 mapped to `permission_denied`, `not_found` and `rate_limited`;
- conditional `If-None-Match` / `If-Modified-Since` requests with ETag and Last-Modified metadata;
- a shared concurrency limiter (`ATLAS_FETCH_CONCURRENCY`, default 4);
- cached values returned as `cached`, never `fresh`, and never overwritten by a failed attempt.

`fetchJsonWithCache()` remains as the value-only compatibility API, so the existing collectors keep
working. Tests cover 304 cache reuse, 202 then success, permanent 202, 429 with `Retry-After`, 404
with a previous value, 204/422, genuine zero and timeouts.

### Diagnostics and targeted refresh

- `npm run audit:collection` writes `data/processed/collection-diagnostics.json`, runs as part of
  `npm run build`, and prints projects whose listed repositories have no record, plus stale records
  and role counts.
- `/data-health/` renders the summary, missing-record, stale-record and repository-role tables with
  native HTML, captions and row headers. It is in the default axe route list.
- `npm run refresh:collection -- --project <id>`, `--repo <url>`, `--missing`, `--stale` or
  `--failed` refreshes only the selected projects. `--dry-run` inspects without writing.
- The refresh preserves existing SBOM/OSV fields and refuses to replace more than 20% of the
  selected repository records with missing data unless `--allow-drop` is passed.

## Bebbo before and after

| Step                              | Before        | After                                                                             |
| --------------------------------- | ------------- | --------------------------------------------------------------------------------- |
| Parse the two trailing-slash URLs | Both rejected | Both parsed; identity is `github:unicefecar/parenting-app-bebbo-mobile` / `…-cms` |
| Repository roles                  | No records    | `mobile application` and `backend`                                                |
| Repository records                | 0             | 2 live records collected                                                          |
| Deduplication                     | N/A           | Trailing-slash and `.git` variants collapse to one identity                       |

The live Bebbo refresh succeeded on 2026-12-08 after GitHub rate limits reset. It collected the
mobile application and backend repositories, with the expected roles. The parser and
multi-repository tests still use the real Bebbo URLs and a fake GitHub fixture.

## Collection health at this snapshot

- 200 projects list at least one GitHub repository.
- 153 are fully collected.
- 47 have at least one missing repository record.
- 0 have stale repository records by the 30-day policy.
- The missing list includes Bahmni, Element, Eurosky, DEXA and Data Norge. Bebbo is no longer
  missing after the live refresh.

A missing record is a collection gap, not evidence that the repository does not exist.

## API cost and cache behaviour

- Repository metadata is read per repository: repository metadata, commit activity, contributors,
  releases, contents, issue counts, Scorecard, issue response sample and stale issues.
- GraphQL issue metrics require `GITHUB_TOKEN`; without it they are left unmeasured rather than
  guessed.
- Responses are cached under `data/raw` with a `.meta.json` sidecar containing ETag, Last-Modified,
  observed time and HTTP status. Credentials and authorization headers are never written.
- Conditional requests avoid re-downloading unchanged JSON. A 304 returns the cached value with the
  original observation date.
- The concurrency limiter is shared by all `fetchJsonObservation` calls.

## Remaining Phase 1 work

- Store the typed observations on repository records and expose collection state in the public API.
- Run the Bebbo live refresh in an environment with GitHub access and add its before/after records.
- Wire the publication guard into the monthly update, not just the targeted refresh.
- Add verified forge-identity contributor deduplication across repositories; the current
  project-level count intentionally comes from the primary repository and is not summed.
- Paginate releases fully (the current collector reads the first 50) and mark capped pagination as
  partial.
