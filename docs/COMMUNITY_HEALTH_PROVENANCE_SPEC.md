# Community Health provenance and quality layer

Status: implemented on 2026-12-07. Reference case: Chamilo
(<https://mgifford.github.io/dpg-dpi-govstack-map/projects/chamilo/>).

This spec extends the [Community Health label](COMMUNITY_HEALTH_LABEL_SPEC.md). It does not replace
the label, the maturity model or the phase-one scoring formulas. Its job is to make every Community
Health signal explainable without inventing facts, and to stop missing values from looking like
zeros or failures.

## Problem

Project pages show repository counts and 0–100 estimates with no consistent provenance. The raw
Chamilo record showed several problems at once:

- `sustainability_score` was 59 while `maturity_scores.sustainability.score` was 100.
- `community` maturity was null while contributor and issue data existed.
- `accessibility_score` was 0 with no audit, self-declaration or evidence.
- `median_issue_response_hours` was 0 even though no response-time sample was ever collected.
- The page presented accessibility and ecosystem reach beside activity and sustainability as if they
  were the same kind of measurement.

A missing value is not a low value. A repository file is not an accessibility assessment. Deployment
breadth is not a health score.

## What was built

### Data model

`Project.community_health.assessment` is a versioned `CommunityHealthAssessment`:

```json
{
  "version": "2026-12-07",
  "generated_at": "2026-12-07T09:27:53.702Z",
  "reference_date": "2026-12-07",
  "snapshot": {
    "state": "fresh",
    "checked_at": "2026-12-07T09:07:03.230Z",
    "age_days": 0,
    "stale_after_days": 45
  },
  "coverage": {
    "dimensions_with_evidence": 6,
    "dimensions_total": 7,
    "measured_signals": 15,
    "partial_signals": 15,
    "missing_signals": 11,
    "total_signals": 41,
    "label": "6 of 7 Community Health dimensions have evidence; 1 not assessed."
  },
  "dimensions": [
    {
      "key": "activity",
      "label": "Activity",
      "state": "measured",
      "summary": "6 of 6 signals measured",
      "in_community_health": true,
      "signals": [
        {
          "metric": "commits_last_12_months",
          "label": "Commits in the last 12 months",
          "value": 7315,
          "display": "7,315 commits",
          "state": "measured",
          "source": "GitHub API",
          "source_url": "https://github.com/chamilo/chamilo-lms",
          "retrieved_at": "2026-12-07T09:07:03.230Z",
          "method": "Sum of weekly commits for the last 52 weeks from GitHub's commit-activity statistics (default branch).",
          "confidence": "medium",
          "sample_size": 52,
          "sample": {
            "size": 52,
            "numerator": null,
            "denominator": null,
            "period": { "start": "2025-12-07", "end": "2026-12-07" },
            "period_label": "2025-12-07 to 2026-12-07",
            "bot_filtering": "not recorded"
          },
          "limitations": ["..."],
          "conflicts": [],
          "coverage": null,
          "accessibility": null
        }
      ]
    }
  ]
}
```

The assessment sits inside the existing `community_health` object so old readers keep working. The
legacy fields (`accessibility_score`, `median_issue_response_hours`, `contributor_diversity_index`,
`maturity_scores`, `ecosystem_score`) remain for compatibility. They are documented as deprecated or
context-only where they are no longer authoritative.

### States

| State            | Meaning                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `measured`       | A source directly observed the value, with a method and retrieval date.                     |
| `partial`        | Evidence covers only part of the concept, uses a documented proxy, or has incomplete cover. |
| `not-measured`   | The Atlas has not collected a value. It is not zero.                                        |
| `not-assessed`   | No assessment was performed. This is not a failed assessment.                               |
| `not-applicable` | The measure does not apply to this record.                                                  |
| `stale`          | A value exists but the snapshot is older than the 45-day policy. Its actual date is shown.  |
| `conflicting`    | Sources disagree. The Atlas shows the conflict instead of averaging it.                     |
| `unavailable`    | The source could not provide the value, or the value cannot be computed from it.            |

### Dimensions

The health dimensions are separate:

1. **Activity** — commits, contributors and releases in the 12-month window, last push date and the
   measurement window.
2. **Responsiveness** — issues opened and closed in the period, all-time open and closed totals,
   issue closure rate with numerator, denominator, sample size and period, median first response
   time with sample and bot handling, open issue age or stale issue count, and bot filtering.
3. **Contributor health** — total contributors, active contributors, top-contributor share,
   contributor diversity index and new/returning contributors.
4. **Sustainability** — steward organisation, funding model, maintainer capacity, release cadence,
   open security advisories, dependency freshness, vulnerable dependency packages (SBOM + OSV),
   OpenSSF Scorecard and the sustainability composite with coverage.
5. **Governance** — licence evidence, code of conduct, security policy, public decision process,
   roadmap/release policy, trademark/foundation stewardship and governance maturity with coverage.
6. **Documentation** — user, administrator and API documentation, onboarding material and the
   documentation composite with coverage.
7. **Accessibility** — an assessment state, not a repository-file check.

**Ecosystem and adoption** is an eighth dimension with `in_community_health: false`. It carries
deployment breadth, standards alignment, DPG status and the ecosystem heuristic. It is never
counted in Community Health coverage and never presented as health, safety, security, clinical
suitability or accessibility.

### Accessibility

`accessibility` requires:

- `assessment_status`: `not-assessed`, `self-declared`, `third-party-audited` or `tested`
- WCAG target and version
- scope and pages or workflows tested
- assistive technologies used
- evidence URL
- assessment date
- known barriers
- an optional numeric `score` (0–100) when the assessment reports one

`ACCESSIBILITY.md` presence is recorded as repository evidence, but it is not WCAG conformance. A
missing file is not a failed audit. When no assessment exists, the value is null, the state is
`not-assessed`, and the page does not show a numeric score. When an assessment exists but reports no
numeric score, the signal is `partial` with a null value and the display says no numeric score was
reported; the legacy `accessibility_score` is never used as the result.

### Responsiveness and dependencies

- **Contributors responsible for 50% of commits** is computed from the same non-bot, 12-month
  per-author commit counts as top-contributor share. It is a concentration measure, not a claim
  about decision-making influence.
- **Issue closure in the sampled period** is separate from the all-time closed/total proportion.
  It uses the latest issues created in the 12-month window, reports the sample size and states that
  closed does not mean resolved. Missing issue state from an older cache is `not-measured`, never 0.

- **Median first response** is a sample of the 50 most recent issues created in the last 365 days.
  The first non-author, non-bot comment is used; issues with no response are counted separately.
- **Stale open issues** are open GitHub issues with no update in 180 days, from a GraphQL search
  query. The cutoff date is kept with the count.
- **Vulnerable dependency packages** come from a GitHub dependency-graph SBOM and an OSV query for
  each package's exact version. This is not a dependency-freshness score and not a count of
  project-specific Dependabot alerts.

### Rules

- A missing value never becomes numeric zero.
- Zero is valid only when a source measured zero, such as an open advisory count of 0.
- Every non-null value has a source, retrieval date and method.
- Every percentage has a numerator, denominator, sample size and sample period.
- Every median or average has a sample size and a bot-filtering note.
- A snapshot older than 45 days keeps its actual date and is labelled stale.
- Conflicting values fail schema validation or are shown as conflicting, never averaged.
- A composite score shows coverage and never counts a missing dimension as a failure.
- Curated maturity scores are preserved. Derived maturity scores are refreshed from current inputs.

## Data corrections

### Chamilo

| Field                            | Before       | After                                                                      |
| -------------------------------- | ------------ | -------------------------------------------------------------------------- |
| `accessibility_score`            | 0            | 0 legacy, not displayed; assessment is `not-assessed`                      |
| `accessibility_maturity`         | nascent      | null; no assessment                                                        |
| `median_issue_response_hours`    | 0            | 177.9 hours from 31 of 50 sampled issues; 19 no response; legacy 0 ignored |
| `maturity_scores.sustainability` | 100          | 59 (same as `sustainability_score`)                                        |
| `maturity_scores.community`      | null         | 85 (issue closure 0.85)                                                    |
| `maturity_scores.code`           | 100          | 96 (same as `activity_score`)                                              |
| `ecosystem_score`                | 100          | unchanged, moved to adoption context and not part of health coverage       |
| `contributor_diversity_index`    | 0.55         | legacy value retained; assessment is `not-measured`                        |
| Active contributors              | 24           | 23, after excluding one GitHub `[bot]` login                               |
| Top-contributor share            | not measured | 35% of 7,299 non-bot commits from one author; 23 authors, 1 bot excluded   |
| OpenSSF Scorecard                | not measured | 3/10 from the public Scorecard API, published 2026-11-30                   |
| Stale open issues                | not measured | 174 of 408 open issues with no update since 2026-06-10                     |
| Issue comment bot filtering      | not recorded | Comment sample excludes `[bot]`; issue counts are not filtered             |
| Vulnerable dependencies          | not measured | 33 of 1,567 SBOM packages have OSV advisories (76 advisories)              |

The page now shows “6 of 7 Community Health dimensions have evidence; 1 not assessed”, issue closure
as `85% (2,322 of 2,730 issues, all time)`, a sampled median first response of 177.9 hours from 31
of 50 issues, and 174 of 408 open issues with no update since 2026-06-10.

### Other audited records

| Record                   | Data condition                                                   | Result                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Drupal                   | Public repository, active releases, curated scores               | Curated scores preserved; stale manual licence/deployment evidence marked stale; accessibility not assessed.                       |
| cQube                    | Repository snapshot with no closed-issue count and 2023 activity | Issue closure not measured; median unavailable; accessibility not assessed; the 2023 last activity is shown as the last push date. |
| MOSIP                    | No repository snapshot, curated manual facts                     | Manual values kept as partial/stale; no issue counts invented; accessibility not assessed.                                         |
| WCAG 2.2 standard record | Specification resource, not a software project                   | No Community Health assessment is attached; adoption/health dimensions do not apply.                                               |

## UI and API

- Project pages show a coverage summary, a responsive dimension summary and a “Why these values”
  panel for every dimension. Each signal shows its value, state, source, retrieval date, method,
  sample information and limitations.
- Text labels carry the state; colour is supplementary.
- Accessibility is shown as `Not assessed`, never as a numeric failure score.
- Adoption is in a separate section headed “context, not a health score”.
- JSON (`atlas.json`, `projects.json`), CSV (`projects.csv`) and HTML all read the same assessment
  from the same module.
- `projects.json` publishes `community_health_method` once, with state definitions, dimension labels,
  the stale policy and the rules.
- Legacy fields remain; deprecations are documented in [SCHEMA.md](SCHEMA.md) and [API.md](API.md).

## Non-goals

- Inventing missing accessibility evidence.
- Changing DPG recognition or clinical suitability claims.
- Creating a popularity ranking.
- Copying scores from another project.
- Treating deployment breadth as a proxy for health, safety or accessibility.
- Silently removing existing fields or links.

## Acceptance criteria

1. Every Community Health signal has state, source, retrieval date, method, confidence, sample
   information and limitations.
2. Chamilo accessibility is presented as not assessed, not as a failure.
3. Missing, stale and conflicting values are handled explicitly and never shown as zero.
4. Activity, responsiveness, contributor health, sustainability, governance, documentation,
   accessibility and adoption are separate.
5. HTML, JSON and CSV agree on the same snapshot.
6. Curated scores are preserved; derived score corrections are documented.
7. `npm run validate:data`, `npx astro check`, `npm test` and `npm run build` pass.
8. Axe passes at desktop and mobile widths in light and dark modes.
9. Before-and-after evidence is in [the audit](audits/community-health-2026-12-07.md).

## Validation

- `tests/community-health.test.ts` covers accessibility, null-not-zero, percentage samples,
  zero-hour response, conflicts, provenance, composite coverage, adoption separation, stale dates,
  CSV/JSON parity and curated/derived maturity behaviour.
- `tests/enrich-github.test.ts` covers curated score preservation during enrichment.
- `scripts/validate-data.ts` enforces the provenance invariants and the derived-score consistency
  checks.
- `scripts/audit/axe.mjs` supports base paths, route lists, light/dark schemes and 320 px/desktop
  viewports.
