/**
 * One GitHub GraphQL request per repository for the facts the monthly update used to read with up
 * to nine separate requests: repository metadata, commits in the last year, releases and their
 * download counts, the root, `.github/` and `docs/` listings, issue counts, the issue sample and
 * the stale-issue count.
 *
 * The result is mapped to the shapes the REST endpoints return, so the rest of the collector is
 * unchanged. Each piece is `undefined` when GraphQL reported an error for it: the caller then reads
 * that piece the old way. `null` means the piece was read and is absent (an empty repository, a
 * missing folder).
 *
 * GraphQL needs a token. Without one, the collector uses the REST requests as before.
 */
import { RELEASES_COUNTED } from "./repo-signals.js";

/** Issues read for the first-response and closure sample. */
export const ISSUE_SAMPLE_SIZE = 50;
/** Releases read per GraphQL page; up to this many pages, as the REST collector did. */
export const RELEASES_PER_PAGE = 100;
export const RELEASE_PAGES = 5;

const TREE = "... on Tree { entries { name type } }";
const ISSUE_NODE =
  "createdAt state closedAt author { login __typename } " +
  "comments(first: 5) { nodes { createdAt author { login __typename } } }";
const RELEASE_PAGE = "totalCount pageInfo { hasNextPage endCursor } nodes { tagName publishedAt }";

export const SNAPSHOT_QUERY = `query RepositorySnapshot(
  $owner: String!
  $name: String!
  $since: GitTimestamp!
  $issuesSince: DateTime!
  $staleQuery: String!
) {
  repository(owner: $owner, name: $name) {
    stargazerCount
    forkCount
    pushedAt
    isArchived
    fundingLinks { platform url }
    hasSponsorshipsEnabled
    open: issues(states: OPEN) { totalCount }
    closed: issues(states: CLOSED) { totalCount }
    sample: issues(
      first: ${ISSUE_SAMPLE_SIZE}
      states: [OPEN, CLOSED]
      orderBy: { field: CREATED_AT, direction: DESC }
      filterBy: { since: $issuesSince }
    ) { nodes { ${ISSUE_NODE} } }
    releases(first: ${RELEASES_PER_PAGE}, orderBy: { field: CREATED_AT, direction: DESC }) {
      ${RELEASE_PAGE}
    }
    latestReleases: releases(
      first: ${RELEASES_COUNTED}
      orderBy: { field: CREATED_AT, direction: DESC }
    ) { nodes { tagName releaseAssets(first: 100) { nodes { downloadCount } } } }
    defaultBranchRef { target { ... on Commit { history(since: $since) { totalCount } } } }
    root: object(expression: "HEAD:") { ${TREE} }
    dotGithub: object(expression: "HEAD:.github") { ${TREE} }
    docs: object(expression: "HEAD:docs") { ${TREE} }
  }
  stale: search(query: $staleQuery, type: ISSUE) { issueCount }
}`;

/** Later pages of releases, for the few repositories with more than one page. */
export const RELEASES_PAGE_QUERY = `query RepositoryReleases($owner: String!, $name: String!, $after: String!) {
  repository(owner: $owner, name: $name) {
    releases(
      first: ${RELEASES_PER_PAGE}
      after: $after
      orderBy: { field: CREATED_AT, direction: DESC }
    ) { ${RELEASE_PAGE} }
  }
}`;

interface GqlTreeEntry {
  name: string;
  type: string;
}
interface GqlTree {
  entries?: GqlTreeEntry[] | null;
}
interface GqlAuthor {
  login?: string | null;
  __typename?: string | null;
}
export interface GqlIssueNode {
  createdAt: string;
  state: string;
  closedAt?: string | null;
  author?: GqlAuthor | null;
  comments: { nodes: { createdAt: string; author?: GqlAuthor | null }[] };
}
interface GqlReleasePage {
  totalCount: number;
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: { tagName: string; publishedAt: string | null }[];
}
interface GqlFundingLink {
  platform?: string | null;
  url?: string | null;
}
interface GqlRepository {
  stargazerCount: number;
  forkCount: number;
  pushedAt: string | null;
  isArchived: boolean;
  fundingLinks?: GqlFundingLink[] | null;
  hasSponsorshipsEnabled?: boolean | null;
  open?: { totalCount: number } | null;
  closed?: { totalCount: number } | null;
  sample?: { nodes: GqlIssueNode[] } | null;
  releases?: GqlReleasePage | null;
  latestReleases?: {
    nodes: { tagName: string; releaseAssets: { nodes: { downloadCount: number }[] } }[];
  } | null;
  defaultBranchRef?: { target?: { history?: { totalCount: number } | null } | null } | null;
  root?: GqlTree | null;
  dotGithub?: GqlTree | null;
  docs?: GqlTree | null;
}
export interface GqlError {
  message?: string;
  type?: string;
  path?: (string | number)[];
}
export interface SnapshotResponse {
  data?: { repository?: GqlRepository | null; stale?: { issueCount: number } | null } | null;
  errors?: GqlError[];
}
export interface ReleasesPageResponse {
  data?: { repository?: { releases?: GqlReleasePage | null } | null } | null;
  errors?: GqlError[];
}

/** REST-shaped values, so the collector treats both sources alike. */
export interface SnapshotRelease {
  tag_name: string;
  published_at: string;
  assets?: { download_count?: number }[];
}
export interface SnapshotContentItem {
  name: string;
  type: string;
}
export interface ReleasePageState {
  items: SnapshotRelease[];
  totalCount: number;
  hasNextPage: boolean;
  endCursor: string | null;
}

export interface SnapshotFundingLink {
  platform: string;
  url: string;
}

export interface RepositorySnapshot {
  repo: {
    stargazers_count: number;
    forks_count: number;
    watchers_count: number;
    open_issues_count: number;
    pushed_at: string | null;
    archived: boolean;
  };
  /** Commits on the default branch since `since`; null for an empty repository. */
  commitsLastYear?: number | null;
  issueCounts?: { open: number; closed: number };
  issueSample?: GqlIssueNode[];
  /** The first page of releases, newest first, with download counts on the latest ones. */
  releases?: ReleasePageState;
  /** Root listing; null for an empty repository. */
  root?: SnapshotContentItem[] | null;
  /** GitHub funding links; undefined when the query did not answer. */
  fundingLinks?: SnapshotFundingLink[];
  /** GitHub Sponsors availability for the repository owner; undefined when unanswered. */
  hasSponsorshipsEnabled?: boolean;
  /** Listings of `.github/` and `docs/` (exact names); null when the folder is absent. */
  dirs: Record<string, SnapshotContentItem[] | null | undefined>;
  staleIssueCount?: number;
}

export type SnapshotResult =
  | { status: "ok"; snapshot: RepositorySnapshot }
  | { status: "not_found" }
  | { status: "failed"; reason: string };

/** Tree entry types as the REST contents API names them. */
function contentType(type: string): string {
  if (type === "tree") return "dir";
  if (type === "commit") return "submodule";
  return "file";
}

/** A tree's entries; null for an explicit null (no such folder), undefined when not answered. */
function listing(tree: GqlTree | null | undefined): SnapshotContentItem[] | null | undefined {
  if (tree === null) return null;
  if (!tree || !Array.isArray(tree.entries)) return undefined;
  return tree.entries.map((entry) => ({ name: entry.name, type: contentType(entry.type) }));
}

function erroredAt(errors: GqlError[], ...prefix: string[]): boolean {
  return errors.some(
    (error) =>
      Array.isArray(error.path) && prefix.every((segment, index) => error.path![index] === segment)
  );
}

export function releasePage(page: GqlReleasePage): ReleasePageState {
  return {
    items: page.nodes.map((node) => ({
      tag_name: node.tagName,
      published_at: node.publishedAt ?? ""
    })),
    totalCount: page.totalCount,
    hasNextPage: page.pageInfo.hasNextPage,
    endCursor: page.pageInfo.endCursor
  };
}

/**
 * Map a snapshot response to REST-shaped values. A piece with an error under its path is left
 * undefined, so the caller can read it another way; the rest of the response is still used.
 */
export function parseSnapshot(response: SnapshotResponse | null): SnapshotResult {
  if (!response) return { status: "failed", reason: "no response" };
  const errors = Array.isArray(response.errors) ? response.errors : [];
  const repository = response.data?.repository;
  if (!repository) {
    if (errors.some((error) => error.type === "NOT_FOUND")) return { status: "not_found" };
    const reason = errors[0]?.type ?? errors[0]?.message ?? "no repository in response";
    return { status: "failed", reason };
  }
  // A response without the requested scalars is not this query's answer.
  if (
    typeof repository.stargazerCount !== "number" ||
    typeof repository.forkCount !== "number" ||
    typeof repository.isArchived !== "boolean"
  ) {
    return { status: "failed", reason: "incomplete repository fields" };
  }
  const at = (...path: string[]) => erroredAt(errors, "repository", ...path);

  let releases: ReleasePageState | undefined;
  if (!at("releases") && repository.releases) {
    releases = releasePage(repository.releases);
    if (!at("latestReleases") && repository.latestReleases) {
      const assets = new Map(
        repository.latestReleases.nodes.map((node) => [
          node.tagName,
          node.releaseAssets.nodes.map((asset) => ({ download_count: asset.downloadCount }))
        ])
      );
      releases.items = releases.items.map((item) =>
        assets.has(item.tag_name) ? { ...item, assets: assets.get(item.tag_name) } : item
      );
    } else {
      releases = undefined;
    }
  }

  // GraphQL answers an explicit null for a repository with no default branch (an empty one).
  const history = repository.defaultBranchRef?.target?.history;
  const commitsLastYear = at("defaultBranchRef")
    ? undefined
    : repository.defaultBranchRef === null
      ? null
      : typeof history?.totalCount === "number"
        ? history.totalCount
        : undefined;

  const open = repository.open?.totalCount;
  const closed = repository.closed?.totalCount;

  const fundingLinks = at("fundingLinks")
    ? undefined
    : Array.isArray(repository.fundingLinks)
      ? repository.fundingLinks
          .filter((link) => typeof link.platform === "string" && typeof link.url === "string")
          .map((link) => ({ platform: link.platform as string, url: link.url as string }))
      : undefined;
  const hasSponsorshipsEnabled = at("hasSponsorshipsEnabled")
    ? undefined
    : typeof repository.hasSponsorshipsEnabled === "boolean"
      ? repository.hasSponsorshipsEnabled
      : undefined;

  return {
    status: "ok",
    snapshot: {
      repo: {
        stargazers_count: repository.stargazerCount,
        forks_count: repository.forkCount,
        // REST's `watchers_count` is the star count (a legacy name); keep the field's meaning.
        watchers_count: repository.stargazerCount,
        open_issues_count: typeof open === "number" ? open : 0,
        pushed_at: repository.pushedAt,
        archived: repository.isArchived
      },
      commitsLastYear,
      issueCounts:
        !at("open") && !at("closed") && typeof open === "number" && typeof closed === "number"
          ? { open, closed }
          : undefined,
      issueSample:
        !at("sample") && Array.isArray(repository.sample?.nodes)
          ? repository.sample.nodes
          : undefined,
      releases,
      root: at("root") ? undefined : listing(repository.root),
      fundingLinks,
      hasSponsorshipsEnabled,
      dirs: {
        ".github": at("dotGithub") ? undefined : listing(repository.dotGithub),
        docs: at("docs") ? undefined : listing(repository.docs)
      },
      staleIssueCount:
        !erroredAt(errors, "stale") && typeof response.data?.stale?.issueCount === "number"
          ? response.data.stale.issueCount
          : undefined
    }
  };
}
