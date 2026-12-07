# Graph Phase 2 — versioned graph API and page parity (2026-12-07)

Status: implemented. This phase adds a versioned typed graph API and makes the page and API prove
they use the same snapshot. See [Graph Phase 3](graph-phase-3-2026-12-07.md) for the metadata layer
and evidence store. It does not add similarity, capability matrices or collaboration proposals.

## Delivered

### `public/api/graph-v2.json`

- `schema_version: "2.0.0"`, stable `graph_id`, `generated_at` and `source_snapshot` counts.
- 557 typed nodes (288 projects, 259 organizations, 10 standards).
- 76 recorded edges. No similarity or inferred edges.
- 491 isolate keys, kept in `nodes` and listed separately.
- `issues` for ambiguous, dangling or invalid records (0 in the current snapshot).
- Predicate registry, direction policy and evidence policy.
- Each edge has typed `sourceKey` / `targetKey`, predicate description, `directionReviewed`,
  `swapped`, evidence, confidence, strength and provenance.

The legacy `public/api/graph.json` is unchanged and remains available for existing consumers. It is
still untyped and omits standards.

### Deterministic build integration

- `npm run graph:generate` writes `graph-v2.json` from `data/processed/atlas.json`.
- `npm run build` now runs `validate:data`, `graph:generate`, `astro build`, then
  `audit:graph-parity`.
- The monthly `generateDatasets()` path also writes `graph-v2.json` from the same prepared snapshot.

### Page/API parity

`npm run audit:graph-parity` checks:

- graph-v2 schema, graph id and snapshot counts;
- unique node keys and edge ids;
- every edge endpoint exists;
- standards are present;
- stats and isolate count agree;
- the built `/graph/` page embeds the same edge ids, visible nodes and endpoints as graph-v2;
- the page shows the snapshot date;
- the legacy graph API still has all recorded edges and remains untyped;
- graph-v2 matches a fresh build of the atlas.

`npm run audit:graph-browser` also fetches graph-v2 in the browser and checks that the page and API
have the same 76 edges and that standards are present.

The current payload is 231 KB for graph-v2. The page embeds only 66 visible nodes and 76 edges; the
491 isolates are rendered as searchable HTML, not canvas nodes.

## Verification

- `npm test` — 169 tests passed, including 4 graph-v2 serialization tests
- `npm run format`, `npm run lint`, `npm run check` — passed
- `npm run build` — 560 pages, graph parity passed
- `npm run audit:axe` — 60 checks passed
- `npm run audit:graph-browser` — 11 checks passed

## Remaining

- 18 directed edges still need record-level direction review.
- Curated YAML still uses legacy untyped rows plus reviewed overrides; the schema supports explicit
  `source_kind`, `target_kind` and `direction_reviewed` for new records, but the bulk migration is
  not done.
- Evidence is still prose without a structured source URL, retrieval date or evidence type.
- 491 entities remain unmapped. The API exposes them; it does not invent relationships for them.
- Similarity, complementarity, capability matrices and collaboration proposals are later phases.
