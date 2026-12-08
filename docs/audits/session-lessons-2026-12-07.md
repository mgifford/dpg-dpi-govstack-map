# Session lessons — Community Health and graph discovery (2026-12-07)

This session added the Community Health provenance layer and the first four phases of the graph
collaboration-discovery work. This note records what worked, what went wrong and what the next
session should do first.

## What shipped

| Area             | Result                                                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Community Health | Per-signal state, source, date, method, sample, coverage, limitations and conflicts; accessibility is `not-assessed`, not a file check |
| Graph Phase 0    | Baseline audit and reproducible `npm run audit:graph` diagnostics                                                                      |
| Graph Phase 1    | Typed endpoints, predicate registry, reviewed overrides, isolate hiding, Tab/skip-link repair                                          |
| Graph Phase 2    | Versioned `graph-v2.json` API and build-time page/API parity                                                                           |
| Graph Phase 3    | 756 metadata links, 777 evidence records and explicit unresolved labels                                                                |
| Graph Phase 4    | Versioned taxonomy, 17 × 12 capability matrix, capabilities API/CSV and `/capabilities/` page                                          |

Merged PRs: #35–#44. Final verification: 181 tests, 64 axe checks and 18 graph/capabilities browser
checks.

## What worked

1. **Measure before enriching.** Phase 0 found 14 raw ID collisions, not the four named in the brief,
   plus 15 ambiguous endpoints, 4 raw self-loops and 502 isolates. Building similarity first would
   have multiplied those errors.
2. **Separate layers instead of one graph.** Recorded relationships, metadata links, taxonomy
   membership and future similarity answers different questions. The page draws recorded edges only;
   metadata links and capability states are separate, labelled layers.
3. **Exact aliases and explicit unresolved output.** The metadata layer maps only exact canonical
   aliases. The 1,359 unmapped label occurrences are reported rather than forced onto standards.
4. **Record-level overrides, not a global precedence rule.** The 39 reviewed overrides are keyed by
   the raw `source|predicate|target` tuple. New records can carry `source_kind`, `target_kind` and
   `direction_reviewed` instead; the builder now reads them (it did not when this note was first
   written; see the review follow-up below).
5. **Build-time parity gates.** `graph-v2`, the graph page, the capabilities API and CSV are compared
   during `npm run build`. Drift is caught before deploy rather than after a manual spot check.
6. **Accessibility as evidence, not activity.** The Community Health layer keeps accessibility
   `not-assessed`; a missing `ACCESSIBILITY.md` is not a failed audit. The graph keeps a keyboard
   exit, a focusable list, textual matrix states and a no-JS fallback.
7. **Known gaps stay visible.** `/map/` still has overlapping marker targets. It is excluded from
   the default axe route list, documented, and reproducible with `AUDIT_ROUTES=/map/`; it is not
   silently reported as passing.
8. **Small, reviewable phases.** Each phase has its own report, tests, parity checks and a PR. The
   phase reports are more useful than one large “graph rewrite” description.

## What to do differently

1. **Merge only the reviewed head.** More than one PR was merged while a follow-up commit or CI run
   was still in flight. That produced extra follow-up PRs and a short-lived red `main`. Wait for the
   checks on the exact SHA that will merge; do not push after approval.
2. **Use the lockfile formatter.** Local Prettier was 3.10.2 while the lockfile/CI used 3.8.3. A
   union type formatted differently and passed locally but failed CI. Run the lockfile version (or
   `npm ci`) before declaring formatting done, and avoid formatter-sensitive constructs where a
   stable alias is possible.
3. **Keep large generated data out of the page.** `graph-v2.json` is about 1 MB and the metadata
   layer has 756 edges. The page shows counts and a bounded sample; the API carries the complete set.
   Do not dump every derived edge into the default HTML.
4. **Do not confuse a tag with an assessment.** Accessibility, sustainability, security and
   localization counts come from explicit tags. They are not audits, scores or measured outcomes.
   The same rule applies to GovStack building blocks: “Mapped” is metadata, not compliance.
5. **Treat organization counts as rollups.** Organization theme counts come from explicitly
   associated or stewarded projects. Do not create organization-to-organization links from shared
   themes, funders or locations.
6. **Retry network operations, but do not fake data.** GitHub API calls occasionally timed out or
   hit cache-permission errors. Retrying worked; the Dependabot 403 remained a real permission gap
   and was left unmeasured rather than guessed.
7. **Fix documentation drift while it is small.** The README API section listed endpoints that do not
   exist. This cleanup replaces it with the actual static files and the graph/capabilities endpoints.

## Decisions worth keeping

- Missing data is never zero. Every non-null value needs a source, date and method.
- A score is not a probability or likelihood. Coverage is reported separately.
- Recorded, metadata, taxonomy, similarity and collaboration-proposal layers stay separate.
- The legacy `graph.json` and existing API routes remain available while `graph-v2` is additive.
- Raw-ID collisions are resolved by reviewed record-level overrides, not by guessing a kind.
- Accessibility findings are evidence-based; automated tools do not certify WCAG or canvas
  equivalence.

## Remaining work

### Graph

- 18 recorded directed edges still need record-level direction review.
- The curated YAML still uses legacy untyped rows plus overrides. The builder now honours
  `source_kind`, `target_kind` and `direction_reviewed` on new rows; migrate the legacy rows, then
  retire the overrides gradually.
- 1,359 metadata label occurrences remain unresolved; 103 projects remain unmapped by the taxonomy.
- 491 entities are isolates in the current graph and are listed under “Needs research”.
- Phase 5 (deterministic thematic similarity), Phase 6 (collaboration opportunities), Phase 7
  (full discovery views) and Phase 8 (API/federation docs) are not started.
- Map marker clustering is still the proper fix for `/map/` target-size.

### Community Health

- Accessibility assessments remain 0; they need human evidence, not repository inference.
- New/returning contributor history still needs retained monthly snapshots.
- Full dependency freshness still needs an agreed method; the current vulnerable-dependency signal is
  package/OSV based and separate from freshness.
- Dependabot alerts need a token with the right scope; the current token returns 403.

## Reproduce

```bash
npm run validate:data
npm test
npm run check
npm run build          # includes graph:generate and audit:graph-parity
npm run audit:axe
npm run audit:graph-browser
npm run audit:graph    # raw diagnostics + resolved typed-graph summary
```

## First step next session

Before Phase 5, finish the curation items in the review follow-up above: reclassify or re-evidence
the 23 `integrates_with` / `participates_in` records, then start Phase 5 with a reviewed sample, not
a full candidate dump:

1. Recompute term frequency and generic-term exclusions.
2. Implement Jaccard overlap, coverage and the specific-functional-match rule.
3. Cap candidates per project and keep the uncapped set for diagnostics.
4. Review high, medium and low sample pairs before publishing a label.
5. Do not add embeddings until the structured baseline is demonstrably insufficient.

## Review follow-up (2026-12-07)

A code review of the merged work found several gaps that were fixed in follow-up commits:

- **Typed relationship fields are now authoritative.** `source_kind` / `target_kind` resolve a
  record without an override, `direction_reviewed` is honoured, and a record with only one kind is
  rejected. `npm run audit:graph-parity` now fails on an unused override and checks that every
  recorded relationship is either drawn or reported.
- **WCAG 2.5.3 Label in Name.** The site logo now uses an accessible name that contains its visible
  text, and both axe tag sets include `wcag21a`, which had been omitted (the rule is
  `label-content-name-mismatch`).
- **Graph accessibility.** The list heading is `h2` (it was `h3`), the metadata subheadings are
  `h3`, unreviewed directed edges no longer draw an arrow, and the instructions no longer promise
  an Enter action that did not exist. The graph page prints the relationship list instead of an
  empty canvas.
- **Theme control.** A light preference now overrides a dark OS preference. The graph reads its
  colours from CSS variables and updates when the theme changes; the toggle’s accessible name says
  what the next action will do.
- **Accessibility assessment score.** `AccessibilityAssessment` now accepts an optional numeric
  `score`. Without one the signal is `partial` and says no numeric score was reported; the legacy
  `accessibility_score` is never promoted to an assessment result.
- **Parity depth and CI gates.** `audit:graph-parity` compares the complete graph-v2 and
  capabilities payloads against a fresh build, not just a few aggregate counts. The audits workflow
  now runs `audit:graph-browser`, and CI runs `audit:health`; the health parity check derives its
  expected strings from the stored assessment, so a monthly snapshot no longer breaks it.

After the follow-up: **191 tests**, **64 axe checks** (now including `wcag21a`) and **20
graph/browser checks** pass, and `npm run build` passes the deeper graph/capabilities parity.

Still open after the review:

- 23 `integrates_with` / `participates_in` records describe thematic overlap rather than a specific
  interface, data flow, deployment, membership or implementation record. Reclassify them to
  `aligned_with` or collect stronger evidence before Phase 6 proposals.
- The 18 edges counted as “direction not reviewed” include clearly correct edges that simply had no
  override. Reviewing a direction is now expressible in the data (`direction_reviewed`); use it
  instead of adding overrides.

## 2026-12-08 follow-up

The next session addressed the evidence and discovery work that was still open:

- **Relationship evidence review applied.** All 23 `integrates_with` / `participates_in` records
  described thematic overlap rather than a named interface, deployment, membership or
  implementation record. They are now `aligned_with` with explicit endpoint kinds, six code
  overrides were retired, and the one clearly directional `dkan implements drupal` record is marked
  `direction_reviewed: true`. Result: 45 aligned-with edges, 0 integrates-with, 0 participates-in,
  0 direction-unreviewed edges. See [the review](relationship-evidence-review-2026-12-08.md).
- **Deployments are project-first and show coverage.** The curated table puts the project before the
  country and shows how many countries each project lists. A coverage table lists every project with
  its countries, and coverage examples show DHIS2 (10), MOSIP (6) and Drupal (5) without pretending
  that a catalogue country list is a government deployment record.
- **Theme drill-downs.** Every project and organization count on `/capabilities/` links to a theme
  membership list with the project and organization names. The capabilities API now exposes
  `members` at schema version 1.1.0. Duplicate display names show their ID.
- **The FireForm organization is fixed.** The DPG owner field contained a licence paragraph; the
  record is now `fireform-core` / “FireForm”. `ingest-dpg` normalizes the same pattern on future
  runs, and a test covers it.
- **Phase 5 started.** `src/lib/graph/similarity.ts` and `npm run audit:similarity` produce a
  deterministic Jaccard/coverage baseline with explicit generic-term exclusions, specific-term
  gating and a five-per-project cap. No similarity label is published. The review sample is in
  [the Phase 5 note](graph-phase-5-2026-12-08.md).

Verification after the follow-up: **200 tests**, 64 axe checks, 25 graph/capabilities/deployments
browser checks, health parity, and `npm run build` with graph/capabilities parity. `npm run
audit:similarity` writes a 1.3 MB diagnostic file.

Still open:

- Review the Phase 5 sample and record false positives before publishing any similarity label.
- The override map still lacks per-record reviewer/date/evidence URL fields.
- Duplicate project records exist (for example two projects named MOSIP); deduplication is a
  curation decision, not a display fix.
- The curated deployment table still records 28 specific government contexts. The coverage table is
  metadata, not evidence of a government deployment in every listed country.
