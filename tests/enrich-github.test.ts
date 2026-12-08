import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { enrichProjectRepositories, enrichWithGitHub } from "../scripts/enrich-github";
import { findRepository } from "../src/lib/community-health";
import { projectSchema, type Project } from "../src/lib/schema";

// A real record, pointed at a repository that only this test's fake GitHub knows. Values the
// monthly update refreshes are reset, so the test does not depend on the latest data.
const atlas = JSON.parse(readFileSync(path.resolve("data/processed/atlas.json"), "utf8"));
const consul = atlas.projects.find((p: { id: string }) => p.id === "consul-democracy");
const provenance = { ...consul.provenance };
delete provenance.issue_closure_rate;
const project: Project = projectSchema.parse({
  ...consul,
  repository_urls: ["https://github.com/atlas-test-owner/atlas-test-repo"],
  community_health: {
    ...consul.community_health,
    commits_last_12_months: 77,
    issue_closure_rate: null
  },
  provenance
});

const now = Date.now();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function fakeGitHub(url: string, init?: RequestInit): Response {
  const u = new URL(url);
  if (u.hostname === "api.scorecard.dev") {
    return json({
      date: "2026-11-30",
      score: 7.5,
      scorecard: { version: "v5.7.0" }
    });
  }
  if (u.pathname === "/graphql") {
    expect(init?.method).toBe("POST");
    return json({
      data: { repository: { open: { totalCount: 20 }, closed: { totalCount: 180 } } }
    });
  }
  const repositoryMatch = u.pathname.match(/^\/repos\/atlas-test-owner\/[^/]+(\/.*)?$/);
  if (!repositoryMatch) {
    return json({ message: "Not Found" }, 404);
  }
  const p = repositoryMatch[1] ?? "";
  if (p === "") {
    return json({
      stargazers_count: 10,
      forks_count: 2,
      watchers_count: 10,
      open_issues_count: 31, // REST: includes open pull requests
      pushed_at: "2026-12-01T00:00:00Z",
      archived: false
    });
  }
  if (p === "/stats/commit_activity") return json(Array.from({ length: 52 }, () => ({ total: 5 })));
  if (p === "/stats/contributors") {
    return json([
      { author: { login: "alice" }, weeks: [{ w: (now - 7 * 86_400_000) / 1000, c: 3 }] },
      { author: { login: "old-user" }, weeks: [{ w: (now - 500 * 86_400_000) / 1000, c: 9 }] },
      {
        author: { login: "dependabot[bot]" },
        weeks: [{ w: (now - 7 * 86_400_000) / 1000, c: 5 }]
      }
    ]);
  }
  if (p === "/contributors") {
    const page = Number(u.searchParams.get("page"));
    return json(
      Array.from({ length: page === 1 ? 100 : 20 }, (_, i) => ({ login: `u${page}-${i}` }))
    );
  }
  if (p === "/releases") {
    return json([
      {
        tag_name: "v2",
        published_at: "2026-11-01T00:00:00Z",
        assets: [{ download_count: 7 }, { download_count: 5 }]
      },
      { tag_name: "v1", published_at: "2026-05-01T00:00:00Z", assets: [] }
    ]);
  }
  if (p === "/contents") {
    return json([
      { name: "code_of_conduct.md", type: "file" },
      { name: "README.md", type: "file" },
      { name: ".github", type: "dir" },
      { name: "Docs", type: "dir" },
      { name: "src", type: "dir" }
    ]);
  }
  if (p === "/contents/.github") return json([{ name: "SECURITY.md", type: "file" }]);
  if (p === "/contents/Docs") return json([{ name: "Accessibility.md", type: "file" }]);
  return json({ message: "Not Found" }, 404);
}

describe("enrichWithGitHub", () => {
  beforeEach(() => {
    vi.stubEnv("GITHUB_TOKEN", "test-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => fakeGitHub(url, init))
    );
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await rm(path.resolve("data/raw/github/repos/atlas-test-owner"), {
      recursive: true,
      force: true
    });
    for (const repo of ["atlas-test-repo", "atlas-test-repo-mobile", "atlas-test-repo-cms"]) {
      await rm(path.resolve(`data/raw/github/graphql/atlas-test-owner-${repo}-issues.json`), {
        force: true
      });
    }
  });

  it("reads governance files, all contributors, issue counts and recent activity", async () => {
    const { project: enriched, repository } = await enrichWithGitHub(project);

    expect(repository?.governance_files).toEqual([
      "CODE_OF_CONDUCT.md",
      "SECURITY.md",
      "ACCESSIBILITY.md"
    ]);
    expect(repository?.accessibility_file).toBe(true);
    expect(repository?.docs_folder).toBe(true);
    expect(repository?.archived).toBe(false);
    expect(repository?.release_downloads).toBe(12);
    expect(repository?.release_assets).toBe(2);
    expect(repository?.code_of_conduct).toBe(true);
    expect(repository?.security_policy).toBe(true);
    expect(repository?.contributors).toBe(120);
    expect(repository?.top_contributor_share).toBe(1);
    expect(repository?.contributor_commit_total).toBe(3);
    expect(repository?.contributor_sample_size).toBe(1);
    expect(repository?.bots_excluded).toBe(1);
    expect(repository?.openssf_score).toBe(7.5);
    expect(repository?.open_issues).toBe(20);
    expect(repository?.closed_issues).toBe(180);
    expect(repository?.collection.metadata.state).toBe("fresh");
    expect(repository?.collection.releases.state).toBe("fresh");

    expect(enriched.community_health.commits_last_12_months).toBe(260);
    expect(enriched.community_health.contributors_last_12_months).toBe(1);
    expect(enriched.community_health.issue_closure_rate).toBe(0.9);
    expect(enriched.community_health.openssf_scorecard).toBe(7.5);
    expect(enriched.provenance.issue_closure_rate?.[0]?.source).toBe("GitHub GraphQL API");
    expect(repository?.provenance.top_contributor_share?.[0]?.source).toContain(
      "contributor statistics"
    );
    expect(enriched.provenance.openssf_scorecard?.[0]?.source).toBe("OpenSSF Scorecard API");
    expect(() => projectSchema.parse(enriched)).not.toThrow();
  });

  it("keeps curated scores while refreshing repository facts", async () => {
    const curated = projectSchema.parse({
      ...project,
      maturity_scores_basis: "curated",
      activity_score: 42,
      sustainability_score: 43,
      maturity_level: "growing",
      maturity_scores: {
        ...project.maturity_scores,
        code: { score: 42, rationale: "Curated code score." },
        sustainability: { score: 43, rationale: "Curated sustainability score." }
      }
    });

    const { project: enriched } = await enrichWithGitHub(curated);

    expect(enriched.activity_score).toBe(42);
    expect(enriched.sustainability_score).toBe(43);
    expect(enriched.maturity_level).toBe("growing");
    expect(enriched.maturity_scores.code.rationale).toBe("Curated code score.");
    // Repository facts still refresh.
    expect(enriched.community_health.commits_last_12_months).toBe(260);
    expect(enriched.community_health.issue_closure_rate).toBe(0.9);
  });

  it("collects multiple repositories and does not sum project-level counts", async () => {
    const multiple = projectSchema.parse({
      ...project,
      repository_urls: [
        "https://github.com/atlas-test-owner/atlas-test-repo-mobile/",
        "https://github.com/atlas-test-owner/atlas-test-repo-cms/"
      ]
    });
    const result = await enrichProjectRepositories(multiple);

    expect(result.repositories).toHaveLength(2);
    expect(result.repositories.map((repository) => repository.role)).toEqual([
      "mobile application",
      "backend"
    ]);
    const primary = findRepository(result.project, result.repositories);
    expect(primary?.role).toBe("mobile application");
    expect(result.project.community_health.contributors_last_12_months).toBe(1);
    expect(primary?.contributors).toBe(120);
  });

  it("keeps the ingested figures when statistics and issue counts are unavailable", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");
    vi.stubEnv("ATLAS_STATS_RETRY_DELAY_MS", "0");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) =>
        url.includes("/stats/") ? new Response("{}", { status: 202 }) : fakeGitHub(url, init)
      )
    );
    const { project: enriched, repository } = await enrichWithGitHub(project);

    expect(enriched.community_health.commits_last_12_months).toBe(77);
    expect(enriched.community_health.issue_closure_rate).toBeNull();
    expect(enriched.provenance.issue_closure_rate).toBeUndefined();
    expect(repository?.open_issues).toBe(31);
    expect(repository?.closed_issues).toBe(0);
    expect(repository?.collection.contributor_statistics.state).toBe("pending");
  });
});
