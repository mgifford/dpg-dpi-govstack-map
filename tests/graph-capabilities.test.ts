import { describe, expect, it } from "vitest";
import { capabilitiesCsv } from "../src/lib/graph/capabilities";
import { buildTaxonomy, TAXONOMY_VERSION } from "../src/lib/graph/taxonomy";

const source = {
  generated_at: "2026-01-01T00:00:00.000Z",
  projects: [
    {
      id: "health-one",
      name: "Health One",
      dpi_domains: ["health"],
      categories: ["Health Information"],
      tags: ["accessibility"],
      govstack_building_blocks: ["Identity", "Payment"],
      steward_organizations: ["steward"]
    },
    { id: "data-one", name: "Data One", categories: ["Open Data"], tags: ["open-data"] },
    { id: "unmapped", name: "Unmapped", categories: ["Open Software"], tags: ["backend"] },
    { id: "not-exact", name: "Not Exact", tags: ["digital-healthcare"] }
  ],
  organizations: [
    { id: "steward", name: "Steward", associated_projects: ["health-one"] },
    { id: "data-org", name: "Data Org", associated_projects: ["data-one"] }
  ]
};

describe("capability taxonomy", () => {
  const taxonomy = buildTaxonomy(source);
  const row = taxonomy.matrix.rows.find((item) => item.projectId === "health-one");

  it("maps exact sector, practice and building-block values", () => {
    const themes = taxonomy.memberships
      .filter((membership) => membership.entityKey === "project:health-one")
      .map((membership) => membership.themeId)
      .sort();
    expect(themes).toEqual(["accessibility", "block-identity", "block-payment", "health"]);
    expect(taxonomy.taxonomyVersion).toBe(TAXONOMY_VERSION);
  });

  it("does not use substring matching", () => {
    const themes = taxonomy.memberships
      .filter((membership) => membership.entityKey === "project:not-exact")
      .map((membership) => membership.themeId);
    expect(themes).toEqual([]);
  });

  it("rolls organization counts up from explicitly associated projects", () => {
    expect(taxonomy.counts.health.projects).toBe(1);
    expect(taxonomy.counts.health.organizations).toBe(1);
    expect(taxonomy.counts["open-data"].organizations).toBe(1);
  });

  it("exposes the members behind each theme count", () => {
    expect(taxonomy.members.health.projects).toEqual(["health-one"]);
    expect(taxonomy.members.health.organizations).toEqual(["steward"]);
    expect(taxonomy.members["open-data"].projects).toEqual(["data-one"]);
    expect(taxonomy.members["open-data"].organizations).toEqual(["data-org"]);
  });

  it("builds a textual matrix with mapped and not-mapped states", () => {
    expect(taxonomy.matrix.rows).toHaveLength(1);
    expect(taxonomy.matrix.columns).toHaveLength(12);
    const identity = row?.cells.find((cell) => cell.themeId === "block-identity");
    const consent = row?.cells.find((cell) => cell.themeId === "block-consent");
    expect(identity?.state).toBe("documented");
    expect(identity?.rawValue).toBe("Identity");
    expect(identity?.evidenceId).toBeTruthy();
    expect(consent?.state).toBe("not-mapped");
    expect(consent?.rawValue).toBeNull();
  });

  it("reports unmapped projects without deleting them", () => {
    expect(taxonomy.unmapped.projects).toEqual(["not-exact", "unmapped"]);
    expect(taxonomy.stats.unmappedProjects).toBe(2);
  });

  it("exports a CSV row per matrix project", () => {
    const csv = capabilitiesCsv(taxonomy);
    expect(csv.split("\n")[0]).toContain('"project_id","project_name"');
    expect(csv.trim().split("\n")).toHaveLength(2);
    expect(csv).toContain('"health-one","Health One"');
  });
});
