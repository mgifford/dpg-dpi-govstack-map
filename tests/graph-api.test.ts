import { describe, expect, it } from "vitest";
import { GRAPH_API_VERSION, serializeGraph } from "../src/lib/graph/serialize";
import type { GraphSource } from "../src/lib/graph/types";

const source: GraphSource & { generated_at: string } = {
  generated_at: "2026-01-01T00:00:00.000Z",
  projects: [
    { id: "drupal", name: "Drupal" },
    { id: "opencrvs", name: "OpenCRVS" },
    { id: "isolated", name: "Isolated" }
  ],
  organizations: [
    { id: "drupal-association", name: "Drupal Association" },
    { id: "opencrvs", name: "OpenCRVS organization" }
  ],
  standards: [{ id: "openhie", name: "OpenHIE" }],
  relationships: [
    {
      source: "drupal-association",
      target: "drupal",
      type: "governed_by",
      strength: 0.9,
      evidence: "The association stewards Drupal.",
      confidence: 0.92,
      provenance: {}
    },
    {
      source: "opencrvs",
      target: "opencrvs",
      type: "governed_by",
      strength: 0.88,
      evidence: "The project is stewarded by its organization.",
      confidence: 0.88,
      provenance: {}
    }
  ]
};

describe("graph-v2 serialization", () => {
  const graph = serializeGraph(source);

  it("labels the schema and source snapshot", () => {
    expect(graph.schema_version).toBe(GRAPH_API_VERSION);
    expect(graph.graph_id).toBe("graph-v2:2026-01-01T00:00:00.000Z");
    expect(graph.source_snapshot).toEqual({
      projects: 3,
      organizations: 2,
      standards: 1,
      relationships: 2
    });
  });

  it("includes standards and typed endpoints", () => {
    expect(graph.nodes.some((node) => node.key === "standard:openhie")).toBe(true);
    expect(graph.edges).toHaveLength(2);
    expect(graph.edges[0].sourceKey).toBe("project:drupal");
    expect(graph.edges[0].targetKey).toBe("organization:drupal-association");
    expect(graph.edges[1].sourceKey).toBe("project:opencrvs");
    expect(graph.edges[1].targetKey).toBe("organization:opencrvs");
  });

  it("publishes isolates as keys rather than drawing them", () => {
    expect(graph.isolates).toEqual(["project:isolated", "standard:openhie"]);
    expect(graph.stats.visibleNodes).toBe(4);
    expect(graph.stats.isolates).toBe(2);
  });

  it("publishes the predicate registry and evidence policy", () => {
    expect(graph.predicates.some((predicate) => predicate.id === "aligned_with")).toBe(true);
    expect(graph.method.relationship_policy).toContain("Recorded relationships only");
    expect(graph.method.evidence_policy).toContain("not probabilities");
    expect(graph.method.metadata_policy).toContain("catalogue fields");
    expect(graph.metadata_stats.edges).toBe(0);
  });
});
