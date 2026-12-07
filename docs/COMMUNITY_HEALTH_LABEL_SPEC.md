# Community Health label on project pages

Status: to-do. Scoped on 2026-12-07; implementation is on hold at the owner's request.

This is a draft spec in the shape `docs/SPEC_KITTY.md` asks for. It is not yet a Spec-Kitty mission:
to start the work, run the Spec-Kitty specify command with this file as the input, then plan and task
from it.

Reference page: <https://mgifford.github.io/dpg-dpi-govstack-map/projects/consul-democracy/>

## Problem

Project pages show a Community Health block of four counts (commits, contributors, releases, issue
closure) and six 0–100 bars (activity, sustainability, ecosystem, accessibility, governance maturity,
documentation quality). A reader cannot tell which public signals produced a bar, when they were read,
or which values were measured and which were defaulted. Some are not measured at all:
consul-democracy shows a 65% issue closure rate while its repository record has 0 closed issues, and a
median issue response of 0 hours.

Open Care Software (OCC) solved the same problem for its 47 software records with a nutrition label,
now a reusable Community Health panel. It is a small score from public repository signals with
published weights. Each signal is shown with its value, a band and the date checked. It is kept separate
from DPG status, capabilities and assurance. The Atlas should give its project pages the same kind of
label, and the label should be reusable by OCC.

## The OCC label (reference, as of 2026-12-07)

Source: OCC `docs/software/health-snapshot.md` (method and weights) and
`docs/software/catalogue-redesign.md` (the reusable panel, in mgifford/occ#73, open on 2026-12-07).

| Signal             | Points | Rule                                                          |
| ------------------ | ------ | ------------------------------------------------------------- |
| Licence            | 15     | A detected SPDX licence, or the catalogue's verified fallback |
| Code of conduct    | 5      | GitHub community profile reports one                          |
| `ACCESSIBILITY.md` | 10     | Present at the repository root or in `.github/`               |
| `SECURITY.md`      | 10     | Present at the repository root or in `.github/`               |
| Contributors       | 15     | 10+ = 15, 3–9 = 9, 1–2 = 4                                    |
| Last commit        | 15     | ≤90 days = 15, ≤365 = 9, older = 3                            |
| Documentation      | 8      | `docs/` or `documentation/` directory, or a recorded docs URL |
| Homepage           | 4      | Repository or catalogue homepage present                      |
| Stars              | 5      | 500+ = 5, 50–499 = 3, 5–49 = 1                                |
| Forks              | 5      | 100+ = 5, 10–99 = 3, 1–9 = 1                                  |
| Not archived       | 3      | Repository is active                                          |
| Release downloads  | 5      | 1,000+ assets = 5, 100–999 = 3, 1–99 = 1                      |

Bands: 75–100 strong, 50–74 moderate, 25–49 limited, below 25 weak, missing metadata unknown. The
score is a maintenance and governance heuristic, not a ranking, and not clinical, security or
accessibility approval. Registry recognition (DPG) is shown beside it, never folded in.

## What the Atlas has today

Checked against `data/processed/atlas.json` on 2026-12-07 (288 projects, 177 repositories: 171 GitHub,
6 GitLab).

| Signal             | Atlas field                                     | State                                                 |
| ------------------ | ----------------------------------------------- | ----------------------------------------------------- |
| Licence            | `repositories[].license`, `projects[].licenses` | Available                                             |
| Code of conduct    | `repositories[].code_of_conduct`                | Was never detected (0 of 177); fixed in #33           |
| `ACCESSIBILITY.md` | none                                            | Not collected                                         |
| `SECURITY.md`      | `repositories[].security_policy`                | Was never detected (0 of 177); fixed in #33           |
| Contributors       | `repositories[].contributors`                   | Was capped at 100; up to 500 since #33                |
| Last commit        | `repositories[].latest_commit`                  | Approximate: GitHub `pushed_at`, a push to any branch |
| Documentation      | `projects[].documentation_urls`                 | Available (curated)                                   |
| Homepage           | `projects[].website`                            | Available                                             |
| Stars              | `repositories[].stars`                          | Available                                             |
| Forks              | `repositories[].forks`                          | Available                                             |
| Not archived       | none                                            | Not collected                                         |
| Release downloads  | none                                            | Not collected                                         |

### Collection bugs found while scoping (fixed in #33)

These affected the live site, label or not. #33 fixes them; the data changes on the next monthly update.

1. **Governance files were never detected.** `scripts/enrich-github.ts` upper-cased the file names it
   read and then looked for mixed-case names, so only `PUBLICCODE.YML` could match. Matching now
   ignores case and reads `.github/` (or `.gitlab/`) and `docs/` as well as the root.
2. **Contributors were capped** at one page: 100 on GitHub, 20 on GitLab. Up to 500 are now read, and
   `contributors_last_12_months` now counts authors with a commit in the last year instead of holding
   the all-time count.
3. **Closed issues were always 0**, and the DPG ingest wrote a 65% `issue_closure_rate` for any project
   with issues. Issue counts now come from GitHub GraphQL and GitLab issue statistics; the rate is null,
   shown as "not measured", until it is read.
4. **Commits were zeroed** when GitHub answered its statistics endpoints with `202` while computing them
   (72 of 125 recently active repositories showed 0 commits a year). The fetch helper now asks again.
5. **Security advisories were the issue count** in the DPG ingest, a sustainability penalty of up to 20
   points. They are now 0 (not collected).

`median_issue_response_hours` is still not collected: it is 0 for every project and is not shown.

## Scope

- ~~Fix the collection bugs~~: done in #33.
- Collect the missing signals: `ACCESSIBILITY.md` (root, `.github/`, `docs/`), archived state, release
  asset downloads. Use GitLab's equivalents where its API has them.
- Record "not collected" or "unknown" instead of 0 when a signal was not read.
- Compute the label in the data pipeline, per project, with the date read and a weights version.
- Show it on project pages as a component; optionally a compact form on project cards.
- Publish it in `public/api/projects.json` so OCC and others can reuse it.
- Document the method in `docs/COMMUNITY_HEALTH.md`, including what it does not measure.

## Non-goals

- Replacing the maturity model, ecosystem score or "Why These Scores" (decide separately).
- Folding DPG, OHS, AIC or GovStack status into the score.
- OCC's other new section, Capabilities (a possible later mission).
- CHAOSS conformance.
- Any clinical, security or accessibility judgment about the software.

## Open questions for the owner

1. **One definition or two?** Either the Atlas computes the label and OCC reads the Atlas API for
   records both list, or both keep the same weights under a version number. Suggested: the Atlas
   computes and OCC reads, since the Atlas already runs a monthly GitHub enrichment over 177
   repositories and is the agreed source for the registry flags.
2. **Replace or sit beside** the current Community Health counts and score bars?
3. **Which repository** for a project with several: the first listed (OCC's rule), or the main one?
4. **GitLab**: score on the signals available, marking the rest unknown, or leave GitLab projects
   unscored?
5. **Name**: "nutrition label" or "Community Health", as OCC#73 now calls it.

## Acceptance criteria

1. Every project with a GitHub repository shows the label: the score out of 100, the band in words,
   each signal with its value and points, the date checked and a link to the method.
2. A signal that was not read says so; it is not shown as a measured 0.
3. Registry flags (DPG, OHS, AIC, GovStack) are shown apart from the score, and the label says they
   are not part of it.
4. After the collection fixes, consul-democracy's code of conduct, contributing guide and security
   policy values match its repository when checked by hand.
5. Accessibility, on the project page and any card form:
   - static HTML; nothing needs JavaScript;
   - every value is in text, never conveyed only by colour or bar length;
   - static values are not marked up as `role="progressbar"` (they are not progress);
   - reading order matches the visual order; reflows at 320 px; works at 200% text and in forced
     colours;
   - text contrast meets WCAG 2.2 AA in light and dark (the site aims for AAA where feasible);
   - axe passes in both colour schemes. `scripts/audit/axe.mjs` checks light only today: add a dark
     pass. A dark pass on 2026-12-07 found two failures already on main (the current-page navigation
     link and the project-card country line).
6. Label values are validated by the zod schema, generated files are formatted, and
   `npm run validate:data` passes.
7. `public/api/projects.json` includes the label, its weights version and the date read.

## Affected files and systems

- `scripts/enrich-github.ts`: collection fixes and new signals
- `scripts/lib/`: the score function
- `src/lib/schema.ts`: new fields
- `data/processed/atlas.json`, `public/api/*`: generated
- `src/components/CommunityHealthLabel.astro` (new), `src/pages/projects/[id].astro`,
  optionally `src/components/ProjectCard.astro`
- `src/styles/global.css`
- `scripts/audit/axe.mjs`: dark-scheme pass
- `docs/COMMUNITY_HEALTH.md` (new)
- `tests/`: score function and collection

## Validation

- `npm test`: the score function against fixtures, including consul-democracy, a GitLab project and an
  archived or stale repository
- `npm run validate:data`, `npm run check`, `npm run build`
- `npm run audit:axe` in light and dark
- By hand: compare three projects' labels with their repositories
- Live enrichment needs `GITHUB_TOKEN`; tests use fixtures and make no network calls.

## Suggested work packages

1. WP01: fix the collection bugs. Done in #33.
2. WP02: collect the new signals and extend the schema.
3. WP03: the score function, method document and API field.
4. WP04: the label component, project page and accessibility checks.
