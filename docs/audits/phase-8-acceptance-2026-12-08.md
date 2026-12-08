# Phase 8 acceptance — 2026-12-08

Status: **implementation and static acceptance complete for Phases 1–6; live-data acceptance for
Bebbo and Chamilo is blocked by GitHub rate limits.** This document does not claim the whole brief is
finished.

## Phase matrix

| Phase                           | Status                            | Evidence                                                                                                          |
| ------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 1a collection reliability       | Delivered                         | shared parser, multi-repo roles, typed observations, retry/cache, diagnostics, `/data-health/`, refresh CLI       |
| 1b collection outcomes          | Delivered                         | repository `collection` statuses, publication guard, release pagination, contributor logins/dedupe                |
| 2 Community Health              | Delivered; metric follow-ups open | one project section, legacy score/version preserved, headline counts migrated, 50% contributor metric, a11y fixes |
| 3 repository technical profiles | Delivered; live data blocked      | rules, bounded collector, tests, Bebbo/Chamilo fixtures                                                           |
| 4 project technical profiles    | Delivered; live data blocked      | aggregation, project section, language table, coverage, methodology                                               |
| 5 technology explorer           | Delivered; live data blocked      | index, filters, detail pages, JSON/CSV, search terms, nav, empty state                                            |
| 6 technical relationships       | Delivered; live data blocked      | typed graph, rarity-weighted similarity, APIs, similarity page, tests                                             |
| 7 accessibility                 | Reviewed                          | axe 76 checks light/dark at 1280/320, reflow check, fixture mobile/dark review, keyboard filter check             |
| 8 tests and acceptance          | This document                     | full suite, audits, before/after evidence, limitations, live-data gap                                             |

## Bebbo before and after

| Measure                                 | Current committed snapshot | Expected after live collection                |
| --------------------------------------- | -------------------------- | --------------------------------------------- |
| Listed repositories                     | 2                          | 2                                             |
| Repository records                      | **0**                      | 2                                             |
| Technical profiles                      | **0**                      | 2                                             |
| Languages                               | none                       | JavaScript/TypeScript and PHP (byte-weighted) |
| Runtime technologies                    | none                       | React Native, React, Drupal, Symfony          |
| Testing/development                     | none                       | Jest, TypeScript                              |
| Collection gap shown on `/data-health/` | yes                        | should disappear for these URLs               |

The live collection did not run: GitHub returns **403 rate limit exceeded** without a token. The
fixture run (not committed) proved the aggregation and UI paths for the expected repositories.

## Chamilo before and after

| Measure              | Current committed snapshot | Expected after live collection                                               |
| -------------------- | -------------------------- | ---------------------------------------------------------------------------- |
| Listed repositories  | 1                          | 1                                                                            |
| Repository records   | 1                          | 1                                                                            |
| Technical profiles   | **0**                      | 1                                                                            |
| Languages            | none                       | PHP/JavaScript/CSS (byte-weighted)                                           |
| Runtime technologies | none                       | Symfony, Doctrine                                                            |
| Testing              | none                       | PHPUnit                                                                      |
| Similarity to Bebbo  | none                       | 0.273 in the fixture, high confidence, shared Symfony/PHPUnit/JavaScript/PHP |

The Chamilo repository record exists, but no technical profile has been collected.

## Fixture acceptance evidence

A temporary fixture built from representative Bebbo mobile/CMS and Chamilo manifests was rendered,
audited and removed:

- 8 technology entries, 2 projects, 4 languages, 16 technical edges;
- one similarity pair at 0.273;
- axe 0 violations on the index, detail, similarity and Bebbo project pages at 1280px and 320px,
  light and dark;
- 320px reflow passed after wrapping the Community Health tables in labelled scroll regions;
- keyboard filtering: Tab moved search → category → role, typing “React” reduced 8 rows to 2.

No fixture data is committed.

## Schema and API changes

Additive only:

- repository: `role`, `collection` statuses, `contributors_for_half`, `contributor_logins`,
  `contributors_complete`, `releases_complete`;
- processed `technical-profiles.json` with `RepositoryTechnicalProfile` and `TechnologyEvidence`;
- public APIs: `technologies.json`, `technologies.csv`, `technical-graph.json`,
  `technology-similarity.json`;
- search-index project documents include technology names when profiles exist.

No existing field was removed, renamed or reinterpreted. Existing records parse with defaults.

## Scoring changes

- The historical OCC Community Health label, its version, signals, points and bands are unchanged.
- The assessment schema and states are unchanged.
- Contributors-responsible-for-50% is additive and shown only when a snapshot has the value.
- Technical similarity is a discovery measure, not a health, quality, security, procurement or
  interoperability score.
- No revised composite scoring model was introduced.

## Collection/API costs

Approximate first-run GitHub calls per repository:

- REST: metadata, commit activity, contributor statistics, 1–5 contributor pages, 1–5 release pages,
  root contents and up to a few community-directory listings, languages, and up to 25 manifest files;
- GraphQL: issue counts, first-response sample, stale issue count;
- OpenSSF Scorecard: one call.

That is roughly 15–30 calls per repository before caching, and more for large contributor/release
sets. A full 179-repository GitHub refresh can exceed the unauthenticated 60-request hourly limit and
approach the authenticated 5,000-request limit. The technical collector defaults to 10 repositories
per run and accepts `--project`, `--repo` and `--missing` to stay bounded.

Cache behavior:

- responses and metadata live under `data/raw` with `.meta.json` sidecars;
- conditional ETag/Last-Modified requests reuse cached bodies on 304;
- a failed refresh retains a previous value as `stale` with its original observation date;
- 202 statistics responses are `pending`, not zero;
- 429/403 handling honors `Retry-After`/rate-limit reset where present.

## Failures and limits

- Live GitHub collection: 403 rate limit exceeded for this environment; no token available.
- Bebbo still has no repository records in the committed snapshot.
- No technical profiles are committed, so the explorer and similarity pages show explicit
  collection-gap states.
- Technical detection is default-branch, declaration-based and non-transitive. It does not prove
  deployment, support, security, accessibility or fitness for purpose.
- Similarity is omitted for projects with no shared controlled feature and is capped at five
  neighbours; partial coverage lowers confidence.
- Contributor history and new-versus-returning trends remain Phase 2 follow-ups; period-based closure is now collected.

## Verification

- **255 tests** across 27 files
- `npm run check` — 0 errors
- `npm run build` — 561 pages; graph/capabilities parity passed
- `npm run audit:axe` — **76 checks** (light/dark, 1280/320) plus the 320px reflow check
- `npm run audit:graph-browser` — graph, capabilities, deployments, technologies, similarity and
  consolidated health
- `npm run audit:health` — 13 checks
- CI green on the stacked PRs

## Acceptance verdict

The code and static acceptance evidence for Phases 1–6 and the Phase 7 accessibility review are
complete. Phase 8 live acceptance is **not** complete until:

1. the PR stack is merged;
2. a token-backed collection records Bebbo's two repositories and Chamilo's profile;
3. the real before/after and similarity results are inspected for false positives;
4. the resulting data is committed and the audits rerun.
