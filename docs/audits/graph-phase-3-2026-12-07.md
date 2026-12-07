# Graph Phase 3 — metadata relationships and evidence store (2026-12-07)

Status: implemented. This phase derives a separate metadata layer from existing catalogue fields and
adds a deduplicated evidence store. See [Graph Phase 4](graph-phase-4-2026-12-07.md) for the
versioned taxonomy and capability matrix. It does not add similarity or collaboration proposals.
Metadata links are not drawn in the recorded-relationship canvas.

## What was derived

| Field                                 | Derived predicate                               | Edges |
| ------------------------------------- | ----------------------------------------------- | ----: |
| Project `related_projects`            | `related_in_metadata` (symmetric, deduplicated) |    61 |
| Project `steward_organizations`       | `has_steward` (directed)                        |   278 |
| Organization `associated_projects`    | `associated_with_project` (directed)            |   307 |
| Organization `partnerships`           | `listed_partnership` (symmetric, deduplicated)  |    19 |
| Standard `steward_organizations`      | `standard_stewarded_by` (directed)              |    10 |
| Standard `related_projects`           | `standard_related_to_project` (directed)        |    27 |
| Project `standards_alignment`         | `lists_standard_alignment` (exact alias only)   |    40 |
| Project `interoperability_frameworks` | `lists_framework` (exact alias only)            |    14 |

Total: **756 metadata edges** and **777 evidence records**.

Every edge keeps the source field, raw value, evidence id, snapshot date and a note. Symmetric
related-project and partnership records are deduplicated; both directions' evidence records are
retained.

## Evidence store

`public/api/graph-v2.json` now includes:

- `metadata_edges` — derived edges with `layer: "metadata"`, `fields`, `rawValues`, `evidenceIds`
  and `asserted_by`;
- `metadata_evidence` — deduplicated records with entity kind, entity id, field, raw value, source
  (`data/processed/atlas.json`), retrieval date and derivation note;
- `metadata_unresolved` — raw labels that were not mapped to a canonical entity;
- `metadata_stats` — edge/evidence/unresolved counts and counts by predicate;
- `method.metadata_policy` — the rule that metadata links do not prove integration, partnership,
  governance, conformance or compatibility.

The graph API schema version is now `2.1.0`. Recorded edges remain separate and unchanged.

## Standards mappings

Only exact normalized aliases are mapped. The current aliases cover:

`FHIR`, `WCAG 2.2`, `DCAT`, `ISO 20022`, `openEHR`, `OpenHIE`, `UN SDGs`, `W3C DID`,
`Privacy Principles` and `Web Sustainability Guidelines`.

Examples:

- 40 project→standard `lists_standard_alignment` edges (FHIR, DCAT, ISO 20022, WCAG 2.2, etc.).
- 14 project→standard `lists_framework` edges (OpenHIE, DCAT).
- 27 standard→project `standard_related_to_project` edges from the standard records.
- 10 standard→organization `standard_stewarded_by` edges.

Unresolved labels are reported, not guessed. There are **1,359 unresolved label occurrences**. The
largest are generic technology terms such as `HTTPS` (89), `JSON` (89), `HTML` (72), `CSS` (66),
`CSV` (66) and `OpenAPI` (66). These are useful search terms but are not standards records and must
not be turned into arbitrary standard edges.

## Page and API

- The graph page has a separate **Metadata links** section with predicate counts, up to five
  examples per predicate, top unresolved labels and a link to the full API.
- The 756 metadata links are **not** drawn in the recorded-relationship canvas.
- `npm run audit:graph-parity` checks metadata edge uniqueness, evidence references, endpoint
  resolution, separation from recorded edges and page/API count parity.
- `npm run audit:graph-browser` checks the page metadata count against graph-v2.

## Verification

- `npm test` — 175 tests passed
- `npm run format`, `npm run lint`, `npm run check` — passed
- `npm run build` — 560 pages, graph parity passed
- `npm run audit:axe` — 60 checks passed
- `npm run audit:graph-browser` — 13 checks passed

## Remaining

- GovStack building blocks are not yet entities; controlled building-block and capability mappings
  are Phase 4.
- 18 recorded directional edges still need record-level direction review.
- 1,359 metadata label occurrences remain unresolved. They are searchable in the API, not mapped.
- Structured evidence for recorded relationships is still prose without source URL/retrieval date.
- No similarity, complementarity, capability matrix or collaboration proposals are implemented.
