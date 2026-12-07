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
| `deployments`   | `Deployment[]`      | Known country deployments                  |
| `repositories`  | `Repository[]`      | Raw GitHub repository metadata snapshots   |
| `relationships` | `Relationship[]`    | Directional relationships between entities |

---

## Project

| Field                         | Type                                                     | Description                                           |
| ----------------------------- | -------------------------------------------------------- | ----------------------------------------------------- |
| `id`                          | `string`                                                 | Unique slug identifier                                |
| `name`                        | `string`                                                 | Display name                                          |
| `description`                 | `string`                                                 | Plain-text description                                |
| `category`                    | `string`                                                 | Primary category (e.g., "Digital Identity", "Health") |
| `subcategory`                 | `string`                                                 | Secondary category                                    |
| `project_type`                | `string`                                                 | e.g., "DPG", "GovTech", "Civic Tech"                  |
| `project_types`               | `string[]`                                               | Primary type plus flags, e.g. "DPG", "OHS" (below)    |
| `tags`                        | `string[]`                                               | Free-form tags                                        |
| `website`                     | `string`                                                 | Official website URL                                  |
| `project_page`                | `string`                                                 | Registry page URL (e.g., DPG registry entry)          |
| `repository_urls`             | `string[]`                                               | Source code repositories                              |
| `documentation_urls`          | `string[]`                                               | Documentation sites                                   |
| `licenses`                    | `string[]`                                               | SPDX license identifiers                              |
| `governance_model`            | `string`                                                 | e.g., "foundation", "academic", "community"           |
| `funding_model`               | `string`                                                 | e.g., "grant", "government", "mixed"                  |
| `standards_alignment`         | `string[]`                                               | Aligned standards (e.g., "FHIR", "W3C DID")           |
| `interoperability_frameworks` | `string[]`                                               | Frameworks (e.g., "GovStack", "G2P Connect")          |
| `deployment_countries`        | `string[]`                                               | Countries where deployed                              |
| `steward_organizations`       | `string[]`                                               | Primary stewards                                      |
| `maintainers`                 | `string[]`                                               | Named maintainer groups                               |
| `related_projects`            | `string[]`                                               | IDs of related projects                               |
| `sdgs`                        | `string[]`                                               | Aligned SDGs (e.g., "SDG-3")                          |
| `dpi_domains`                 | `string[]`                                               | DPI domains (e.g., "digital-identity", "health")      |
| `maturity_level`              | `emerging \| growing \| mature \| stagnant \| abandoned` | Computed from scores                                  |
| `sustainability_score`        | `number` (0–100)                                         | Community and governance sustainability               |
| `activity_score`              | `number` (0–100)                                         | Development activity level                            |
| `ecosystem_score`             | `number` (0–100)                                         | Ecosystem engagement breadth                          |
| `accessibility_score`         | `number` (0–100)                                         | Known accessibility maturity                          |
| `community_health`            | `CommunityHealth`                                        | Detailed health metrics (see below)                   |
| `last_updated`                | `string` (ISO 8601)                                      | Last data refresh                                     |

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

| Field                         | Type                    | Description                                                                                                        |
| ----------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `commits_last_12_months`      | `number`                | Total commits in last 12 months                                                                                    |
| `contributors_last_12_months` | `number`                | Authors with a commit in the last 12 months                                                                        |
| `issue_closure_rate`          | `number \| null` (0–1)  | closed / (open + closed); null not measured                                                                        |
| `median_issue_response_hours` | `number`                | Median hours to first response                                                                                     |
| `releases_last_12_months`     | `number`                | Tagged releases                                                                                                    |
| `contributor_diversity_index` | `number` (0–1)          | Concentration index (1 = fully distributed)                                                                        |
| `governance_maturity`         | `number` (0–100)        | Governance docs, processes                                                                                         |
| `documentation_quality`       | `number` (0–100)        | Breadth and freshness of docs                                                                                      |
| `onboarding_quality`          | `number` (0–100)        | Contributing guides, good-first-issues                                                                             |
| `dependency_freshness`        | `number` (0–100)        | Up-to-date dependencies                                                                                            |
| `security_advisories_open`    | `number \| null`        | Open security advisories; null when not measured. No public API lists them, so only curated records carry a number |
| `openssf_scorecard`           | `number \| null` (0–10) | OpenSSF Scorecard result                                                                                           |

---

## Organization

| Field                 | Type                                   | Description                                         |
| --------------------- | -------------------------------------- | --------------------------------------------------- |
| `id`                  | `string`                               | Unique slug                                         |
| `name`                | `string`                               | Display name                                        |
| `type`                | `string`                               | e.g., "academic", "ngo", "foundation", "government" |
| `website`             | `string`                               | Website URL                                         |
| `country`             | `string`                               | HQ country                                          |
| `city`                | `string`                               | HQ city                                             |
| `coordinates`         | `{ lat: number, lon: number } \| null` | Geographic coordinates                              |
| `associated_projects` | `string[]`                             | Project IDs                                         |
| `partnerships`        | `string[]`                             | Partner org IDs                                     |
| `funders`             | `string[]`                             | Funder org IDs                                      |
| `staff`               | `string[]`                             | Person IDs                                          |
| `github_org`          | `string`                               | GitHub organization slug                            |
| `linkedin`            | `string`                               | LinkedIn URL                                        |
| `governance_role`     | `string`                               | e.g., "steward", "funder", "implementer"            |

---

## Deployment

| Field                    | Type                                    | Description                              |
| ------------------------ | --------------------------------------- | ---------------------------------------- |
| `country`                | `string`                                | Country name                             |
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

| Field                     | Type                   | Description                                                                                                                                                                                            |
| ------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `platform`                | `"github" \| "gitlab"` | GitHub, or GitLab and compatible forges                                                                                                                                                                |
| `url`                     | `string`               | Repository URL                                                                                                                                                                                         |
| `stars`                   | `number`               | Star count                                                                                                                                                                                             |
| `forks`                   | `number`               | Fork count                                                                                                                                                                                             |
| `watchers`                | `number`               | Watcher count                                                                                                                                                                                          |
| `contributors`            | `number`               | Contributors with an account, all time; read up to 500, so larger counts are a lower bound                                                                                                             |
| `open_issues`             | `number`               | Open issues, without pull requests when read from GitHub GraphQL or GitLab issue statistics; otherwise GitHub's REST count, which includes open pull requests                                          |
| `closed_issues`           | `number`               | Closed issues; 0 when not read (GitHub needs a token)                                                                                                                                                  |
| `releases`                | `number`               | Recent releases                                                                                                                                                                                        |
| `latest_release`          | `string \| null`       | Latest release tag                                                                                                                                                                                     |
| `latest_commit`           | `string \| null`       | Latest push date (ISO 8601)                                                                                                                                                                            |
| `commit_frequency`        | `number`               | Average commits per week                                                                                                                                                                               |
| `bus_factor`              | `number`               | Estimated bus factor                                                                                                                                                                                   |
| `governance_files`        | `string[]`             | Community health files, `ACCESSIBILITY.md` included, found at the root, `.github/` or `.gitlab/`, or `docs/`, in any letter case and with any common text extension; `PUBLICCODE.YML` at the root only |
| `code_of_conduct`         | `boolean`              | Has a code of conduct file                                                                                                                                                                             |
| `contributing_guidelines` | `boolean`              | Has a contributing guide or `publiccode.yml`                                                                                                                                                           |
| `security_policy`         | `boolean`              | Has a security policy file                                                                                                                                                                             |
| `accessibility_file`      | `boolean \| null`      | Has `ACCESSIBILITY.md` at the root, `.github/` or `.gitlab/`, or `docs/`; null when not read                                                                                                           |
| `docs_folder`             | `boolean \| null`      | Has a `docs/`, `documentation/` or `doc/` folder at the root, in any letter case; null when not read                                                                                                   |
| `archived`                | `boolean \| null`      | Archived (read-only) on the forge; null when not read. An archived repository is not scored                                                                                                            |
| `release_downloads`       | `number \| null`       | Downloads of the files attached to the 10 latest GitHub releases; null on GitLab or when not read                                                                                                      |
| `release_assets`          | `number \| null`       | How many files those releases attach, to tell "no release files" from "none downloaded"; null on GitLab or when not read                                                                               |

---

## Relationship

| Field      | Type               | Description                       |
| ---------- | ------------------ | --------------------------------- |
| `source`   | `string`           | Source entity ID (project or org) |
| `target`   | `string`           | Target entity ID (project or org) |
| `type`     | `RelationshipType` | Relationship type (see below)     |
| `strength` | `number` (0–1)     | Relationship strength             |
| `evidence` | `string`           | Source or description             |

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
