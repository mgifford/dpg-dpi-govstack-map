# Graph baseline audit — 2026-12-07

Status: **Phase 0 only**. This is a measurement and migration baseline for the collaboration
discovery work. No graph data, predicates or page behaviour were changed. See
[Graph Phase 1](graph-phase-1-2026-12-07.md) for the first repair layer.

Reproduce:

```bash
npm run audit:graph
```

Machine-readable output: `data/processed/graph-diagnostics.json`.

`npm run audit:graph` reports the **raw** records. The typed graph builder resolves many of these
through reviewed overrides (Phase 1). The report now includes a `resolved` section so the raw counts
are not mistaken for what the page or `graph-v2.json` actually draws.

## Snapshot

| Item                                              |   Count |
| ------------------------------------------------- | ------: |
| Projects                                          |     288 |
| Organizations                                     |     259 |
| Standards                                         |      10 |
| Relationships                                     |      76 |
| Page nodes (projects + organizations + standards) |     557 |
| `public/api/graph.json` nodes                     |     547 |
| `public/api/graph.json` edges                     |      76 |
| Atlas JSON size                                   | 11.7 MB |
| Graph JSON size                                   |  113 KB |

The page includes standards; the graph API does not. The two views already disagree on what the
graph is.

## Identity

The current dataset has **14 raw IDs shared by more than one entity kind**, not the four named in the
brief:

`avyantra-health-technologies`, `bahmni`, `bisa-health`, `boxtribute`, `code-your-future`, `crosscut`,
`farmos`, `govdirectory`, `kobotoolbox`, `open-food-facts`, `opencrvs`, `openfn`, `openspp`,
`prozorro-sale`.

Consequences:

- **15 relationships have an ambiguous endpoint kind.** Examples include `mosip → openspp`
  (`integrates_with`), `bahmni → openmrs` (`implements`), and `kobotoolbox → odk`
  (`aligned_with`). The current graph silently picks the first matching label when rendering.
- **4 relationships are raw self-loops**: `opencrvs`, `kobotoolbox`, `openfn` and
  `prozorro-sale` each have a `governed_by` edge whose source and target are the same raw ID. They
  are probably intended as organisation → project edges, but the raw ID cannot say which side is
  which.
- **24 directional predicates are recorded organisation → project** (`governed_by`,
  `maintained_by`, etc.). Some are legitimate if the predicate registry defines that direction;
  many look like the source and target are reversed. This needs record-level review, not a global
  reverse rule.
- **0 endpoints are dangling** against the raw ID sets. The problem is ambiguity, not missing
  records.
- Only **61 relationships resolve to one kind at each end**. The other 15 cannot be drawn without a
  guess.

## Graph structure

Using only the 61 uniquely typed edges:

| Item                               |      Count |
| ---------------------------------- | ---------: |
| Valid typed edges                  |         61 |
| Nodes with at least one valid edge |         55 |
| Isolated entities                  |        502 |
| Isolated projects                  | 260 of 288 |
| Isolated organizations             | 235 of 259 |
| Isolated standards                 |    7 of 10 |
| Connected components               |        506 |
| Largest component                  |   43 nodes |
| Median degree                      |          2 |
| 90th-percentile degree             |          4 |
| Maximum degree                     |         11 |
| Duplicate edges                    |          0 |

The default visual graph currently draws all 557 page nodes, including 502 isolates. That is the
main reason it looks like a hairball while carrying very little relationship information.

## Predicates

| Predicate         | Count |
| ----------------- | ----: |
| `governed_by`     |    24 |
| `aligned_with`    |    22 |
| `participates_in` |    12 |
| `integrates_with` |    11 |
| `maintained_by`   |     5 |
| `implements`      |     2 |

42 of the valid edges use predicates we currently treat as directional; 19 are symmetric or
unreviewed. There is no predicate registry that says which are directional, transitive,
symmetric, inverse, expected endpoint kinds, or allowed evidence types. `aligned_with` and
`integrates_with` are especially easy to confuse: one is a broad alignment claim, the other implies
actual integration. The current UI renders both as the same arrow.

## Evidence quality

| Item                                   |                                           Count |
| -------------------------------------- | ----------------------------------------------: |
| Valid edges with free-text evidence    |                                              61 |
| Valid edges with structured provenance |                                               0 |
| Edges with confidence values           | 61 (values look numeric but have no derivation) |
| Edges with strength values             |     61 (shown as a percentage without a method) |

The relationships have evidence prose, but no source URL, retrieval date, evidence type, reviewer,
review date, or derivation rule. `confidence` and `strength` are two different numbers shown to
users without explaining what either means. The current UI shows `strength` as a percentage, which
implies precision the data does not support.

## Metadata available for thematic work

| Field                    | Projects with a non-empty value |
| ------------------------ | ------------------------------: |
| Categories               |                             288 |
| Tags                     |                             286 |
| Standards alignment      |                             271 |
| Deployment countries     |                             246 |
| Steward organizations    |                             277 |
| DPI domains              |                              34 |
| Related projects         |                              34 |
| GovStack building blocks |                              17 |

Only 34 projects have a DPI domain, and only 17 have a GovStack building block. Any similarity or
capability matrix must show coverage explicitly and must not treat missing metadata as absence of a
capability.

Top category values are dominated by generic registry categories: `Open Software` (192), `Open Data`
(30), `Open Content` (20). Tags are dominated by `web` (136), `backend` (53), `healthcare` (49).
Standards alignment is dominated by transport/format terms: `HTTPS` (89), `JSON` (89), `HTML` (72),
`CSS` (66), `CSV` (66), `OpenAPI` (66), `REST` (55). These are not capability statements and need a
controlled functional vocabulary before they can support collaboration discovery.

## Accessibility and current page behaviour

The baseline code confirms several issues from the brief:

- **Tab is trapped in the canvas.** The Cytoscape key handler intercepts `Tab` and wraps to the next
  node, so keyboard users cannot leave the graph with Tab. This is a WCAG 2.1.2 failure.
- **The skip link points at a hidden panel.** `Skip graph — go to relationship list` targets
  `#graph-list-view`, which sits inside the hidden list tab panel. It does not move focus to a
  visible list.
- **All nodes are drawn by default.** 502 isolates and 557 nodes make the graph both visually and
  cognitively unhelpful. There is no “needs research” view for unmapped entities.
- **The list view is a raw table** with no evidence, confidence, predicate definition, direction,
  source, date, limitations or link to the entity. It is a fallback, not an equivalent discovery
  surface.
- **No URL state.** A selected node, filter or layer cannot be bookmarked or shared.
- **No standards in the API.** The graph API omits all 10 standards while the page renders them.
- **No page/API parity test.** The two node models and edge sets are not checked against each other.

## What must happen before similarity or opportunities

Do not build thematic similarity, capability matrices or collaboration proposals on the current
relationship set. The identity and predicate layer has to be fixed first, or every derived edge will
inherit the ambiguity.

### Phase 1 backlog

1. Add explicit `source_kind` / `target_kind` to new relationship records, with a migration status
   for legacy rows.
2. Resolve the 14 raw ID collisions through record-level review. Do not use a global precedence rule.
3. Review the 4 raw self-loops and 24 organisation → project directional records.
4. Add a predicate registry: direction, symmetry/transitivity, expected endpoint kinds, evidence
   type, and whether it can support a similarity or complementarity edge.
5. Hide isolates by default and add a searchable “Needs research” list. Never delete unmapped
   entities.
6. Fix Tab/Shift+Tab so focus leaves the canvas; make the skip link target a visible list; restore
   focus when switching views.
7. Make the list view show evidence, confidence meaning, predicate definition, source and date.
8. Add standards to the graph API or document their absence in a versioned `graph-v2` contract.
9. Add graph/API/page parity checks before drawing anything.

### Phase 2 prerequisites

- One shared graph builder used by the page, list, API and future matrix.
- A versioned `graph-v2.json` with a manifest, snapshot ID and edge evidence references.
- Bounded candidates: no more than five per project, with coverage and generic-term caps.
- Payload and render budgets measured before adding derived edges.

## Phase 0 conclusion

The Atlas has a rich catalogue but a thin, ambiguous relationship graph. Most of the current visual
complexity comes from 502 isolated nodes, not from 61 usable edges. The next work is identity,
predicate and accessibility repair before any new inference layer. This baseline is deliberately
unflattering; it is the evidence the later phases need.
