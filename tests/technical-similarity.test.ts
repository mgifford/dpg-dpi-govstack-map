import { describe, expect, it } from "vitest";
import type { AtlasDataset } from "../src/lib/schema";
import type { RepositoryTechnicalProfile, TechnologyEvidence } from "../src/lib/technology";
import { buildTechnicalSimilarity } from "../src/lib/technical-similarity";

function evidence(
  technologyId: string,
  repositoryId: string,
  role: TechnologyEvidence["role"] = "runtime"
): TechnologyEvidence {
  return {
    technologyId,
    category: "framework",
    role,
    declaredVersion: null,
    confidence: "confirmed",
    repositoryId,
    sourcePath: "package.json",
    sourceUrl: `${repositoryId}/blob/HEAD/package.json`,
    observedAt: "2026-12-08T00:00:00.000Z",
    detectionRule: "test"
  };
}

function profile(
  repositoryId: string,
  technologies: string[],
  languages: Record<string, number> = { JavaScript: 100 }
): RepositoryTechnicalProfile {
  return {
    repositoryId,
    revision: null,
    languages,
    observedAt: "2026-12-08T00:00:00.000Z",
    technologies: technologies.map((technology) => evidence(technology, repositoryId))
  };
}

const dataset = {
  generated_at: "2026-12-08T00:00:00.000Z",
  projects: [
    { id: "a", name: "A", repository_urls: ["https://github.com/example/a"] },
    { id: "b", name: "B", repository_urls: ["https://github.com/example/b"] },
    { id: "c", name: "C", repository_urls: ["https://github.com/example/c"] },
    { id: "d", name: "D", repository_urls: ["https://github.com/example/d"] }
  ],
  repositories: []
} as unknown as AtlasDataset;

const profiles: RepositoryTechnicalProfile[] = [
  profile("https://github.com/example/a", ["react-native", "react"]),
  profile("https://github.com/example/b", ["react-native", "react"]),
  profile("https://github.com/example/c", ["react", "drupal"], { PHP: 100 }),
  profile("https://github.com/example/d", ["react", "drupal"], { PHP: 100 })
];

describe("technical similarity", () => {
  it("favours rare shared technology over a common one", () => {
    const similarity = buildTechnicalSimilarity(dataset, profiles);
    const ab = similarity.pairs.find((pair) => pair.a.id === "a" && pair.b.id === "b");
    const cd = similarity.pairs.find((pair) => pair.a.id === "c" && pair.b.id === "d");
    const ac = similarity.pairs.find((pair) => pair.a.id === "a" && pair.b.id === "c");
    expect(ab?.score).toBeGreaterThan(ac?.score ?? 0);
    expect(cd?.score).toBeGreaterThan(ac?.score ?? 0);
    expect(ab?.sharedTechnologies.map((item) => item.id)).toContain("react-native");
  });

  it("reports coverage and lowers confidence when a project has partial profiles", () => {
    const partialDataset = {
      ...dataset,
      projects: dataset.projects.map((project) =>
        project.id === "a"
          ? {
              ...project,
              repository_urls: [
                "https://github.com/example/a",
                "https://github.com/example/a-second"
              ]
            }
          : project
      )
    } as AtlasDataset;
    const similarity = buildTechnicalSimilarity(partialDataset, profiles);
    const ab = similarity.pairs.find((pair) => pair.a.id === "a" && pair.b.id === "b");
    expect(ab?.coverage.a).toMatchObject({ profiled: 1, total: 2, complete: false });
    expect(ab?.confidence).toBe("medium");
  });

  it("omits projects with no shared controlled technology", () => {
    const similarity = buildTechnicalSimilarity(dataset, [
      profile("https://github.com/example/a", ["react-native"]),
      profile("https://github.com/example/b", ["drupal"], { PHP: 100 })
    ]);
    expect(similarity.pairs).toEqual([]);
  });

  it("is deterministic and caps neighbours per project", () => {
    const first = buildTechnicalSimilarity(dataset, profiles);
    const second = buildTechnicalSimilarity(dataset, structuredClone(profiles));
    expect(second).toEqual(first);
    expect(first.stats.projectsCompared).toBe(4);
    expect(first.stats.pairs).toBe(6);
    for (const project of ["a", "b", "c", "d"]) {
      expect(
        first.pairs.filter((pair) => pair.a.id === project || pair.b.id === project).length
      ).toBeLessThanOrEqual(5);
    }
  });
});
