# Collection reliability — Phase 1b (2026-12-08)

Status: **implemented** as the second Phase 1 increment. It persists collection outcomes, adds a
publication guard, paginates releases and records contributor identities for deduplication.

## Persisted collection status

Every GitHub repository record now carries a `collection` object with one `CollectionStatus` per
collected metric. A status has the state, source URL, observed date, attempted date and any HTTP,
error-code or retry information. The value itself stays in the existing typed field; the status
does not duplicate it.

Current keys:

| Key                      | Endpoint                              |
| ------------------------ | ------------------------------------- |
| `metadata`               | `/repos/{owner}/{repo}`               |
| `commit_activity`        | `/stats/commit_activity`              |
| `contributor_statistics` | `/stats/contributors`                 |
| `contributors`           | `/contributors` (paginated)           |
| `releases`               | `/releases` (paginated)               |
| `contents`               | `/contents` and community directories |
| `issue_counts`           | GraphQL open/closed issue counts      |
| `scorecard`              | OpenSSF Scorecard API                 |
| `issue_response_sample`  | GraphQL first-response sample         |
| `stale_issues`           | GraphQL stale-issue count             |

A 202 statistics response is stored as `pending`, not as a zero. A failed refresh of a previously
successful metric is stored as `stale` with the previous observed date. Cached data is `cached`, not
`fresh`.

These fields are additive. Existing repository records parse with an empty `collection` object and
the next collection fills it.

## Publication guard

`npm run ingest` now loads the previous published snapshot and checks GitHub repository coverage
before writing:

- it compares the number of GitHub repository records and the number of covered projects;
- it refuses to publish when either falls below 80% of the previous snapshot;
- `ALLOW_COLLECTION_COVERAGE_DROP=true` is an explicit, logged override.

The guard is intentionally coarse. A single failed endpoint should retain its previous value, not
fail the entire publication.

When `SKIP_GITHUB_ENRICHMENT=true`, the run now reuses the previous repository records instead of the
empty manual seed. Previously this path silently dropped repository data.

## Release pagination

Releases are read 100 per page for up to five pages. `releases_complete` is `true` when the last
page was short, `false` when the cap was reached, and `null` when releases were not read. A capped
result updates the `releases` collection status to `partial`. The recent-release count and download
counts use the collected page set; they do not claim completeness when pagination is capped.

## Contributor identities

The paginated contributors endpoint now stores non-bot logins in `contributor_logins` and whether
pagination completed in `contributors_complete`. `dedupeContributorLogins()` unions logins
case-insensitively across repository records and returns `complete: false` when any repository was
incomplete. A project-level unique contributor total is **not** published unless every source
repository's pagination is complete; the existing per-repository counts remain the safe display.

The contributor statistics endpoint may cap authors, so the count can remain a lower bound even when
the contributors endpoint pagination is complete.

## Tests

- `tests/enrich-github.test.ts` checks `collection.metadata` and `collection.releases` are fresh, and
  that a 202 statistics response is `pending`.
- `tests/fetch.test.ts` covers 304 cache reuse, 202 pending, 429 retry, 404 with a previous value,
  204/422, genuine zero and timeout.
- `tests/publication-guard.test.ts` covers a large drop, a normal refresh, the override and the first
  publication.
- `tests/repository.test.ts` covers case-insensitive contributor deduplication and incomplete
  pagination.

## Remaining

- Render collection status on `/data-health/` and project pages; the data is stored, but the public
  summary still focuses on missing/stale records.
- Add typed observations to the GitLab path.
- Run the Bebbo live refresh and record its two repositories.
- Add period-based issue closure and retained contributor history before the revised scoring model.
