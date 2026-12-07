# Graph Phase 1 — identity, predicates and keyboard repair (2026-12-07)

Status: implemented. This is the first repair layer from the graph collaboration-discovery brief.
See [Graph Phase 2](graph-phase-2-2026-12-07.md) for the versioned graph API and page parity. It does
not add similarity, capability matrices or collaboration proposals.

## Before and after

| Item                                              |                              Before |                                      After |
| ------------------------------------------------- | ----------------------------------: | -----------------------------------------: |
| Raw relationships                                 |                                  76 |                                         76 |
| Relationships resolving to one kind at each end   |                                  61 |                                         76 |
| Ambiguous relationship endpoints                  |                                  15 |                                          0 |
| Raw self-loops left unresolved                    |                                   4 |                                          0 |
| Visible graph entities                            | 557 (all nodes, including isolates) |                      66 connected entities |
| Isolated entities drawn in the canvas             |                                 502 | 0 (491 remain listed under Needs research) |
| Graph issues                                      |                                   — |                                          0 |
| Relationships with reviewed direction             |                                   — |                                         58 |
| Relationships drawn with “direction not reviewed” |                                   — |                                         18 |
| Standards in the page graph                       |                                  10 |                                         10 |
| Standards in the legacy graph API                 |                                   0 |                                0 (Phase 2) |

The visible-node count is lower than 66 in the baseline because the old page drew every entity. It
is higher than the baseline’s 55 typed nodes because the reviewed overrides resolve 15 relationships
that were previously ambiguous.

## What changed

### Typed graph builder

- `src/lib/graph/types.ts` defines typed entities, edges, predicates, issues and stats.
- `src/lib/graph/predicates.ts` is a controlled registry with predicate direction, expected endpoint
  kinds and evidence guidance.
- `src/lib/graph/identity.ts` contains 39 reviewed legacy overrides keyed by the raw
  `source|predicate|target` tuple. It does not use a global ID precedence rule.
- `src/lib/graph/build.ts` resolves endpoints, applies reviewed overrides, excludes unresolved
  records and returns isolates separately.

### Relationship repairs

- **25 stewardship/maintenance records** that were recorded organisation → project are now drawn
  project → organisation, matching the evidence. Examples: Drupal Association, Mojaloop Foundation,
  University of Oslo, NIIS, and the OpenCRVS/KoboToolbox/OpenFn/Prozorro self-loops.
- **Project/organization ID collisions** are separated explicitly. A raw ID can produce
  `project:opencrvs` and `organization:opencrvs` without guessing.
- **Project/project and project/standard collisions** are resolved for MOSIP/OpenSPP,
  Mojaloop/OpenSPP, OpenG2P/OpenSPP, KoboToolbox/ODK, Prozorro.Sale/X-Road, Bahmni/OpenMRS,
  OpenFn/OpenSRP, Bahmni/OpenHIE and OpenFn/OpenHIE.
- **Direction review:** 58 edges are marked direction-reviewed. The remaining 18 directed edges are
  dashed in the canvas and labelled “direction not reviewed” in the list; they do not get an
  authoritative arrow.

### Accessibility and discovery

- The Tab trap in the Cytoscape canvas is removed. Tab and Shift+Tab leave the graph.
- The skip link now opens the visible relationship list and moves focus to its heading.
- The relationship list shows predicate description, direction status, evidence, and curator
  confidence. It states that confidence and strength are not probabilities.
- Isolated entities are hidden from the canvas and listed in a searchable “Needs research” section;
  they are never deleted.
- The graph page states that it shows recorded relationships only, not similarity or partnership.

### Validation

- `tests/graph.test.ts` covers collision separation, reviewed swaps, ambiguous/dangling exclusion,
  direction-review state, symmetric predicates, isolates and stats.
- `scripts/audit/graph-browser.mjs` checks the built page: connected-node count, edge/list parity,
  isolate list, Tab exit, list focus, skip link, search filtering and axe.

## Unresolved

- The legacy `public/api/graph.json` still omits standards and lacks typed endpoints. A versioned
  `graph-v2.json` and page/API parity check are Phase 2.
- 18 directed edges still need record-level direction review.
- The relationship schema now accepts `source_kind`, `target_kind` and `direction_reviewed`, but the
  curated YAML still uses the legacy untyped rows plus reviewed overrides. A migration is Phase 2.
- Evidence is still prose without structured source URL, retrieval date or evidence type.
- 491 entities remain unmapped. That is a data gap; this phase makes it visible and searchable, not
  smaller.
- No similarity, complementarity, capability matrix or collaboration proposals are implemented.

## Reproduce

```bash
npm run audit:graph
npm run build
npm run audit:graph-browser
```

The browser audit expects the preview server at `AUDIT_BASE_URL` (the same default as the axe
script).
