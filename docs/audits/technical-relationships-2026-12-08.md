# Technical relationships and similarity — Phase 6a (2026-12-08)

Status: **typed technical graph, rarity-weighted similarity, JSON APIs and similarity page
implemented with live Bebbo/Chamilo profiles**.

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

## Live verification

The committed live profiles produce:

- 2 projects, 10 technologies, 20 languages, 41 technical edges and 51 evidence records;
- one Bebbo–Chamilo pair at **0.231**, high confidence;
- shared technologies: GitHub Actions, PHPUnit and TypeScript;
- shared languages: CSS, HTML, Java, JavaScript, PHP, Shell, Twig and TypeScript;
- coverage 2/2 for Bebbo and 1/1 for Chamilo;
- axe 0 violations on the similarity page at 1280/320 in light and dark.

The pair is driven by shared CI, testing and language evidence, not by a domain relationship. That
is a useful limitation to inspect before treating a high score as meaningful: the similarity is a
discovery aid, not a claim that the projects are interchangeable or interoperable. The empty state
remains for snapshots with no profiles or no pairs above the threshold.

## Current live state

Three of 186 repository records have profiles. The other 183 are unprofiled and do not contribute
edges or pairs. They are not evidence of absence.

## Next

- Extend profiles to the remaining repositories with a bounded token-backed run.
- Review the live pair for false positives and add domain-relevant rules where the evidence supports
  them.
- Phase 7–8 are recorded in the accessibility and acceptance reports.
