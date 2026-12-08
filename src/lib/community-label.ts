/**
 * The Community Health label: a score from a few community signals that are quick to read from a
 * project's repository. It uses the same signals and points as Open Care Commons (OCC) so that a
 * project both list scores alike.
 *
 * It is built from easily read facts. It is not a measure of how lively, welcoming or well run a
 * community is, and not a quality, security or accessibility judgement. Registry status (DPG, OHS,
 * AIC, GovStack) is shown elsewhere and is never part of the score.
 */
import type { Project, Repository } from "./schema";
import { normaliseRepositoryUrl, repositoryRolePriority } from "./repository.js";

/** Changes when the signals or points change. */
export const COMMUNITY_LABEL_VERSION = "2026-12-07";

export type SignalKey =
  | "contributors"
  | "recency"
  | "accessibility"
  | "security"
  | "docs"
  | "code_of_conduct"
  | "stars"
  | "forks"
  | "downloads";

export interface SignalDefinition {
  key: SignalKey;
  label: string;
  points: number;
  rule: string;
}

/** Same signals and points as OCC's `tools/health_snapshot.py` (`SIGNALS`). */
export const COMMUNITY_SIGNALS: readonly SignalDefinition[] = [
  {
    key: "contributors",
    label: "Contributors",
    points: 20,
    rule: "10 or more = 20, 3–9 = 12, 1–2 = 5"
  },
  {
    key: "recency",
    label: "Last push",
    points: 20,
    rule: "Within 90 days = 20, within a year = 12, older = 4"
  },
  {
    key: "accessibility",
    label: "ACCESSIBILITY.md",
    points: 15,
    rule: "At the repository root, in .github/ (.gitlab/) or in docs/"
  },
  {
    key: "security",
    label: "SECURITY.md",
    points: 15,
    rule: "At the repository root, in .github/ (.gitlab/) or in docs/"
  },
  {
    key: "docs",
    label: "Documentation",
    points: 10,
    rule: "A docs/, documentation/ or doc/ folder at the root, or a documentation link in the Atlas record"
  },
  {
    key: "code_of_conduct",
    label: "Code of conduct",
    points: 5,
    rule: "CODE_OF_CONDUCT at the repository root, in .github/ (.gitlab/) or in docs/"
  },
  { key: "stars", label: "Stars", points: 5, rule: "500 or more = 5, 50–499 = 3, 5–49 = 1" },
  { key: "forks", label: "Forks", points: 5, rule: "100 or more = 5, 10–99 = 3, 1–9 = 1" },
  {
    key: "downloads",
    label: "GitHub release downloads",
    points: 5,
    rule: "Files attached to the 10 latest GitHub releases: 1,000 or more = 5, 100–999 = 3, 1–99 = 1"
  }
];

export type CommunityBand = "strong" | "moderate" | "limited" | "weak";

/** 75 or more strong, 50–74 moderate, 25–49 limited, below 25 weak. */
export function communityBand(score: number): CommunityBand {
  if (score >= 75) return "strong";
  if (score >= 50) return "moderate";
  if (score >= 25) return "limited";
  return "weak";
}

export interface SignalReading {
  key: SignalKey;
  label: string;
  /** The value as words or a number, for display. */
  value: string;
  /** False when the fact could not be read: it shows as "Unknown" and scores zero. */
  known: boolean;
  points: number;
  max: number;
}

export type CommunityLabelStatus = "scored" | "archived" | "no-repository";

export interface CommunityLabel {
  version: string;
  status: CommunityLabelStatus;
  /** Null when not scored: an archived repository, or no repository data. */
  score: number | null;
  band: CommunityBand | null;
  /** The repository the label reads: the first one listed for the project. */
  repository_url: string | null;
  platform: Repository["platform"] | null;
  /** When the repository was read (ISO date), from its provenance. */
  checked_at: string | null;
  signals: SignalReading[];
}

const count = (value: number) => value.toLocaleString("en");
const present = (value: boolean | null | undefined) =>
  value == null ? "Unknown" : value ? "Present" : "Not found";
const tier = (value: number, steps: [number, number][]) =>
  steps.find(([threshold]) => value >= threshold)?.[1] ?? 0;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The project-level headline repository for the legacy label. Uses the same canonical identity and
 * role priority as the assessment, so a documentation or auxiliary repository does not win by
 * being listed first.
 */
export function findRepository(
  project: Project,
  repositories: Repository[]
): Repository | undefined {
  const byUrl = new Map(
    repositories.map((repository) => [normaliseRepositoryUrl(repository.url), repository])
  );
  const found: Repository[] = [];
  for (const url of project.repository_urls) {
    const repository = byUrl.get(normaliseRepositoryUrl(url));
    if (repository && !found.includes(repository)) found.push(repository);
  }
  return [...found].sort(
    (left, right) =>
      repositoryRolePriority(left.role ?? "unknown") -
        repositoryRolePriority(right.role ?? "unknown") || left.url.localeCompare(right.url)
  )[0];
}

function checkedAt(repository: Repository): string | null {
  const retrieved = repository.provenance?.url?.[0]?.retrieved_at;
  return retrieved ? retrieved.slice(0, 10) : null;
}

function readings(project: Project, repository: Repository, asOf: number): SignalReading[] {
  const signal = (key: SignalKey) => COMMUNITY_SIGNALS.find((item) => item.key === key)!;
  const reading = (
    key: SignalKey,
    value: string,
    known: boolean,
    points: number
  ): SignalReading => ({
    key,
    label: signal(key).label,
    value,
    known,
    points,
    max: signal(key).points
  });

  const contributors = repository.contributors;
  const pushed = repository.latest_commit ? Date.parse(repository.latest_commit) : NaN;
  const days = Number.isNaN(pushed) ? null : Math.floor((asOf - pushed) / DAY_MS);
  const docsLink = project.documentation_urls.length > 0;
  const docs = repository.docs_folder === true || docsLink ? true : repository.docs_folder;
  const downloads = repository.release_downloads;

  let downloadsValue: string;
  if (repository.platform !== "github" || downloads == null) downloadsValue = "Unknown";
  else if (downloads > 0) downloadsValue = count(downloads);
  else if (repository.release_assets === 0) downloadsValue = "No release files";
  else downloadsValue = "None counted";

  return [
    reading(
      "contributors",
      count(contributors),
      true,
      tier(contributors, [
        [10, 20],
        [3, 12],
        [1, 5]
      ])
    ),
    reading(
      "recency",
      days == null ? "Unknown" : repository.latest_commit!.slice(0, 10),
      days != null,
      days == null ? 0 : days <= 90 ? 20 : days <= 365 ? 12 : 4
    ),
    reading(
      "accessibility",
      present(repository.accessibility_file),
      repository.accessibility_file != null,
      repository.accessibility_file ? 15 : 0
    ),
    reading(
      "security",
      present(repository.security_policy),
      true,
      repository.security_policy ? 15 : 0
    ),
    reading(
      "docs",
      docs == null ? "Unknown" : docs ? "Present" : "No docs folder or link",
      docs != null,
      docs ? 10 : 0
    ),
    reading(
      "code_of_conduct",
      present(repository.code_of_conduct),
      true,
      repository.code_of_conduct ? 5 : 0
    ),
    reading(
      "stars",
      count(repository.stars),
      true,
      tier(repository.stars, [
        [500, 5],
        [50, 3],
        [5, 1]
      ])
    ),
    reading(
      "forks",
      count(repository.forks),
      true,
      tier(repository.forks, [
        [100, 5],
        [10, 3],
        [1, 1]
      ])
    ),
    reading(
      "downloads",
      downloadsValue,
      downloadsValue !== "Unknown",
      downloads == null
        ? 0
        : tier(downloads, [
            [1000, 5],
            [100, 3],
            [1, 1]
          ])
    )
  ];
}

/**
 * The label for one project. Commit age is counted from the day the repository was read, so the
 * score does not drift between builds.
 */
export function communityLabel(project: Project, repositories: Repository[]): CommunityLabel {
  const repository = findRepository(project, repositories);
  const base = { version: COMMUNITY_LABEL_VERSION };
  if (!repository) {
    return {
      ...base,
      status: "no-repository",
      score: null,
      band: null,
      repository_url: project.repository_urls[0] ?? null,
      platform: null,
      checked_at: null,
      signals: []
    };
  }
  const checked = checkedAt(repository);
  const asOf = checked ? Date.parse(`${checked}T00:00:00Z`) : Date.now();
  const signals = readings(project, repository, asOf);
  const common = {
    ...base,
    repository_url: repository.url,
    platform: repository.platform,
    checked_at: checked,
    signals
  };
  if (repository.archived) {
    return { ...common, status: "archived", score: null, band: null };
  }
  const score = signals.reduce((sum, item) => sum + item.points, 0);
  return { ...common, status: "scored", score, band: communityBand(score) };
}
