import { describe, expect, it } from "vitest";
import type { AtlasDataset } from "../src/lib/schema";
import { buildSimilarity } from "../src/lib/graph/similarity";

type ProjectInput = {
  id: string;
  name: string;
  dpi_domains?: string[];
  categories?: string[];
  subcategories?: string[];
  tags?: string[];
  standards_alignment?: string[];
  interoperability_frameworks?: string[];
  govstack_building_blocks?: string[];
};

function project(input: ProjectInput) {
  return {
    dpi_domains: [],
    categories: [],
    subcategories: [],
    tags: [],
    standards_alignment: [],
    interoperability_frameworks: [],
    govstack_building_blocks: [],
    steward_organizations: [],
    ...input
  };
}

function dataset(projects: ProjectInput[]): AtlasDataset {
  return {
    generated_at: "2026-01-01T00:00:00.000Z",
    version: "test",
    sources: [],
    projects: projects.map(project),
    organizations: [],
    people: [],
    deployments: [],
    repositories: [],
    relationships: [],
    standards: [
      {
        id: "fhir",
        name: "FHIR",
        steward_organizations: [],
        related_projects: [],
        provenance: {}
      }
    ]
  } as unknown as AtlasDataset;
}

describe("deterministic thematic similarity", () => {
  const testDataset = dataset([
    {
      id: "alpha",
      name: "Alpha",
      dpi_domains: ["health"],
      tags: ["healthcare"],
      standards_alignment: ["FHIR"],
      govstack_building_blocks: ["Identity"]
    },
    {
      id: "beta",
      name: "Beta",
      dpi_domains: ["health"],
      tags: ["healthcare"],
      standards_alignment: ["FHIR"],
      govstack_building_blocks: ["Identity"]
    },
    {
      id: "gamma",
      name: "Gamma",
      categories: ["Open Software"],
      tags: ["web", "backend"]
    },
    {
      id: "delta",
      name: "Delta",
      dpi_domains: ["health"],
      tags: ["healthcare"],
      standards_alignment: ["FHIR"]
    }
  ]);

  const report = buildSimilarity(testDataset);

  it("uses explicit terms and excludes generic catalogue values", () => {
    expect(report.projects.total).toBe(4);
    expect(report.projects.with_terms).toBe(3);
    expect(report.terms.excluded_generic).toContain("tag:web");
    expect(report.terms.excluded_generic).toContain("category:open software");
    expect(report.candidates.per_project.gamma).toBeUndefined();
  });

  it("finds candidates only when a specific term is shared", () => {
    const alpha = report.candidates.per_project.alpha ?? [];
    const ids = alpha.flatMap((candidate) => [candidate.sourceId, candidate.targetId]);
    expect(ids).toContain("beta");
    expect(ids).toContain("delta");
    expect(alpha.every((candidate) => candidate.specificSharedTermCount > 0)).toBe(true);
  });

  it("keeps the uncapped pairs and caps the per-project list", () => {
    expect(report.pairs.evaluated).toBe(3);
    expect(report.pairs.passing).toBe(3);
    expect(report.candidates.all_pairs.length).toBe(report.pairs.passing);
    for (const candidates of Object.values(report.candidates.per_project)) {
      expect(candidates.length).toBeLessThanOrEqual(5);
    }
  });

  it("is deterministic", () => {
    expect(buildSimilarity(testDataset)).toEqual(report);
  });

  it("never publishes a similarity label to the page or API", () => {
    expect(report.method.publication_policy).toContain("No similarity label is written");
    expect(report.schema_version).toBe("0.1.0");
  });
});
