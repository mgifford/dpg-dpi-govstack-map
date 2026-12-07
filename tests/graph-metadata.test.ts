import { describe, expect, it } from "vitest";
import { buildMetadataGraph, normalizeLabel } from "../src/lib/graph/metadata";

const source = {
  generated_at: "2026-01-01T00:00:00.000Z",
  projects: [
    {
      id: "one",
      name: "One",
      related_projects: ["two", "ghost"],
      steward_organizations: ["steward"],
      standards_alignment: ["FHIR", "HTTPS"],
      interoperability_frameworks: ["OpenHIE", "OpenAPI"]
    },
    { id: "two", name: "Two", related_projects: ["one"] },
    { id: "three", name: "Three" }
  ],
  organizations: [
    { id: "steward", name: "Steward", associated_projects: ["one"], partnerships: ["partner"] },
    { id: "partner", name: "Partner", partnerships: ["steward"] },
    { id: "hl7", name: "HL7" }
  ],
  standards: [
    { id: "fhir", name: "FHIR", steward_organizations: ["hl7"] },
    { id: "openhie", name: "OpenHIE", related_projects: ["two"] },
    { id: "hl7", name: "HL7", steward_organizations: [], related_projects: [] }
  ]
};

describe("metadata-derived graph", () => {
  const graph = buildMetadataGraph(source);

  it("derives only the supported catalogue fields", () => {
    const predicates = graph.edges.map((edge) => edge.predicate).sort();
    expect(predicates).toEqual([
      "associated_with_project",
      "has_steward",
      "listed_partnership",
      "lists_framework",
      "lists_standard_alignment",
      "related_in_metadata",
      "standard_related_to_project",
      "standard_stewarded_by"
    ]);
    expect(graph.stats.edges).toBe(8);
  });

  it("deduplicates symmetric related-project edges and keeps both evidence records", () => {
    const related = graph.edges.find((edge) => edge.predicate === "related_in_metadata");
    expect(related?.direction).toBe("symmetric");
    expect(related?.evidenceIds).toHaveLength(2);
    expect([...related!.rawValues].sort()).toEqual(["one", "two"]);
  });

  it("maps only exact standards aliases and reports unresolved labels", () => {
    const alignment = graph.edges.find((edge) => edge.predicate === "lists_standard_alignment");
    expect(alignment?.targetKey).toBe("standard:fhir");
    const unresolved = graph.unresolved.map((item) => item.value).sort();
    expect(unresolved).toEqual(["HTTPS", "OpenAPI", "ghost"]);
  });

  it("keeps field and raw value on every derived edge", () => {
    for (const edge of graph.edges) {
      expect(edge.fields.length).toBeGreaterThan(0);
      expect(edge.rawValues.length).toBeGreaterThan(0);
      expect(edge.evidenceIds.length).toBeGreaterThan(0);
    }
  });

  it("is deterministic and exposes evidence separately from recorded edges", () => {
    const again = buildMetadataGraph(source);
    expect(again.edges).toEqual(graph.edges);
    expect(graph.evidence.every((record) => record.derivation === "catalogue metadata")).toBe(true);
    expect(graph.evidence[0].source).toBe("data/processed/atlas.json");
  });

  it("normalizes labels without substring matching", () => {
    expect(normalizeLabel("  FHIR R4  ")).toBe("fhir r4");
    const graphWithVariant = buildMetadataGraph({
      generated_at: source.generated_at,
      projects: [{ id: "one", name: "One", standards_alignment: ["FHIR R4"] }],
      organizations: [],
      standards: [{ id: "fhir", name: "FHIR", steward_organizations: [], related_projects: [] }]
    });
    expect(graphWithVariant.edges).toHaveLength(0);
    expect(graphWithVariant.unresolved).toEqual([
      { field: "projects.standards_alignment", value: "FHIR R4", count: 1 }
    ]);
  });
});
