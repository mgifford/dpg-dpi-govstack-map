/** Shared types for the typed Atlas graph. */

export type EntityKind = "project" | "organization" | "standard";

export interface GraphEntityInput {
  id: string;
  name: string;
  [key: string]: unknown;
}

export interface GraphSource {
  projects: GraphEntityInput[];
  organizations: GraphEntityInput[];
  standards: GraphEntityInput[];
  relationships: {
    source: string;
    target: string;
    type: string;
    strength: number;
    evidence: string;
    confidence: number;
    provenance: Record<string, unknown>;
    source_kind?: EntityKind;
    target_kind?: EntityKind;
    direction_reviewed?: boolean;
  }[];
}

export interface GraphNode {
  key: string;
  id: string;
  kind: EntityKind;
  label: string;
  searchText: string;
}

export type PredicateDirection = "directed" | "symmetric";

export interface PredicateDefinition {
  id: string;
  label: string;
  description: string;
  direction: PredicateDirection;
  /** Expected source kinds for a directed predicate. Empty means any. */
  sourceKinds: EntityKind[];
  /** Expected target kinds for a directed predicate. Empty means any. */
  targetKinds: EntityKind[];
  evidenceGuidance: string;
}

export interface GraphEdge {
  id: string;
  predicate: string;
  predicateLabel: string;
  predicateDescription: string;
  direction: PredicateDirection;
  sourceKey: string;
  targetKey: string;
  sourceId: string;
  targetId: string;
  sourceKind: EntityKind;
  targetKind: EntityKind;
  evidence: string;
  confidence: number;
  strength: number;
  provenance: Record<string, unknown>;
  directionReviewed: boolean;
  swapped: boolean;
  derivation: "recorded";
}

export interface GraphIssue {
  source: string;
  target: string;
  type: string;
  reason: "ambiguous" | "dangling" | "unreviewed-direction" | "self-loop" | "invalid-predicate";
  detail: string;
}

export interface GraphStats {
  entities: number;
  visibleNodes: number;
  visibleEdges: number;
  isolates: number;
  issues: number;
  components: number;
  largestComponent: number;
}

export interface GraphBuildResult {
  nodes: GraphNode[];
  visibleNodes: GraphNode[];
  edges: GraphEdge[];
  isolates: GraphNode[];
  issues: GraphIssue[];
  stats: GraphStats;
  predicateUsage: { predicate: string; count: number }[];
}
