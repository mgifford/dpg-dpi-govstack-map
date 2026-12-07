# Open Health Stack (OHS) Intake Workflow

## Purpose

The Atlas flags software from the [Open Health Stack Software Foundation](https://ohs.foundation/) the
same way it flags Digital Public Goods:

| Flag | Meaning                                                                                |
| ---- | -------------------------------------------------------------------------------------- |
| OHS  | Software the foundation hosts in its GitHub organisation or lists on its projects page |
| AIC  | Code in the foundation's AI Commons pillar. Every AIC project is also OHS.             |

Flags live in `project_types`, the list that already carries `DPG`. A project's primary `project_type`
does not change: the Android FHIR SDK stays a `DPG` and gains `OHS`, so its `project_types` is
`["DPG", "OHS"]`. The type filter, the badges on cards and project pages, the catalog chips, the CSV
export (`project_types` column) and the search index all read `project_types`.

## Sources

The scan reads two things the foundation publishes itself, once a month:

1. **Its list of tools**: the cards on <https://ohs.foundation/projects>, grouped by pillar (FHIR
   Foundations, OHS Player, AI Commons). Each card links one repository, a GitHub topic collection
   (the Kotlin Multiplatform FHIR SDK links `topic:kmp-fhir-sdk`), or, for AI Commons initiatives
   without code yet, a page on the foundation's site.
2. **Its GitHub organisation**, [github.com/ohs-foundation](https://github.com/ohs-foundation), through
   the search API: each repository's topics, licence and archived state. The foundation marks pillars
   with topics (`ohs-fhir-foundations`, `kmp-fhir-sdk`, `ohs-player`, `ai-commons`, `ohs-labs`).

Both are configured in [data/manual/ohs-sources.yml](../data/manual/ohs-sources.yml).

## What the scan does

[scripts/ingest-ohs.ts](../scripts/ingest-ohs.ts), step 5 of the monthly update:

1. Parses the projects page into tools, each with its pillar from the section heading.
2. Lists the organisation's repositories (excluding the org profile and website repositories) and
   gives each its pillars: from its topics, from the card that links it, or from `pillar_overrides`.
3. Follows moves. Repositories that moved into the organisation, such as `google/android-fhir`, are
   matched through `aliases` and through the GitHub API, which reports where a repository lives now.
4. Flags every Atlas project whose `repository_urls` include a foundation repository: `OHS` always,
   `AIC` when the repository is in the AI Commons pillar. The flag's provenance names the repositories
   and the pillar.
5. With `add_missing: true`, adds each tool on the projects page with code that no project covers
   yet, and each AI Commons repository, as a project with `project_type: "OHS"` and the foundation
   as steward. GitHub enrichment fills in activity and maturity in the same run.
6. Writes [data/processed/ohs-scan.json](../data/processed/ohs-scan.json): the tools, repositories,
   pillars, moves, and a report of what was flagged, what was added, and which foundation
   repositories no Atlas project covers.

If a source cannot be read, the scan reuses the previous `ohs-scan.json` for that source, so a failed
request never removes flags. A projects page that yields no tools with code (a redesign, say) counts
as a failure.

Scan-made changes are recognisable by their provenance source, `OHS Foundation scan`. Applying a scan
again replaces them rather than adding to them, and a project that no longer matches loses its flags.

## Running it

```bash
npm run ingest                   # the monthly update, including the scan
npm run ohs:scan -- --dry-run    # scan and print what would change; write nothing
npm run ohs:scan                 # refresh flags in data/processed and public/api between monthly runs
SKIP_OHS_SCAN=true npm run ingest   # a monthly update without the scan
```

Set `GITHUB_TOKEN` for higher GitHub API limits. `npm run ohs:scan` does not fetch GitHub metrics for
projects it adds; the next monthly update does.

## Monthly review

After the monthly commit, read the `atlas` section of `data/processed/ohs-scan.json`:

- `added`: new projects. Check names and descriptions; move one into `data/manual/projects.yml` when
  it needs curation (a curated entry with the same repository stops the scan adding its own).
- `tools`: every card, with the projects covering it. A note of "No code linked from the card" marks
  an initiative without a repository; it is added, and flagged AIC if it is AI Commons, once the
  foundation links code.
- `repos_not_in_atlas`: foundation repositories no project covers (documentation, examples,
  infrastructure, experiments). Decide whether any belongs in the Atlas.
- `sources`: `previous` means a source was unreachable and last month's data was used.

## Decisions left to curators

- **AI Commons beyond the topic.** Only repositories the foundation tags `ai-commons`, or links from
  the AI Commons section of its projects page, are flagged AIC. `labs-ohs-agent` (an experiment that
  measures AI coding agents building on the OHS libraries) and `fhir-pipes-rs` are OHS Labs work
  without that tag, so they are OHS only and appear under `repos_not_in_atlas`. To treat a repository
  as AI Commons before the foundation tags it, add it to `pillar_overrides` with a comment citing the
  source.
- **Suites and their parts.** The DPG entry "Open Health Stack" lists the Android FHIR SDK, FHIR Info
  Gateway and FHIR Analytics repositories, so those three cards count as covered by it, and no separate
  gateway or analytics project is added.
- **Adding at all.** Set `add_missing: false` to flag existing projects only. The maintainer decided
  on 2026-12-07 to keep adding foundation tools as they are found or updated.
- **Licences.** Projects the scan adds take the licence GitHub detects, and each monthly scan updates
  it. That is the Atlas default (decided 2026-12-07), even though GitHub's detection can differ from
  a repository's licence file.
- **AI work is experimental.** AI Commons and OHS Labs work is early and changes quickly; treat an AIC
  flag as a pointer to experimental work.

## The same data in Open Care Commons

[Open Care Commons](https://github.com/mgifford/occ) runs its own scan of the same two sources
(`tools/ohs_snapshot.py`, documented in its `docs/software/ohs-status.md`) and flags its software
records OHS and AIC. Unlike the Atlas, it never adds records: its records are reviewed, so it lists
the foundation's uncatalogued repositories instead. The two scans keep separate lists of moved
repositories: when the foundation renames or moves a repository, update `aliases` in
`data/manual/ohs-sources.yml` here and `ALIASES` in OCC's `tools/ohs_snapshot.py`.

## Checked on 2026-12-06

- The projects page listed 14 cards: 10 with code in two pillars, 3 AI Commons initiatives without
  code, and an open call (contact cards are skipped and never stored).
- `google/android-fhir`, `google/fhir-gateway` and `google/fhir-data-pipes` return the same HEAD
  commit as their `ohs-foundation` counterparts; `ohs-player-reference-client-app` (linked from the
  page) returns the same HEAD as `player-reference`, its current name.
- The first scan flagged two existing DPG projects (Open Health Stack, Android FHIR SDK) and added
  eight projects; `ohs-labs` is the AI Commons repository and carries `AIC`.
