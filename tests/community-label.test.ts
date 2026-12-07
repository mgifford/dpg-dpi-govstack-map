import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  COMMUNITY_SIGNALS,
  communityBand,
  communityLabel,
  findRepository
} from "../src/lib/community-label";
import { projectSchema, repositorySchema, type Project, type Repository } from "../src/lib/schema";

const atlas = JSON.parse(readFileSync(path.resolve("data/processed/atlas.json"), "utf8"));
const consul: Project = projectSchema.parse(
  atlas.projects.find((p: { id: string }) => p.id === "consul-democracy")
);

function repository(overrides: Partial<Repository> = {}): Repository {
  return repositorySchema.parse({
    platform: "github",
    url: "https://github.com/example/app",
    stars: 2702,
    forks: 3052,
    watchers: 2702,
    contributors: 466,
    open_issues: 20,
    closed_issues: 180,
    releases: 4,
    latest_release: "v1.0.0",
    latest_commit: "2026-12-04T10:00:00Z",
    commit_frequency: 5,
    bus_factor: 3,
    governance_files: ["CODE_OF_CONDUCT.md", "SECURITY.md"],
    code_of_conduct: true,
    contributing_guidelines: false,
    security_policy: true,
    accessibility_file: false,
    docs_folder: false,
    archived: false,
    release_downloads: 0,
    release_assets: 6,
    provenance: { url: [{ source: "GitHub API", retrieved_at: "2026-12-05T08:00:00Z" }] },
    ...overrides
  });
}

const project = (overrides: Partial<Project> = {}): Project => ({
  ...consul,
  repository_urls: ["https://github.com/example/app"],
  documentation_urls: [],
  ...overrides
});

describe("Community Health label", () => {
  it("uses OCC's signals and points, adding up to 100", () => {
    expect(COMMUNITY_SIGNALS.map((s) => [s.key, s.points])).toEqual([
      ["contributors", 20],
      ["recency", 20],
      ["accessibility", 15],
      ["security", 15],
      ["docs", 10],
      ["code_of_conduct", 5],
      ["stars", 5],
      ["forks", 5],
      ["downloads", 5]
    ]);
    expect(COMMUNITY_SIGNALS.reduce((sum, s) => sum + s.points, 0)).toBe(100);
  });

  it("scores Fineract's OCC facts as OCC does: 70, moderate", () => {
    const label = communityLabel(project(), [repository()]);
    expect(label.status).toBe("scored");
    expect(label.score).toBe(70);
    expect(label.band).toBe("moderate");
    expect(label.checked_at).toBe("2026-12-05");
    expect(label.signals.reduce((sum, s) => sum + s.points, 0)).toBe(label.score);
    const value = (key: string) => label.signals.find((s) => s.key === key)?.value;
    expect(value("stars")).toBe("2,702");
    expect(value("docs")).toBe("No docs folder or link");
    expect(value("downloads")).toBe("None counted");
  });

  it("counts a documentation link in the record as documentation", () => {
    const label = communityLabel(project({ documentation_urls: ["https://docs.example.org"] }), [
      repository()
    ]);
    expect(label.signals.find((s) => s.key === "docs")).toMatchObject({
      value: "Present",
      points: 10
    });
    expect(label.score).toBe(80);
  });

  it("says Unknown, and scores zero, for facts that were not read", () => {
    const label = communityLabel(project(), [
      repository({ accessibility_file: null, docs_folder: null, release_downloads: null })
    ]);
    for (const key of ["accessibility", "docs", "downloads"]) {
      expect(label.signals.find((s) => s.key === key)).toMatchObject({
        value: "Unknown",
        known: false,
        points: 0
      });
    }
  });

  it("tells no release files apart from files nobody downloaded", () => {
    const none = communityLabel(project(), [repository({ release_assets: 0 })]);
    expect(none.signals.find((s) => s.key === "downloads")?.value).toBe("No release files");
    const many = communityLabel(project(), [repository({ release_downloads: 12_345 })]);
    expect(many.signals.find((s) => s.key === "downloads")).toMatchObject({
      value: "12,345",
      points: 5
    });
  });

  it("counts commit age from the day the repository was read", () => {
    const stale = repository({ latest_commit: "2026-08-01T00:00:00Z" });
    // 126 days before 2026-12-05: within a year, so 12 points, however late the build runs.
    expect(
      communityLabel(project(), [stale]).signals.find((s) => s.key === "recency")?.points
    ).toBe(12);
  });

  it("does not score an archived repository", () => {
    const label = communityLabel(project(), [repository({ archived: true })]);
    expect(label).toMatchObject({ status: "archived", score: null, band: null });
    expect(label.signals).toHaveLength(9);
  });

  it("does not score a project without repository data", () => {
    const label = communityLabel(project({ repository_urls: ["https://github.com/gone/away"] }), [
      repository()
    ]);
    expect(label).toMatchObject({ status: "no-repository", score: null, signals: [] });
  });

  it("scores a GitLab project on what GitLab offers", () => {
    const gitlab = repository({
      platform: "gitlab",
      url: "https://gitlab.com/example/app",
      release_downloads: null,
      release_assets: null
    });
    const label = communityLabel(
      project({ repository_urls: ["https://gitlab.com/example/app/"] }),
      [gitlab]
    );
    expect(label.platform).toBe("gitlab");
    expect(label.signals.find((s) => s.key === "downloads")?.value).toBe("Unknown");
  });

  it("matches repository URLs whatever their case or trailing .git", () => {
    expect(
      findRepository(project({ repository_urls: ["https://GitHub.com/Example/App.git"] }), [
        repository()
      ])
    ).toBeDefined();
  });

  it("bands like OCC", () => {
    expect([75, 74, 50, 49, 25, 24].map(communityBand)).toEqual([
      "strong",
      "moderate",
      "moderate",
      "limited",
      "limited",
      "weak"
    ]);
  });
});
