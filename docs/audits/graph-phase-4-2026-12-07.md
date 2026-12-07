# Graph Phase 4 — controlled taxonomy and capability matrix (2026-12-07)

Status: implemented. This phase adds a versioned taxonomy, a capability matrix and a public
capabilities API/CSV. It does not add similarity, complementarity or collaboration proposals.

## Taxonomy

Taxonomy version: **2026.12.0**.

- 17 sector themes
- 8 cross-cutting practices
- 12 GovStack building blocks
- **37 themes** in total

Membership is derived from exact catalogue values only: `dpi_domains`, `categories`,
`subcategories`, `tags` and `govstack_building_blocks`. There is no substring matching. Generic
values such as `Open Software`, `DPI` or `web` are not treated as sector themes.

Current mapping:

| Item                                    |      Count |
| --------------------------------------- | ---------: |
| Projects with at least one theme        | 185 of 288 |
| Projects with a GovStack building block |         17 |
| Theme memberships                       |        299 |
| Unmapped projects                       |        103 |
| Organizations with a rollup theme       |        184 |

Organization counts are rollups of explicitly associated or stewarded projects. They do not create
new organization-to-organization links.

## Sector counts

| Theme                              | Projects | Organizations |
| ---------------------------------- | -------: | ------------: |
| Digital health                     |       62 |            63 |
| Open data                          |       40 |            36 |
| Data collection                    |       38 |            42 |
| Interoperability and data exchange |       25 |            25 |
| Education                          |       24 |            23 |
| Government service delivery        |       14 |            20 |
| Workflow automation                |       11 |            13 |
| Digital identity                   |       10 |            12 |
| Payments and finance               |       10 |            11 |
| Social protection                  |        7 |            10 |
| Citizen communication              |        6 |             7 |
| Sovereign infrastructure           |        5 |             5 |
| Open government                    |        3 |             5 |
| Public procurement                 |        2 |             2 |
| Civil registration                 |        1 |             2 |
| Land administration                |        1 |             1 |
| Machine learning                   |        8 |             8 |

Counts overlap because a project can belong to more than one theme. They are unique project IDs, not
edges, and do not sum to 288.

## Cross-cutting practices

| Practice                  | Projects | Organizations |
| ------------------------- | -------: | ------------: |
| Accessibility practice    |        3 |             4 |
| Offline / low-bandwidth   |        1 |             1 |
| Security and supply chain |        1 |             1 |
| Procurement practice      |        2 |             2 |
| Sustainability practice   |        0 |             0 |
| Localization              |        0 |             0 |
| Open governance           |        0 |             0 |
| Data portability          |        0 |             0 |

These are explicit tags, not assessments. An accessibility tag is not a WCAG audit; a sustainability
tag is not a measured outcome. Missing tags are not evidence that a practice is absent.

## Capability matrix

The pilot matrix contains the **17 projects that list at least one GovStack building block**, with
one column per **12 building blocks**.

States are textual:

- **Mapped** — the project metadata lists the building block. This is not a compliance level,
  implementation test or procurement endorsement.
- **Not mapped** — the catalogue has no value. This is not evidence that the capability is absent.

The matrix is an HTML table with row headers and a caption. No state is conveyed by colour alone. It
is horizontally scrollable at narrow widths.

## API and exports

- `public/api/graph-capabilities.json` — schema version 1.0.0, taxonomy version, themes, memberships,
  evidence, matrix, counts, unmapped projects and stats.
- `public/api/graph-capabilities.csv` — one row per matrix project and one column per building block.
- `npm run audit:graph-parity` checks membership uniqueness, evidence references, matrix states, CSV
  row count and page/API counts.
- `npm run audit:graph-browser` checks matrix rows/columns, unmapped count, search and axe on the
  capabilities page.

## Verification

- `npm test` — 181 tests passed
- `npm run format`, `npm run lint`, `npm run check` — passed
- `npm run build` — 561 pages, graph/capabilities parity passed
- `npm run audit:axe` — 64 checks passed
- `npm run audit:graph-browser` — 18 checks passed

## Remaining

- The taxonomy is a reviewed starter, not a complete domain model. Sector aliases need ongoing
  review against real values.
- 103 projects remain unmapped; that is a metadata gap, not an inactivity finding.
- Cross-cutting practices have very low explicit-tag coverage. Do not bulk infer them from scores,
  names or `ACCESSIBILITY.md` presence.
- The matrix currently covers building blocks only. Standards/frameworks are in the Phase 3
  metadata layer; a separate standards matrix is still possible.
- Similarity, complementarity and collaboration proposals are later phases.
