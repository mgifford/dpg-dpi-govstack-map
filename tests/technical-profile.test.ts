import { describe, expect, it } from "vitest";
import {
  buildProjectTechnicalProfile,
  projectTechnicalProfile
} from "../src/lib/technical-profile";
import type { RepositoryTechnicalProfile, TechnologyEvidence } from "../src/lib/technology";

function evidence(
  technologyId: string,
  role: TechnologyEvidence["role"],
  category = "framework",
  repositoryId = "https://github.com/example/repo",
  version: string | null = null
): TechnologyEvidence {
  return {
    technologyId,
    category,
    role,
    declaredVersion: version,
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
  languages: Record<string, number>,
  technologies: TechnologyEvidence[]
): RepositoryTechnicalProfile {
  return {
    repositoryId,
    revision: "abc123",
    languages,
    technologies,
    observedAt: "2026-12-08T00:00:00.000Z"
  };
}

describe("project technical profiles", () => {
  it("aggregates Bebbo's mobile and CMS repositories", () => {
    const mobile = "https://github.com/UNICEFECAR/parenting-app-bebbo-mobile";
    const cms = "https://github.com/UNICEFECAR/parenting-app-bebbo-CMS";
    const result = buildProjectTechnicalProfile("bebbo-parenting-app", [
      {
        repositoryId: mobile,
        role: "mobile application",
        profile: profile(mobile, { JavaScript: 900, TypeScript: 100 }, [
          evidence("react-native", "runtime", "mobile-framework", mobile, "0.74.0"),
          evidence("react-native", "runtime", "mobile-framework", mobile, "0.74.0"),
          evidence("jest", "testing", "testing", mobile)
        ])
      },
      {
        repositoryId: cms,
        role: "backend",
        profile: profile(cms, { PHP: 300 }, [evidence("drupal", "runtime", "cms", cms, "^10.2")])
      }
    ]);
    expect(result).not.toBeNull();
    expect(result?.languages[0]).toMatchObject({
      language: "JavaScript",
      bytes: 900,
      percentage: 69.2
    });
    expect(result?.languages.find((entry) => entry.language === "PHP")).toMatchObject({
      bytes: 300,
      repositoryCount: 1
    });
    const reactNative = result?.technologies.find((entry) => entry.technologyId === "react-native");
    expect(reactNative).toMatchObject({
      repositoryCount: 1,
      evidenceCount: 2,
      declaredVersions: ["0.74.0"],
      roles: ["runtime"]
    });
    expect(result?.technologies.find((entry) => entry.technologyId === "drupal")).toMatchObject({
      roles: ["runtime"],
      category: "cms"
    });
    expect(result?.technologies.find((entry) => entry.technologyId === "jest")).toMatchObject({
      roles: ["testing"]
    });
  });

  it("keeps runtime and testing roles separate when a technology appears in both", () => {
    const result = buildProjectTechnicalProfile("project", [
      {
        repositoryId: "https://github.com/example/one",
        role: "core application",
        profile: profile("https://github.com/example/one", {}, [
          evidence("react", "runtime"),
          evidence("react", "development")
        ])
      }
    ]);
    expect(result?.technologies[0].roles).toEqual(["runtime", "development"]);
    expect(result?.technologies[0].evidenceCount).toBe(2);
  });

  it("reports incomplete coverage when only some repositories have profiles", () => {
    const result = buildProjectTechnicalProfile(
      "project",
      [
        {
          repositoryId: "https://github.com/example/one",
          role: "backend",
          profile: profile("https://github.com/example/one", {}, [evidence("drupal", "runtime")])
        }
      ],
      2
    );
    expect(result?.repositoryCount).toBe(2);
    expect(result?.profiledRepositoryCount).toBe(1);
    expect(result?.complete).toBe(false);
  });

  it("returns null when no repository has a profile", () => {
    expect(buildProjectTechnicalProfile("project", [])).toBeNull();
  });

  it("sorts technologies deterministically by category and id", () => {
    const result = buildProjectTechnicalProfile("project", [
      {
        repositoryId: "https://github.com/example/one",
        role: "backend",
        profile: profile("https://github.com/example/one", {}, [
          evidence("symfony", "runtime"),
          evidence("drupal", "runtime", "cms")
        ])
      }
    ]);
    expect(result?.technologies.map((entry) => entry.technologyId)).toEqual(["drupal", "symfony"]);
  });
});

describe("project technical profile matching", () => {
  it("matches trailing-slash and case variants through canonical identity", () => {
    const fixture = profile(
      "https://github.com/UNICEFECAR/parenting-app-bebbo-mobile",
      { JavaScript: 10 },
      [evidence("react-native", "runtime")]
    );
    const result = projectTechnicalProfile(
      {
        id: "bebbo-parenting-app",
        repository_urls: ["https://github.com/unicefecar/parenting-app-bebbo-mobile/"]
      } as never,
      [
        {
          url: "https://github.com/unicefecar/parenting-app-bebbo-mobile/",
          role: "mobile application"
        } as never
      ],
      [fixture]
    );
    expect(result?.profiledRepositoryCount).toBe(1);
    expect(result?.repositoryCount).toBe(1);
    expect(result?.complete).toBe(true);
  });

  it("returns null when the project has no profiled repository", () => {
    const result = projectTechnicalProfile(
      { id: "project", repository_urls: ["https://github.com/example/repo"] } as never,
      [],
      []
    );
    expect(result).toBeNull();
  });
});
