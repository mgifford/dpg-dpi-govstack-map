# Community Health audit — 2026-12-07

This audit records the before-and-after evidence for the Community Health provenance work. It uses
the snapshot in `data/processed/atlas.json` at 2026-12-07. It does not fetch live data.

## What was checked

For Chamilo and four comparison records:

- every displayed metric has a source and retrieval date;
- missing data is not rendered as zero;
- community maturity is not zero when contributor and issue data exist;
- sustainability and sustainability maturity do not contradict each other without explanation;
- accessibility is not represented by a score unless an assessment exists;
- issue metrics carry sample sizes and bot handling;
- deployment breadth is not presented as a health score;
- the page does not imply a cross-project ranking.

Comparison records were chosen for different data conditions:

| Record                                         | Condition                                                         |
| ---------------------------------------------- | ----------------------------------------------------------------- |
| Drupal                                         | Public repository, active releases, curated phase-one scores      |
| cQube                                          | Repository snapshot, no closed-issue count, last activity in 2023 |
| MOSIP                                          | No repository snapshot in the current data, curated manual facts  |
| Advocacy Training for Community Health Workers | No repository URL at all                                          |
| WCAG 2.2 (`wcag-2-2`)                          | Specification-resource record, not a software project             |

## Chamilo before and after

| Field                     | Before                                        | After                                                                                                  |
| ------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Commits in 12 months      | 7,315, no provenance shown                    | 7,315, GitHub API, checked 2026-12-07, 52-week window, medium confidence                               |
| Contributors in 12 months | 24, no provenance shown                       | 23, GitHub contributor statistics; 1 `[bot]` account excluded, medium confidence                       |
| Top-contributor share     | not shown                                     | 35% of 7,299 non-bot commits from one author; 23 authors, 1 bot excluded, sample `partial`             |
| OpenSSF Scorecard         | not shown                                     | 3/10 from the public Scorecard API, published 2026-11-30                                               |
| Releases in 12 months     | 18, no provenance shown                       | 18, GitHub releases API, first 50 releases, medium confidence                                          |
| Last commit date          | not shown                                     | 2026-12-07, labelled as last push to any branch, not necessarily last commit                           |
| Issue closure             | 85%, no sample                                | 85% (2,322 of 2,730 issues, all time), state `partial`, bot filter not recorded                        |
| Median issue response     | 0 hours, no sample                            | 177.9 hours from 31 of 50 sampled issues; 19 had no response; legacy 0 is ignored                      |
| Stale open issues         | not shown                                     | 174 of 408 open issues have no update since 2026-06-10                                                 |
| Issue bot filtering       | not shown                                     | Comment sample excludes `[bot]`; issue counts and stale-issue search are not filtered                  |
| Vulnerable dependencies   | not measured                                  | 33 of 1,567 SBOM packages have OSV advisories for their exact versions (76 advisories)                 |
| Activity score            | 96, no provenance                             | 96/100, formula and 3-of-3 input coverage; state `measured`                                            |
| Sustainability score      | 59, contradicted by maturity 100              | 59/100; maturity refreshed to 59; state `partial`, 0 of 5 inputs measured, 4 heuristic, 1 not measured |
| Community maturity        | null while issue and contributor data existed | 85, refreshed from the 0.85 closure rate                                                               |
| Accessibility score       | 0, shown like an assessment                   | `Not assessed`; no numeric score; legacy 0 retained only for API compatibility                         |
| Accessibility maturity    | nascent                                       | null; no assessment                                                                                    |
| Ecosystem score           | 100 inside Community Health                   | 100 shown under “Ecosystem and adoption (context, not a health score)”                                 |
| Coverage                  | none                                          | 6 of 7 Community Health dimensions have evidence; 1 not assessed. 15 measured, 15 partial, 11 missing  |

The Chamilo page now says, in text:

- “6 of 7 Community Health dimensions have evidence; 1 not assessed.”
- “85% (2,322 of 2,730 issues, all time)”
- “177.9 hours median first response (31 of 50 sampled issues had a response; 19 had none; 0 bot comments excluded)”
- “174 open issues with no update since 2026-06-10 (out of 408 open)”
- “33 of 1,567 SBOM packages have known OSV advisories (76 advisories)”
- “Not assessed”
- “A missing accessibility statement does not establish inaccessibility.”
- “Deployment breadth is not a measure of health, safety, security, clinical suitability or accessibility.”

## Derived score corrections

The dataset has 288 projects: 34 curated and 254 derived. The refresh corrected derived scores that
had been left behind by earlier enrichment, and removed accessibility bands that implied an
assessment:

| Change                                                          | Projects |
| --------------------------------------------------------------- | -------- |
| `maturity_scores.accessibility.score` changed (usually to null) | 254      |
| `accessibility_maturity` band removed (null)                    | 288      |
| `maturity_scores.sustainability.score` refreshed                | 159      |
| `maturity_scores.community.score` refreshed                     | 138      |
| `maturity_scores.code.score` refreshed                          | 157      |
| Curated `activity_score` restored                               | 26       |
| Curated `sustainability_score` restored                         | 26       |

The 34 curated projects keep their human scores. Their repository facts still refresh.

### Contributor and Scorecard corrections

- Contributor statistics now feed a top-contributor share for 144 GitHub repositories. The share is
  `partial`, with the author sample, non-bot commit denominator, period and bot policy.
- Active contributor counts exclude GitHub logins ending `[bot]`. Chamilo moves from 24 to 23.
- 50 projects have a measured OpenSSF Scorecard signal from the public API (51 repository results).
  A missing scorecard remains `not-measured`, not 0.

### Dependency corrections

- 147 GitHub repositories have an SBOM + OSV scan; 131 have at least one package with a known
  advisory for its exact SBOM version.
- Chamilo: 33 of 1,567 SBOM packages have at least one OSV advisory, 76 advisories in total.
- This is not a freshness score and not a count of project-specific Dependabot alerts. The SBOM can
  include development and build dependencies, and a vulnerable dependency is not proof of
  exploitability.

## Comparison records

### Drupal

- Curated scores were restored from `data/manual/projects.yml` after earlier enrichment had
  overwritten them. `activity_score` 88, `sustainability_score` 91 and `ecosystem_score` 94 are now
  preserved as curated values, while repository facts refresh.
- The sustainability signal is curated (`Atlas manual seed`) with coverage “0 of 5 inputs measured;
  4 curated/heuristic, 1 not measured”. Because the manual score date is 2026-05-20, it is labelled
  stale with that date.
- Accessibility is `not assessed`; the legacy `accessibility_score` 86 is not displayed as an
  assessment.
- Curated scores and heuristics, manual licence evidence and deployment evidence from 2026-05-20
  are labelled stale with their actual date. Repository counts remain fresh.

### cQube

- The repository record has no closed-issue count, so issue closure is `not measured` rather than a
  percentage.
- Median response is `unavailable`; the legacy 0 is a placeholder.
- Activity is `partial`, because issue closure is missing and the last activity is in 2023.
- Accessibility is `not assessed`.
- The repository facts carry their 2026-12-07 retrieval date; the last commit is 2023 and is shown
  as such.

### MOSIP

- No repository record matches the listed repository, so activity counts are not invented.
- Curated manual values are kept as `partial` and become `stale` because the last update is
  2026-05-20.
- Issue closure and median response are `not measured` / `unavailable`.
- Accessibility is `not assessed`.
- Coverage is 4 of 7 dimensions with evidence; 1 not assessed; 2 not measured.

### Advocacy Training for Community Health Workers

- No repository URL is listed, so activity, responsiveness and contributor health are `not
measured`; no counts are invented.
- Sustainability, governance and documentation have partial declared evidence only.
- Accessibility is `not assessed`.
- Coverage is 3 of 7 dimensions with evidence; 1 not assessed; 3 not measured.

### WCAG 2.2 standard record

- Standards are not software projects and have no Community Health assessment.
- The standard page shows the standard's own metadata and related projects. It does not show a
  health score, deployment breadth or accessibility assessment.

## Findings

1. **Chamilo accessibility is not a failure.** It is `not assessed`. The legacy 0 is a placeholder
   and is not used for display.
2. **Chamilo sustainability is no longer contradictory.** The derived maturity score is refreshed
   from the current sustainability score. The remaining sustainability uncertainty is shown as
   coverage, not hidden.
3. **Community maturity is no longer null when issue data exists.** Chamilo's derived community
   score is 85. A community maturity score of 0 is kept only when the measured closure rate is 0;
   that is a measured zero, not a placeholder. The validation script enforces this distinction.
4. **Issue metrics have samples and bot handling.** Closure shows numerator, denominator, sample
   size, all-time period and “not recorded” bot filtering. Median response has no sample, so it is
   unavailable.
5. **Deployment breadth is separated.** Ecosystem and adoption signals are outside Community Health
   coverage and carry an explicit “not a health score” limitation.
6. **No ranking is implied.** Rows on compare and sustainability pages are alphabetical, and project
   pages do not rank projects.

## Residual limitations

- The Atlas still does not collect first-response timestamps, per-contributor commit counts,
  issue-age distributions or bot filters. Those signals are `not measured` or `unavailable`.
- Most sustainability and governance inputs remain phase-one heuristics. They are labelled
  `partial` with coverage, not presented as measurements.
- The sustainability formula still gives no penalty when security advisories are unmeasured. This is
  documented in the signal limitations rather than silently treating missing advisories as zero
  advisories.
- Curated projects can have older manual evidence than their repository facts. Stale dates are shown
  rather than hidden.
- The full assessment is verbose. The Atlas publishes it in `atlas.json` and `projects.json`; gzip
  or CDN compression is recommended for API consumers.
- No accessibility audit was found for the audited software projects, so all are `not assessed`.
  This audit does not claim that any of them is inaccessible.

## Screenshots

The panels below are the built page, not a mock-up. The sticky header appears in some full-element
captures because the header stays fixed while the panel is taller than the viewport.

- [Chamilo evidence panel, desktop, light](screenshots/chamilo-evidence-desktop-2026-12-07.png)
- [Chamilo evidence panel, 320 px, light](screenshots/chamilo-evidence-320-2026-12-07.png)
- [Chamilo evidence panel, desktop, dark](screenshots/chamilo-evidence-dark-2026-12-07.png)

## Follow-up

The remaining signals are investigated in [Community Health evidence gaps](community-health-evidence-gaps.md),
with source options, costs and a recommended sequence.

## Evidence

- Data: `data/processed/atlas.json`, `public/api/projects.json`, `public/api/projects.csv`
- Code: `src/lib/community-health.ts`, `src/components/CommunityHealthAssessment.astro`
- Tests: `tests/community-health.test.ts`, `tests/enrich-github.test.ts`
- Validation: `npm run validate:data`, `npx astro check`, `npm test`, `npm run build`
- Accessibility: `node scripts/audit/axe.mjs` with `AUDIT_SCHEMES=light,dark` and
  `AUDIT_WIDTHS=1280,320` on the home, projects, methodology, compare, sustainability, Chamilo,
  Drupal, MOSIP, cQube and the no-repository Advocacy Training project routes, plus `/graph/` and
  `/capabilities/`. All 64 checks passed. `/map/` is excluded from the default route list until nearby markers are clustered; its
  known target-size overlap is a manual check.
