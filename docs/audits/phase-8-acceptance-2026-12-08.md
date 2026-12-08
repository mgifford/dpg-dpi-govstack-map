# Phase 8 acceptance — 2026-12-08

Status: **implementation complete for Phases 1–8, with live Bebbo and Chamilo acceptance data
collected.** Full-Atlas technical coverage and the open PR stack remain outstanding.

## Phase matrix

| Phase                           | Status                   | Evidence                                                                                                                                  |
| ------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1a collection reliability       | Delivered                | shared parser, multi-repo roles, typed observations, retry/cache, diagnostics, `/data-health/`, refresh CLI                               |
| 1b collection outcomes          | Delivered                | repository `collection` statuses, publication guard, release pagination, contributor logins/dedupe                                        |
| 2 Community Health              | Delivered                | one project section, legacy score/version preserved, headline counts migrated, 50% contributor metric, sampled-period closure, a11y fixes |
| 3 repository technical profiles | Delivered with live data | 3 repositories profiled: Bebbo mobile, Bebbo CMS, Chamilo                                                                                 |
| 4 project technical profiles    | Delivered with live data | Bebbo 2/2 and Chamilo 1/1 repositories profiled                                                                                           |
| 5 technology explorer           | Delivered with live data | 10 technologies, 3 repositories, 2 projects; filters, detail pages, JSON/CSV                                                              |
| 6 technical relationships       | Delivered with live data | 41 edges, 51 evidence records, one similarity pair at 0.231                                                                               |
| 7 accessibility                 | Reviewed                 | axe 76 checks light/dark at 1280/320, reflow check, keyboard filtering, live mobile/dark review                                           |
| 8 tests and acceptance          | This document            | full suite, audits, live Bebbo/Chamilo evidence, costs, cache, failures and limits                                                        |

## Bebbo before and after

| Measure              | Before  | After                                                                                                         |
| -------------------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| Listed repositories  | 2       | 2                                                                                                             |
| Repository records   | **0**   | **2** (`mobile application`, `backend`)                                                                       |
| Technical profiles   | **0**   | **2**                                                                                                         |
| Languages            | none    | TypeScript, JavaScript, Kotlin, Swift, Ruby, Java, Objective-C, Shell, PHP, CSS, HTML, Twig, Dockerfile, Perl |
| Runtime technologies | none    | React Native 0.78.2, React 19.0.0, Drupal ^11.2                                                               |
| Testing/development  | none    | Jest, PHPUnit, TypeScript, GitHub Actions                                                                     |
| `/data-health/`      | missing | no longer missing                                                                                             |

The Bebbo CMS statistics endpoints were unavailable during the live run. The repository record and
technical profile are still present; missing metric states remain visible rather than being written
as zero.

## Chamilo before and after

| Measure              | Before | After                                                                                      |
| -------------------- | ------ | ------------------------------------------------------------------------------------------ |
| Listed repositories  | 1      | 1                                                                                          |
| Repository records   | 1      | 1                                                                                          |
| Technical profiles   | **0**  | **1**                                                                                      |
| Languages            | none   | PHP, JavaScript, Vue, HTML, Twig, Gherkin, Go Template, TypeScript, CSS, SCSS, Java, Shell |
| Runtime technologies | none   | Symfony 7.4.\*, Doctrine ^3.3                                                              |
| Testing/development  | none   | PHPUnit, TypeScript, Vue, GitHub Actions                                                   |
| Similarity to Bebbo  | none   | **0.231**, high confidence, shared GitHub Actions, PHPUnit and TypeScript                  |

The pair is driven by shared CI, testing and language evidence, not a domain relationship. It is
shown with coverage (Bebbo 2/2, Chamilo 1/1), a method note and the explicit limitation that a high
score is not a recommendation or interoperability claim.

## Live collection

The live collection succeeded on 2026-12-08 after GitHub rate limits reset:

- `refresh:collection -- --project bebbo-parenting-app` added 2 repository records;
- `technical:collect -- --project bebbo-parenting-app --project chamilo` profiled 3 repositories;
- no `GITHUB_TOKEN` was available, so GraphQL metrics remain unmeasured and only REST/languages/
  manifest collection ran;
- `data/processed/technical-profiles.json` and the generated public APIs are committed;
- 3 of 186 repository records have profiles. The remaining 183 are unprofiled, not evidence of
  absence.

## Schema and API changes

Additive only:

- repository: `role`, `collection` statuses, `contributors_for_half`, `contributor_logins`,
  `contributors_complete`, `releases_complete`, `issue_closure_period_*`;
- processed `technical-profiles.json` with `RepositoryTechnicalProfile` and `TechnologyEvidence`;
- public APIs: `technologies.json`, `technologies.csv`, `technical-graph.json`,
  `technology-similarity.json`;
- search-index project documents include technology names when profiles exist.

No existing field was removed, renamed or reinterpreted. Existing records parse with defaults.

## Scoring changes

- The historical OCC Community Health label, its version, signals, points and bands are unchanged.
- The assessment schema and states are unchanged.
- Contributors-responsible-for-50% and sampled-period issue closure are additive signals, shown only
  when a snapshot has the values.
- The all-time issue closure proportion and the sampled-period closure are shown separately.
- Technical similarity is a discovery measure, not a health, quality, security, procurement or
  interoperability score.
- No revised composite scoring model was introduced.

## Collection/API costs

Live run: 3 repositories, primarily REST plus GitHub Actions/manifest files. Approximate first-run
GitHub calls per repository:

- REST: metadata, commit activity, contributor statistics, 1–5 contributor pages, 1–5 release pages,
  root contents and community-directory listings, languages, and up to 25 manifest files;
- GraphQL: issue counts, first-response sample and stale issue count (unavailable without a token);
- OpenSSF Scorecard: one call.

That is roughly 15–30 calls per repository before caching. A full 179-repository GitHub refresh can
exceed the unauthenticated 60-request hourly limit and approach the authenticated 5,000-request
limit. The technical collector defaults to 10 repositories per run and accepts `--project`, `--repo`
and `--missing`.

Cache behaviour:

- responses and metadata live under `data/raw` with `.meta.json` sidecars;
- conditional ETag/Last-Modified requests reuse cached bodies on 304;
- a failed refresh retains a previous value as `stale` with its original observation date;
- 202 statistics responses are `pending`, not zero;
- 429/403 handling honours `Retry-After`/rate-limit reset where present.

## Failures and limits

- No `GITHUB_TOKEN`: GraphQL issue metrics, first-response sample and stale-issue counts are absent.
- Bebbo CMS statistics endpoints were unavailable during the run.
- Only 3 of 186 repositories have technical profiles; the explorer/similarity pages describe the
  profiled subset, not the whole Atlas.
- Technical detection is default-branch, declaration-based and non-transitive. It does not prove
  deployment, support, security, accessibility or fitness for purpose.
- Similarity is omitted for projects with no shared controlled feature and is capped at five
  neighbours; partial coverage lowers confidence.
- Contributor history and new-versus-returning trends remain future work.
- The PR stack is open and must be merged before this is on `main`.

## Verification

- **255 tests** across 27 files
- `npm run check` — 0 errors
- `npm run build` — 561 pages; graph/capabilities parity passed
- `npm run audit:axe` — **76 checks** (light/dark, 1280/320) plus the 320px reflow check
- `npm run audit:graph-browser` — graph, capabilities, deployments, technologies, similarity and
  consolidated health
- `npm run audit:health` — 13 checks
- live technical pages: axe 0 violations at 1280 light and 320 dark, reflow true, 10 technology rows,
  “React” filter reduces to 2, similarity table shows 1 pair
- CI green on the stacked PRs

## Acceptance verdict

The brief's Bebbo and Chamilo demonstrations are complete with live data, and Phases 1–8 have
implementation and test evidence. Remaining work is full-Atlas technical coverage, similarity
false-positive review, the merge of the PR stack, and the contributor-history follow-up.
