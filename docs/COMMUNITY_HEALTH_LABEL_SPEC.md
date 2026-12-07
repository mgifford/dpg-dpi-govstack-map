# Community Health label on project pages

Status: implemented on 2026-12-07, in the pull request after #33. Extended on 2026-12-07 by the
[Community Health provenance layer](COMMUNITY_HEALTH_PROVENANCE_SPEC.md), which adds evidence states,
coverage and per-signal provenance. The facts the label needs
(`ACCESSIBILITY.md`, docs folder, archived state, release downloads) are filled in by the next
monthly data update after it merges; until then those rows read Unknown.

This spec was scoped in the shape `docs/SPEC_KITTY.md` asks for. The method readers see is on the
methodology page (`/methodology/#community-health-label`); the code is `src/lib/community-label.ts`.

Reference page: <https://mgifford.github.io/dpg-dpi-govstack-map/projects/consul-democracy/>

## Problem

Project pages show a Community Health block of four counts (commits, contributors, releases, issue
closure) and six 0–100 bars (activity, sustainability, ecosystem, accessibility, governance maturity,
documentation quality). A reader cannot tell which public signals produced a bar, when they were read,
or which values were measured and which were defaulted. Some are not measured at all:
consul-democracy shows a 65% issue closure rate while its repository record has 0 closed issues, and a
median issue response of 0 hours.

Open Care Commons (OCC) solved the same problem for its 47 software records with a nutrition label,
now a reusable Community Health panel. It is a small score from public repository signals with
published weights. Each signal is shown with its value, a band and the date checked. It is kept separate
from DPG status, capabilities and assurance. The Atlas should give its project pages the same kind of
label, and the label should be reusable by OCC.

The label covers the community side only. Licence and website are part of each project record and
stay in the main content; they are not scored. It is built from a few facts that are easy to read
from a repository, which is not the same as showing that a lively community stands behind a project,
and the label says so.

## The label (same in OCC and the Atlas, version 2026-12-07)

OCC (mgifford/occ#77) and the Atlas use the same signals and points. They are OCC's earlier weights
with licence (15), homepage (4) and not archived (3) taken out, scaled to 100 and rounded to the
nearest 5.

| Signal                   | Points | Rule                                                                                      |
| ------------------------ | ------ | ----------------------------------------------------------------------------------------- |
| Contributors             | 20     | 10 or more = 20, 3–9 = 12, 1–2 = 5                                                        |
| Last push                | 20     | Within 90 days = 20, within a year = 12, older = 4                                        |
| `ACCESSIBILITY.md`       | 15     | At the repository root, in `.github/` (`.gitlab/`) or in `docs/`                          |
| `SECURITY.md`            | 15     | At the repository root, in `.github/` (`.gitlab/`) or in `docs/`                          |
| Documentation            | 10     | A `docs/`, `documentation/` or `doc/` folder at the root, or a documentation link         |
| Code of conduct          | 5      | `CODE_OF_CONDUCT` at the repository root, in `.github/` (`.gitlab/`) or in `docs/`        |
| Stars                    | 5      | 500 or more = 5, 50–499 = 3, 5–49 = 1                                                     |
| Forks                    | 5      | 100 or more = 5, 10–99 = 3, 1–9 = 1                                                       |
| GitHub release downloads | 5      | Files attached to the 10 latest GitHub releases: 1,000 or more = 5, 100–999 = 3, 1–99 = 1 |

Bands: 75 or more strong, 50–74 moderate, 25–49 limited, below 25 weak. A fact that could not be
read shows as Unknown and scores zero. An archived repository is not scored. Commit age is counted
from the day the repository was read, so the score does not drift between builds. Registry status
(DPG, OHS, AIC, GovStack) is shown elsewhere and is never part of the score.

Wording for values that are easy to misread:

- **No docs folder or link**, not "missing": the project may publish documentation elsewhere.
- **None counted** for downloads: projects that publish through package registries, app stores,
  mirrors or their own site show none, so it is not evidence of low use. **No release files** when
  the releases attach no files. Downloads are not installs.
- **Last push**, not "last commit": GitHub reports the last push to any branch.

## What the Atlas had when this was scoped

Checked against `data/processed/atlas.json` on 2026-12-07 (288 projects, 177 repositories: 171 GitHub,
6 GitLab).

| Signal             | Atlas field                                     | State                                                 |
| ------------------ | ----------------------------------------------- | ----------------------------------------------------- |
| Licence            | `repositories[].license`, `projects[].licenses` | Available                                             |
| Code of conduct    | `repositories[].code_of_conduct`                | Was never detected (0 of 177); fixed in #33           |
| `ACCESSIBILITY.md` | `repositories[].accessibility_file`             | Collected since the label PR                          |
| `SECURITY.md`      | `repositories[].security_policy`                | Was never detected (0 of 177); fixed in #33           |
| Contributors       | `repositories[].contributors`                   | Was capped at 100; up to 500 since #33                |
| Last commit        | `repositories[].latest_commit`                  | Approximate: GitHub `pushed_at`, a push to any branch |
| Documentation      | `projects[].documentation_urls`                 | Available (curated)                                   |
| Homepage           | `projects[].website`                            | Available                                             |
| Stars              | `repositories[].stars`                          | Available                                             |
| Forks              | `repositories[].forks`                          | Available                                             |
| Not archived       | `repositories[].archived`                       | Collected since the label PR                          |
| Release downloads  | `repositories[].release_downloads`              | Collected since the label PR (GitHub only)            |

### Collection bugs found while scoping (fixed in #33)

These affected the live site, label or not. #33 fixed them; the data changed with the 2026-12-07
monthly update.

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
   points. #33 set them to 0; the label PR makes them null (not measured), so the security maturity
   dimension reads "Not measured" instead of a perfect 100.

`median_issue_response_hours` is still not collected: it is 0 for every project and is not shown.

## What was built

- `scripts/enrich-github.ts` reads `ACCESSIBILITY.md`, a docs folder, archived state and release
  downloads, with the release file count so "no release files" and "none downloaded" differ. GitLab
  gives no download counts.
- `src/lib/schema.ts`: the new repository fields default to null (not read);
  `security_advisories_open` and maturity dimension scores can be null (not measured).
- `src/lib/community-label.ts` computes the label; `src/components/CommunityHealthLabel.astro` shows
  it at the top of each project page's Community Health section, above the existing counts and
  estimates ("Activity and estimates").
- `public/api/projects.json` carries `community_health_label` per project and
  `community_health_label_method` (version, bands, signals) once.
- The methodology page explains the method, including what it does not measure.
- Project pages no longer overflow at 320 px, static score bars are no longer marked up as
  `role="progressbar"`, and wide tables scroll in a focusable region.

Not done: a compact label on project cards. The axe audit script now supports base paths, light and
dark schemes, and 320 px and desktop widths. Map and graph are not yet in its default routes because
their pre-existing audit failures are a separate change.

## Non-goals

- Replacing the maturity model, ecosystem score or "Why These Scores".
- Scoring licence or website, which stay in the main content.
- Folding DPG, OHS, AIC or GovStack status into the score.
- OCC's other new section, Capabilities (a possible later mission).
- CHAOSS conformance.
- Any clinical, security or accessibility judgment about the software.

## Decisions (formerly open questions)

1. **One definition or two?** One definition, kept in step in both projects under a version number
   (2026-12-07). The Atlas publishes its labels in `public/api/projects.json`, so OCC can read them
   for records both list.
2. **Replace or sit beside?** Beside. The label comes first; the existing counts and estimate bars
   follow under "Activity and estimates".
3. **Which repository?** The first listed with data, matched by URL ignoring case, a trailing `/` and
   `.git`.
4. **GitLab?** Scored on what GitLab offers; download counts show Unknown.
5. **Name?** "Community Health label", as OCC calls it.

## Acceptance criteria

1. Every project with readable repository data shows the label: the score out of 100, the band in
   words, each signal with its value and points, the date read and a link to the method. Projects
   without one say why they are not scored: archived, the repository could not be read, or no
   repository is listed.
2. A signal that was not read says Unknown; it is not shown as a measured 0.
3. Registry flags (DPG, OHS, AIC, GovStack) are shown apart from the score, and the label says they
   are not part of it.
4. After the collection fixes, consul-democracy's code of conduct, contributing guide and security
   policy values match its repository when checked by hand.
5. Accessibility, on the project page:
   - static HTML; nothing needs JavaScript;
   - every value is in text, never conveyed only by colour or bar length; numbers are written in
     full (2,702, not 2.7k);
   - static values are not marked up as `role="progressbar"`;
   - a screen reader hears "Score 80 out of 100, strong", not "80 slash 100";
   - reading order matches the visual order; reflows at 320 px, where each signal's points move under
     its value; works at 200% text and in forced colours;
   - text contrast meets WCAG 2.2 AA in light and dark;
   - axe passes in both colour schemes (checked by hand for this change; see "Not done").
6. Label values are validated by the zod schema, generated files are formatted, and
   `npm run validate:data` passes.
7. `public/api/projects.json` includes the label, its method version and the date read.

## Validation

- `npx vitest run`: the label against fixtures, including Fineract's OCC facts (70, moderate), a
  GitLab project, an archived repository, unknown facts and commit age
- `npm run validate:data`, `npx astro check`, `npm run build`
- axe in light and dark, and at 320 px, on a scored, an unscored and a GitLab project page, the
  methodology, compare and projects pages
- Live enrichment needs `GITHUB_TOKEN`; tests use fixtures and make no network calls.
