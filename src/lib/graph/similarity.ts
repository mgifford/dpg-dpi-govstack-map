import type { AtlasDataset } from "../schema.js";
import { buildMetadataGraph } from "./metadata.js";
import { buildTaxonomy } from "./taxonomy.js";

/**
 * Deterministic thematic similarity for Phase 5.
 *
 * This is a DIAGNOSTIC baseline, not a published similarity label. It compares explicit catalogue
 * terms, records the shared terms behind every candidate, and caps the public-facing list per
 * project while retaining the uncapped pairs for review. It does not use embeddings, inferred
 * categories, repository activity or free-text descriptions.
 */

export type SimilarityTermKind =
  | "theme"
  | "standard"
  | "domain"
  | "category"
  | "subcategory"
  | "tag";

export type SimilarityLabel = "strong" | "moderate" | "weak";

export interface SimilarityCandidate {
  sourceId: string;
  targetId: string;
  sourceName: string;
  targetName: string;
  label: SimilarityLabel;
  jaccard: number;
  coverage: number;
  sharedTermCount: number;
  smallerTermCount: number;
  specificSharedTermCount: number;
  sharedTerms: string[];
  specificSharedTerms: string[];
  recordedRelationship: boolean;
}

export interface SimilarityReport {
  schema_version: string;
  generated_at: string;
  method: {
    term_sources: string[];
    generic_policy: string;
    similarity: string;
    thresholds: {
      min_shared_terms: number;
      min_jaccard: number;
      min_coverage: number;
      min_specific_shared_terms: number;
      max_candidates_per_project: number;
    };
    label_policy: string;
    publication_policy: string;
  };
  terms: {
    unique: number;
    specific: number;
    excluded_generic: string[];
    top: { term: string; kind: SimilarityTermKind; count: number }[];
  };
  projects: {
    total: number;
    with_terms: number;
    with_specific_terms: number;
    without_terms: number;
  };
  pairs: {
    evaluated: number;
    passing: number;
    capped: number;
    by_label: Record<SimilarityLabel, number>;
    with_recorded_relationship: number;
  };
  candidates: {
    per_project: Record<string, SimilarityCandidate[]>;
    all_pairs: SimilarityCandidate[];
  };
  sample: Record<SimilarityLabel, SimilarityCandidate[]>;
}

export interface SimilarityOptions {
  maxCandidatesPerProject?: number;
  minSharedTerms?: number;
  minJaccard?: number;
  minCoverage?: number;
  minSpecificSharedTerms?: number;
}

const TERM_SOURCES = [
  "taxonomy themes (sector, cross-cutting practice and building block)",
  "exact standards and framework aliases from the metadata layer",
  "dpi_domains",
  "categories",
  "subcategories",
  "tags"
];

/**
 * Registry-style values that describe distribution channels, transport formats or generic
 * catalogue categories rather than a project's function. Keeping this list explicit means the
 * exclusion is reviewable; document-frequency is also used as a second filter for raw values.
 */
const GENERIC_TERMS = new Set(
  [
    "open software",
    "open source",
    "open source software",
    "open data",
    "open content",
    "software",
    "web",
    "backend",
    "frontend",
    "api",
    "apis",
    "rest",
    "rest api",
    "https",
    "http",
    "json",
    "html",
    "css",
    "csv",
    "openapi",
    "database",
    "databases",
    "mobile",
    "desktop",
    "library",
    "libraries",
    "cloud service",
    "data portal",
    "data catalogue",
    "data catalog",
    "digital public infrastructure",
    "digital public good",
    "digital public goods",
    "dpi",
    "dpg",
    "government",
    "public sector"
  ].map(normaliseValue)
);

const MAX_RAW_DOCUMENT_FREQUENCY = 0.4;

const SPECIFIC_KINDS = new Set<SimilarityTermKind>(["theme", "standard", "domain"]);

function normaliseValue(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function termKey(kind: SimilarityTermKind, value: string): string {
  return `${kind}:${normaliseValue(value)}`;
}

function termKindOf(key: string): SimilarityTermKind {
  return key.slice(0, key.indexOf(":")) as SimilarityTermKind;
}

function termValueOf(key: string): string {
  return key.slice(key.indexOf(":") + 1);
}

function splitValues(values: string[]): string[] {
  return values.flatMap((value) =>
    value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
  );
}

function isSpecificTerm(key: string): boolean {
  return SPECIFIC_KINDS.has(termKindOf(key));
}

function compareCandidates(left: SimilarityCandidate, right: SimilarityCandidate): number {
  return (
    right.jaccard - left.jaccard ||
    right.coverage - left.coverage ||
    right.specificSharedTermCount - left.specificSharedTermCount ||
    left.sourceId.localeCompare(right.sourceId) ||
    left.targetId.localeCompare(right.targetId)
  );
}

function labelFor(
  sharedTermCount: number,
  smallerTermCount: number,
  jaccard: number,
  coverage: number,
  specificSharedTermCount: number
): SimilarityLabel {
  // Two identical sparse term sets (for example only two broad themes) are not a strong match.
  if (
    sharedTermCount >= 3 &&
    smallerTermCount >= 3 &&
    jaccard >= 0.3 &&
    coverage >= 0.4 &&
    specificSharedTermCount >= 2
  ) {
    return "strong";
  }
  if (
    sharedTermCount >= 2 &&
    smallerTermCount >= 2 &&
    jaccard >= 0.15 &&
    specificSharedTermCount >= 1
  ) {
    return "moderate";
  }
  return "weak";
}

/**
 * Build the Phase 5 diagnostic report from the current Atlas snapshot.
 *
 * The function is pure and deterministic for a given dataset. It never writes labels to the page
 * or the public API; `scripts/audit/similarity-baseline.ts` writes the review artefact.
 */
export function buildSimilarity(
  dataset: AtlasDataset,
  options: SimilarityOptions = {}
): SimilarityReport {
  const maxCandidatesPerProject = options.maxCandidatesPerProject ?? 5;
  const minSharedTerms = options.minSharedTerms ?? 2;
  const minJaccard = options.minJaccard ?? 0.1;
  const minCoverage = options.minCoverage ?? 0.2;
  const minSpecificSharedTerms = options.minSpecificSharedTerms ?? 1;

  const taxonomy = buildTaxonomy(dataset);
  const metadata = buildMetadataGraph(dataset);
  const projects = dataset.projects;
  const projectById = new Map(projects.map((project) => [project.id, project]));

  const themeTerms = new Map<string, Set<string>>();
  for (const membership of taxonomy.memberships) {
    if (!membership.entityKey.startsWith("project:")) continue;
    const projectId = membership.entityKey.slice("project:".length);
    const terms = themeTerms.get(projectId) ?? new Set<string>();
    terms.add(termKey("theme", membership.themeId));
    themeTerms.set(projectId, terms);
  }

  const standardTerms = new Map<string, Set<string>>();
  for (const edge of metadata.edges) {
    if (edge.predicate !== "lists_standard_alignment" && edge.predicate !== "lists_framework") {
      continue;
    }
    if (!edge.sourceKey.startsWith("project:")) continue;
    const projectId = edge.sourceKey.slice("project:".length);
    const terms = standardTerms.get(projectId) ?? new Set<string>();
    terms.add(termKey("standard", edge.targetKey.slice("standard:".length)));
    standardTerms.set(projectId, terms);
  }

  const rawTerms = new Map<string, Map<SimilarityTermKind, Set<string>>>();
  for (const project of projects) {
    const byKind = new Map<SimilarityTermKind, Set<string>>();
    const add = (kind: SimilarityTermKind, values: string[]) => {
      for (const value of splitValues(values)) {
        const normalized = normaliseValue(value);
        if (!normalized) continue;
        const set = byKind.get(kind) ?? new Set<string>();
        set.add(normalized);
        byKind.set(kind, set);
      }
    };
    add("domain", project.dpi_domains);
    add("category", project.categories);
    add("subcategory", project.subcategories);
    add("tag", project.tags);
    rawTerms.set(project.id, byKind);
  }

  const rawFrequency = new Map<SimilarityTermKind, Map<string, number>>();
  for (const byKind of rawTerms.values()) {
    for (const [kind, values] of byKind) {
      const counts = rawFrequency.get(kind) ?? new Map<string, number>();
      for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
      rawFrequency.set(kind, counts);
    }
  }

  const ignoredRaw = new Set<string>();
  const excludedGeneric = new Set<string>();
  for (const [kind, counts] of rawFrequency) {
    for (const [value, count] of counts) {
      const key = termKey(kind, value);
      if (count / Math.max(1, projects.length) > MAX_RAW_DOCUMENT_FREQUENCY) {
        ignoredRaw.add(key);
        excludedGeneric.add(key);
      } else if (GENERIC_TERMS.has(value)) {
        ignoredRaw.add(key);
        excludedGeneric.add(key);
      }
    }
  }

  const projectTerms = new Map<string, Set<string>>();
  for (const project of projects) {
    const terms = new Set<string>();
    for (const term of themeTerms.get(project.id) ?? []) terms.add(term);
    for (const term of standardTerms.get(project.id) ?? []) terms.add(term);
    for (const [kind, values] of rawTerms.get(project.id) ?? []) {
      for (const value of values) {
        const key = termKey(kind, value);
        if (!ignoredRaw.has(key)) terms.add(key);
      }
    }
    projectTerms.set(project.id, terms);
  }

  const termCounts = new Map<string, number>();
  for (const terms of projectTerms.values()) {
    for (const term of terms) termCounts.set(term, (termCounts.get(term) ?? 0) + 1);
  }

  const recorded = new Set<string>();
  for (const relationship of dataset.relationships) {
    recorded.add(`${relationship.source}|${relationship.target}`);
    recorded.add(`${relationship.target}|${relationship.source}`);
  }

  const projectIds = projects
    .map((project) => project.id)
    .filter((id) => (projectTerms.get(id)?.size ?? 0) > 0)
    .sort();
  const allPairs: SimilarityCandidate[] = [];
  let evaluated = 0;

  for (let leftIndex = 0; leftIndex < projectIds.length; leftIndex += 1) {
    const leftId = projectIds[leftIndex];
    const leftTerms = projectTerms.get(leftId)!;
    for (let rightIndex = leftIndex + 1; rightIndex < projectIds.length; rightIndex += 1) {
      const rightId = projectIds[rightIndex];
      const rightTerms = projectTerms.get(rightId)!;
      evaluated += 1;
      const shared = [...leftTerms].filter((term) => rightTerms.has(term)).sort();
      if (shared.length < minSharedTerms) continue;
      const smallerTermCount = Math.min(leftTerms.size, rightTerms.size);
      const union = new Set([...leftTerms, ...rightTerms]).size;
      const jaccard = shared.length / union;
      const coverage = shared.length / smallerTermCount;
      const specificShared = shared.filter((term) => isSpecificTerm(term));
      if (
        jaccard < minJaccard ||
        coverage < minCoverage ||
        specificShared.length < minSpecificSharedTerms
      ) {
        continue;
      }
      allPairs.push({
        sourceId: leftId,
        targetId: rightId,
        sourceName: projectById.get(leftId)?.name ?? leftId,
        targetName: projectById.get(rightId)?.name ?? rightId,
        label: labelFor(shared.length, smallerTermCount, jaccard, coverage, specificShared.length),
        jaccard: Number(jaccard.toFixed(4)),
        coverage: Number(coverage.toFixed(4)),
        sharedTermCount: shared.length,
        smallerTermCount,
        specificSharedTermCount: specificShared.length,
        sharedTerms: shared,
        specificSharedTerms: specificShared,
        recordedRelationship: recorded.has(`${leftId}|${rightId}`)
      });
    }
  }

  allPairs.sort(compareCandidates);
  const perProject = new Map<string, SimilarityCandidate[]>();
  for (const pair of allPairs) {
    for (const projectId of [pair.sourceId, pair.targetId]) {
      const candidates = perProject.get(projectId) ?? [];
      if (candidates.length >= maxCandidatesPerProject) continue;
      candidates.push(pair);
      perProject.set(projectId, candidates);
    }
  }
  for (const candidates of perProject.values()) candidates.sort(compareCandidates);

  const byLabel: Record<SimilarityLabel, number> = { strong: 0, moderate: 0, weak: 0 };
  for (const pair of allPairs) byLabel[pair.label] += 1;

  const topTerms = Array.from(termCounts, ([term, count]) => ({
    term,
    kind: termKindOf(term),
    count
  }))
    .sort((left, right) => right.count - left.count || left.term.localeCompare(right.term))
    .slice(0, 40);

  const sample = (label: SimilarityLabel) =>
    allPairs.filter((pair) => pair.label === label).slice(0, 10);

  return {
    schema_version: "0.1.0",
    generated_at: dataset.generated_at,
    method: {
      term_sources: TERM_SOURCES,
      generic_policy:
        "Explicit generic terms are excluded; raw catalogue terms are also excluded when they appear in more than 40% of projects. Taxonomy themes, standards and domains are never excluded by frequency.",
      similarity:
        "Jaccard overlap of explicit catalogue term sets, with coverage measured against the smaller set. A candidate needs a shared specific term (theme, standard or domain).",
      thresholds: {
        min_shared_terms: minSharedTerms,
        min_jaccard: minJaccard,
        min_coverage: minCoverage,
        min_specific_shared_terms: minSpecificSharedTerms,
        max_candidates_per_project: maxCandidatesPerProject
      },
      label_policy:
        "Strong = at least 3 shared terms, a smaller set of at least 3 terms, Jaccard >= 0.3, coverage >= 0.4 and at least 2 shared specific terms; moderate = at least 2 shared terms, Jaccard >= 0.15 and at least 1 shared specific term; otherwise weak. Labels are for review, not publication.",
      publication_policy:
        "No similarity label is written to the page or public API. The capped list is for review; the uncapped pairs and shared terms are retained for diagnostics."
    },
    terms: {
      unique: termCounts.size,
      specific: Array.from(termCounts.keys()).filter(isSpecificTerm).length,
      excluded_generic: Array.from(excludedGeneric).sort(),
      top: topTerms
    },
    projects: {
      total: projects.length,
      with_terms: projects.filter((project) => (projectTerms.get(project.id)?.size ?? 0) > 0)
        .length,
      with_specific_terms: projects.filter((project) =>
        Array.from(projectTerms.get(project.id) ?? []).some(isSpecificTerm)
      ).length,
      without_terms: projects.filter((project) => (projectTerms.get(project.id)?.size ?? 0) === 0)
        .length
    },
    pairs: {
      evaluated,
      passing: allPairs.length,
      capped: Array.from(perProject.values()).reduce((sum, list) => sum + list.length, 0),
      by_label: byLabel,
      with_recorded_relationship: allPairs.filter((pair) => pair.recordedRelationship).length
    },
    candidates: {
      per_project: Object.fromEntries(
        Array.from(perProject).sort(([left], [right]) => left.localeCompare(right))
      ),
      all_pairs: allPairs
    },
    sample: {
      strong: sample("strong"),
      moderate: sample("moderate"),
      weak: sample("weak")
    }
  };
}

export { GENERIC_TERMS, termKindOf, termValueOf, normaliseValue };
