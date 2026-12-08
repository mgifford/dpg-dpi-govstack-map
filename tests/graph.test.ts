import { describe, expect, it } from "vitest";
import { buildGraph } from "../src/lib/graph/build";
import type { GraphSource } from "../src/lib/graph/types";

const relationship = (
  source: string,
  type: string,
  target: string,
  evidence = "Test evidence.",
  extra: Record<string, unknown> = {}
) => ({
  source,
  target,
  type,
  strength: 0.8,
  evidence,
  confidence: 0.8,
  provenance: {},
  ...extra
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
      "Documented social protection integration.",
      { source_kind: "project", target_kind: "project" }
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

  it("uses typed endpoint kinds for project/project collisions", () => {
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

const typedRelationship = (
  source: string,
  type: string,
  target: string,
  extra: Record<string, unknown> = {}
) => ({
  source,
  target,
  type,
  strength: 0.8,
  evidence: "Test evidence.",
  confidence: 0.8,
  provenance: {},
  ...extra
});

const typedSource: GraphSource = {
  projects: [
    { id: "shared", name: "Shared project" },
    { id: "only-project", name: "Only project" },
    { id: "other-project", name: "Other project" },
    { id: "opencrvs", name: "OpenCRVS" }
  ],
  organizations: [
    { id: "shared", name: "Shared organization" },
    { id: "only-org", name: "Only organization" },
    { id: "opencrvs", name: "OpenCRVS organization" }
  ],
  standards: [],
  relationships: []
};

describe("explicit typed relationship endpoints", () => {
  it("resolves a raw ID collision from explicit endpoint kinds", () => {
    const graph = buildGraph({
      ...typedSource,
      relationships: [
        typedRelationship("shared", "governed_by", "shared", {
          source_kind: "project",
          target_kind: "organization"
        })
      ]
    });

    expect(graph.issues).toHaveLength(0);
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0].sourceKey).toBe("project:shared");
    expect(graph.edges[0].targetKey).toBe("organization:shared");
    expect(graph.edges[0].swapped).toBe(false);
  });

  it("honours direction_reviewed on a typed record", () => {
    const graph = buildGraph({
      ...typedSource,
      relationships: [
        typedRelationship("only-project", "integrates_with", "other-project", {
          source_kind: "project",
          target_kind: "project",
          direction_reviewed: true
        })
      ]
    });

    expect(graph.issues).toHaveLength(0);
    expect(graph.edges[0].directionReviewed).toBe(true);
  });

  it("honours direction_reviewed without typed endpoint kinds", () => {
    const graph = buildGraph({
      ...typedSource,
      relationships: [
        typedRelationship("only-project", "implements", "other-project", {
          direction_reviewed: true
        })
      ]
    });

    expect(graph.issues).toHaveLength(0);
    expect(graph.edges[0].directionReviewed).toBe(true);
  });

  it("does not treat an explicit typed record as reviewed by default", () => {
    const graph = buildGraph({
      ...typedSource,
      relationships: [
        typedRelationship("only-project", "integrates_with", "other-project", {
          source_kind: "project",
          target_kind: "project"
        })
      ]
    });

    expect(graph.issues).toHaveLength(0);
    expect(graph.edges[0].directionReviewed).toBe(false);
  });

  it("rejects a record that sets only one endpoint kind", () => {
    const graph = buildGraph({
      ...typedSource,
      relationships: [
        typedRelationship("shared", "governed_by", "shared", { source_kind: "project" })
      ]
    });

    expect(graph.edges).toHaveLength(0);
    expect(graph.issues[0]?.reason).toBe("ambiguous");
  });

  it("rejects a declared kind that does not contain the raw ID", () => {
    const graph = buildGraph({
      ...typedSource,
      relationships: [
        typedRelationship("only-org", "governed_by", "only-project", {
          source_kind: "project",
          target_kind: "project"
        })
      ]
    });

    expect(graph.edges).toHaveLength(0);
    expect(graph.issues[0]?.reason).toBe("dangling");
  });

  it("rejects a typed self-loop that resolves to the same entity", () => {
    const graph = buildGraph({
      ...typedSource,
      relationships: [
        typedRelationship("only-project", "governed_by", "only-project", {
          source_kind: "project",
          target_kind: "project"
        })
      ]
    });

    expect(graph.edges).toHaveLength(0);
    expect(graph.issues[0]?.reason).toBe("self-loop");
  });

  it("uses explicit fields instead of the legacy reviewed override", () => {
    const graph = buildGraph({
      ...typedSource,
      relationships: [
        typedRelationship("opencrvs", "governed_by", "opencrvs", {
          source_kind: "project",
          target_kind: "organization",
          direction_reviewed: false
        })
      ]
    });

    expect(graph.issues).toHaveLength(0);
    expect(graph.edges[0].sourceKey).toBe("project:opencrvs");
    expect(graph.edges[0].targetKey).toBe("organization:opencrvs");
    expect(graph.edges[0].directionReviewed).toBe(false);
  });
});
