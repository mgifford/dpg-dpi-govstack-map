import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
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

// The GraphQL snapshot's answer for the same repository the REST routes below describe.
const snapshotRepository = () => ({
  stargazerCount: 10,
  forkCount: 2,
  pushedAt: "2026-12-01T00:00:00Z",
  isArchived: false,
  fundingLinks: [
    { platform: "GITHUB", url: "https://github.com/sponsors/atlas-test-owner" },
    { platform: "CUSTOM", url: "https://example.org/donate" }
  ],
  hasSponsorshipsEnabled: true,
  open: { totalCount: 20 },
  closed: { totalCount: 180 },
  sample: { nodes: [] },
  releases: {
    totalCount: 2,
    pageInfo: { hasNextPage: false, endCursor: null as string | null },
    nodes: [
      { tagName: "v2", publishedAt: "2026-11-01T00:00:00Z" },
      { tagName: "v1", publishedAt: "2026-05-01T00:00:00Z" }
    ]
  },
  latestReleases: {
    nodes: [
      { tagName: "v2", releaseAssets: { nodes: [{ downloadCount: 7 }, { downloadCount: 5 }] } },
      { tagName: "v1", releaseAssets: { nodes: [] } }
    ]
  },
  defaultBranchRef: { target: { history: { totalCount: 260 } } },
  root: {
    entries: [
      { name: "code_of_conduct.md", type: "blob" },
      { name: "README.md", type: "blob" },
      { name: ".github", type: "tree" },
      // Git paths are case-sensitive, so "HEAD:docs" finds nothing here and REST reads Docs/.
      { name: "Docs", type: "tree" },
      { name: "src", type: "tree" }
    ]
  },
  dotGithub: { entries: [{ name: "SECURITY.md", type: "blob" }] },
  docs: null
});
let snapshotAnswer: () => Response = () =>
  json({ data: { repository: snapshotRepository(), stale: { issueCount: 3 } } });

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
    if (String(init?.body).includes("RepositorySnapshot")) return snapshotAnswer();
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
    snapshotAnswer = () =>
      json({ data: { repository: snapshotRepository(), stale: { issueCount: 3 } } });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    const graphqlCache = path.resolve("data/raw/github/graphql");
    for (const file of await readdir(graphqlCache).catch(() => [] as string[])) {
      if (file.startsWith("atlas-test-owner-"))
        await rm(path.join(graphqlCache, file), { force: true });
    }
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
    expect(repository?.funding_links).toEqual([
      { platform: "GITHUB", url: "https://github.com/sponsors/atlas-test-owner" },
      { platform: "CUSTOM", url: "https://example.org/donate" }
    ]);
    expect(repository?.has_sponsorships_enabled).toBe(true);
    expect(repository?.collection.funding_links?.state).toBe("fresh");
    expect(repository?.collection.sponsorships_enabled?.state).toBe("fresh");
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
    expect(repository?.stale_open_issue_count).toBe(3);
    expect(repository?.provenance.url?.[0]?.note).toContain("GraphQL");
    expect(() => projectSchema.parse(enriched)).not.toThrow();
  });

  it("reads most facts in one GraphQL request, and only the rest through REST", async () => {
    await enrichWithGitHub(project);
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    const github = urls.filter((url) => url.startsWith("https://api.github.com/"));

    expect(github.filter((url) => url.endsWith("/graphql"))).toHaveLength(1);
    // REST: contributor statistics, two pages of contributors, and Docs/ (not spelt "docs").
    expect(
      github.filter((url) => !url.endsWith("/graphql")).map((url) => new URL(url).pathname)
    ).toEqual(
      expect.arrayContaining([
        "/repos/atlas-test-owner/atlas-test-repo/stats/contributors",
        "/repos/atlas-test-owner/atlas-test-repo/contributors",
        "/repos/atlas-test-owner/atlas-test-repo/contents/Docs"
      ])
    );
    expect(github).toHaveLength(5);
    for (const unread of ["/stats/commit_activity", "/releases", "/contents/.github"]) {
      expect(urls.some((url) => url.includes(unread))).toBe(false);
    }
  });

  it("reads a piece the snapshot could not answer through REST", async () => {
    snapshotAnswer = () =>
      json({
        data: {
          repository: { ...snapshotRepository(), defaultBranchRef: { target: { history: null } } },
          stale: { issueCount: 3 }
        },
        errors: [
          {
            type: "TIMEOUT",
            message: "Timed out",
            path: ["repository", "defaultBranchRef", "target", "history"]
          }
        ]
      });
    const { project: enriched, repository } = await enrichWithGitHub(project);

    expect(enriched.community_health.commits_last_12_months).toBe(260);
    expect(repository?.collection.commit_activity.sourceUrl).toContain("/stats/commit_activity");
    expect(repository?.collection.metadata.sourceUrl).toContain("/graphql");
  });

  it("reads everything through REST when the snapshot fails", async () => {
    snapshotAnswer = () => json({ message: "Bad credentials" }, 401);
    const { project: enriched, repository } = await enrichWithGitHub(project);

    expect(repository?.stars).toBe(10);
    expect(repository?.release_downloads).toBe(12);
    expect(repository?.funding_links).toBeNull();
    expect(repository?.has_sponsorships_enabled).toBeNull();
    expect(repository?.governance_files).toEqual([
      "CODE_OF_CONDUCT.md",
      "SECURITY.md",
      "ACCESSIBILITY.md"
    ]);
    expect(enriched.community_health.commits_last_12_months).toBe(260);
    expect(repository?.provenance.url?.[0]?.note).toContain("REST");
  });

  it("does not repeat a missing repository through REST", async () => {
    snapshotAnswer = () =>
      json({
        data: { repository: null, stale: { issueCount: 0 } },
        errors: [{ type: "NOT_FOUND", message: "Could not resolve", path: ["repository"] }]
      });
    const { repository } = await enrichWithGitHub(project);

    expect(repository).toBeNull();
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(urls.some((url) => url.endsWith("/repos/atlas-test-owner/atlas-test-repo"))).toBe(false);
    expect(urls.some((url) => url.includes("/releases"))).toBe(false);
  });

  it("reads further release pages through GraphQL", async () => {
    const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();
    snapshotAnswer = () => {
      const repository = snapshotRepository();
      repository.releases = {
        totalCount: 3,
        pageInfo: { hasNextPage: true, endCursor: "cursor-1" },
        nodes: [
          { tagName: "v2", publishedAt: daysAgo(10) },
          { tagName: "v1", publishedAt: daysAgo(100) }
        ]
      };
      return json({ data: { repository, stale: { issueCount: 3 } } });
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) =>
        String(init?.body).includes("RepositoryReleases")
          ? json({
              data: {
                repository: {
                  releases: {
                    totalCount: 3,
                    pageInfo: { hasNextPage: false, endCursor: null },
                    nodes: [{ tagName: "v0", publishedAt: daysAgo(200) }]
                  }
                }
              }
            })
          : fakeGitHub(url, init)
      )
    );
    const { repository } = await enrichWithGitHub(project);

    expect(repository?.releases).toBe(3);
    expect(repository?.releases_complete).toBe(true);
    expect(repository?.release_downloads).toBe(12);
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
