import { describe, expect, it } from "vitest";
import type { AtlasDataset } from "../src/lib/schema";
import type { RepositoryTechnicalProfile } from "../src/lib/technology";
import { buildTechnologyIndex } from "../src/lib/technology-index";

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
    {
      id: "chamilo",
      name: "Chamilo",
      repository_urls: ["https://github.com/chamilo/chamilo-lms"]
    }
  ],
  repositories: [{ url: "https://github.com/chamilo/chamilo-lms", role: "core application" }]
} as unknown as AtlasDataset;

function evidence(
  technologyId: string,
  role: "runtime" | "testing",
  repositoryId: string,
  sourcePath: string,
  version: string | null = null
) {
  return {
    technologyId,
    category: role === "testing" ? "testing" : "framework",
    role,
    declaredVersion: version,
    confidence: "confirmed" as const,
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
        "package.json",
        "0.74.0"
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
        "composer.json",
        "^10.2"
      )
    ]
  },
  {
    repositoryId: "https://github.com/chamilo/chamilo-lms",
    revision: null,
    languages: { PHP: 100 },
    observedAt: "2026-12-08T00:00:00.000Z",
    technologies: [
      evidence(
        "symfony",
        "runtime",
        "https://github.com/chamilo/chamilo-lms",
        "composer.json",
        "^6.4"
      ),
      evidence(
        "doctrine",
        "runtime",
        "https://github.com/chamilo/chamilo-lms",
        "composer.json",
        "^2.17"
      )
    ]
  }
];

describe("technology index", () => {
  it("builds stable technology entries linked to projects and repositories", () => {
    const index = buildTechnologyIndex(dataset, profiles);
    expect(index.stats).toMatchObject({
      technologies: 5,
      projectsWithProfiles: 2,
      repositoriesWithProfiles: 3,
      evidenceItems: 5
    });
    const reactNative = index.technologies.find((entry) => entry.id === "react-native");
    expect(reactNative).toMatchObject({
      name: "React Native",
      category: "framework",
      roles: ["runtime"],
      declaredVersions: ["0.74.0"]
    });
    expect(reactNative?.projects).toEqual([
      { id: "bebbo-parenting-app", name: "Bebbo Parenting App" }
    ]);
  });

  it("keeps runtime and testing roles and repository roles separate", () => {
    const index = buildTechnologyIndex(dataset, profiles);
    const jest = index.technologies.find((entry) => entry.id === "jest");
    expect(jest?.roles).toEqual(["testing"]);
    const symfony = index.technologies.find((entry) => entry.id === "symfony");
    expect(symfony?.repositories[0]).toMatchObject({
      url: "https://github.com/chamilo/chamilo-lms",
      role: "core application",
      projectId: "chamilo"
    });
  });

  it("ignores profiles that are not linked to an Atlas project", () => {
    const index = buildTechnologyIndex(dataset, [
      ...profiles,
      {
        repositoryId: "https://github.com/unknown/repo",
        revision: null,
        languages: null,
        observedAt: null,
        technologies: [
          evidence("unknown-tech", "runtime", "https://github.com/unknown/repo", "package.json")
        ]
      }
    ]);
    expect(index.technologies.some((entry) => entry.id === "unknown-tech")).toBe(false);
    expect(index.stats.repositoriesWithProfiles).toBe(3);
  });

  it("sorts technologies by display name and is deterministic", () => {
    const first = buildTechnologyIndex(dataset, profiles);
    const second = buildTechnologyIndex(dataset, structuredClone(profiles));
    expect(second).toEqual(first);
    expect(first.technologies.map((entry) => entry.name)).toEqual([
      "Doctrine",
      "Drupal",
      "Jest",
      "React Native",
      "Symfony"
    ]);
  });
});
