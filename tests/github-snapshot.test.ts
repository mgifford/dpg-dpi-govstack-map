import { describe, expect, it } from "vitest";
import {
  ISSUE_SAMPLE_SIZE,
  SNAPSHOT_QUERY,
  parseSnapshot,
  type SnapshotResponse
} from "../scripts/lib/github-snapshot";

const repository = () => ({
  stargazerCount: 1034,
  forkCount: 574,
  pushedAt: "2026-12-07T09:00:00Z",
  isArchived: false,
  fundingLinks: [
    { platform: "GITHUB", url: "https://github.com/sponsors/atlas-test-owner" },
    { platform: "CUSTOM", url: "https://example.org/donate" }
  ],
  hasSponsorshipsEnabled: true,
  open: { totalCount: 40 },
  closed: { totalCount: 226 },
  sample: {
    nodes: [
      { createdAt: "2026-11-01T00:00:00Z", state: "OPEN", closedAt: null, comments: { nodes: [] } }
    ]
  },
  releases: {
    totalCount: 2,
    pageInfo: { hasNextPage: false, endCursor: null },
    nodes: [
      { tagName: "v2", publishedAt: "2026-11-01T00:00:00Z" },
      { tagName: "v1", publishedAt: null }
    ]
  },
  latestReleases: {
    nodes: [
      { tagName: "v2", releaseAssets: { nodes: [{ downloadCount: 1200 }] } },
      { tagName: "v1", releaseAssets: { nodes: [] } }
    ]
  },
  defaultBranchRef: { target: { history: { totalCount: 812 } } },
  root: {
    entries: [
      { name: "SECURITY.md", type: "blob" },
      { name: "docs", type: "tree" },
      { name: "vendor-lib", type: "commit" }
    ]
  },
  dotGithub: null,
  docs: { entries: [{ name: "ACCESSIBILITY.md", type: "blob" }] }
});

const ok = (response: SnapshotResponse) => {
  const result = parseSnapshot(response);
  if (result.status !== "ok") throw new Error(`expected ok, got ${result.status}`);
  return result.snapshot;
};

describe("parseSnapshot", () => {
  it("maps the GraphQL answer to the shapes the REST endpoints return", () => {
    const snapshot = ok({ data: { repository: repository(), stale: { issueCount: 7 } } });

    expect(snapshot.repo).toEqual({
      stargazers_count: 1034,
      forks_count: 574,
      watchers_count: 1034,
      open_issues_count: 40,
      pushed_at: "2026-12-07T09:00:00Z",
      archived: false
    });
    expect(snapshot.commitsLastYear).toBe(812);
    expect(snapshot.fundingLinks).toEqual([
      { platform: "GITHUB", url: "https://github.com/sponsors/atlas-test-owner" },
      { platform: "CUSTOM", url: "https://example.org/donate" }
    ]);
    expect(snapshot.hasSponsorshipsEnabled).toBe(true);
    expect(snapshot.issueCounts).toEqual({ open: 40, closed: 226 });
    expect(snapshot.issueSample).toHaveLength(1);
    expect(snapshot.staleIssueCount).toBe(7);
    expect(snapshot.releases?.items).toEqual([
      { tag_name: "v2", published_at: "2026-11-01T00:00:00Z", assets: [{ download_count: 1200 }] },
      { tag_name: "v1", published_at: "", assets: [] }
    ]);
    expect(snapshot.root).toEqual([
      { name: "SECURITY.md", type: "file" },
      { name: "docs", type: "dir" },
      { name: "vendor-lib", type: "submodule" }
    ]);
    expect(snapshot.dirs).toEqual({
      ".github": null,
      docs: [{ name: "ACCESSIBILITY.md", type: "file" }]
    });
  });

  it("leaves a piece undefined when GraphQL reports an error for it, and keeps the rest", () => {
    const snapshot = ok({
      data: {
        repository: { ...repository(), sample: null, latestReleases: null },
        stale: null
      },
      errors: [
        { type: "TIMEOUT", path: ["repository", "sample"] },
        { type: "SERVICE_UNAVAILABLE", path: ["repository", "latestReleases"] },
        { type: "RATE_LIMITED", path: ["stale"] }
      ]
    });

    expect(snapshot.issueSample).toBeUndefined();
    expect(snapshot.staleIssueCount).toBeUndefined();
    // Releases without their download counts are read again through REST.
    expect(snapshot.releases).toBeUndefined();
    expect(snapshot.issueCounts).toEqual({ open: 40, closed: 226 });
    expect(snapshot.commitsLastYear).toBe(812);
    expect(snapshot.fundingLinks).toHaveLength(2);
  });

  it("leaves a funding field undefined when its GraphQL path has an error", () => {
    const snapshot = ok({
      data: { repository: repository(), stale: { issueCount: 3 } },
      errors: [{ type: "TIMEOUT", path: ["repository", "fundingLinks"] }]
    });
    expect(snapshot.fundingLinks).toBeUndefined();
    expect(snapshot.hasSponsorshipsEnabled).toBe(true);
  });

  it("tells an empty repository from one it could not read", () => {
    const empty = ok({
      data: {
        repository: { ...repository(), defaultBranchRef: null, root: null, docs: null },
        stale: { issueCount: 0 }
      }
    });
    expect(empty.commitsLastYear).toBeNull();
    expect(empty.root).toBeNull();

    const unanswered = ok({
      data: {
        repository: { ...repository(), defaultBranchRef: undefined, root: undefined },
        stale: { issueCount: 0 }
      }
    });
    expect(unanswered.commitsLastYear).toBeUndefined();
    expect(unanswered.root).toBeUndefined();
  });

  it("reports a missing repository, and failures, without a snapshot", () => {
    expect(
      parseSnapshot({
        data: { repository: null },
        errors: [{ type: "NOT_FOUND", path: ["repository"] }]
      })
    ).toEqual({ status: "not_found" });
    expect(parseSnapshot(null)).toMatchObject({ status: "failed" });
    expect(parseSnapshot({ errors: [{ message: "Bad credentials" }] })).toMatchObject({
      status: "failed",
      reason: "Bad credentials"
    });
    expect(
      parseSnapshot({ data: { repository: { open: { totalCount: 1 } } as never } })
    ).toMatchObject({ status: "failed", reason: "incomplete repository fields" });
  });

  it("asks for every piece the collector reads, in one query", () => {
    for (const piece of [
      "stargazerCount",
      "isArchived",
      "fundingLinks { platform url }",
      "hasSponsorshipsEnabled",
      "open: issues",
      "closed: issues",
      `sample: issues(\n      first: ${ISSUE_SAMPLE_SIZE}`,
      "latestReleases: releases",
      "history(since: $since)",
      'root: object(expression: "HEAD:")',
      'dotGithub: object(expression: "HEAD:.github")',
      'docs: object(expression: "HEAD:docs")',
      "stale: search"
    ]) {
      expect(SNAPSHOT_QUERY).toContain(piece);
    }
  });
});
