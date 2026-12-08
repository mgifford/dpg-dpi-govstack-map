/**
 * Pure helpers that turn forge API responses into repository signals. Kept apart from the
 * network code in enrich-github.ts so they can be tested with fixtures.
 */

/** Community health files the Atlas records, as stored in `Repository.governance_files`. */
export const GOVERNANCE_FILES = [
  "CODE_OF_CONDUCT.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "GOVERNANCE.md",
  "ACCESSIBILITY.md",
  "PUBLICCODE.YML"
] as const;

/** Directories, besides the root, that GitHub reads community health files from. */
export const GITHUB_COMMUNITY_DIRS = [".github", "docs"];
/** The same for GitLab, whose own convention is `.gitlab/`. */
export const GITLAB_COMMUNITY_DIRS = [".gitlab", "docs"];

const STEMS: Readonly<Record<string, (typeof GOVERNANCE_FILES)[number]>> = {
  CODE_OF_CONDUCT: "CODE_OF_CONDUCT.md",
  CONTRIBUTING: "CONTRIBUTING.md",
  SECURITY: "SECURITY.md",
  GOVERNANCE: "GOVERNANCE.md",
  ACCESSIBILITY: "ACCESSIBILITY.md"
};
const TEXT_EXTENSIONS = new Set(["", "MD", "MARKDOWN", "RST", "TXT", "ADOC"]);

/** The file names in one directory of a repository; `dir` is "" for the root. */
export interface DirectoryListing {
  dir: string;
  names: string[];
}

/**
 * Which community health files a repository has, matching names in any letter case and with any
 * common text extension (`code_of_conduct.md`, `SECURITY.rst`, `CONTRIBUTING`). `publiccode.yml`
 * counts only at the root, where the publiccode.yml standard puts it.
 */
export function detectGovernanceFiles(listings: DirectoryListing[]): string[] {
  const found = new Set<string>();
  for (const { dir, names } of listings) {
    for (const name of names) {
      const upper = name.toUpperCase();
      if (dir === "" && (upper === "PUBLICCODE.YML" || upper === "PUBLICCODE.YAML")) {
        found.add("PUBLICCODE.YML");
        continue;
      }
      const dot = upper.lastIndexOf(".");
      const stem = dot > 0 ? upper.slice(0, dot) : upper;
      const extension = dot > 0 ? upper.slice(dot + 1) : "";
      const canonical = STEMS[stem];
      if (canonical && TEXT_EXTENSIONS.has(extension)) found.add(canonical);
    }
  }
  return GOVERNANCE_FILES.filter((file) => found.has(file));
}

/** Share of issues that are closed, or null when the counts are unknown or there are no issues. */
export function issueClosureRate(open: number | null, closed: number | null): number | null {
  if (open == null || closed == null || open + closed === 0) return null;
  return Math.round((closed / (open + closed)) * 100) / 100;
}

/** One author in GitHub's contributor statistics: weekly commit counts, `w` in Unix seconds. */
export interface ContributorWeeks {
  author?: { login?: string | null } | null;
  weeks: { w: number; c: number }[];
}

/** GitHub App bots and other automated accounts use logins ending in `[bot]`. */
export function isBotLogin(login: string | null | undefined): boolean {
  return typeof login === "string" && /\[bot\]$/i.test(login.trim());
}

/** Authors with at least one commit in the 365 days before `now`. */
export function recentContributorCount(
  stats: ContributorWeeks[],
  now = Date.now(),
  options: { excludeBots?: boolean } = {}
): number {
  const since = (now - 365 * 24 * 60 * 60 * 1000) / 1000;
  const excludeBots = options.excludeBots ?? true;
  return stats.filter(
    (author) =>
      (!excludeBots || !isBotLogin(author.author?.login)) &&
      author.weeks.some((week) => week.w >= since && week.c > 0)
  ).length;
}

export interface ContributorCommitSummary {
  /** Commits by non-bot authors in the 365-day window. */
  totalCommits: number;
  /** Commits by the most active non-bot author in the same window. */
  topCommits: number;
  /** Top author's share of total commits; null when there were no commits. */
  topShare: number | null;
  /** Non-bot authors with at least one commit in the window. */
  sampleSize: number;
  /** Bot accounts excluded from the sample. */
  botsExcluded: number;
  /** Contributors whose combined commits reach at least half of the window total; null when there are no commits. */
  contributorsForHalf: number | null;
}

/**
 * Commit concentration from GitHub's contributor statistics. Only the 365-day window is used;
 * the endpoint's all-time `total` is ignored. Bot logins ending `[bot]` are excluded and counted,
 * because the statistics response does not expose GitHub's GraphQL `Bot` type.
 */
export function contributorCommitSummary(
  stats: ContributorWeeks[],
  now = Date.now()
): ContributorCommitSummary {
  const since = (now - 365 * 24 * 60 * 60 * 1000) / 1000;
  const rows = stats
    .map((author) => ({
      login: author.author?.login ?? null,
      commits: author.weeks.filter((week) => week.w >= since).reduce((sum, week) => sum + week.c, 0)
    }))
    .filter((row) => row.commits > 0);

  const humans = rows.filter((row) => !isBotLogin(row.login));
  const botsExcluded = rows.length - humans.length;
  const totalCommits = humans.reduce((sum, row) => sum + row.commits, 0);
  const topCommits = humans.reduce((max, row) => Math.max(max, row.commits), 0);
  const commitCounts = humans.map((row) => row.commits).sort((left, right) => right - left);
  let cumulative = 0;
  let contributorsForHalf = 0;
  for (const commits of commitCounts) {
    cumulative += commits;
    contributorsForHalf += 1;
    if (cumulative >= totalCommits / 2) break;
  }

  return {
    totalCommits,
    topCommits,
    topShare: totalCommits > 0 ? Math.round((topCommits / totalCommits) * 1000) / 1000 : null,
    sampleSize: humans.length,
    botsExcluded,
    contributorsForHalf: totalCommits > 0 ? contributorsForHalf : null
  };
}

export interface IssueAuthor {
  login?: string | null;
  __typename?: string | null;
}

export interface IssueComment {
  createdAt: string;
  author?: IssueAuthor | null;
}

export interface IssueNode {
  createdAt: string;
  state?: "OPEN" | "CLOSED" | null;
  closedAt?: string | null;
  author?: IssueAuthor | null;
  comments: { nodes: IssueComment[] };
}

export interface FirstResponseSummary {
  medianHours: number | null;
  responded: number;
  noResponse: number;
  botsExcluded: number;
  sampled: number;
}

function isBotAuthor(author: IssueAuthor | null | undefined): boolean {
  return author?.__typename === "Bot" || isBotLogin(author?.login);
}

/**
 * Median hours to the first non-author, non-bot comment for issues created in a window.
 * Issues with no such comment are counted separately; they are not given a 0-hour response.
 */
export function firstResponseSummary(
  issues: IssueNode[],
  since: Date,
  until: Date
): FirstResponseSummary | null {
  const sinceMs = since.getTime();
  const untilMs = until.getTime();
  const inWindow = issues.filter((issue) => {
    const created = Date.parse(issue.createdAt);
    return !Number.isNaN(created) && created >= sinceMs && created <= untilMs;
  });
  if (inWindow.length === 0) return null;

  const hours: number[] = [];
  let noResponse = 0;
  let botsExcluded = 0;

  for (const issue of inWindow) {
    const authorLogin = issue.author?.login ?? null;
    const first = issue.comments.nodes.find((comment) => {
      if (isBotAuthor(comment.author)) {
        botsExcluded += 1;
        return false;
      }
      return (comment.author?.login ?? null) !== authorLogin;
    });
    if (!first) {
      noResponse += 1;
      continue;
    }
    const created = Date.parse(issue.createdAt);
    const responded = Date.parse(first.createdAt);
    if (Number.isNaN(created) || Number.isNaN(responded) || responded < created) {
      noResponse += 1;
      continue;
    }
    hours.push((responded - created) / 3_600_000);
  }

  hours.sort((left, right) => left - right);
  const middle = Math.floor(hours.length / 2);
  const medianHours =
    hours.length === 0
      ? null
      : hours.length % 2 === 1
        ? hours[middle]
        : (hours[middle - 1] + hours[middle]) / 2;

  return {
    medianHours: medianHours == null ? null : Math.round(medianHours * 10) / 10,
    responded: hours.length,
    noResponse,
    botsExcluded,
    sampled: inWindow.length
  };
}

export interface PeriodClosureSummary {
  sampled: number;
  closed: number;
  rate: number;
}

/**
 * Closure proportion inside the issue sample, not the all-time closed/total proportion. Returns
 * null when the sample has no issue state (for example from an older cache), rather than treating
 * missing state as open.
 */
export function issueClosureSummary(
  issues: IssueNode[],
  since: Date,
  until: Date
): PeriodClosureSummary | null {
  const sinceMs = since.getTime();
  const untilMs = until.getTime();
  const inWindow = issues.filter((issue) => {
    const created = Date.parse(issue.createdAt);
    return !Number.isNaN(created) && created >= sinceMs && created <= untilMs;
  });
  if (inWindow.length === 0) return null;
  if (inWindow.some((issue) => issue.state == null)) return null;
  const closed = inWindow.filter((issue) => issue.state === "CLOSED").length;
  return {
    sampled: inWindow.length,
    closed,
    rate: Math.round((closed / inWindow.length) * 1000) / 1000
  };
}

/** Commits in the last 52 weeks from GitHub's weekly commit activity. */
export function commitsInLastYear(activity: { total: number }[]): number {
  return activity.slice(-52).reduce((sum, week) => sum + week.total, 0);
}

/**
 * Read a paginated list page by page until a page comes back short, up to `maxPages`.
 * Returns null when the first page cannot be read; `complete` is false when the cap stopped it,
 * so the count is a lower bound.
 */
export async function collectPages<T>(
  fetchPage: (page: number) => Promise<T[] | null>,
  perPage: number,
  maxPages: number
): Promise<{ items: T[]; complete: boolean } | null> {
  const items: T[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const batch = await fetchPage(page);
    if (!Array.isArray(batch)) {
      if (page === 1) return null;
      return { items, complete: false };
    }
    items.push(...batch);
    if (batch.length < perPage) return { items, complete: true };
  }
  return { items, complete: false };
}

/** Folder names, at the repository root, that hold a project's documentation. */
export const DOCS_FOLDERS = ["docs", "documentation", "doc"];

/** Whether the root has a documentation folder; null when the root listing was not read. */
export function hasDocsFolder(rootDirectoryNames: string[] | null): boolean | null {
  if (rootDirectoryNames == null) return null;
  return rootDirectoryNames.some((name) => DOCS_FOLDERS.includes(name.toLowerCase()));
}

/** How many of the latest releases are read for download counts, as OCC does. */
export const RELEASES_COUNTED = 10;

/**
 * Downloads of, and number of, files attached to the latest releases. Null when the releases were
 * not read. Source archives that GitHub generates are not attached files and have no count.
 */
export function releaseDownloads(
  releases: { assets?: { download_count?: number }[] }[] | null
): { downloads: number; assets: number } | null {
  if (!Array.isArray(releases)) return null;
  const assets = releases.slice(0, RELEASES_COUNTED).flatMap((release) => release.assets ?? []);
  return {
    downloads: assets.reduce((sum, asset) => sum + (asset.download_count ?? 0), 0),
    assets: assets.length
  };
}
