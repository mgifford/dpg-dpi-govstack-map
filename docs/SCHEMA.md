# Schema Reference

All data types are defined as Zod schemas in [`src/lib/schema.ts`](../src/lib/schema.ts) and exported as TypeScript types.

---

## AtlasDataset

The top-level data container, stored at `data/processed/atlas.json`.

| Field           | Type                | Description                                |
| --------------- | ------------------- | ------------------------------------------ |
| `generated_at`  | `string` (ISO 8601) | When this dataset was last generated       |
| `version`       | `string`            | Dataset schema version                     |
| `sources`       | `string[]`          | List of data sources used in this build    |
| `projects`      | `Project[]`         | All projects                               |
| `organizations` | `Organization[]`    | All organizations                          |
| `people`        | `Person[]`          | Public persons (curated only)              |
| `deployments`   | `Deployment[]`      | Sourced deployment records                 |
| `repositories`  | `Repository[]`      | Raw GitHub repository metadata snapshots   |
| `relationships` | `Relationship[]`    | Directional relationships between entities |

---

## Project

| Field                         | Type                                                     | Description                                                       |
| ----------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------- |
| `id`                          | `string`                                                 | Unique slug identifier                                            |
| `name`                        | `string`                                                 | Display name                                                      |
| `description`                 | `string`                                                 | Plain-text description                                            |
| `category`                    | `string`                                                 | Primary category (e.g., "Digital Identity", "Health")             |
| `subcategory`                 | `string`                                                 | Secondary category                                                |
| `project_type`                | `string`                                                 | e.g., "DPG", "GovTech", "Civic Tech"                              |
| `project_types`               | `string[]`                                               | Primary type plus flags, e.g. "DPG", "OHS" (below)                |
| `tags`                        | `string[]`                                               | Free-form tags                                                    |
| `website`                     | `string`                                                 | Official website URL                                              |
| `project_page`                | `string`                                                 | Registry page URL (e.g., DPG registry entry)                      |
| `repository_urls`             | `string[]`                                               | Source code repositories                                          |
| `documentation_urls`          | `string[]`                                               | Documentation sites                                               |
| `licenses`                    | `string[]`                                               | SPDX license identifiers                                          |
| `governance_model`            | `string`                                                 | e.g., "foundation", "academic", "community"                       |
| `funding_model`               | `string`                                                 | e.g., "grant", "government", "mixed"                              |
| `standards_alignment`         | `string[]`                                               | Aligned standards (e.g., "FHIR", "W3C DID")                       |
| `interoperability_frameworks` | `string[]`                                               | Frameworks (e.g., "GovStack", "G2P Connect")                      |
| `deployment_countries`        | `string[]`                                               | Declared country coverage; not verified deployments               |
| `steward_organizations`       | `string[]`                                               | Primary stewards                                                  |
| `maintainers`                 | `string[]`                                               | Named maintainer groups                                           |
| `related_projects`            | `string[]`                                               | IDs of related projects                                           |
| `sdgs`                        | `string[]`                                               | Aligned SDGs (e.g., "SDG-3")                                      |
| `dpi_domains`                 | `string[]`                                               | DPI domains (e.g., "digital-identity", "health")                  |
| `maturity_level`              | `emerging \| growing \| mature \| stagnant \| abandoned` | Computed from scores                                              |
| `sustainability_score`        | `number` (0–100)                                         | Community and governance sustainability                           |
| `activity_score`              | `number` (0–100)                                         | Development activity level                                        |
| `ecosystem_score`             | `number` (0–100)                                         | Ecosystem engagement breadth                                      |
| `accessibility_score`         | `number` (0–100)                                         | Legacy phase-one field; not an accessibility assessment           |
| `community_health`            | `CommunityHealth`                                        | Detailed health metrics and the provenance assessment (see below) |
| `accessibility_assessment`    | `AccessibilityAssessment` (optional)                     | A real accessibility assessment recorded by a curator             |
| `maturity_scores_basis`       | `"curated" \| "derived"`                                 | Whether maturity scores are curated or derived                    |
| `accessibility_maturity`      | `MaturityBand \| null`                                   | Null unless an accessibility assessment exists                    |
| `last_updated`                | `string` (ISO 8601)                                      | Last data refresh                                                 |

### Country names

`deployment_countries` holds one canonical name per country. The ingest maps each label a source
sends to an entry in `src/lib/countries.ts`, keyed by ISO 3166-1 alpha-2 code, with
`normalizeCountryLabels` in `scripts/lib/normalize.ts`. The DPG import does this per record, and
the monthly update does it again for every project, so curated records in `data/manual/` follow
the same names.

- **Canonical name.** The plain English short name. Most are the DPG Registry's own spelling, so
  most labels do not change. Qualifiers, former names and codes are dropped:
  `Czechia (Czech Republic)` → `Czechia`, `Myanmar [Burma]` → `Myanmar`,
  `Democratic Republic of the Congo [DRC]` → `Democratic Republic of the Congo`. CG is
  `Republic of the Congo`, so that it cannot be read as the Democratic Republic of the Congo. US
  is `United States`, the name curated records and deployment records use, though the registry
  writes `United States of America`.
- **Malformed labels.** Quote marks around a whole label are removed
  (`"Eswatini (fmr. "Swaziland")"` → `Eswatini`). The registry sends both this label and a
  `Côte d` cut at its apostrophe in its API response; the ingest does not create them. `Côte d` is
  listed as a variant of `Côte d'Ivoire`.
- **Sub-national labels** such as `Scotland` (ISO 3166-2 `GB-SCT`) are listed as the country that
  contains them, `United Kingdom`, and the ingest log names the subdivision. They are mapped, not
  dropped: the field records country coverage, and a source that lists only a subdivision still
  declares coverage in that country. When the country is already listed, the subdivision adds
  nothing. Territories with their own ISO 3166-1 code, such as Hong Kong or Greenland, keep their
  own entry. Kosovo uses the user-assigned code `XK`.
- **Duplicates** are dropped, keeping the source's order.
- **Unrecognised labels** are kept, tidied, so no declared coverage is lost. The ingest log and
  `npm run validate:data` list them; add the spelling to `COUNTRY_ALIASES` in
  `src/lib/countries.ts`.

The homepage total counts distinct ISO codes across all lists, labelled "Countries and
territories".

An organization's `country`, where it is based, uses the same names. `normalizeCountry` maps the
DPG Registry's `originCountry` when the record is imported. The monthly update then applies it to
every organization after the lists are merged, because a merge keeps the earlier record's country,
so values from `data/manual/organizations.yml` and the previous snapshot are rewritten too. A
subdivision is recorded as its country. Two values that are not countries are kept, in one
spelling: `International`, for international bodies, and `Unknown`, when no country is recorded.
Other values that are not recognised are kept and reported, as for declared coverage.

Deployment records' `country` (`data/manual/deployments.yml`) is curated, so it is not rewritten:
it must already be the canonical name, and `npm run validate:data` fails if it is not.

When organization records are merged, `Unknown` gives way to a country that a later record knows.
A known country is never replaced by `Unknown` or an empty value.

### Project type flags

`project_types` always contains `project_type` and can add flags. The type filter, badges, CSV
export and search index read the whole list.

| Flag  | Meaning                                                 | Set by                                         |
| ----- | ------------------------------------------------------- | ---------------------------------------------- |
| `DPG` | Registered Digital Public Good                          | DPG registry import (`scripts/ingest-dpg.ts`)  |
| `OHS` | Software from the Open Health Stack Software Foundation | OHS scan (`scripts/ingest-ohs.ts`)             |
| `AIC` | Code in the foundation's AI Commons pillar, also `OHS`  | OHS scan; see [OHS_INTAKE.md](./OHS_INTAKE.md) |

The scan records each flag it sets under `provenance.project_types` with source `OHS Foundation scan`.

### CommunityHealth

| Field                         | Type                        | Description                                                                                                        |
| ----------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `commits_last_12_months`      | `number`                    | Total commits in last 12 months                                                                                    |
| `contributors_last_12_months` | `number`                    | Authors with a commit in the last 12 months                                                                        |
| `issue_closure_rate`          | `number \| null` (0–1)      | closed / (open + closed); null not measured                                                                        |
| `median_issue_response_hours` | `number`                    | Legacy field; 0 is a placeholder when no response sample was collected                                             |
| `releases_last_12_months`     | `number`                    | Tagged releases                                                                                                    |
| `contributor_diversity_index` | `number` (0–1)              | Legacy tier-based placeholder, not a computed concentration index                                                  |
| `governance_maturity`         | `number` (0–100)            | Governance docs, processes                                                                                         |
| `documentation_quality`       | `number` (0–100)            | Breadth and freshness of docs                                                                                      |
| `onboarding_quality`          | `number` (0–100)            | Contributing guides, good-first-issues                                                                             |
| `dependency_freshness`        | `number` (0–100)            | Up-to-date dependencies                                                                                            |
| `security_advisories_open`    | `number \| null`            | Open security advisories; null when not measured. No public API lists them, so only curated records carry a number |
| `openssf_scorecard`           | `number \| null` (0–10)     | OpenSSF Scorecard result                                                                                           |
| `assessment`                  | `CommunityHealthAssessment` | Provenance and quality layer; authoritative for display and exports                                                |

Legacy fields are retained for compatibility. Several are not authoritative any more:

- `median_issue_response_hours` is a legacy field. It is 0 for records where no response-time sample
  was collected, and the assessment shows it as `unavailable`.
- `security_advisories_open` is null unless a source measured it. Zero is valid only when a source
  measured zero.
- `contributor_diversity_index` was a tier-based placeholder, not a computed concentration index.
  The assessment shows it as `not-measured`.
- `accessibility_score` is a phase-one field. It is not an accessibility assessment and is not
  displayed as a score when the assessment state is `not-assessed`. See
  [COMMUNITY_HEALTH_PROVENANCE_SPEC.md](./COMMUNITY_HEALTH_PROVENANCE_SPEC.md).

### CommunityHealthAssessment

| Field            | Type                         | Description                                                                                                      |
| ---------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `version`        | `string`                     | Method version                                                                                                   |
| `generated_at`   | `string` (ISO 8601)          | When the assessment was built                                                                                    |
| `reference_date` | `string` (ISO date)          | Date used for freshness checks                                                                                   |
| `snapshot`       | `CommunityHealthSnapshot`    | `state` (`fresh`, `stale`, `unavailable`), `checked_at`, `age_days`, `stale_after_days`                          |
| `coverage`       | `CommunityHealthCoverage`    | Dimensions with evidence, measured/partial/missing signal counts, and a text label                               |
| `dimensions`     | `CommunityHealthDimension[]` | Activity, responsiveness, contributor health, sustainability, governance, documentation, accessibility, adoption |

Each dimension has `key`, `label`, `state`, `summary`, `coverage`, `in_community_health` and
`signals`. Adoption has `in_community_health: false`. It is context, never a health score.

### Community Health signal

| Field           | Type                                       | Description                                                                                                    |
| --------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `metric`        | `string`                                   | Stable metric id, e.g. `issue_closure_rate`                                                                    |
| `label`         | `string`                                   | Human-readable label                                                                                           |
| `dimension`     | `string`                                   | Dimension key                                                                                                  |
| `value`         | `number \| string \| null`                 | Null when missing, not assessed, unavailable or conflicting                                                    |
| `display`       | `string`                                   | Text shown to readers                                                                                          |
| `state`         | `CommunityHealthState`                     | `measured`, `partial`, `not-measured`, `not-assessed`, `not-applicable`, `stale`, `conflicting`, `unavailable` |
| `source`        | `string`                                   | Source name; required for any non-null value                                                                   |
| `source_url`    | `string \| null`                           | Link to evidence when one exists                                                                               |
| `retrieved_at`  | `string \| null`                           | Retrieval date; required for any non-null value                                                                |
| `method`        | `string`                                   | How the value was measured; required for any non-null value                                                    |
| `confidence`    | `"high" \| "medium" \| "low" \| "unknown"` | Confidence in the evidence                                                                                     |
| `sample_size`   | `number \| null`                           | Observations behind the value                                                                                  |
| `sample`        | `object \| null`                           | `size`, `numerator`, `denominator`, `period` (`start`, `end`), `period_label`, `bot_filtering`                 |
| `limitations`   | `string[]`                                 | What the value does not prove                                                                                  |
| `conflicts`     | `string[]`                                 | Specific disagreements when `state` is `conflicting`                                                           |
| `coverage`      | `object \| null`                           | Required for composite scores; measured/partial/missing/total and label                                        |
| `accessibility` | `AccessibilityAssessment \| null`          | Required for the accessibility metric                                                                          |
| `notes`         | `string`                                   | Extra context, including legacy values that were not used                                                      |

Schema rules enforced by Zod:

- A non-null value requires a source, valid retrieval date and method.
- A missing value cannot be `measured`; a stale value must retain its old value and date.
- A `conflicting` value must be null and list at least two conflicts.
- A percentage metric requires numerator, denominator, sample size and sample period.
- A median/average with a value requires a sample size and bot-filtering note.
- Accessibility with `assessment_status: "not-assessed"` must have a null value and state
  `not-assessed`; an assessed record must state its WCAG target, scope, evidence URL and date.
  An assessed record with no numeric `score` is `partial` with a null value, not `measured`.
- A composite score with a value requires coverage.

### AccessibilityAssessment

| Field                    | Type                                                             | Description                            |
| ------------------------ | ---------------------------------------------------------------- | -------------------------------------- |
| `assessment_status`      | `not-assessed \| self-declared \| third-party-audited \| tested` | Assessment state                       |
| `wcag_target`            | `string \| null`                                                 | WCAG target and version                |
| `scope`                  | `string \| null`                                                 | Pages or workflows tested              |
| `assistive_technologies` | `string[]`                                                       | AT used                                |
| `evidence_url`           | `string \| null`                                                 | Link to the report or declaration      |
| `assessment_date`        | `string \| null`                                                 | Date of the assessment                 |
| `known_barriers`         | `string[]`                                                       | Known barriers                         |
| `score`                  | `number \| null` (0–100)                                         | Numeric result; null when not reported |

`score` is optional because many audits report findings and barriers rather than a single number.
When it is absent, the accessibility signal is `partial` with a null value and the display says no
numeric score was reported. The legacy `accessibility_score` is never used as the assessment result.

`Repository.accessibility_file` only records whether `ACCESSIBILITY.md` exists. It is not WCAG
conformance and a missing file is not a failed audit.

---

## Organization

| Field                 | Type                                           | Description                                                                            |
| --------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| `id`                  | `string`                                       | Unique slug                                                                            |
| `name`                | `string`                                       | Display name                                                                           |
| `type`                | `string`                                       | e.g., "academic", "ngo", "foundation", "government"                                    |
| `website`             | `string`                                       | Website URL                                                                            |
| `country`             | `string`                                       | HQ country: canonical name (see "Country names"), `International` or `Unknown`         |
| `city`                | `string`                                       | HQ city                                                                                |
| `coordinates`         | `{ lat: number, lon: number } \| null`         | Geographic coordinates                                                                 |
| `associated_projects` | `string[]`                                     | Project IDs                                                                            |
| `partnerships`        | `string[]`                                     | Partner org IDs                                                                        |
| `funders`             | `string[]`                                     | Funder org IDs                                                                         |
| `staff`               | `string[]`                                     | Person IDs                                                                             |
| `github_org`          | `string`                                       | GitHub organization slug                                                               |
| `linkedin`            | `string`                                       | LinkedIn URL                                                                           |
| `governance_role`     | `string`                                       | e.g., "steward", "funder", "implementer"                                               |
| `aliases`             | `string[]`                                     | Alternate names, including raw registry owner strings, for duplicate review and search |
| `external_ids`        | `{ wikidata, ror, lei, isni, opencorporates }` | Verified external identifiers; empty string means not recorded                         |

---

## Deployment

| Field                    | Type                                    | Description                              |
| ------------------------ | --------------------------------------- | ---------------------------------------- |
| `country`                | `string`                                | Canonical country name                   |
| `government`             | `string`                                | Government entity name                   |
| `ministry`               | `string`                                | Ministry or department                   |
| `project`                | `string`                                | Project ID                               |
| `deployment_type`        | `string`                                | e.g., "national", "pilot", "subnational" |
| `implementation_partner` | `string`                                | Implementing organization                |
| `deployment_status`      | `planned \| pilot \| active \| retired` | Current status                           |

---

## Repository

Snapshot of repository metadata from GitHub or GitLab, collected during enrichment. Fields marked
"null when not read" stay null until the next monthly update reads them; the Community Health
label shows them as Unknown and gives them no points.

| Field                              | Type                               | Description                                                                                                                                                                                            |
| ---------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `platform`                         | `"github" \| "gitlab"`             | GitHub, or GitLab and compatible forges                                                                                                                                                                |
| `url`                              | `string`                           | Submitted repository URL, preserved as collected                                                                                                                                                       |
| `role`                             | `RepositoryRole`                   | Deterministic hint: core application, frontend, backend, mobile application, documentation, deployment, SDK, auxiliary tooling or unknown; not a verified fact                                         |
| `collection`                       | `Record<string, CollectionStatus>` | Last observation state, source URL, observed/attempted dates and HTTP failure details for each collected metric; values remain in the typed fields                                                     |
| `stars`                            | `number`                           | Star count                                                                                                                                                                                             |
| `forks`                            | `number`                           | Fork count                                                                                                                                                                                             |
| `watchers`                         | `number`                           | Watcher count                                                                                                                                                                                          |
| `contributors`                     | `number`                           | Contributors with an account, all time; read up to 500, so larger counts are a lower bound. GitHub enrichment excludes logins ending `[bot]`; older snapshots may include them                         |
| `contributor_logins`               | `string[]`                         | Non-bot logins from the paginated contributors endpoint, kept for cross-repository identity deduplication                                                                                              |
| `contributors_complete`            | `boolean \| null`                  | Whether contributor pagination was complete; null when not read                                                                                                                                        |
| `releases_complete`                | `boolean \| null`                  | Whether release pagination was complete; null when not read                                                                                                                                            |
| `top_contributor_share`            | `number \| null` (0–1)             | Share of commits in the 12-month window made by the most active non-bot author; null when not computed                                                                                                 |
| `top_contributor_commits`          | `number \| null`                   | Commits by that author in the same window                                                                                                                                                              |
| `contributor_commit_total`         | `number \| null`                   | Commits by all non-bot authors in the 12-month window used for the share                                                                                                                               |
| `contributor_sample_size`          | `number \| null`                   | Non-bot authors with at least one commit in that window                                                                                                                                                |
| `contributors_for_half`            | `number \| null`                   | Non-bot contributors whose combined commits reach at least 50% of the 12-month total; null when no commits were read                                                                                   |
| `bots_excluded`                    | `number \| null`                   | Bot accounts excluded from the contributor sample by `[bot]` login                                                                                                                                     |
| `stale_open_issue_count`           | `number \| null`                   | Open issues with no update since `stale_issue_cutoff`, from GitHub search                                                                                                                              |
| `stale_issue_cutoff`               | `string \| null`                   | ISO date used for the stale-issue count, currently 180 days before the snapshot                                                                                                                        |
| `issue_response_sample_size`       | `number \| null`                   | Sampled issues that received a first non-author, non-bot comment                                                                                                                                       |
| `issue_response_median_hours`      | `number \| null`                   | Median hours to first response for the sample; null when no sampled issue received a response                                                                                                          |
| `issue_response_issues_sampled`    | `number \| null`                   | Recent issues inspected for first response (up to 50)                                                                                                                                                  |
| `issue_response_no_response`       | `number \| null`                   | Sampled issues with no non-author, non-bot response                                                                                                                                                    |
| `issue_response_bots_excluded`     | `number \| null`                   | Bot comments excluded from the first-response sample                                                                                                                                                   |
| `issue_response_period_start`      | `string \| null`                   | Start of the issue-creation window                                                                                                                                                                     |
| `issue_response_period_end`        | `string \| null`                   | End of the issue-creation window                                                                                                                                                                       |
| `issue_closure_period_rate`        | `number \| null` (0–1)             | Closed share among the sampled issues created in the window; not the all-time closure proportion                                                                                                       |
| `issue_closure_period_closed`      | `number \| null`                   | Sampled issues in the window that were closed at the snapshot                                                                                                                                          |
| `issue_closure_period_sampled`     | `number \| null`                   | Issues created in the window included in the closure sample                                                                                                                                            |
| `issue_closure_period_start`       | `string \| null`                   | Start of the period-closure sample window                                                                                                                                                              |
| `issue_closure_period_end`         | `string \| null`                   | End of the period-closure sample window                                                                                                                                                                |
| `sbom_package_count`               | `number \| null`                   | Packages with a purl in the GitHub dependency-graph SBOM                                                                                                                                               |
| `vulnerable_dependency_packages`   | `number \| null`                   | SBOM packages whose exact version has at least one OSV advisory                                                                                                                                        |
| `vulnerable_dependency_advisories` | `number \| null`                   | Unique OSV advisory ids across the SBOM packages                                                                                                                                                       |
| `dependency_scan_checked_at`       | `string \| null`                   | When the SBOM and OSV scan ran                                                                                                                                                                         |
| `openssf_score`                    | `number \| null` (0–10)            | OpenSSF Scorecard result read from the public API; null when no scorecard was published                                                                                                                |
| `open_issues`                      | `number`                           | Open issues, without pull requests when read from GitHub GraphQL or GitLab issue statistics; otherwise GitHub's REST count, which includes open pull requests                                          |
| `closed_issues`                    | `number`                           | Closed issues; 0 when not read (GitHub needs a token)                                                                                                                                                  |
| `releases`                         | `number`                           | Recent releases                                                                                                                                                                                        |
| `latest_release`                   | `string \| null`                   | Latest release tag                                                                                                                                                                                     |
| `latest_commit`                    | `string \| null`                   | Latest push date (ISO 8601)                                                                                                                                                                            |
| `commit_frequency`                 | `number`                           | Average commits per week                                                                                                                                                                               |
| `bus_factor`                       | `number`                           | Estimated bus factor                                                                                                                                                                                   |
| `governance_files`                 | `string[]`                         | Community health files, `ACCESSIBILITY.md` included, found at the root, `.github/` or `.gitlab/`, or `docs/`, in any letter case and with any common text extension; `PUBLICCODE.YML` at the root only |
| `funding_links`                    | `array<{platform, url}> \| null`   | GitHub `fundingLinks` (for example GitHub Sponsors or a custom donation page); `null` when not read. A funding link is not a grant, funder, amount or governance link.                                 |
| `has_sponsorships_enabled`         | `boolean \| null`                  | Whether GitHub Sponsors is enabled for the repository owner; `null` when not read. It records availability, not sponsor accounts.                                                                      |
| `code_of_conduct`                  | `boolean`                          | Has a code of conduct file                                                                                                                                                                             |
| `contributing_guidelines`          | `boolean`                          | Has a contributing guide or `publiccode.yml`                                                                                                                                                           |
| `security_policy`                  | `boolean`                          | Has a security policy file                                                                                                                                                                             |
| `accessibility_file`               | `boolean \| null`                  | Has `ACCESSIBILITY.md` at the root, `.github/` or `.gitlab/`, or `docs/`; null when not read                                                                                                           |
| `docs_folder`                      | `boolean \| null`                  | Has a `docs/`, `documentation/` or `doc/` folder at the root, in any letter case; null when not read                                                                                                   |
| `archived`                         | `boolean \| null`                  | Archived (read-only) on the forge; null when not read. An archived repository is not scored                                                                                                            |
| `release_downloads`                | `number \| null`                   | Downloads of the files attached to the 10 latest GitHub releases; null on GitLab or when not read                                                                                                      |
| `release_assets`                   | `number \| null`                   | How many files those releases attach, to tell "no release files" from "none downloaded"; null on GitLab or when not read                                                                               |

### CollectionStatus

A repository record keeps one status per collected metric under `collection`:

| Field         | Type                | Description                                                                                                                                                                              |
| ------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`       | `CollectionState`   | `fresh`, `cached`, `stale`, `partial`, `rate_limited`, `timeout`, `pending`, `not_found`, `permission_denied`, `invalid_url`, `unsupported`, `not_applicable`, `not_measured` or `error` |
| `observedAt`  | `string \| null`    | When the value was successfully observed; null on failure                                                                                                                                |
| `attemptedAt` | `string`            | When the collection attempt happened                                                                                                                                                     |
| `sourceUrl`   | `string`            | Endpoint or page that was requested                                                                                                                                                      |
| `httpStatus`  | `number` (optional) | HTTP status when one was received                                                                                                                                                        |
| `errorCode`   | `string` (optional) | Transport or HTTP error code                                                                                                                                                             |
| `retryAfter`  | `string` (optional) | `Retry-After` or rate-limit reset value                                                                                                                                                  |
| `method`      | `string`            | HTTP method or collection method                                                                                                                                                         |

A `stale` status means the previous value is retained with its original `observedAt`; the later
attempt failed. A `pending` status is GitHub's 202 statistics computation, not a zero.

---

## Repository technical profile (processed artefact)

`data/processed/technical-profiles.json` stores repository-level technical evidence. It is not yet
part of the public API and does not change the repository records.

| Field          | Type                             | Description                                           |
| -------------- | -------------------------------- | ----------------------------------------------------- |
| `repositoryId` | `string`                         | Submitted repository URL used as the profile identity |
| `revision`     | `string \| null`                 | Last collected commit SHA/date                        |
| `languages`    | `Record<string, number> \| null` | GitHub `/languages` raw byte counts                   |
| `technologies` | `TechnologyEvidence[]`           | Deterministic package/file evidence                   |
| `observedAt`   | `string \| null`                 | When the profile was collected                        |

`TechnologyEvidence` contains `technologyId`, `category`, `role` (`runtime`, `development`,
`testing`, `deployment`, `external_service`, `unknown`), `declaredVersion`, `confidence`
(`confirmed`, `inferred`, `declared`), `repositoryId`, `sourcePath`, `sourceUrl`, `observedAt` and
`detectionRule`.

Only controlled `technologyRules` produce package evidence. A development dependency is never
reported as runtime. A declaration on the default branch is not a deployed version, SDK availability
is not service use, and the profile is not a security or health assessment.

---

## Project technical profile (derived view)

A project technical profile aggregates the technical evidence of its profiled repositories.

| Field                     | Type                  | Description                                                     |
| ------------------------- | --------------------- | --------------------------------------------------------------- |
| `projectId`               | `string`              | Atlas project id                                                |
| `repositoryCount`         | `number`              | GitHub repositories listed by the project                       |
| `profiledRepositoryCount` | `number`              | Repositories with a technical profile                           |
| `languages`               | `ProjectLanguage[]`   | Raw bytes summed across profiled repositories, with share       |
| `technologies`            | `ProjectTechnology[]` | Deduplicated evidence with roles, repository count and versions |
| `observedAt`              | `string \| null`      | Latest observation date among the profiles                      |
| `complete`                | `boolean`             | True only when every listed GitHub repository has a profile     |

`ProjectTechnology.roles` preserves runtime, development, testing, deployment, external-service and
unknown roles separately. A technology seen as both runtime and development appears once with both
roles; it is not silently promoted or demoted. Language shares are weighted by repository byte
counts, so repository size affects the project share.

---

## Relationship

| Field                | Type                                             | Description                                                |
| -------------------- | ------------------------------------------------ | ---------------------------------------------------------- |
| `source`             | `string`                                         | Source entity ID (project, organization or standard)       |
| `target`             | `string`                                         | Target entity ID (project, organization or standard)       |
| `source_kind`        | `project \| organization \| standard` (optional) | Declared source kind; must be provided with `target_kind`  |
| `target_kind`        | `project \| organization \| standard` (optional) | Declared target kind; must be provided with `source_kind`  |
| `direction_reviewed` | `boolean` (optional)                             | True only after a reviewer checked the predicate direction |
| `type`               | `RelationshipType`                               | Relationship type (see below)                              |
| `strength`           | `number` (0–1)                                   | Relationship strength                                      |
| `confidence`         | `number` (0–1)                                   | Curator confidence, not a probability                      |
| `evidence`           | `string`                                         | Source or description                                      |
| `provenance`         | `ProvenanceMap`                                  | Source, retrieval date and method for each field           |

Rows with both `source_kind` and `target_kind` are authoritative: the graph builder validates the
raw IDs against those kinds and does not consult the legacy reviewed override. A row with only one
of the two is invalid. Legacy rows without kinds may still resolve through a reviewed override.
`direction_reviewed` is honoured for typed and legacy rows; without it (and without a reviewed
override) the edge is drawn without an authoritative arrow.

### RelationshipType values

`funded_by`, `integrates_with`, `implements`, `aligned_with`, `governed_by`, `maintained_by`, `deployed_in`, `used_by`, `sponsored_by`, `participates_in`

---

## DPI Domain Values (recommended)

`digital-identity` · `civil-registration` · `health` · `education` · `social-protection` · `digital-payments` · `data-infrastructure` · `interoperability` · `civic-participation` · `policy` · `climate`

---

## Maturity Level Definitions

| Value       | Criteria                                                                    |
| ----------- | --------------------------------------------------------------------------- |
| `mature`    | Active development, strong governance, wide deployment, sustained community |
| `growing`   | Active development, establishing governance and community                   |
| `emerging`  | Early stage, limited deployment, community forming                          |
| `stagnant`  | Minimal recent activity, governance unclear                                 |
| `abandoned` | No meaningful activity for 12+ months                                       |
