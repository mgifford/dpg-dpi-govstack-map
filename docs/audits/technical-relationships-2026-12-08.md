# Technical relationships and similarity — Phase 6a (2026-12-08)

Status: **typed technical graph, rarity-weighted similarity, JSON APIs and similarity page
implemented**. The committed snapshot has no profiles, so both views show explicit collection-gap
states.

## Typed technical graph

`src/lib/technical-graph.ts` builds a separate layer from the recorded-relationship graph:

- nodes: project, technology and language;
- edge types: `project-uses-technology`, `project-uses-development-technology` and
  `project-has-language`;
- every edge carries role and evidence: repository URL, source path/URL, observation date,
  confidence, technology role and declared version.

Runtime and development/testing edges are separate. A technology used at runtime in one repository
and in development in another produces two role-specific edges, not one promoted edge. The graph
does not connect projects to each other; similarity handles project-to-project comparison. It never
claims a partnership, integration, conformance or deployment.

## Rarity-weighted similarity

`src/lib/technical-similarity.ts` compares projects with at least one profile:

- feature vector: controlled technologies plus languages;
- role weights: runtime 1.0, deployment 0.7, external service 0.6, testing 0.5, development 0.35,
  unknown 0.2; languages 0.4;
- inverse document frequency multiplies each feature weight, so a technology shared by many projects
  contributes less than a rare one;
- cosine similarity, rounded to three decimals;
- pairs below 0.15 or with no shared controlled feature are omitted;
- at most five neighbours per project;
- confidence: high when both projects have complete repository coverage, medium when coverage is
  partial, low otherwise.

The method deliberately does not infer absence from an unprofiled repository. A high score is a
discovery aid, not a recommendation, ranking, procurement signal or interoperability claim.

## APIs

`npm run generate:technical` now also writes:

- `public/api/technical-graph.json` with nodes, edges, evidence and stats;
- `public/api/technology-similarity.json` with pairs, shared features, coverage, method and stats.

The JSON uses snake_case for consistency. Empty arrays are valid and mean no profiles were collected.

## Similarity page

`/technologies/similarity/` shows project pairs with score, confidence, shared technologies, shared
languages and coverage. It explains the weighting and limitations, and has an explicit empty state
when fewer than two projects have profiles or no pair clears the threshold. It is linked from the
technology explorer and included in axe and browser checks.

## Fixture verification

A temporary Bebbo/Chamilo fixture produced:

- 2 projects, 8 technologies, 4 languages, 16 technical edges;
- one Bebbo–Chamilo pair at score 0.273, high confidence;
- shared Symfony and PHPUnit, shared JavaScript and PHP;
- coverage 2/2 for Bebbo and 1/1 for Chamilo;
- axe 0 violations on the similarity page;
- empty states verified after removing the fixture.

No fixture data is committed.

## Current live state

The APIs contain empty arrays and the pages show collection-gap states because GitHub collection
returns 403 rate limit exceeded without a token. This is not evidence that projects are unrelated or
use no technology.

## Next

- Collect live profiles with `GITHUB_TOKEN`, regenerate, and inspect the real similarity pairs for
  false positives and coverage effects.
- Phase 7–8: accessibility review and acceptance evidence for the technical views.
