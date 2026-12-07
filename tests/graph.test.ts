import { describe, expect, it } from "vitest";
import { buildGraph } from "../src/lib/graph/build";
import type { GraphSource } from "../src/lib/graph/types";

const relationship = (
  source: string,
  type: string,
  target: string,
  evidence = "Test evidence."
) => ({
  source,
  target,
  type,
  strength: 0.8,
  evidence,
  confidence: 0.8,
  provenance: {}
});

const source: GraphSource = {
  projects: [
    { id: "drupal", name: "Drupal" },
    { id: "dkan", name: "DKAN" },
    { id: "ckan", name: "CKAN" },
    { id: "opencrvs", name: "OpenCRVS" },
    { id: "mosip", name: "MOSIP" },
    { id: "openspp", name: "OpenSPP" },
    { id: "bahmni", name: "Bahmni" },
    { id: "isolated", name: "Isolated project" }
  ],
  organizations: [
    { id: "drupal-association", name: "Drupal Association" },
    { id: "opencrvs", name: "OpenCRVS organization" },
    { id: "openspp", name: "OpenSPP organization" }
  ],
  standards: [{ id: "openhie", name: "OpenHIE" }],
  relationships: [
    relationship("drupal-association", "governed_by", "drupal", "The association stewards Drupal."),
    relationship(
      "opencrvs",
      "governed_by",
      "opencrvs",
      "The project is stewarded by its organization."
    ),
    relationship(
      "mosip",
      "integrates_with",
      "openspp",
      "Documented social protection integration."
    ),
    relationship(
      "bahmni",
      "participates_in",
      "openhie",
      "Bahmni is used in OpenHIE architectures."
    ),
    relationship("dkan", "implements", "drupal", "DKAN is built on Drupal."),
    relationship("drupal", "aligned_with", "ckan", "Shared open government data ecosystem."),
    relationship("ghost", "aligned_with", "drupal", "Dangling source."),
    relationship("opencrvs", "aligned_with", "drupal", "Ambiguous source kind, no override.")
  ]
};

describe("typed graph builder", () => {
  const graph = buildGraph(source);

  it("resolves reviewed stewardship records project → organization", () => {
    const drupal = graph.edges.find(
      (edge) => edge.sourceId === "drupal" && edge.targetId === "drupal-association"
    );
    expect(drupal?.sourceKey).toBe("project:drupal");
    expect(drupal?.targetKey).toBe("organization:drupal-association");
    expect(drupal?.swapped).toBe(true);
    expect(drupal?.directionReviewed).toBe(true);
  });

  it("separates project and organization kinds that share a raw ID", () => {
    const opencrvs = graph.edges.find(
      (edge) => edge.sourceId === "opencrvs" && edge.targetId === "opencrvs"
    );
    expect(opencrvs?.sourceKey).toBe("project:opencrvs");
    expect(opencrvs?.targetKey).toBe("organization:opencrvs");
    expect(opencrvs?.swapped).toBe(false);
  });

  it("uses the reviewed override for project/project collisions", () => {
    const integration = graph.edges.find(
      (edge) => edge.sourceId === "mosip" && edge.targetId === "openspp"
    );
    expect(integration?.sourceKey).toBe("project:mosip");
    expect(integration?.targetKey).toBe("project:openspp");
  });

  it("reports ambiguous and dangling relationships instead of guessing", () => {
    const reasons = graph.issues.map((issue) => issue.reason);
    expect(reasons).toContain("dangling");
    expect(reasons).toContain("ambiguous");
    expect(graph.edges.some((edge) => edge.sourceId === "ghost")).toBe(false);
  });

  it("does not mark a type-level directional relationship as direction-reviewed", () => {
    const implementsEdge = graph.edges.find((edge) => edge.predicate === "implements");
    expect(implementsEdge?.directionReviewed).toBe(false);
  });

  it("marks symmetric predicates as direction-reviewed", () => {
    const aligned = graph.edges.find((edge) => edge.predicate === "aligned_with");
    expect(aligned?.direction).toBe("symmetric");
    expect(aligned?.directionReviewed).toBe(true);
    expect(aligned?.predicateDescription).toContain("not evidence");
  });

  it("returns isolates separately and excludes them from visible nodes", () => {
    expect(graph.isolates.some((node) => node.id === "isolated")).toBe(true);
    expect(graph.nodes.some((node) => node.id === "isolated")).toBe(true);
    expect(graph.edges.some((edge) => edge.sourceId === "isolated")).toBe(false);
  });

  it("keeps stats consistent with the typed edge set", () => {
    expect(graph.stats.entities).toBe(12);
    expect(graph.stats.visibleEdges).toBe(6);
    expect(graph.stats.isolates).toBe(2);
    expect(graph.stats.visibleNodes).toBe(10);
  });
});
