import { describe, expect, it } from "vitest";
import type { AtlasDataset } from "../src/lib/schema";
import { checkRepositoryCoverage } from "../scripts/lib/publication-guard";

function dataset(repositories: number, projects: number): AtlasDataset {
  return {
    generated_at: "2026-01-01T00:00:00.000Z",
    version: "test",
    sources: [],
    projects: Array.from({ length: projects }, (_, index) => ({
      id: `project-${index}`,
      name: `Project ${index}`,
      repository_urls: ["https://github.com/owner/repo"],
      community_health: {}
    })),
    organizations: [],
    people: [],
    deployments: [],
    repositories: Array.from({ length: repositories }, (_, index) => ({
      platform: "github",
      url: `https://github.com/owner/repo-${index}`,
      stars: 1,
      forks: 1,
      watchers: 1,
      contributors: 1,
      open_issues: 0,
      closed_issues: 0,
      releases: 0,
      commit_frequency: 0,
      bus_factor: 1,
      code_of_conduct: false,
      contributing_guidelines: false,
      security_policy: false,
      provenance: {}
    })),
    relationships: [],
    standards: []
  } as unknown as AtlasDataset;
}

describe("repository publication guard", () => {
  it("refuses a large drop in successful repository records", () => {
    const result = checkRepositoryCoverage(dataset(10, 10), dataset(5, 5));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Refusing publication");
  });

  it("allows a normal refresh and an explicit override", () => {
    expect(checkRepositoryCoverage(dataset(10, 10), dataset(9, 9)).ok).toBe(true);
    expect(checkRepositoryCoverage(dataset(10, 10), dataset(5, 5), { allowDrop: true }).ok).toBe(
      true
    );
  });

  it("does not fail when there is no previous snapshot", () => {
    expect(checkRepositoryCoverage(null, dataset(5, 5)).ok).toBe(true);
  });
});
