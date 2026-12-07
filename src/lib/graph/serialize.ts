import { buildGraph } from "./build.js";
import { PREDICATES } from "./predicates.js";
import type { GraphBuildResult, GraphSource } from "./types.js";

export type GraphSourceSnapshot = GraphSource & { generated_at: string };

export const GRAPH_API_VERSION = "2.0.0";
export const GRAPH_PREDICATE_VERSION = "1.0.0";

export interface SerializedGraph {
  schema_version: string;
  graph_id: string;
  generated_at: string;
  source_snapshot: {
    projects: number;
    organizations: number;
    standards: number;
    relationships: number;
  };
  method: {
    relationship_policy: string;
    predicate_registry_version: string;
    direction_policy: string;
    evidence_policy: string;
  };
  predicates: (typeof PREDICATES)[string][];
  nodes: GraphBuildResult["nodes"];
  edges: GraphBuildResult["edges"];
  isolates: string[];
  issues: GraphBuildResult["issues"];
  stats: GraphBuildResult["stats"];
}

export function serializeGraph(dataset: GraphSourceSnapshot): SerializedGraph {
  const graph = buildGraph(dataset);
  return {
    schema_version: GRAPH_API_VERSION,
    graph_id: `graph-v2:${dataset.generated_at}`,
    generated_at: dataset.generated_at,
    source_snapshot: {
      projects: dataset.projects.length,
      organizations: dataset.organizations.length,
      standards: dataset.standards.length,
      relationships: dataset.relationships.length
    },
    method: {
      relationship_policy:
        "Recorded relationships only. No similarity, complementarity or collaboration proposal is included.",
      predicate_registry_version: GRAPH_PREDICATE_VERSION,
      direction_policy:
        "Reviewed directional edges carry direction_reviewed=true. Unreviewed directional edges are reported and drawn without an authoritative arrow.",
      evidence_policy:
        "Evidence is the curator note on the recorded relationship; it is not an independent audit. Confidence and strength are curator labels, not probabilities."
    },
    predicates: Object.values(PREDICATES),
    nodes: graph.nodes,
    edges: graph.edges,
    isolates: graph.isolates.map((node) => node.key),
    issues: graph.issues,
    stats: graph.stats
  };
}
