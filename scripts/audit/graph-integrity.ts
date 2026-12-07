/**
 * Graph baseline diagnostics for the collaboration-discovery work.
 *
 * Reads the current Atlas snapshot, resolves every relationship endpoint against the three
 * entity kinds, and writes a machine-readable report. It does not change graph data.
 *
 * Usage:
 *   npm run audit:graph
 */

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema, type AtlasDataset } from "../../src/lib/schema.js";
import { buildGraph } from "../../src/lib/graph/build.js";
import { RELATIONSHIP_OVERRIDES } from "../../src/lib/graph/identity.js";
import { PREDICATES } from "../../src/lib/graph/predicates.js";
import { writeJsonFile } from "../lib/io.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const GRAPH_API_PATH = path.resolve("public/api/graph.json");
const OUT_PATH = path.resolve("data/processed/graph-diagnostics.json");

type EntityKind = "project" | "organization" | "standard";

interface EntityIndex {
  projects: Set<string>;
  organizations: Set<string>;
  standards: Set<string>;
}

function resolve(
  rawId: string,
  index: EntityIndex,
  declaredKind?: EntityKind
): { kinds: EntityKind[]; status: string } {
  if (declaredKind) {
    const ids =
      declaredKind === "project"
        ? index.projects
        : declaredKind === "organization"
          ? index.organizations
          : index.standards;
    if (!ids.has(rawId)) return { kinds: [], status: "dangling" };
    return { kinds: [declaredKind], status: "resolved" };
  }
  const kinds: EntityKind[] = [];
  if (index.projects.has(rawId)) kinds.push("project");
  if (index.organizations.has(rawId)) kinds.push("organization");
  if (index.standards.has(rawId)) kinds.push("standard");
  if (kinds.length === 0) return { kinds, status: "dangling" };
  if (kinds.length > 1) return { kinds, status: "ambiguous" };
  return { kinds, status: "resolved" };
}

function keyFor(kind: EntityKind, id: string): string {
  return `${kind}:${id}`;
}

function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * fraction));
  return sorted[index];
}

function topValues(values: string[], limit = 15): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Array.from(counts, ([value, count]) => ({ value, count }))
    .sort((left, right) => right.count - left.count || left.value.localeCompare(right.value))
    .slice(0, limit);
}

function nonEmpty(values: string[]): boolean {
  return values.some((value) => value.trim().length > 0);
}

async function main(
  dataset: AtlasDataset,
  graphApi: unknown,
  sizes: { atlas: number; graph: number }
): Promise<void> {
  const index: EntityIndex = {
    projects: new Set(dataset.projects.map((project) => project.id)),
    organizations: new Set(dataset.organizations.map((organization) => organization.id)),
    standards: new Set(dataset.standards.map((standard) => standard.id))
  };

  const allIds = [...index.projects, ...index.organizations, ...index.standards];
  const duplicateRawIds = Array.from(
    new Set(allIds.filter((id, position) => allIds.indexOf(id) !== position))
  ).sort();

  const validEdges: {
    sourceKey: string;
    targetKey: string;
    type: string;
    evidence: string;
    confidence: number;
    strength: number;
    provenanceKeys: number;
  }[] = [];
  const ambiguousEdges: {
    source: string;
    target: string;
    type: string;
    sourceKinds: string[];
    targetKinds: string[];
  }[] = [];
  const danglingEdges: { source: string; target: string; type: string; missing: string[] }[] = [];
  const rawSelfLoops: { source: string; target: string; type: string }[] = [];
  const reversedDirectional: { source: string; target: string; type: string }[] = [];

  const directional = new Set(
    Object.values(PREDICATES)
      .filter((predicate) => predicate.direction === "directed")
      .map((predicate) => predicate.id)
  );

  for (const relationship of dataset.relationships) {
    const source = resolve(relationship.source, index, relationship.source_kind);
    const target = resolve(relationship.target, index, relationship.target_kind);

    if (relationship.source === relationship.target) {
      rawSelfLoops.push({
        source: relationship.source,
        target: relationship.target,
        type: relationship.type
      });
    }

    const missing = [
      source.status === "dangling" ? "source" : null,
      target.status === "dangling" ? "target" : null
    ].filter((value): value is string => value != null);
    if (missing.length > 0) {
      danglingEdges.push({
        source: relationship.source,
        target: relationship.target,
        type: relationship.type,
        missing
      });
      continue;
    }
    if (source.status === "ambiguous" || target.status === "ambiguous") {
      ambiguousEdges.push({
        source: relationship.source,
        target: relationship.target,
        type: relationship.type,
        sourceKinds: source.kinds,
        targetKinds: target.kinds
      });
      continue;
    }

    const sourceKind = source.kinds[0];
    const targetKind = target.kinds[0];
    validEdges.push({
      sourceKey: keyFor(sourceKind, relationship.source),
      targetKey: keyFor(targetKind, relationship.target),
      type: relationship.type,
      evidence: relationship.evidence,
      confidence: relationship.confidence,
      strength: relationship.strength,
      provenanceKeys: Object.keys(relationship.provenance ?? {}).length
    });

    if (
      directional.has(relationship.type) &&
      sourceKind === "organization" &&
      targetKind === "project"
    ) {
      reversedDirectional.push({
        source: relationship.source,
        target: relationship.target,
        type: relationship.type
      });
    }
  }

  const degree = new Map<string, number>();
  for (const edge of validEdges) {
    degree.set(edge.sourceKey, (degree.get(edge.sourceKey) ?? 0) + 1);
    degree.set(edge.targetKey, (degree.get(edge.targetKey) ?? 0) + 1);
  }
  const allNodeKeys = [
    ...Array.from(index.projects, (id) => keyFor("project", id)),
    ...Array.from(index.organizations, (id) => keyFor("organization", id)),
    ...Array.from(index.standards, (id) => keyFor("standard", id))
  ];
  const isolates = allNodeKeys.filter((key) => !degree.has(key));
  const isolatesByKind = {
    project: isolates.filter((key) => key.startsWith("project:")).length,
    organization: isolates.filter((key) => key.startsWith("organization:")).length,
    standard: isolates.filter((key) => key.startsWith("standard:")).length
  };

  const parent = new Map<string, string>(allNodeKeys.map((key) => [key, key]));
  const find = (key: string): string => {
    const current = parent.get(key) ?? key;
    if (current === key) return key;
    const root = find(current);
    parent.set(key, root);
    return root;
  };
  const union = (left: string, right: string): void => {
    const leftRoot = find(left);
    const rightRoot = find(right);
    if (leftRoot !== rightRoot) parent.set(rightRoot, leftRoot);
  };
  for (const edge of validEdges) union(edge.sourceKey, edge.targetKey);
  const componentSizes = new Map<string, number>();
  for (const key of allNodeKeys) {
    const root = find(key);
    componentSizes.set(root, (componentSizes.get(root) ?? 0) + 1);
  }
  const components = Array.from(componentSizes.values()).sort((left, right) => right - left);
  const degrees = Array.from(degree.values()).sort((left, right) => left - right);

  const duplicateEdgeKeys = new Map<string, number>();
  for (const edge of validEdges) {
    const pair = [edge.sourceKey, edge.targetKey].sort().join("|");
    const key = `${pair}|${edge.type}`;
    duplicateEdgeKeys.set(key, (duplicateEdgeKeys.get(key) ?? 0) + 1);
  }
  const duplicateEdges = Array.from(duplicateEdgeKeys)
    .filter(([, count]) => count > 1)
    .map(([key, count]) => ({ key, count }));

  const graphApiObject = graphApi as { nodes?: unknown[]; edges?: unknown[] };
  const projectMetadata = {
    categories: dataset.projects.filter((project) => nonEmpty(project.categories)).length,
    dpi_domains: dataset.projects.filter((project) => nonEmpty(project.dpi_domains)).length,
    govstack_building_blocks: dataset.projects.filter((project) =>
      nonEmpty(project.govstack_building_blocks)
    ).length,
    standards_alignment: dataset.projects.filter((project) => nonEmpty(project.standards_alignment))
      .length,
    tags: dataset.projects.filter((project) => nonEmpty(project.tags)).length,
    deployment_countries: dataset.projects.filter((project) =>
      nonEmpty(project.deployment_countries)
    ).length,
    steward_organizations: dataset.projects.filter((project) =>
      nonEmpty(project.steward_organizations)
    ).length,
    related_projects: dataset.projects.filter((project) => nonEmpty(project.related_projects))
      .length
  };

  const categoryCounts = topValues(
    dataset.projects.map((project) => project.category).filter(Boolean)
  );
  const domainCounts = topValues(dataset.projects.flatMap((project) => project.dpi_domains));
  const tagCounts = topValues(dataset.projects.flatMap((project) => project.tags));
  const standardsCounts = topValues(
    dataset.projects.flatMap((project) => project.standards_alignment)
  );
  const buildingBlockCounts = topValues(
    dataset.projects.flatMap((project) => project.govstack_building_blocks)
  );

  const typed = buildGraph(dataset);
  const report = {
    snapshot: {
      generated_at: dataset.generated_at,
      projects: dataset.projects.length,
      organizations: dataset.organizations.length,
      standards: dataset.standards.length,
      relationships: dataset.relationships.length
    },
    identity: {
      distinct_project_ids: index.projects.size,
      distinct_organization_ids: index.organizations.size,
      distinct_standard_ids: index.standards.size,
      duplicate_raw_ids: duplicateRawIds,
      typed_endpoint_records: dataset.relationships.filter(
        (relationship) => relationship.source_kind != null && relationship.target_kind != null
      ).length,
      dangling_endpoints: danglingEdges.length,
      ambiguous_endpoints: ambiguousEdges.length,
      raw_self_loops: rawSelfLoops.length,
      reversed_directional_candidates: reversedDirectional.length,
      dangling_examples: danglingEdges.slice(0, 20),
      ambiguous_examples: ambiguousEdges.slice(0, 20),
      raw_self_loop_examples: rawSelfLoops.slice(0, 20),
      reversed_directional_examples: reversedDirectional.slice(0, 20)
    },
    graph: {
      valid_edges: validEdges.length,
      unique_typed_endpoints: new Set(
        validEdges.flatMap((edge) => [edge.sourceKey, edge.targetKey])
      ).size,
      nodes_with_edges: degree.size,
      isolates: isolates.length,
      isolates_by_kind: isolatesByKind,
      components: components.length,
      largest_component: components[0] ?? 0,
      component_sizes: components.slice(0, 10),
      degree_percentiles: {
        p50: percentile(degrees, 0.5),
        p90: percentile(degrees, 0.9),
        p99: percentile(degrees, 0.99),
        max: degrees.at(-1) ?? 0
      },
      duplicate_edges: duplicateEdges.length,
      duplicate_edge_examples: duplicateEdges.slice(0, 20)
    },
    resolved: {
      typed_edges: typed.stats.visibleEdges,
      visible_nodes: typed.stats.visibleNodes,
      isolates: typed.stats.isolates,
      issues: typed.stats.issues,
      direction_reviewed: typed.edges.filter((edge) => edge.directionReviewed).length,
      direction_unreviewed: typed.edges.filter((edge) => !edge.directionReviewed).length,
      reviewed_overrides: Object.keys(RELATIONSHIP_OVERRIDES).length,
      swapped_overrides: Object.values(RELATIONSHIP_OVERRIDES).filter(
        (override) => override.swapped
      ).length,
      note: "Raw-record diagnostics above are not the typed graph. The builder applies reviewed overrides and excludes unresolved records."
    },
    predicates: {
      counts: topValues(
        dataset.relationships.map((relationship) => relationship.type),
        50
      ),
      directional_candidates: validEdges.filter((edge) => directional.has(edge.type)).length,
      symmetric_or_unreviewed: validEdges.filter((edge) => !directional.has(edge.type)).length
    },
    evidence: {
      with_evidence_text: validEdges.filter((edge) => edge.evidence.trim().length > 0).length,
      without_evidence_text: validEdges.filter((edge) => edge.evidence.trim().length === 0).length,
      with_provenance: validEdges.filter((edge) => edge.provenanceKeys > 0).length,
      confidence_values: topValues(
        validEdges.map((edge) => edge.confidence.toFixed(2)),
        20
      ),
      strength_values: topValues(
        validEdges.map((edge) => edge.strength.toFixed(2)),
        20
      )
    },
    metadataCoverage: projectMetadata,
    vocabulary: {
      categories: categoryCounts,
      dpi_domains: domainCounts,
      tags: tagCounts,
      standards_alignment: standardsCounts,
      govstack_building_blocks: buildingBlockCounts
    },
    apiParity: {
      graph_api_nodes: graphApiObject.nodes?.length ?? 0,
      graph_api_edges: graphApiObject.edges?.length ?? 0,
      page_nodes: dataset.projects.length + dataset.organizations.length + dataset.standards.length,
      standards_missing_from_graph_api: dataset.standards.filter(
        (standard) => !index.projects.has(standard.id) && !index.organizations.has(standard.id)
      ).length
    },
    payload: {
      atlas_json_bytes: sizes.atlas,
      graph_json_bytes: sizes.graph
    },
    reviewTasks: [
      duplicateRawIds.length > 0
        ? `Raw records: ${duplicateRawIds.length} IDs are shared across entity kinds (${duplicateRawIds.join(", ")}). The typed builder uses record-level overrides; new records must carry source_kind/target_kind.`
        : "No raw ID collisions across entity kinds.",
      ambiguousEdges.length > 0
        ? `Raw records: ${ambiguousEdges.length} relationship endpoint(s) have an ambiguous kind. The typed builder resolves them with ${Object.keys(RELATIONSHIP_OVERRIDES).length} reviewed overrides; migrate new records to explicit source_kind/target_kind.`
        : "No ambiguous relationship endpoints.",
      danglingEdges.length > 0
        ? `Resolve ${danglingEdges.length} relationship endpoint(s) with no entity record.`
        : "No dangling relationship endpoints.",
      rawSelfLoops.length > 0
        ? `Raw records: ${rawSelfLoops.length} relationship(s) reuse the same raw ID. The builder separates the reviewed project/organization kinds; do not add new raw self-loops.`
        : "No raw self-loops.",
      reversedDirectional.length > 0
        ? `Raw records: ${reversedDirectional.length} directional predicate(s) are recorded organization to project. Reviewed stewardship overrides swap the supported cases; ${typed.edges.filter((edge) => !edge.directionReviewed).length} directed edges still need direction review.`
        : "No directional predicates recorded organization to project.",
      graphApiObject.nodes?.length !== dataset.projects.length + dataset.organizations.length
        ? "Legacy graph API node count differs from the page node model."
        : "Legacy graph API project/organization node counts match; graph-v2 adds the standards.",
      dataset.standards.length > 0
        ? `Legacy graph.json still omits ${dataset.standards.length} standards; graph-v2 and the page include them.`
        : "No standards to add.",
      isolates.length > 0
        ? `Raw records have ${isolates.length} isolated entities; the typed page hides and lists them under Needs research. Keep that list current.`
        : "No isolated entities."
    ]
  };

  await writeJsonFile(OUT_PATH, report);
  console.log(JSON.stringify(report, null, 2));
  console.log(`[graph-integrity] Wrote ${OUT_PATH}`);
}

async function run(): Promise<void> {
  const dataset = atlasDatasetSchema.parse(JSON.parse(await readFile(ATLAS_PATH, "utf8")));
  const graphApi = JSON.parse(await readFile(GRAPH_API_PATH, "utf8"));
  const [atlasStats, graphStats] = await Promise.all([stat(ATLAS_PATH), stat(GRAPH_API_PATH)]);
  await main(dataset, graphApi, { atlas: atlasStats.size, graph: graphStats.size });
}

run().catch((error) => {
  console.error("[graph-integrity]", error);
  process.exit(1);
});
