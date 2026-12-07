import { buildGraph } from "./build.js";
import { buildMetadataGraph, type MetadataBuildResult } from "./metadata.js";
import { PREDICATES } from "./predicates.js";
import type { GraphBuildResult, GraphSource } from "./types.js";

export type GraphSourceSnapshot = GraphSource & { generated_at: string };

export const GRAPH_API_VERSION = "2.1.0";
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
    metadata_policy: string;
    predicate_registry_version: string;
    direction_policy: string;
    evidence_policy: string;
  };
  predicates: (typeof PREDICATES)[string][];
  nodes: GraphBuildResult["nodes"];
  edges: GraphBuildResult["edges"];
  metadata_edges: MetadataBuildResult["edges"];
  metadata_evidence: MetadataBuildResult["evidence"];
  metadata_unresolved: MetadataBuildResult["unresolved"];
  metadata_stats: MetadataBuildResult["stats"];
  isolates: string[];
  issues: GraphBuildResult["issues"];
  stats: GraphBuildResult["stats"];
}

export function serializeGraph(dataset: GraphSourceSnapshot): SerializedGraph {
  const graph = buildGraph(dataset);
  const metadata = buildMetadataGraph(dataset);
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
      metadata_policy:
        "Metadata links are derived from catalogue fields and kept separate from recorded edges. They do not prove integration, partnership, governance, conformance or compatibility.",
      predicate_registry_version: GRAPH_PREDICATE_VERSION,
      direction_policy:
        "Reviewed directional edges carry direction_reviewed=true. Unreviewed directional edges are reported and drawn without an authoritative arrow.",
      evidence_policy:
        "Evidence is the curator note on the recorded relationship; it is not an independent audit. Confidence and strength are curator labels, not probabilities."
    },
    predicates: Object.values(PREDICATES),
    nodes: graph.nodes,
    edges: graph.edges,
    metadata_edges: metadata.edges,
    metadata_evidence: metadata.evidence,
    metadata_unresolved: metadata.unresolved,
    metadata_stats: metadata.stats,
    isolates: graph.isolates.map((node) => node.key),
    issues: graph.issues,
    stats: graph.stats
  };
}
