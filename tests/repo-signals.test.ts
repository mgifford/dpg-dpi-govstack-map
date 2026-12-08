import { afterEach, describe, expect, it, vi } from "vitest";
import { rm } from "node:fs/promises";
import path from "node:path";
import {
  collectPages,
  commitsInLastYear,
  contributorCommitSummary,
  detectGovernanceFiles,
  firstResponseSummary,
  hasDocsFolder,
  issueClosureSummary,
  isBotLogin,
  issueClosureRate,
  recentContributorCount,
  releaseDownloads
} from "../scripts/lib/repo-signals";
import { fetchJsonWithCache } from "../scripts/lib/fetch";

describe("detectGovernanceFiles", () => {
  it("finds files whatever their letter case", () => {
    // The old check upper-cased the names, then looked for "CODE_OF_CONDUCT.md": never a match.
    expect(
      detectGovernanceFiles([
        {
          dir: "",
          names: ["CODE_OF_CONDUCT.md", "contributing.md", "Security.MD", "README.md"]
        }
      ])
    ).toEqual(["CODE_OF_CONDUCT.md", "CONTRIBUTING.md", "SECURITY.md"]);
  });

  it("reads .github/ and docs/ as GitHub does, and common text extensions", () => {
    expect(
      detectGovernanceFiles([
        { dir: "", names: ["README.md"] },
        { dir: ".github", names: ["SECURITY.md", "CODE_OF_CONDUCT"] },
        { dir: "docs", names: ["governance.rst", "CONTRIBUTING.txt"] }
      ])
    ).toEqual(["CODE_OF_CONDUCT.md", "CONTRIBUTING.md", "SECURITY.md", "GOVERNANCE.md"]);
  });

  it("finds ACCESSIBILITY.md, as OCC's label scores it", () => {
    expect(
      detectGovernanceFiles([{ dir: "docs", names: ["accessibility.md", "ACCESSIBILITY-PLAN.md"] }])
    ).toEqual(["ACCESSIBILITY.md"]);
  });

  it("counts publiccode.yml only at the root, and ignores look-alikes", () => {
    expect(detectGovernanceFiles([{ dir: "", names: ["publiccode.yml"] }])).toEqual([
      "PUBLICCODE.YML"
    ]);
    expect(detectGovernanceFiles([{ dir: "docs", names: ["publiccode.yml"] }])).toEqual([]);
    expect(
      detectGovernanceFiles([
        { dir: "", names: ["SECURITY.json", "CONTRIBUTING_GUIDE.md", "security-audit.md"] }
      ])
    ).toEqual([]);
  });
});

describe("issueClosureRate", () => {
  it("is closed over all issues, rounded to two places", () => {
    expect(issueClosureRate(218, 1600)).toBe(0.88);
    expect(issueClosureRate(1, 2)).toBe(0.67);
  });

  it("is null when the counts are unknown or there are no issues", () => {
    expect(issueClosureRate(null, 5)).toBeNull();
    expect(issueClosureRate(3, null)).toBeNull();
    expect(issueClosureRate(0, 0)).toBeNull();
  });
});

describe("contributor and commit statistics", () => {
  const now = Date.UTC(2026, 11, 7);
  const week = (daysAgo: number, c: number) => ({ w: (now - daysAgo * 86_400_000) / 1000, c });

  it("counts authors with a commit in the last 365 days", () => {
    const stats = [
      { weeks: [week(400, 9), week(30, 1)] },
      { weeks: [week(400, 50), week(380, 2)] },
      { weeks: [week(7, 0)] },
      { weeks: [week(364, 3)] }
    ];
    expect(recentContributorCount(stats, now)).toBe(2);
  });

  it("excludes bot logins from active contributors and reports the concentration", () => {
    const stats = [
      { author: { login: "alice" }, weeks: [week(30, 3)] },
      { author: { login: "bob" }, weeks: [week(30, 1)] },
      { author: { login: "dependabot[bot]" }, weeks: [week(30, 5)] },
      { author: { login: "old-user" }, weeks: [week(400, 9)] }
    ];

    expect(isBotLogin("dependabot[bot]")).toBe(true);
    expect(isBotLogin("alice")).toBe(false);
    expect(recentContributorCount(stats, now)).toBe(2);
    expect(contributorCommitSummary(stats, now)).toEqual({
      totalCommits: 4,
      topCommits: 3,
      topShare: 0.75,
      sampleSize: 2,
      botsExcluded: 1,
      contributorsForHalf: 1
    });
  });

  it("computes first response hours and counts no-response and bot comments", () => {
    const since = new Date("2026-01-01T00:00:00Z");
    const until = new Date("2026-12-07T00:00:00Z");
    const issue = (
      createdAt: string,
      author: string,
      comments: { createdAt: string; author: string; type?: string }[]
    ) => ({
      createdAt,
      author: { login: author, __typename: "User" },
      comments: {
        nodes: comments.map((comment) => ({
          createdAt: comment.createdAt,
          author: { login: comment.author, __typename: comment.type ?? "User" }
        }))
      }
    });

    const summary = firstResponseSummary(
      [
        issue("2026-02-01T00:00:00Z", "alice", [
          { createdAt: "2026-02-01T01:00:00Z", author: "alice" },
          { createdAt: "2026-02-01T02:00:00Z", author: "dependabot[bot]", type: "Bot" },
          { createdAt: "2026-02-01T05:00:00Z", author: "bob" }
        ]),
        issue("2026-03-01T00:00:00Z", "bob", [
          { createdAt: "2026-03-01T02:00:00Z", author: "alice" }
        ]),
        issue("2026-04-01T00:00:00Z", "alice", [
          { createdAt: "2026-04-01T01:00:00Z", author: "dependabot[bot]", type: "Bot" }
        ]),
        issue("2025-01-01T00:00:00Z", "alice", [
          { createdAt: "2025-01-01T01:00:00Z", author: "bob" }
        ])
      ],
      since,
      until
    );

    expect(summary).toEqual({
      medianHours: 3.5,
      responded: 2,
      noResponse: 1,
      botsExcluded: 2,
      sampled: 3
    });
  });

  it("sums the last 52 weeks of commit activity", () => {
    const activity = Array.from({ length: 60 }, (_, i) => ({ total: i < 8 ? 100 : 2 }));
    expect(commitsInLastYear(activity)).toBe(104);
  });
});

describe("collectPages", () => {
  it("stops at the first short page", async () => {
    const pages = [Array(100).fill("a"), Array(100).fill("b"), ["c"]];
    const result = await collectPages(async (page) => pages[page - 1] ?? [], 100, 5);
    expect(result).toEqual({ items: [...pages[0], ...pages[1], "c"], complete: true });
  });

  it("says when the page cap stopped it", async () => {
    const result = await collectPages(async () => Array(100).fill("x"), 100, 3);
    expect(result?.items).toHaveLength(300);
    expect(result?.complete).toBe(false);
  });

  it("is null when the first page cannot be read", async () => {
    expect(await collectPages(async () => null, 100, 5)).toBeNull();
  });
});

describe("fetchJsonWithCache and 202 Accepted", () => {
  const cacheKey = "test/fetch-202";
  const cacheFile = path.resolve("data/raw", `${cacheKey}.json`);

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(cacheFile, { force: true });
  });

  it("asks again while GitHub is still computing, then returns the data", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 202 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ total: 4 }]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const data = await fetchJsonWithCache<{ total: number }[]>("https://example.test/stats", {
      cacheKey,
      retryOnAccepted: 2,
      retryDelayMs: 0,
      allowStale: false
    });
    expect(data).toEqual([{ total: 4 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns null, not the empty placeholder, when the data never arrives", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => new Response("{}", { status: 202 }))
    );
    const data = await fetchJsonWithCache("https://example.test/stats", {
      cacheKey,
      retryOnAccepted: 1,
      retryDelayMs: 0,
      allowStale: false
    });
    expect(data).toBeNull();
  });
});

describe("documentation folder and release downloads", () => {
  it("finds a docs folder at the root, whatever its case", () => {
    expect(hasDocsFolder(["src", "Docs"])).toBe(true);
    expect(hasDocsFolder(["documentation"])).toBe(true);
    expect(hasDocsFolder(["src", "website"])).toBe(false);
    expect(hasDocsFolder(null)).toBeNull();
  });

  it("adds up downloads of files attached to the 10 latest releases", () => {
    const releases = Array.from({ length: 12 }, () => ({ assets: [{ download_count: 100 }] }));
    expect(releaseDownloads(releases)).toEqual({ downloads: 1000, assets: 10 });
    expect(releaseDownloads([{ assets: [] }, {}])).toEqual({ downloads: 0, assets: 0 });
    expect(releaseDownloads(null)).toBeNull();
  });
});

describe("issueClosureSummary", () => {
  it("computes closure in the sampled window, not the all-time total", () => {
    const since = new Date("2026-01-01T00:00:00Z");
    const until = new Date("2026-12-07T00:00:00Z");
    const issue = (createdAt: string, state: "OPEN" | "CLOSED") => ({
      createdAt,
      state,
      comments: { nodes: [] }
    });
    expect(
      issueClosureSummary(
        [
          issue("2026-02-01T00:00:00Z", "CLOSED"),
          issue("2026-03-01T00:00:00Z", "CLOSED"),
          issue("2026-04-01T00:00:00Z", "OPEN"),
          issue("2025-12-01T00:00:00Z", "CLOSED")
        ],
        since,
        until
      )
    ).toEqual({ sampled: 3, closed: 2, rate: 0.667 });
  });

  it("returns null instead of treating missing state as open", () => {
    expect(
      issueClosureSummary(
        [
          {
            createdAt: "2026-02-01T00:00:00Z",
            comments: { nodes: [] }
          }
        ],
        new Date("2026-01-01T00:00:00Z"),
        new Date("2026-12-07T00:00:00Z")
      )
    ).toBeNull();
  });
});
