# API Reference

## Overview

The Digital Public Infrastructure Ecosystem Atlas exposes a static public API generated at build time and published under `public/api/`.

Characteristics:

- No authentication required
- Static JSON, GeoJSON, and CSV outputs
- Designed for GitHub Pages and CDN-style hosting
- Updated by the monthly data workflow or manual regeneration
- Suited for low-cost public-interest hosting

The canonical API surface is also documented in the site UI at `/api/`.

---

## Generation Flow

Static API artifacts are generated from the processed Atlas dataset:

1. `data/manual/*.yml` and external sources are merged into `data/processed/atlas.json`
2. `scripts/generate-datasets.ts` emits API-ready files into `public/api/`
3. `scripts/generate-graph.ts` emits the typed `public/api/graph-v2.json` from the same snapshot
4. `scripts/generate-search-index.ts` emits `public/api/search-index.json`
5. Astro builds pages that consume the same processed dataset at build time, then
   `npm run audit:graph-parity` checks page/API parity

---

## Endpoints

### `GET /api/atlas.json`

Canonical Atlas dataset containing:

- metadata
- projects
- organizations
- people
- deployments
- repositories
- relationships
- standards

Use this endpoint when you want the full graph-aware dataset in one request.

### `GET /api/projects.json`

Project registry entries including:

- categories and project types
- governance and funding metadata
- deployment countries
- maturity dimensions; a dimension's score is null when it was not measured
- accessibility and sustainability maturity bands
- the Community Health label per project (`community_health_label`: status, score, band, the
  repository read and when, and each signal's value and points), with the method once at the top
  (`community_health_label_method`: version, bands, signals and points). Signal values are the text
  the page shows (`"1,034"`, `"Unknown"`); the raw counts are in the repository records of
  `atlas.json`
- provenance
- `community_health.assessment`: the provenance and quality layer (version, snapshot, coverage,
  dimensions and signals). Each signal has `state`, `source`, `source_url`, `retrieved_at`,
  `method`, `confidence`, `sample_size`, `sample` (numerator, denominator, period, bot filtering),
  `limitations`, `conflicts`, `coverage` and, for accessibility, an `AccessibilityAssessment`
- `community_health_method`: published once at the top of `projects.json`, with state definitions,
  dimension labels, the stale policy and the rules
- `accessibility_assessment`: optional curator-supplied assessment on a project. It may carry a
  numeric `score`; without a score the accessibility signal is `partial` and the display says no
  numeric score was reported. The legacy `accessibility_score` is not used as the result.

Legacy fields remain for compatibility. `accessibility_score`, `median_issue_response_hours`,
`contributor_diversity_index`, `maturity_scores` and `ecosystem_score` are documented as legacy or
context-only. The assessment is authoritative for display and exports.

### `GET /api/organizations.json`

Organization records including:

- type and governance role
- country and city
- coordinates
- associated projects
- partnerships and funders
- aliases, including raw registry owner strings
- external identifiers where recorded (`wikidata`, `ror`, `lei`, `isni`, `opencorporates`)

### `GET /api/deployments.json`

Deployment records including:

- country
- ministry and government context
- project
- implementation partner
- confidence and source metadata

### `GET /api/relationships.json`

Directional relationship edges between entities such as:

- `funded_by`
- `integrates_with`
- `implements`
- `aligned_with`
- `governed_by`
- `maintained_by`
- `deployed_in`
- `used_by`
- `sponsored_by`
- `participates_in`

### `GET /api/map.geojson`

GeoJSON FeatureCollection for map rendering. Current output emphasizes organization locations and can be extended later for deployments and relationship overlays.

### `GET /api/graph.json`

Legacy graph-friendly node and edge data intended for relationship exploration and downstream
analysis. It remains for compatibility. It is **untyped** and omits standards; use
`/api/graph-v2.json` for new work.

### `GET /api/graph-v2.json`

Versioned typed graph built from the same Atlas snapshot as the HTML. Current `schema_version`:
`2.1.0`.

Contains:

- `graph_id`, `generated_at` and `source_snapshot` counts for the exact Atlas snapshot
- `method`: recorded-only relationship policy, predicate registry version, direction policy and
  evidence policy
- `predicates`: the controlled predicate registry (direction, expected endpoint kinds and evidence
  guidance)
- `nodes`: every project, organization and standard, with a stable `kind:id` key
- `edges`: recorded relationships only. Each edge has typed `sourceKey` / `targetKey`, predicate,
  direction, `directionReviewed`, `swapped`, evidence, confidence, strength and provenance. A
  relationship record may carry `source_kind` / `target_kind` (both or neither) and
  `direction_reviewed`; the builder treats those as authoritative and falls back to the reviewed
  override only for legacy untyped rows
- `isolates`: node keys with no recorded relationship. They are not deleted from `nodes`; the page
  hides them by default and lists them under “Needs research”
- `metadata_edges`: **derived** links from catalogue fields such as related projects, stewards,
  associated projects, listed partnerships, standards alignment and frameworks. They are a separate
  layer and do not prove integration, partnership, governance, conformance or compatibility
- `metadata_evidence`: deduplicated evidence records with field, raw value, source and retrieval
  date for every metadata edge
- `metadata_unresolved`: raw labels that were not mapped to a canonical entity
- `metadata_stats`: metadata edge, evidence and unresolved counts
- `issues`: ambiguous, dangling or invalid records that were excluded rather than guessed
- `stats`: entity, visible-node, edge, isolate, issue and component counts

The page and this API are checked for edge-id, visible-node and endpoint parity by
`npm run audit:graph-parity` during `npm run build`. The legacy `graph.json` remains available and
is not replaced.

### `GET /api/graph-capabilities.json`

Versioned taxonomy and capability mapping built from exact catalogue values.

Contains:

- `schema_version`, `taxonomyVersion`, `generated_at` and `source_snapshot`
- `themes`: sector themes, cross-cutting practices and GovStack building blocks
- `memberships`: theme memberships with field, raw value and evidence ids
- `evidence`: exact catalogue-value evidence records
- `matrix`: GovStack building-block matrix with `documented` / `not-mapped` states
- `counts`: unique project and organization counts per theme
- `members`: the project and organization IDs behind each theme count, for drill-downs
- `unmapped`: projects with no exact taxonomy match
- `stats`: taxonomy and mapping counts

`GET /api/graph-capabilities.csv` exports the matrix as CSV: one row per matrix project and one
column per building block.

### `GET /api/technologies.json`

Technology evidence aggregated from repository technical profiles. The file is valid when empty:
`technologies: []` means no profiles were collected, not that projects use no technology.

Contains:

- `schema_version`, `generated_at`
- `technologies`: stable technology id, display name, category, roles, projects, repositories,
  declared versions, evidence count, last observation and per-project uses
- `stats`: technology, project, repository, evidence and category counts

Each technology entry keeps runtime, development, testing, deployment and external-service roles
separate. A declared version is a repository declaration, not a deployed version. A technology's
presence is not a quality, security, accessibility or fitness-for-purpose assessment.

`GET /api/technologies.csv` exports one row per technology with id, name, category, roles, project
and repository counts, project names, declared versions, evidence count and last observation.

### `GET /api/technical-graph.json`

Typed technical graph derived from repository technical profiles. It is **separate** from the
recorded-relationship graph and its `relationships` data; an edge is evidence of a declaration, not
a partnership, integration or deployment claim.

Contains:

- `nodes`: project, technology and language nodes with stable IDs and labels
- `edges`: `project-uses-technology`, `project-uses-development-technology` and
  `project-has-language`, with role and evidence records
- `evidence`: repository URL, source path/URL, observation date, confidence, role and declared
  version
- `stats`: profiled projects, technologies, languages, edges, evidence items and unprofiled projects
- `method`: description, role separation and limitations

### `GET /api/technology-similarity.json`

Rarity-weighted cosine similarity between projects that have technical profiles.

Contains:

- `pairs`: project A/B, score, confidence, shared technologies with roles/weights, shared languages
  and repository coverage
- `method`: weighting, threshold and limitations
- `stats`: projects compared, pairs, high-confidence pairs and partial-coverage projects

Technologies are weighted by role (runtime 1.0, deployment 0.7, external 0.6, testing 0.5,
development 0.35, unknown 0.2); languages use 0.4. Weights are multiplied by inverse document
frequency. A high score is not a recommendation or interoperability claim. Unprofiled projects are
not evidence of absence, and partial coverage lowers confidence.

### `GET /api/projects.csv`

Flat project export for spreadsheet and procurement-style review workflows. The `project_types`
column lists the primary type and flags (`DPG`, `OHS`, `AIC`), separated by `; `.

Community Health columns are generated from the same assessment as the HTML and JSON:

- `community_health_version`, `community_health_coverage`, `community_health_snapshot`
- `activity_state`, `responsiveness_state`, `contributor_health_state`, `sustainability_state`,
  `governance_state`, `documentation_state`, `accessibility_state`, `adoption_state`
- `accessibility_assessment`, `accessibility_evidence_url`, `accessibility_display`
- `activity_score_state`, `sustainability_score_state`, `sustainability_score_coverage`
- `top_contributor_share`, `top_contributor_share_state`
- `openssf_scorecard`, `openssf_scorecard_state`
- `issue_closure_rate`, `issue_closure_numerator`, `issue_closure_denominator`,
  `issue_closure_sample_size`, `issue_closure_period`
- `median_issue_response_state`, `median_issue_response_display`,
  `median_issue_response_hours`, `median_issue_response_sample_size`,
  `median_issue_response_issues_sampled`, `median_issue_response_no_response`
- `stale_open_issue_count`, `stale_open_issue_state`, `stale_open_issue_display`
- `vulnerable_dependency_packages`, `vulnerable_dependency_display`,
  `vulnerable_dependency_state`, `sbom_package_count`
- `last_commit_date`, `measurement_window`

The legacy `accessibility_score` column remains for compatibility. Read `accessibility_state` and
`accessibility_display` instead: a project with no assessment has `not-assessed`, not a score of 0.

The last Open Health Stack scan, with what it flagged and added, is kept in the repository at
`data/processed/ohs-scan.json` (see [OHS_INTAKE.md](./OHS_INTAKE.md)).

### `GET /api/search-index.json`

Serialized Lunr.js search index used by the static frontend search experience. Project documents
include detected technology names when repository technical profiles exist, so a technology search
returns its projects; technology detail pages have their own explorer and JSON/CSV exports.

---

## Data Model

Primary schema definitions live in [src/lib/schema.ts](../src/lib/schema.ts).

Detailed schema reference:

- [docs/SCHEMA.md](./SCHEMA.md)

Important model characteristics:

- multi-dimensional maturity instead of one overall score
- provenance metadata for important fields
- a per-signal Community Health assessment (`community_health.assessment`) with state, source,
  retrieval date, method, confidence, sample information and limitations
- sampled issue response, stale open-issue counts, and SBOM + OSV vulnerable dependency packages,
  each with its own sample and limitations
- explicit standards and relationship support
- phase-one manual curation with room for later enrichment

---

## Example Usage

### JavaScript

```js
const response = await fetch("/api/projects.json");
const data = await response.json();
console.log(data.length);
```

### GeoJSON

```js
const response = await fetch("/api/map.geojson");
const geojson = await response.json();
```

### CSV

```bash
curl -O https://dpiatlas.example.org/api/projects.csv
```

---

## Compatibility and Stability

This API is static-first, not version-negotiated. Current dataset versioning is stored inside `atlas.json` as a metadata field.

Compatibility guidance:

- prefer tolerant readers
- treat new fields as additive
- do not assume ordering is stable
- use entity IDs rather than display names for joins
- read Community Health from `community_health.assessment` and the `*_state` CSV columns, not from
  legacy numeric fields
- do not treat `accessibility_score: 0` or `median_issue_response_hours: 0` as measured values;
  both are legacy placeholders. Use `state` and `display`.

### Deprecations

These fields are kept but are not authoritative:

| Field                         | Replacement                                                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| `accessibility_score`         | `community_health.assessment` accessibility signal (`state`, `display`, `accessibility`) |
| `accessibility_maturity`      | null unless an assessment exists                                                         |
| `median_issue_response_hours` | responsiveness `median_issue_response_hours` signal (`unavailable` without a sample)     |
| `contributor_diversity_index` | contributor-health signal (`not-measured` until a real method exists)                    |
| `ecosystem_score`             | adoption dimension, marked `in_community_health: false`                                  |
| `maturity_scores`             | refreshed derived scores, or curated scores with `maturity_scores_basis: "curated"`      |

### Community Health states

`measured`, `partial`, `not-measured`, `not-assessed`, `not-applicable`, `stale`, `conflicting`,
`unavailable`. A missing value is never zero. A stale snapshot shows its actual date. Conflicting
sources are shown as conflicting and are not averaged.

---

## Provenance

The Atlas distinguishes between:

- manual facts
- declared facts
- inferred facts
- scraped or API-derived facts

Consumers should use provenance metadata when making policy, procurement, or research claims from the dataset.

---

## Regeneration

Typical local workflow:

```bash
npm run ingest
npm run validate:data
npm run build
```

For CI-safe local runs that skip GitHub enrichment:

```bash
SKIP_GITHUB_ENRICHMENT=true npm run ingest
npm run validate:data
npm run build
```
