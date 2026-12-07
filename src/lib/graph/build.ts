import { RELATIONSHIP_OVERRIDES, relationshipKey } from "./identity.js";
import { predicateFor } from "./predicates.js";
import type {
  EntityKind,
  GraphBuildResult,
  GraphEdge,
  GraphEntityInput,
  GraphIssue,
  GraphNode,
  GraphSource,
  GraphStats
} from "./types.js";

function keyFor(kind: EntityKind, id: string): string {
  return `${kind}:${id}`;
}

function nodeFor(kind: EntityKind, entity: GraphEntityInput): GraphNode {
  const details = [
    entity.name,
    entity.id,
    typeof entity.category === "string" ? entity.category : "",
    Array.isArray(entity.categories) ? entity.categories.join(" ") : "",
    Array.isArray(entity.dpi_domains) ? entity.dpi_domains.join(" ") : "",
    Array.isArray(entity.tags) ? entity.tags.join(" ") : ""
  ]
    .filter(Boolean)
    .join(" ");
  return {
    key: keyFor(kind, entity.id),
    id: entity.id,
    kind,
    label: entity.name,
    searchText: details.toLowerCase()
  };
}

function resolveKinds(
  id: string,
  sets: { projects: Set<string>; organizations: Set<string>; standards: Set<string> }
): EntityKind[] {
  const kinds: EntityKind[] = [];
  if (sets.projects.has(id)) kinds.push("project");
  if (sets.organizations.has(id)) kinds.push("organization");
  if (sets.standards.has(id)) kinds.push("standard");
  return kinds;
}

/**
 * Build the typed graph from the recorded relationships.
 *
 * Rules:
 * - A relationship whose raw endpoint has more than one possible kind must have a reviewed
 *   override. Otherwise it is excluded and reported, never guessed.
 * - Recorded relationships are the only edges. The builder never invents similarity.
 * - Isolates are returned separately; callers hide them by default.
 * - Directional edges without a record-level direction review keep `directionReviewed: false`
 *   so the UI can avoid drawing an authoritative arrow.
 */
export function buildGraph(source: GraphSource): GraphBuildResult {
  const entityByKey = new Map<string, GraphNode>();
  const sets = {
    projects: new Set(source.projects.map((entity) => entity.id)),
    organizations: new Set(source.organizations.map((entity) => entity.id)),
    standards: new Set(source.standards.map((entity) => entity.id))
  };

  for (const [kind, entities] of [
    ["project", source.projects],
    ["organization", source.organizations],
    ["standard", source.standards]
  ] as const) {
    for (const entity of entities) {
      const node = nodeFor(kind, entity);
      entityByKey.set(node.key, node);
    }
  }

  const edges: GraphEdge[] = [];
  const issues: GraphIssue[] = [];
  const predicateUsage = new Map<string, number>();

  for (const relationship of source.relationships) {
    const predicate = predicateFor(relationship.type);
    if (!predicate) {
      issues.push({
        source: relationship.source,
        target: relationship.target,
        type: relationship.type,
        reason: "invalid-predicate",
        detail: "The predicate is not in the registry."
      });
      continue;
    }

    const override =
      RELATIONSHIP_OVERRIDES[
        relationshipKey(relationship.source, relationship.type, relationship.target)
      ];
    let sourceId = relationship.source;
    let targetId = relationship.target;
    let sourceKind: EntityKind | undefined;
    let targetKind: EntityKind | undefined;

    if (override) {
      sourceKind = override.sourceKind;
      targetKind = override.targetKind;
      if (override.swapped) {
        sourceId = relationship.target;
        targetId = relationship.source;
      }
    } else {
      const sourceKinds = resolveKinds(relationship.source, sets);
      const targetKinds = resolveKinds(relationship.target, sets);
      if (sourceKinds.length === 0) {
        issues.push({
          source: relationship.source,
          target: relationship.target,
          type: relationship.type,
          reason: "dangling",
          detail: `Source "${relationship.source}" has no entity record.`
        });
        continue;
      }
      if (targetKinds.length === 0) {
        issues.push({
          source: relationship.source,
          target: relationship.target,
          type: relationship.type,
          reason: "dangling",
          detail: `Target "${relationship.target}" has no entity record.`
        });
        continue;
      }
      if (sourceKinds.length > 1 || targetKinds.length > 1) {
        issues.push({
          source: relationship.source,
          target: relationship.target,
          type: relationship.type,
          reason: "ambiguous",
          detail: `Source kinds: ${sourceKinds.join(", ")}; target kinds: ${targetKinds.join(", ")}. No reviewed override.`
        });
        continue;
      }
      sourceKind = sourceKinds[0];
      targetKind = targetKinds[0];
    }

    if (!sourceKind || !targetKind) {
      issues.push({
        source: relationship.source,
        target: relationship.target,
        type: relationship.type,
        reason: "ambiguous",
        detail: "The reviewed override does not resolve both endpoint kinds."
      });
      continue;
    }

    const sourceKey = keyFor(sourceKind, sourceId);
    const targetKey = keyFor(targetKind, targetId);
    if (!entityByKey.has(sourceKey) || !entityByKey.has(targetKey)) {
      issues.push({
        source: relationship.source,
        target: relationship.target,
        type: relationship.type,
        reason: "dangling",
        detail: `Reviewed endpoint ${sourceKey} or ${targetKey} has no entity record.`
      });
      continue;
    }

    if (relationship.source === relationship.target && !override) {
      issues.push({
        source: relationship.source,
        target: relationship.target,
        type: relationship.type,
        reason: "self-loop",
        detail: "Raw source and target are the same and no reviewed override separates their kinds."
      });
      continue;
    }

    const expectedSource = predicate.sourceKinds;
    const expectedTarget = predicate.targetKinds;
    if (expectedSource.length > 0 && !expectedSource.includes(sourceKind)) {
      issues.push({
        source: relationship.source,
        target: relationship.target,
        type: relationship.type,
        reason: "unreviewed-direction",
        detail: `Predicate ${predicate.id} expects source kinds ${expectedSource.join(", ")}; got ${sourceKind}.`
      });
      continue;
    }
    if (expectedTarget.length > 0 && !expectedTarget.includes(targetKind)) {
      issues.push({
        source: relationship.source,
        target: relationship.target,
        type: relationship.type,
        reason: "unreviewed-direction",
        detail: `Predicate ${predicate.id} expects target kinds ${expectedTarget.join(", ")}; got ${targetKind}.`
      });
      continue;
    }

    const directionReviewed =
      predicate.direction === "symmetric" || Boolean(override?.directionReviewed);

    edges.push({
      id: `${predicate.id}:${sourceKey}->${targetKey}`,
      predicate: predicate.id,
      predicateLabel: predicate.label,
      predicateDescription: predicate.description,
      direction: predicate.direction,
      sourceKey,
      targetKey,
      sourceId,
      targetId,
      sourceKind,
      targetKind,
      evidence: relationship.evidence,
      confidence: relationship.confidence,
      strength: relationship.strength,
      provenance: relationship.provenance,
      directionReviewed,
      swapped: Boolean(override?.swapped),
      derivation: "recorded"
    });
    predicateUsage.set(predicate.id, (predicateUsage.get(predicate.id) ?? 0) + 1);
  }

  const degree = new Map<string, number>();
  for (const edge of edges) {
    degree.set(edge.sourceKey, (degree.get(edge.sourceKey) ?? 0) + 1);
    degree.set(edge.targetKey, (degree.get(edge.targetKey) ?? 0) + 1);
  }

  const nodes = Array.from(entityByKey.values());
  const visibleNodes = nodes.filter((node) => degree.has(node.key));
  const isolates = nodes.filter((node) => !degree.has(node.key));

  const parent = new Map(nodes.map((node) => [node.key, node.key]));
  const find = (key: string): string => {
    const current = parent.get(key) ?? key;
    if (current === key) return key;
    const root = find(current);
    parent.set(key, root);
    return root;
  };
  for (const edge of edges) {
    const sourceRoot = find(edge.sourceKey);
    const targetRoot = find(edge.targetKey);
    if (sourceRoot !== targetRoot) parent.set(targetRoot, sourceRoot);
  }
  const componentSizes = new Map<string, number>();
  for (const node of nodes) {
    const root = find(node.key);
    componentSizes.set(root, (componentSizes.get(root) ?? 0) + 1);
  }
  const componentSizeList = Array.from(componentSizes.values()).sort((left, right) => right - left);

  const stats: GraphStats = {
    entities: nodes.length,
    visibleNodes: visibleNodes.length,
    visibleEdges: edges.length,
    isolates: isolates.length,
    issues: issues.length,
    components: componentSizeList.length,
    largestComponent: componentSizeList[0] ?? 0
  };

  return {
    nodes,
    visibleNodes,
    edges,
    isolates,
    issues,
    stats,
    predicateUsage: Array.from(predicateUsage, ([predicate, count]) => ({ predicate, count })).sort(
      (left, right) => right.count - left.count || left.predicate.localeCompare(right.predicate)
    )
  };
}
