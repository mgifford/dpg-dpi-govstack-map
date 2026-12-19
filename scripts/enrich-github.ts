/**
 * Enrich projects with repository metadata from GitHub and GitLab-style forges.
 *
 * GitHub, with a token: one GraphQL query per repository (`scripts/lib/github-snapshot.ts`) reads
 * the metadata, commits in the last year, releases, the root, `.github/` and `docs/` listings,
 * issue counts, the issue sample and the stale-issue count. REST reads what GraphQL does not offer:
 * the contributor list and contributor statistics. A piece the query could not read falls back to
 * its REST or single GraphQL request. Without a token, GitHub is read through REST alone.
 *
 * GitLab and compatible hosts use their /api/v4 endpoints.
 */

import type { Project, Repository } from "../src/lib/schema.js";
import { finalizeCommunityHealth } from "../src/lib/community-health.js";
import type { CollectionStatus } from "../src/lib/collection.js";
import { statusFromObservation } from "../src/lib/collection.js";
import {
  discoverProjectRepositories,
  inferRepositoryRole,
  normaliseRepositoryUrl,
  parseGitHubRepository,
  primaryRepository
} from "../src/lib/repository.js";
import { fetchJsonObservation, fetchJsonWithCache, requestSummary } from "./lib/fetch.js";
import {
  ISSUE_SAMPLE_SIZE,
  RELEASE_PAGES,
  RELEASES_PAGE_QUERY,
  SNAPSHOT_QUERY,
  parseSnapshot,
  releasePage,
  type GqlIssueNode,
  type ReleasePageState,
  type ReleasesPageResponse,
  type RepositorySnapshot,
  type SnapshotResponse,
  type SnapshotResult
} from "./lib/github-snapshot.js";
import {
  calculateActivityScore,
  calculateSustainabilityScore,
  classifyMaturity
} from "./lib/score.js";
import {
  collectPages,
  commitsInLastYear,
  contributorCommitSummary,
  detectGovernanceFiles,
  firstResponseSummary,
  issueClosureSummary,
  GITHUB_COMMUNITY_DIRS,
  GITLAB_COMMUNITY_DIRS,
  hasDocsFolder,
  isBotLogin,
  issueClosureRate,
  recentContributorCount,
  releaseDownloads,
  type ContributorWeeks,
  type DirectoryListing,
  type IssueNode
} from "./lib/repo-signals.js";

const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 15_000;
/** Pages of 100 contributors to read; more than this and the count is a lower bound. */
const CONTRIBUTOR_PAGES = 5;
/** Pages of 100 commits to read from GitLab for the last year. */
const COMMIT_PAGES = 10;
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const STALE_ISSUE_DAYS = 180;

const GITLAB_PUBLIC_HOSTS = new Set(["gitlab.com", "framagit.org"]);

interface ProjectEnrichmentResult {
  project: Project;
  repository: Repository | null;
}

interface GhRepo {
  stargazers_count: number;
  forks_count: number;
  watchers_count: number;
  open_issues_count: number;
  pushed_at: string | null;
  archived?: boolean;
}

interface GhCommitActivity {
  total: number;
}

interface GhContributor {
  login: string;
}

interface GhRelease {
  tag_name: string;
  published_at: string;
  assets?: { download_count?: number }[];
}

interface GhContentItem {
  name: string;
  type: string;
}

interface GlProject {
  archived?: boolean;
  star_count?: number;
  forks_count?: number;
  open_issues_count?: number;
  last_activity_at?: string | null;
  default_branch?: string | null;
  license?: {
    nickname?: string | null;
    key?: string | null;
  } | null;
}

interface GlContributor {
  name?: string;
}

interface GlCommit {
  committed_date?: string;
  author_email?: string;
  author_name?: string;
}

interface GlIssueStatistics {
  statistics?: { counts?: { opened?: number; closed?: number } };
}

interface IssueCounts {
  open: number;
  closed: number;
}

interface GlRelease {
  tag_name?: string;
  released_at?: string;
  created_at?: string;
}

interface GlTreeItem {
  name?: string;
  type?: string;
}

interface ScorecardResult {
  date?: string;
  score?: number;
  scorecard?: { version?: string };
}

interface GhIssueAuthor {
  login?: string | null;
  __typename?: string | null;
}

interface GhIssueComment {
  createdAt: string;
  author?: GhIssueAuthor | null;
}

interface GhIssueSampleNode extends IssueNode {
  author?: GhIssueAuthor | null;
  comments: { nodes: GhIssueComment[] };
}

function githubHeaders(): Record<string, string> {
  const token = process.env.GITHUB_TOKEN;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function gitlabHeaders(host: string): HeadersInit {
  const normalizedHost = host.toLowerCase();
  const token =
    normalizedHost === "gitlab.com"
      ? (process.env.GITLAB_TOKEN ?? process.env.GITLAB_COM_TOKEN)
      : process.env.GITLAB_TOKEN;

  const headers: Record<string, string> = {
    Accept: "application/json"
  };

  if (token) {
    headers["PRIVATE-TOKEN"] = token;
  }

  return headers;
}

export async function fetchStaleIssueCount(
  owner: string,
  repo: string,
  cutoffDate: string,
  recorder?: CollectionRecorder
): Promise<number | null> {
  if (!process.env.GITHUB_TOKEN) return null;
  const query = "query($q:String!){search(query:$q,type:ISSUE){issueCount}}";
  const observation = await fetchJsonObservation<{
    data?: { search?: { issueCount?: number } };
  }>(`${GITHUB_API}/graphql`, {
    cacheKey: `github/graphql/${owner}-${repo}-stale-issues-${cutoffDate}`.replace(
      /[^a-zA-Z0-9/_-]+/g,
      "-"
    ),
    headers: { ...githubHeaders(), "Content-Type": "application/json" },
    method: "POST",
    body: JSON.stringify({
      query,
      variables: { q: `repo:${owner}/${repo} is:issue is:open updated:<${cutoffDate}` }
    }),
    timeoutMs: TIMEOUT_MS
  });
  recorder?.set("stale_issues", statusFromObservation(observation));
  return typeof observation.value?.data?.search?.issueCount === "number"
    ? observation.value.data.search.issueCount
    : null;
}

export async function fetchIssueSample(
  owner: string,
  repo: string,
  windowStart: Date,
  windowEnd: Date,
  recorder?: CollectionRecorder
): Promise<{
  summary: ReturnType<typeof firstResponseSummary>;
  periodClosure: ReturnType<typeof issueClosureSummary>;
  windowStart: string;
  windowEnd: string;
} | null> {
  if (!process.env.GITHUB_TOKEN) return null;
  const query =
    "query($owner:String!,$name:String!,$since:DateTime!){" +
    "repository(owner:$owner,name:$name){issues(first:" +
    ISSUE_SAMPLE_SIZE +
    ",states:[OPEN,CLOSED],orderBy:{field:CREATED_AT,direction:DESC},filterBy:{since:$since}){" +
    "nodes{createdAt state closedAt author{login __typename} comments(first:5){nodes{createdAt author{login __typename}}}}}}}";
  const observation = await fetchJsonObservation<{
    data?: { repository?: { issues?: { nodes?: GhIssueSampleNode[] } } | null };
  }>(`${GITHUB_API}/graphql`, {
    cacheKey: `github/graphql/${owner}-${repo}-issue-response-sample`.replace(
      /[^a-zA-Z0-9/_-]+/g,
      "-"
    ),
    headers: { ...githubHeaders(), "Content-Type": "application/json" },
    method: "POST",
    body: JSON.stringify({
      query,
      variables: {
        owner,
        name: repo,
        since: windowStart.toISOString()
      }
    }),
    timeoutMs: TIMEOUT_MS
  });
  recorder?.set("issue_response_sample", statusFromObservation(observation));
  const nodes = observation.value?.data?.repository?.issues?.nodes;
  if (!Array.isArray(nodes)) return null;
  return summariseIssueSample(nodes, windowStart, windowEnd);
}

function summariseIssueSample(
  nodes: GhIssueSampleNode[] | GqlIssueNode[],
  windowStart: Date,
  windowEnd: Date
) {
  return {
    summary: firstResponseSummary(nodes as GhIssueSampleNode[], windowStart, windowEnd),
    periodClosure: issueClosureSummary(nodes as GhIssueSampleNode[], windowStart, windowEnd),
    windowStart: windowStart.toISOString(),
    windowEnd: windowEnd.toISOString()
  };
}

/** Collection keys the snapshot can answer, by the piece of the snapshot that answers each. */
const SNAPSHOT_KEYS: [string, (snapshot: RepositorySnapshot) => unknown][] = [
  ["metadata", (snapshot) => snapshot.repo],
  ["commit_activity", (snapshot) => snapshot.commitsLastYear],
  ["releases", (snapshot) => snapshot.releases],
  ["contents", (snapshot) => snapshot.root],
  ["issue_counts", (snapshot) => snapshot.issueCounts],
  ["issue_response_sample", (snapshot) => snapshot.issueSample],
  ["stale_issues", (snapshot) => snapshot.staleIssueCount],
  ["funding_links", (snapshot) => snapshot.fundingLinks],
  ["sponsorships_enabled", (snapshot) => snapshot.hasSponsorshipsEnabled]
];

/**
 * One GraphQL request for most of a repository's facts. Null without a token. Each piece the
 * response answers is recorded under its usual collection key; the rest are left for the caller to
 * read another way.
 */
async function fetchGitHubSnapshot(
  owner: string,
  repo: string,
  since: Date,
  staleCutoff: string,
  recorder: CollectionRecorder
): Promise<SnapshotResult | null> {
  if (!process.env.GITHUB_TOKEN) return null;
  const observation = await fetchJsonObservation<SnapshotResponse>(`${GITHUB_API}/graphql`, {
    cacheKey: `github/graphql/${owner}-${repo}-snapshot`.replace(/[^a-zA-Z0-9/_-]+/g, "-"),
    headers: { ...githubHeaders(), "Content-Type": "application/json" },
    method: "POST",
    body: JSON.stringify({
      query: SNAPSHOT_QUERY,
      variables: {
        owner,
        name: repo,
        since: since.toISOString(),
        issuesSince: since.toISOString(),
        staleQuery: `repo:${owner}/${repo} is:issue is:open updated:<${staleCutoff}`
      }
    }),
    timeoutMs: TIMEOUT_MS
  });
  const result = parseSnapshot(observation.value);
  if (result.status === "ok") {
    const status = statusFromObservation(observation);
    for (const [key, piece] of SNAPSHOT_KEYS) {
      if (piece(result.snapshot) !== undefined) recorder.set(key, status);
    }
  } else if (result.status === "not_found") {
    console.warn(`[enrich-github] ${owner}/${repo} not found on GitHub`);
  } else if (result.status === "failed") {
    console.warn(
      `[enrich-github] GraphQL snapshot for ${owner}/${repo} failed (${observation.state}: ${result.reason}); reading it through REST`
    );
  }
  return result;
}

/** Read the release pages after the first, for the few repositories with more than one page. */
async function completeReleases(
  owner: string,
  repo: string,
  first: ReleasePageState,
  recorder: CollectionRecorder
): Promise<{ items: GhRelease[]; complete: boolean }> {
  const items: GhRelease[] = [...first.items];
  let page = first;
  for (let read = 1; page.hasNextPage && page.endCursor && read < RELEASE_PAGES; read += 1) {
    const observation = await fetchJsonObservation<ReleasesPageResponse>(`${GITHUB_API}/graphql`, {
      cacheKey: `github/graphql/${owner}-${repo}-releases-${read + 1}`.replace(
        /[^a-zA-Z0-9/_-]+/g,
        "-"
      ),
      headers: { ...githubHeaders(), "Content-Type": "application/json" },
      method: "POST",
      body: JSON.stringify({
        query: RELEASES_PAGE_QUERY,
        variables: { owner, name: repo, after: page.endCursor }
      }),
      timeoutMs: TIMEOUT_MS
    });
    const releases = observation.value?.data?.repository?.releases;
    if (!releases) {
      recorder.set("releases", statusFromObservation(observation));
      return { items, complete: false };
    }
    page = releasePage(releases);
    items.push(...page.items);
  }
  return { items, complete: !page.hasNextPage };
}

async function fetchScorecard(
  owner: string,
  repo: string,
  recorder?: CollectionRecorder
): Promise<ScorecardResult | null> {
  const observation = await fetchJsonObservation<ScorecardResult>(
    `https://api.scorecard.dev/projects/github.com/${owner}/${repo}`,
    {
      cacheKey: `scorecard/github.com-${owner}-${repo}`,
      timeoutMs: TIMEOUT_MS
    }
  );
  recorder?.set("scorecard", statusFromObservation(observation));
  return observation.value;
}

type CollectionRecorder = Map<string, CollectionStatus>;

async function fetchJson<T>(
  url: string,
  {
    stats = false,
    recorder,
    collectionKey
  }: { stats?: boolean; recorder?: CollectionRecorder; collectionKey?: string } = {}
): Promise<T | null> {
  const cacheKey = url
    .replace(/^https?:\/\/api\.github\.com\//, "")
    .replace(/[^a-zA-Z0-9/_-]+/g, "-")
    .replace(/-+/g, "-");

  const observation = await fetchJsonObservation<T>(url, {
    cacheKey: `github/${cacheKey}`,
    headers: githubHeaders(),
    timeoutMs: TIMEOUT_MS,
    // Statistics endpoints answer 202 while GitHub computes them; ask again rather than read 0.
    ...(stats
      ? {
          retryOnAccepted: 4,
          retryDelayMs: Number(process.env.ATLAS_STATS_RETRY_DELAY_MS ?? 3_000)
        }
      : {})
  });
  if (recorder && collectionKey) {
    recorder.set(collectionKey, statusFromObservation(observation));
  }

  if (!observation.value) {
    console.warn(`[enrich-github] No live or cached response for ${url}`);
  }

  return observation.value;
}

/**
 * Open and closed issue counts, without pull requests, from the GraphQL API. The REST
 * `open_issues_count` includes open pull requests and REST has no closed count. GraphQL needs a
 * token, so without one this returns null and the closure rate stays unmeasured.
 */
async function fetchGitHubIssueCounts(
  owner: string,
  name: string,
  recorder?: CollectionRecorder
): Promise<IssueCounts | null> {
  if (!process.env.GITHUB_TOKEN) return null;
  const query =
    "query($owner:String!,$name:String!){repository(owner:$owner,name:$name){" +
    "open:issues(states:OPEN){totalCount} closed:issues(states:CLOSED){totalCount}}}";
  const observation = await fetchJsonObservation<{
    data?: {
      repository?: { open?: { totalCount: number }; closed?: { totalCount: number } } | null;
    };
  }>(`${GITHUB_API}/graphql`, {
    cacheKey: `github/graphql/${owner}-${name}-issues`.replace(/[^a-zA-Z0-9/_-]+/g, "-"),
    headers: { ...githubHeaders(), "Content-Type": "application/json" },
    method: "POST",
    body: JSON.stringify({ query, variables: { owner, name } }),
    timeoutMs: TIMEOUT_MS
  });
  recorder?.set("issue_counts", statusFromObservation(observation));
  const repository = observation.value?.data?.repository;
  if (!repository?.open || !repository.closed) return null;
  return { open: repository.open.totalCount, closed: repository.closed.totalCount };
}

function gitlabProjectPath(url: string): { host: string; path: string } | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const trimmedPath = parsed.pathname.replace(/^\/+|\/+$/g, "");
    if (!trimmedPath) return null;
    const segments = trimmedPath
      .split("/")
      .filter(Boolean)
      .filter((segment) => !segment.startsWith("-"));

    if (segments.length < 2) return null;

    return {
      host,
      path: segments.join("/").replace(/\.git$/, "")
    };
  } catch {
    return null;
  }
}

function isGitlabHost(host: string): boolean {
  return GITLAB_PUBLIC_HOSTS.has(host) || host.startsWith("gitlab.");
}

function mergeProvenance(project: Project, entries: Project["provenance"]): Project["provenance"] {
  const next = { ...project.provenance };
  for (const [field, values] of Object.entries(entries)) {
    next[field] = [...(next[field] ?? []), ...values];
  }
  return next;
}

export async function enrichWithGitHub(
  project: Project,
  repositoryUrl?: string
): Promise<ProjectEnrichmentResult> {
  const repoUrl =
    repositoryUrl ?? project.repository_urls.find((url) => parseGitHubRepository(url) != null);
  if (!repoUrl) {
    const gitlabRepoUrl = project.repository_urls.find((url) => {
      const parsed = gitlabProjectPath(url);
      return parsed ? isGitlabHost(parsed.host) : false;
    });

    if (!gitlabRepoUrl) {
      return { project: finalizeCommunityHealth(project, []), repository: null };
    }

    return enrichWithGitLab(project, gitlabRepoUrl);
  }

  const parsedRepo = parseGitHubRepository(repoUrl);
  if (!parsedRepo) {
    return { project: finalizeCommunityHealth(project, []), repository: null };
  }

  const { owner, repo } = parsedRepo;
  const collection: CollectionRecorder = new Map();
  const base = `${GITHUB_API}/repos/${owner}/${repo}`;
  const issueWindowEnd = new Date();
  const issueWindowStart = new Date(Date.now() - ONE_YEAR_MS);
  const staleCutoff = new Date(Date.now() - STALE_ISSUE_DAYS * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  // GraphQL has no contributor list or contributor statistics, so those are read through REST
  // alongside the snapshot.
  const [snapshotResult, contributorStats, contributors, scorecard] = await Promise.all([
    fetchGitHubSnapshot(owner, repo, issueWindowStart, staleCutoff, collection),
    fetchJson<ContributorWeeks[]>(`${base}/stats/contributors`, {
      stats: true,
      recorder: collection,
      collectionKey: "contributor_statistics"
    }),
    collectPages(
      (page) =>
        fetchJson<GhContributor[]>(`${base}/contributors?per_page=100&anon=false&page=${page}`, {
          recorder: collection,
          collectionKey: "contributors"
        }),
      100,
      CONTRIBUTOR_PAGES
    ),
    fetchScorecard(owner, repo, collection)
  ]);

  // GraphQL says the repository does not exist: REST would only repeat the 404s.
  if (snapshotResult?.status === "not_found") {
    return { project: finalizeCommunityHealth(project, []), repository: null };
  }
  const snapshot = snapshotResult?.status === "ok" ? snapshotResult.snapshot : null;

  // Read through REST, or a single GraphQL query, only what the snapshot did not answer.
  const [ghRepo, commitActivity, releases, contents, issueCounts, issueSample, staleIssueCount] =
    await Promise.all([
      snapshot
        ? snapshot.repo
        : fetchJson<GhRepo>(base, { recorder: collection, collectionKey: "metadata" }),
      snapshot?.commitsLastYear !== undefined
        ? null
        : fetchJson<GhCommitActivity[]>(`${base}/stats/commit_activity`, {
            stats: true,
            recorder: collection,
            collectionKey: "commit_activity"
          }),
      snapshot?.releases
        ? completeReleases(owner, repo, snapshot.releases, collection)
        : collectPages(
            (page) =>
              fetchJson<GhRelease[]>(`${base}/releases?per_page=100&page=${page}`, {
                recorder: collection,
                collectionKey: "releases"
              }),
            100,
            RELEASE_PAGES
          ),
      snapshot && snapshot.root !== undefined
        ? snapshot.root
        : fetchJson<GhContentItem[]>(`${base}/contents`, {
            recorder: collection,
            collectionKey: "contents"
          }),
      snapshot?.issueCounts ?? fetchGitHubIssueCounts(owner, repo, collection),
      snapshot?.issueSample
        ? summariseIssueSample(snapshot.issueSample, issueWindowStart, issueWindowEnd)
        : fetchIssueSample(owner, repo, issueWindowStart, issueWindowEnd, collection),
      snapshot?.staleIssueCount ?? fetchStaleIssueCount(owner, repo, staleCutoff, collection)
    ]);

  if (!ghRepo) {
    return { project: finalizeCommunityHealth(project, []), repository: null };
  }

  // When GitHub has not computed its statistics, or the repository is empty, keep the ingested
  // figures rather than write 0.
  const commitsLast12 =
    typeof snapshot?.commitsLastYear === "number"
      ? snapshot.commitsLastYear
      : Array.isArray(commitActivity)
        ? commitsInLastYear(commitActivity)
        : project.community_health.commits_last_12_months;
  const recentContributors = Array.isArray(contributorStats)
    ? recentContributorCount(contributorStats)
    : project.community_health.contributors_last_12_months;
  const contributorSummary = Array.isArray(contributorStats)
    ? contributorCommitSummary(contributorStats)
    : null;
  const contributorItems = contributors?.items ?? [];
  const contributorLogins = Array.from(
    new Set(
      contributorItems
        .filter((contributor) => !isBotLogin(contributor.login))
        .map((contributor) => contributor.login)
        .filter(Boolean)
    )
  );
  const uniqueContributors = contributorItems.filter(
    (contributor) => !isBotLogin(contributor.login)
  ).length;
  if (contributors && !contributors.complete) {
    const status = collection.get("contributors");
    if (status) collection.set("contributors", { ...status, state: "partial" });
  }
  const releaseItems = releases?.items ?? null;
  if (releases && !releases.complete) {
    const status = collection.get("releases");
    if (status) collection.set("releases", { ...status, state: "partial" });
  }
  const scorecardScore =
    typeof scorecard?.score === "number" && scorecard.score >= 0 ? scorecard.score : null;
  const closureRate = issueCounts ? issueClosureRate(issueCounts.open, issueCounts.closed) : null;
  const firstResponse = issueSample?.summary ?? null;
  const periodClosure = issueSample?.periodClosure ?? null;
  const oneYearAgo = Date.now() - ONE_YEAR_MS;
  const recentReleases = Array.isArray(releaseItems)
    ? releaseItems.filter((release) => new Date(release.published_at).getTime() > oneYearAgo).length
    : 0;
  const latestRelease =
    Array.isArray(releaseItems) && releaseItems.length > 0 ? releaseItems[0].tag_name : null;
  const busFactor = uniqueContributors > 10 ? 3 : uniqueContributors > 3 ? 2 : 1;
  const rootItems = Array.isArray(contents) ? contents : [];
  const communityDirs = rootItems.filter(
    (item) => item.type === "dir" && GITHUB_COMMUNITY_DIRS.includes(item.name.toLowerCase())
  );
  const listings: DirectoryListing[] = [
    { dir: "", names: rootItems.filter((item) => item.type === "file").map((item) => item.name) },
    ...(await Promise.all(
      communityDirs.map(async (dir) => {
        // The snapshot lists `.github/` and `docs/`; other spellings, such as `Docs/`, need REST.
        const fromSnapshot = snapshot?.dirs[dir.name];
        const items =
          fromSnapshot !== undefined
            ? fromSnapshot
            : await fetchJson<GhContentItem[]>(`${base}/contents/${dir.name}`, {
                recorder: collection,
                collectionKey: "contents"
              });
        return {
          dir: dir.name,
          names: Array.isArray(items)
            ? items.filter((item) => item.type === "file").map((item) => item.name)
            : []
        };
      })
    ))
  ];
  const governanceFiles = detectGovernanceFiles(listings);
  const rootRead = Array.isArray(contents);
  const downloads = releaseDownloads(Array.isArray(releaseItems) ? releaseItems : null);
  const enrichedAt = new Date().toISOString();

  const repository: Repository = {
    platform: "github",
    url: repoUrl,
    role: inferRepositoryRole({ repo, canonicalUrl: parsedRepo.canonicalUrl }),
    collection: Object.fromEntries(collection),
    license: project.licenses[0] ?? "",
    stars: ghRepo.stargazers_count,
    forks: ghRepo.forks_count,
    watchers: ghRepo.watchers_count,
    contributors: uniqueContributors,
    contributor_logins: contributorLogins,
    contributors_complete: contributors?.complete ?? null,
    releases_complete: releases?.complete ?? null,
    top_contributor_share: contributorSummary?.topShare ?? null,
    top_contributor_commits: contributorSummary?.topCommits ?? null,
    contributor_commit_total: contributorSummary?.totalCommits ?? null,
    contributor_sample_size: contributorSummary?.sampleSize ?? null,
    contributors_for_half: contributorSummary?.contributorsForHalf ?? null,
    bots_excluded: contributorSummary?.botsExcluded ?? null,
    stale_open_issue_count: staleIssueCount,
    stale_issue_cutoff: staleIssueCount != null ? staleCutoff : null,
    issue_response_sample_size: firstResponse?.responded ?? null,
    issue_response_median_hours: firstResponse?.medianHours ?? null,
    issue_response_issues_sampled: firstResponse?.sampled ?? null,
    issue_response_no_response: firstResponse?.noResponse ?? null,
    issue_response_bots_excluded: firstResponse?.botsExcluded ?? null,
    issue_response_period_start: issueSample?.windowStart.slice(0, 10) ?? null,
    issue_response_period_end: issueSample?.windowEnd.slice(0, 10) ?? null,
    issue_closure_period_rate: periodClosure?.rate ?? null,
    issue_closure_period_closed: periodClosure?.closed ?? null,
    issue_closure_period_sampled: periodClosure?.sampled ?? null,
    issue_closure_period_start: issueSample?.windowStart.slice(0, 10) ?? null,
    issue_closure_period_end: issueSample?.windowEnd.slice(0, 10) ?? null,
    // SBOM/OSV scanning is a separate enrichment pass; do not overwrite existing values here.
    sbom_package_count: null,
    vulnerable_dependency_packages: null,
    vulnerable_dependency_advisories: null,
    dependency_scan_checked_at: null,
    open_issues: issueCounts?.open ?? ghRepo.open_issues_count,
    closed_issues: issueCounts?.closed ?? 0,
    releases: recentReleases,
    latest_release: latestRelease,
    latest_commit: ghRepo.pushed_at,
    commit_frequency: commitsLast12 / 52,
    release_frequency: recentReleases / 12,
    bus_factor: busFactor,
    governance_files: governanceFiles,
    funding_links: snapshot?.fundingLinks ?? null,
    has_sponsorships_enabled: snapshot?.hasSponsorshipsEnabled ?? null,
    code_of_conduct: governanceFiles.includes("CODE_OF_CONDUCT.md"),
    contributing_guidelines:
      governanceFiles.includes("CONTRIBUTING.md") || governanceFiles.includes("PUBLICCODE.YML"),
    security_policy: governanceFiles.includes("SECURITY.md"),
    accessibility_file: rootRead ? governanceFiles.includes("ACCESSIBILITY.md") : null,
    docs_folder: hasDocsFolder(
      rootRead ? rootItems.filter((item) => item.type === "dir").map((item) => item.name) : null
    ),
    archived: typeof ghRepo.archived === "boolean" ? ghRepo.archived : null,
    release_downloads: downloads?.downloads ?? null,
    release_assets: downloads?.assets ?? null,
    dependency_health: project.community_health.dependency_freshness,
    openssf_score: scorecardScore ?? project.community_health.openssf_scorecard ?? null,
    provenance: {
      url: [
        {
          source: "GitHub API",
          retrieved_at: enrichedAt,
          confidence: 0.99,
          kind: "scraped",
          note: snapshot
            ? "Repository snapshot collected from the GitHub GraphQL API, with contributors from the REST API."
            : "Repository snapshot collected from the GitHub REST API."
        }
      ],
      governance_files:
        governanceFiles.length > 0
          ? [
              {
                source: snapshot ? "GitHub GraphQL API (repository tree)" : "GitHub contents API",
                retrieved_at: enrichedAt,
                confidence: 0.9,
                kind: "scraped",
                note: "Detected from files at the repository root, .github/ and docs/, in any letter case."
              }
            ]
          : [],
      ...(contributorSummary
        ? {
            top_contributor_share: [
              {
                source: "GitHub contributor statistics API",
                retrieved_at: enrichedAt,
                confidence: 0.8,
                kind: "scraped" as const,
                note: `Non-bot authors with commits in the 365 days before the snapshot; ${contributorSummary.botsExcluded} bot account(s) excluded by [bot] login.`
              }
            ]
          }
        : {}),
      ...(scorecardScore != null
        ? {
            openssf_score: [
              {
                source: "OpenSSF Scorecard API",
                retrieved_at: scorecard?.date ?? enrichedAt,
                confidence: 0.9,
                kind: "scraped" as const,
                note: `Scorecard ${scorecard?.scorecard?.version ?? "version unknown"} published ${scorecard?.date ?? "date unknown"}.`
              }
            ]
          }
        : {}),
      ...(staleIssueCount != null
        ? {
            stale_open_issues: [
              {
                source: "GitHub GraphQL search",
                retrieved_at: enrichedAt,
                confidence: 0.9,
                kind: "scraped" as const,
                note: `Open issues with no update since ${staleCutoff}; pull requests excluded by is:issue; bot-authored issues not filtered.`
              }
            ]
          }
        : {}),
      ...(firstResponse
        ? {
            issue_response_sample: [
              {
                source: "GitHub GraphQL API",
                retrieved_at: enrichedAt,
                confidence: 0.85,
                kind: "scraped" as const,
                note: `First non-author, non-bot comment for ${firstResponse.sampled} issues created between ${issueSample?.windowStart.slice(0, 10)} and ${issueSample?.windowEnd.slice(0, 10)}; ${firstResponse.noResponse} had no response; ${firstResponse.botsExcluded} bot comments excluded.`
              }
            ]
          }
        : {})
    }
  };

  const curated = project.maturity_scores_basis === "curated";
  const refreshedProject: Project = {
    ...project,
    // Curated scores are a human judgement. Refresh the repository facts, but do not silently
    // replace a curated score with a formula result.
    activity_score: curated ? project.activity_score : calculateActivityScore(repository),
    community_health: {
      ...project.community_health,
      commits_last_12_months: commitsLast12,
      contributors_last_12_months: recentContributors,
      releases_last_12_months: recentReleases,
      openssf_scorecard: scorecardScore ?? project.community_health.openssf_scorecard ?? null,
      ...(closureRate != null ? { issue_closure_rate: closureRate } : {})
    },
    provenance: mergeProvenance(project, {
      ...(closureRate != null
        ? {
            issue_closure_rate: [
              {
                source: "GitHub GraphQL API",
                retrieved_at: enrichedAt,
                confidence: 0.95,
                kind: "scraped" as const,
                note: "Closed issues as a share of all issues; pull requests are not counted."
              }
            ]
          }
        : {}),
      activity_score: [
        {
          source: curated ? "Atlas manual seed" : "GitHub API",
          retrieved_at: enrichedAt,
          confidence: curated ? 0.7 : 0.92,
          kind: curated ? "manual" : "scraped",
          note: curated
            ? "Curated score preserved; repository facts were refreshed."
            : "Derived from repository commit, contributor, and release activity."
        }
      ],
      community_health: [
        {
          source: "GitHub API",
          retrieved_at: enrichedAt,
          confidence: 0.92,
          kind: "scraped",
          note: "Repository health metrics refreshed from GitHub; contributor counts exclude logins ending [bot]."
        }
      ],
      ...(scorecardScore != null
        ? {
            openssf_scorecard: [
              {
                source: "OpenSSF Scorecard API",
                retrieved_at: scorecard?.date ?? enrichedAt,
                confidence: 0.9,
                kind: "scraped" as const,
                note: `Scorecard ${scorecard?.scorecard?.version ?? "version unknown"} published ${scorecard?.date ?? "date unknown"}.`
              }
            ]
          }
        : {}),
      repository_urls: [
        {
          source: "GitHub API",
          retrieved_at: enrichedAt,
          confidence: 0.99,
          kind: "declared",
          note: "GitHub repository used as the enrichment anchor."
        }
      ]
    }),
    last_updated: enrichedAt
  };

  const sustainabilityScore = curated
    ? project.sustainability_score
    : calculateSustainabilityScore(refreshedProject);
  const maturity = curated
    ? project.maturity_level
    : classifyMaturity(refreshedProject.activity_score, sustainabilityScore);

  const finalized: Project = {
    ...refreshedProject,
    sustainability_score: sustainabilityScore,
    maturity_level: maturity,
    provenance: mergeProvenance(refreshedProject, {
      sustainability_score: [
        {
          source: curated ? "Atlas manual seed" : "GitHub API",
          retrieved_at: enrichedAt,
          confidence: curated ? 0.7 : 0.85,
          kind: curated ? "manual" : "inferred",
          note: curated
            ? "Curated score preserved; repository facts were refreshed."
            : "Recomputed after GitHub activity enrichment."
        }
      ]
    })
  };

  return {
    project: finalizeCommunityHealth(finalized, [repository]),
    repository
  };
}

async function fetchGitLabJson<T>(host: string, path: string): Promise<T | null> {
  const url = `https://${host}${path}`;
  const cacheKey = `${host}${path}`
    .replace(/^https?:\/\//, "")
    .replace(/[^a-zA-Z0-9/_-]+/g, "-")
    .replace(/-+/g, "-");

  const data = await fetchJsonWithCache<T>(url, {
    cacheKey: `gitlab/${cacheKey}`,
    headers: gitlabHeaders(host),
    timeoutMs: TIMEOUT_MS
  });

  if (!data) {
    console.warn(`[enrich-github] No live or cached response for ${url}`);
  }

  return data;
}

async function enrichWithGitLab(
  project: Project,
  repoUrl: string
): Promise<ProjectEnrichmentResult> {
  const parsed = gitlabProjectPath(repoUrl);
  if (!parsed || !isGitlabHost(parsed.host)) {
    return { project: finalizeCommunityHealth(project, []), repository: null };
  }

  const encodedPath = encodeURIComponent(parsed.path);
  const base = `/api/v4/projects/${encodedPath}`;

  const since = encodeURIComponent(new Date(Date.now() - ONE_YEAR_MS).toISOString());
  const [glProject, contributors, releases, tree, commits, issueStatistics] = await Promise.all([
    fetchGitLabJson<GlProject>(parsed.host, base),
    // GitLab pages 20 items by default; read 100 at a time.
    collectPages(
      (page) =>
        fetchGitLabJson<GlContributor[]>(
          parsed.host,
          `${base}/repository/contributors?per_page=100&page=${page}`
        ),
      100,
      CONTRIBUTOR_PAGES
    ),
    fetchGitLabJson<GlRelease[]>(parsed.host, `${base}/releases?per_page=50`),
    fetchGitLabJson<GlTreeItem[]>(parsed.host, `${base}/repository/tree?per_page=100`),
    collectPages(
      (page) =>
        fetchGitLabJson<GlCommit[]>(
          parsed.host,
          `${base}/repository/commits?per_page=100&page=${page}&since=${since}`
        ),
      100,
      COMMIT_PAGES
    ),
    fetchGitLabJson<GlIssueStatistics>(parsed.host, `${base}/issues_statistics`)
  ]);

  if (!glProject) {
    return { project: finalizeCommunityHealth(project, []), repository: null };
  }

  const commitsLast12 = commits
    ? commits.items.length
    : project.community_health.commits_last_12_months;
  const recentContributors = commits
    ? new Set(
        commits.items
          .map((commit) => (commit.author_email ?? commit.author_name ?? "").toLowerCase())
          .filter(Boolean)
      ).size
    : project.community_health.contributors_last_12_months;
  const uniqueContributors = contributors ? contributors.items.length : 0;
  const counts = issueStatistics?.statistics?.counts;
  const issueCounts: IssueCounts | null =
    counts?.opened != null && counts.closed != null
      ? { open: counts.opened, closed: counts.closed }
      : null;
  const closureRate = issueCounts ? issueClosureRate(issueCounts.open, issueCounts.closed) : null;
  const oneYearAgo = Date.now() - ONE_YEAR_MS;
  const recentReleases = Array.isArray(releases)
    ? releases.filter((release) => {
        const releasedAt = release.released_at ?? release.created_at;
        return releasedAt ? new Date(releasedAt).getTime() > oneYearAgo : false;
      }).length
    : 0;
  const latestRelease =
    Array.isArray(releases) && releases.length > 0 ? (releases[0].tag_name ?? null) : null;
  const busFactor = uniqueContributors > 10 ? 3 : uniqueContributors > 3 ? 2 : 1;
  const rootItems = Array.isArray(tree) ? tree : [];
  const namesOf = (items: GlTreeItem[]) =>
    items.filter((item) => item.type === "blob" && item.name).map((item) => String(item.name));
  const communityDirs = rootItems.filter(
    (item) =>
      item.type === "tree" && item.name && GITLAB_COMMUNITY_DIRS.includes(item.name.toLowerCase())
  );
  const listings: DirectoryListing[] = [
    { dir: "", names: namesOf(rootItems) },
    ...(await Promise.all(
      communityDirs.map(async (dir) => {
        const items = await fetchGitLabJson<GlTreeItem[]>(
          parsed.host,
          `${base}/repository/tree?path=${encodeURIComponent(String(dir.name))}&per_page=100`
        );
        return { dir: String(dir.name), names: Array.isArray(items) ? namesOf(items) : [] };
      })
    ))
  ];
  const governanceFiles = detectGovernanceFiles(listings);
  const treeRead = Array.isArray(tree);
  const enrichedAt = new Date().toISOString();

  const repository: Repository = {
    platform: "gitlab",
    url: repoUrl,
    role: inferRepositoryRole({
      repo: parsed.path.split("/").pop() ?? parsed.path,
      originalUrl: repoUrl
    }),
    collection: {},
    license: project.licenses[0] ?? glProject.license?.nickname ?? glProject.license?.key ?? "",
    stars: glProject.star_count ?? 0,
    forks: glProject.forks_count ?? 0,
    watchers: glProject.star_count ?? 0,
    contributors: uniqueContributors,
    contributor_logins: [],
    contributors_complete: null,
    releases_complete: null,
    // GitLab's contributor endpoint gives all-time commit counts, not the weekly distribution
    // needed for a comparable 12-month concentration measure.
    top_contributor_share: null,
    top_contributor_commits: null,
    contributor_commit_total: null,
    contributor_sample_size: null,
    contributors_for_half: null,
    bots_excluded: null,
    // GitHub-specific issue search and first-response sampling are not implemented for GitLab.
    stale_open_issue_count: null,
    stale_issue_cutoff: null,
    issue_response_sample_size: null,
    issue_response_median_hours: null,
    issue_response_issues_sampled: null,
    issue_response_no_response: null,
    issue_response_bots_excluded: null,
    issue_response_period_start: null,
    issue_response_period_end: null,
    issue_closure_period_rate: null,
    issue_closure_period_closed: null,
    issue_closure_period_sampled: null,
    issue_closure_period_start: null,
    issue_closure_period_end: null,
    sbom_package_count: null,
    vulnerable_dependency_packages: null,
    vulnerable_dependency_advisories: null,
    dependency_scan_checked_at: null,
    open_issues: issueCounts?.open ?? glProject.open_issues_count ?? 0,
    closed_issues: issueCounts?.closed ?? 0,
    releases: recentReleases,
    latest_release: latestRelease,
    latest_commit: glProject.last_activity_at ?? null,
    commit_frequency: commitsLast12 / 52,
    release_frequency: recentReleases / 12,
    bus_factor: busFactor,
    governance_files: governanceFiles,
    funding_links: null,
    has_sponsorships_enabled: null,
    code_of_conduct: governanceFiles.includes("CODE_OF_CONDUCT.md"),
    contributing_guidelines:
      governanceFiles.includes("CONTRIBUTING.md") || governanceFiles.includes("PUBLICCODE.YML"),
    security_policy: governanceFiles.includes("SECURITY.md"),
    accessibility_file: treeRead ? governanceFiles.includes("ACCESSIBILITY.md") : null,
    docs_folder: hasDocsFolder(
      treeRead
        ? rootItems
            .filter((item) => item.type === "tree" && item.name)
            .map((item) => String(item.name))
        : null
    ),
    archived: typeof glProject.archived === "boolean" ? glProject.archived : null,
    // GitLab's API gives no download counts for release files.
    release_downloads: null,
    release_assets: null,
    dependency_health: project.community_health.dependency_freshness,
    // OpenSSF Scorecard covers github.com only.
    openssf_score: project.community_health.openssf_scorecard ?? null,
    provenance: {
      url: [
        {
          source: `GitLab API (${parsed.host})`,
          retrieved_at: enrichedAt,
          confidence: 0.99,
          kind: "scraped",
          note: "Repository snapshot collected from a GitLab-compatible API."
        }
      ],
      governance_files:
        governanceFiles.length > 0
          ? [
              {
                source: `GitLab repository tree API (${parsed.host})`,
                retrieved_at: enrichedAt,
                confidence: 0.88,
                kind: "scraped",
                note: "Detected from the repository tree at the root, .gitlab/ and docs/, in any letter case."
              }
            ]
          : []
    }
  };

  const curated = project.maturity_scores_basis === "curated";
  const refreshedProject: Project = {
    ...project,
    activity_score: curated ? project.activity_score : calculateActivityScore(repository),
    community_health: {
      ...project.community_health,
      commits_last_12_months: commitsLast12,
      contributors_last_12_months: recentContributors,
      releases_last_12_months: recentReleases,
      openssf_scorecard: project.community_health.openssf_scorecard ?? null,
      ...(closureRate != null ? { issue_closure_rate: closureRate } : {})
    },
    provenance: mergeProvenance(project, {
      ...(closureRate != null
        ? {
            issue_closure_rate: [
              {
                source: `GitLab issues statistics API (${parsed.host})`,
                retrieved_at: enrichedAt,
                confidence: 0.95,
                kind: "scraped" as const,
                note: "Closed issues as a share of all issues."
              }
            ]
          }
        : {}),
      activity_score: [
        {
          source: curated ? "Atlas manual seed" : `GitLab API (${parsed.host})`,
          retrieved_at: enrichedAt,
          confidence: curated ? 0.7 : 0.9,
          kind: curated ? "manual" : "scraped",
          note: curated
            ? "Curated score preserved; repository facts were refreshed."
            : "Derived from repository commit, contributor, and release activity."
        }
      ],
      community_health: [
        {
          source: `GitLab API (${parsed.host})`,
          retrieved_at: enrichedAt,
          confidence: 0.9,
          kind: "scraped",
          note: "Repository health metrics refreshed from a GitLab-compatible API."
        }
      ],
      repository_urls: [
        {
          source: `GitLab API (${parsed.host})`,
          retrieved_at: enrichedAt,
          confidence: 0.99,
          kind: "declared",
          note: "GitLab repository used as the enrichment anchor."
        }
      ]
    }),
    last_updated: enrichedAt
  };

  const sustainabilityScore = curated
    ? project.sustainability_score
    : calculateSustainabilityScore(refreshedProject);
  const maturity = curated
    ? project.maturity_level
    : classifyMaturity(refreshedProject.activity_score, sustainabilityScore);

  const finalized: Project = {
    ...refreshedProject,
    sustainability_score: sustainabilityScore,
    maturity_level: maturity,
    provenance: mergeProvenance(refreshedProject, {
      sustainability_score: [
        {
          source: curated ? "Atlas manual seed" : `GitLab API (${parsed.host})`,
          retrieved_at: enrichedAt,
          confidence: curated ? 0.7 : 0.84,
          kind: curated ? "manual" : "inferred",
          note: curated
            ? "Curated score preserved; repository facts were refreshed."
            : "Recomputed after repository activity enrichment."
        }
      ]
    })
  };

  return {
    project: finalizeCommunityHealth(finalized, [repository]),
    repository
  };
}

/**
 * Collect every unique GitHub repository for a project. Each repository is enriched independently;
 * the project-level headline fields come from the role-prioritised primary repository rather than
 * the first submitted URL. Counts are never summed across repositories.
 */
export async function enrichProjectRepositories(
  project: Project
): Promise<{ project: Project; repositories: Repository[] }> {
  const discovered = discoverProjectRepositories(project.repository_urls);
  if (discovered.length === 0) {
    const result = await enrichWithGitHub(project);
    return { project: result.project, repositories: result.repository ? [result.repository] : [] };
  }

  const results: ProjectEnrichmentResult[] = [];
  for (const repository of discovered) {
    results.push(await enrichWithGitHub(project, repository.originalUrl));
  }

  const repositories: Repository[] = [];
  const seen = new Set<string>();
  for (const result of results) {
    if (!result.repository) continue;
    const key = normaliseRepositoryUrl(result.repository.url);
    if (seen.has(key)) continue;
    seen.add(key);
    repositories.push(result.repository);
  }

  const primary = primaryRepository(discovered);
  const primaryKey = primary ? normaliseRepositoryUrl(primary.originalUrl) : null;
  const primaryResult =
    results.find(
      (result) =>
        result.repository != null &&
        primaryKey != null &&
        normaliseRepositoryUrl(result.repository.url) === primaryKey
    ) ?? results[0];

  const projectWithRepositories: Project = {
    ...primaryResult.project,
    repository_urls: project.repository_urls
  };

  return {
    project: finalizeCommunityHealth(projectWithRepositories, repositories),
    repositories
  };
}

/** Log the requests made since `before`, by host and method, and the rate limits left. */
function logRequests(before: Record<string, number>, repositories: number): void {
  const { requests, rateLimits } = requestSummary();
  const made = Object.entries(requests)
    .map(([key, count]) => [key, count - (before[key] ?? 0)] as const)
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  const total = made.reduce((sum, [, count]) => sum + count, 0);
  console.log(
    `[enrich-github] ${total} requests for ${repositories} repositories: ${made
      .map(([key, count]) => `${key} ${count}`)
      .join(", ")}`
  );
  for (const [key, reading] of Object.entries(rateLimits)) {
    const resets = reading.reset ? new Date(reading.reset * 1000).toISOString().slice(11, 16) : "?";
    console.log(
      `[enrich-github] Rate limit ${key}: ${reading.remaining} of ${reading.limit} left, resets ${resets} UTC`
    );
  }
}

export async function enrichProjectsBatch(
  projects: Project[]
): Promise<{ projects: Project[]; repositories: Repository[] }> {
  const enrichedProjects: Project[] = [];
  const repositories: Repository[] = [];
  const before = requestSummary().requests;

  for (let index = 0; index < projects.length; index += 5) {
    const batch = projects.slice(index, index + 5);
    const enriched = await Promise.all(batch.map((project) => enrichProjectRepositories(project)));

    for (const result of enriched) {
      enrichedProjects.push(result.project);
      repositories.push(...result.repositories);
    }

    if (index + 5 < projects.length) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  logRequests(before, repositories.length);
  return { projects: enrichedProjects, repositories };
}
