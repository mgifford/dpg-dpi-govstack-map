import { describe, expect, it } from "vitest";
import type { AtlasDataset } from "../src/lib/schema";
import type { RepositoryTechnicalProfile, TechnologyEvidence } from "../src/lib/technology";
import { buildTechnicalGraph } from "../src/lib/technical-graph";

const dataset = {
  generated_at: "2026-12-08T00:00:00.000Z",
  projects: [
    {
      id: "bebbo-parenting-app",
      name: "Bebbo Parenting App",
      repository_urls: [
        "https://github.com/UNICEFECAR/parenting-app-bebbo-mobile/",
        "https://github.com/UNICEFECAR/parenting-app-bebbo-CMS/"
      ]
    },
    { id: "chamilo", name: "Chamilo", repository_urls: ["https://github.com/chamilo/chamilo-lms"] }
  ],
  repositories: []
} as unknown as AtlasDataset;

function evidence(
  technologyId: string,
  role: TechnologyEvidence["role"],
  repositoryId: string,
  sourcePath: string
): TechnologyEvidence {
  return {
    technologyId,
    category: role === "testing" ? "testing" : "framework",
    role,
    declaredVersion: null,
    confidence: "confirmed",
    repositoryId,
    sourcePath,
    sourceUrl: `${repositoryId}/blob/HEAD/${sourcePath}`,
    observedAt: "2026-12-08T00:00:00.000Z",
    detectionRule: "test"
  };
}

const profiles: RepositoryTechnicalProfile[] = [
  {
    repositoryId: "https://github.com/UNICEFECAR/parenting-app-bebbo-mobile/",
    revision: null,
    languages: { JavaScript: 100 },
    observedAt: "2026-12-08T00:00:00.000Z",
    technologies: [
      evidence(
        "react-native",
        "runtime",
        "https://github.com/UNICEFECAR/parenting-app-bebbo-mobile/",
        "package.json"
      ),
      evidence(
        "jest",
        "testing",
        "https://github.com/UNICEFECAR/parenting-app-bebbo-mobile/",
        "package.json"
      )
    ]
  },
  {
    repositoryId: "https://github.com/UNICEFECAR/parenting-app-bebbo-CMS/",
    revision: null,
    languages: { PHP: 100 },
    observedAt: "2026-12-08T00:00:00.000Z",
    technologies: [
      evidence(
        "drupal",
        "runtime",
        "https://github.com/UNICEFECAR/parenting-app-bebbo-CMS/",
        "composer.json"
      )
    ]
  },
  {
    repositoryId: "https://github.com/chamilo/chamilo-lms",
    revision: null,
    languages: { PHP: 100 },
    observedAt: "2026-12-08T00:00:00.000Z",
    technologies: [
      evidence("symfony", "runtime", "https://github.com/chamilo/chamilo-lms", "composer.json")
    ]
  }
];

describe("technical graph", () => {
  it("creates project, technology and language nodes with typed edges", () => {
    const graph = buildTechnicalGraph(dataset, profiles);
    expect(graph.stats).toMatchObject({ projects: 2, technologies: 4, languages: 2 });
    expect(graph.nodes.find((node) => node.id === "technology:react-native")).toMatchObject({
      type: "technology",
      label: "React Native"
    });
    expect(
      graph.edges.find(
        (edge) => edge.source === "bebbo-parenting-app" && edge.target === "technology:drupal"
      )
    ).toMatchObject({ type: "project-uses-technology", role: "runtime" });
    expect(
      graph.edges.find(
        (edge) => edge.source === "bebbo-parenting-app" && edge.target === "technology:jest"
      )
    ).toMatchObject({ type: "project-uses-development-technology", role: "testing" });
  });

  it("keeps language bytes as runtime language edges with evidence", () => {
    const graph = buildTechnicalGraph(dataset, profiles);
    const edge = graph.edges.find(
      (candidate) =>
        candidate.source === "bebbo-parenting-app" && candidate.target === "language:php"
    );
    expect(edge).toMatchObject({ type: "project-has-language", role: "runtime" });
    expect(edge?.evidence[0]).toMatchObject({
      repositoryUrl: "https://github.com/UNICEFECAR/parenting-app-bebbo-CMS/",
      sourcePath: null
    });
  });

  it("does not create cross-project technology edges", () => {
    const graph = buildTechnicalGraph(dataset, profiles);
    expect(
      graph.edges.some(
        (edge) => edge.source === "bebbo-parenting-app" && edge.target === "technology:symfony"
      )
    ).toBe(false);
  });

  it("counts projects that have GitHub URLs but no profile", () => {
    const graph = buildTechnicalGraph(
      {
        ...dataset,
        projects: [
          ...dataset.projects,
          {
            id: "unprofiled",
            name: "Unprofiled",
            repository_urls: ["https://github.com/example/unprofiled"]
          }
        ]
      } as AtlasDataset,
      profiles
    );
    expect(graph.stats.unprofiledProjects).toBe(1);
  });
});
