/**
 * One-off enrichment for the P0 Community Health signals:
 *   - top-contributor share and bot-filtered active contributors from GitHub contributor statistics
 *   - OpenSSF Scorecard from the public API
 *
 * It does not run the full monthly ingestion and does not change DPG/OHS/GovStack data.
 *
 * Usage:
 *   GITHUB_TOKEN=... ./node_modules/.bin/tsx scripts/enrich-community-health-signals.ts
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  atlasDatasetSchema,
  type AtlasDataset,
  type Project,
  type Repository
} from "../src/lib/schema.js";
import { finalizeCommunityHealthDataset } from "../src/lib/community-health.js";
import {
  contributorCommitSummary,
  recentContributorCount,
  type ContributorWeeks
} from "./lib/repo-signals.js";
import { fetchJsonWithCache } from "./lib/fetch.js";
import { writeJsonFile } from "./lib/io.js";
import { generateDatasets } from "./generate-datasets.js";
import { generateSearchIndex } from "./generate-search-index.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const STATS_CACHE_DIR = path.resolve("data/raw/github/stats-contributors");
const TIMEOUT_MS = 20_000;
const FROM_CACHE = process.env.HEALTH_SIGNALS_FROM_CACHE === "true";

interface ScorecardResult {
  date?: string;
  score?: number;
  scorecard?: { version?: string };
}

function githubHeaders(): Record<string, string> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return { Accept: "application/vnd.github+json" };
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28"
  };
}

function ownerRepo(url: string): [string, string] | null {
  const match = url.match(/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/);
  return match ? [match[1], match[2]] : null;
}

async function cachedContributorStats(
  owner: string,
  repo: string
): Promise<ContributorWeeks[] | null> {
  try {
    return JSON.parse(
      await readFile(path.join(STATS_CACHE_DIR, `${owner}-${repo}.json`), "utf8")
    ) as ContributorWeeks[];
  } catch {
    return null;
  }
}

async function fetchContributorStats(
  owner: string,
  repo: string
): Promise<ContributorWeeks[] | null> {
  return fetchJsonWithCache<ContributorWeeks[]>(
    `https://api.github.com/repos/${owner}/${repo}/stats/contributors`,
    {
      cacheKey: `github/stats-contributors/${owner}-${repo}`,
      headers: githubHeaders(),
      timeoutMs: TIMEOUT_MS,
      retryOnAccepted: 4,
      retryDelayMs: 3_000
    }
  );
}

async function fetchScorecard(owner: string, repo: string): Promise<ScorecardResult | null> {
  return fetchJsonWithCache<ScorecardResult>(
    `https://api.scorecard.dev/projects/github.com/${owner}/${repo}`,
    {
      cacheKey: `scorecard/github.com-${owner}-${repo}`,
      timeoutMs: TIMEOUT_MS
    }
  );
}

function mergeProvenance(
  repository: Repository,
  entries: Repository["provenance"]
): Repository["provenance"] {
  return { ...repository.provenance, ...entries };
}

async function enrichProject(
  project: Project,
  repository: Repository | undefined,
  now: Date
): Promise<{ project: Project; repository: Repository | undefined }> {
  if (!repository || repository.platform !== "github") return { project, repository };
  const pair = ownerRepo(repository.url);
  if (!pair) return { project, repository };

  const [owner, repo] = pair;
  const [stats, scorecard] = FROM_CACHE
    ? [await cachedContributorStats(owner, repo), null]
    : await Promise.all([fetchContributorStats(owner, repo), fetchScorecard(owner, repo)]);
  if (!stats && !scorecard) return { project, repository };

  const enrichedAt = now.toISOString();
  let nextRepository = repository;

  if (stats) {
    const summary = contributorCommitSummary(stats);
    const active = recentContributorCount(stats);
    nextRepository = {
      ...nextRepository,
      top_contributor_share: summary.topShare,
      top_contributor_commits: summary.topCommits,
      contributor_commit_total: summary.totalCommits,
      contributor_sample_size: summary.sampleSize,
      bots_excluded: summary.botsExcluded,
      provenance: mergeProvenance(nextRepository, {
        top_contributor_share: [
          {
            source: "GitHub contributor statistics API",
            retrieved_at: enrichedAt,
            confidence: 0.8,
            kind: "scraped",
            note: `Non-bot authors with commits in the 365 days before the snapshot; ${summary.botsExcluded} bot account(s) excluded by [bot] login.`
          }
        ]
      })
    };
    project = {
      ...project,
      community_health: {
        ...project.community_health,
        contributors_last_12_months: active
      }
    };
  }

  const score =
    typeof scorecard?.score === "number" && scorecard.score >= 0 ? scorecard.score : null;
  if (score != null && scorecard) {
    nextRepository = {
      ...nextRepository,
      openssf_score: score,
      provenance: mergeProvenance(nextRepository, {
        openssf_score: [
          {
            source: "OpenSSF Scorecard API",
            retrieved_at: scorecard.date ?? enrichedAt,
            confidence: 0.9,
            kind: "scraped",
            note: `Scorecard ${scorecard.scorecard?.version ?? "version unknown"} published ${scorecard.date ?? "date unknown"}.`
          }
        ]
      })
    };
    project = {
      ...project,
      community_health: { ...project.community_health, openssf_scorecard: score },
      provenance: {
        ...project.provenance,
        openssf_scorecard: [
          {
            source: "OpenSSF Scorecard API",
            retrieved_at: scorecard.date ?? enrichedAt,
            confidence: 0.9,
            kind: "scraped",
            note: `Scorecard ${scorecard.scorecard?.version ?? "version unknown"} published ${scorecard.date ?? "date unknown"}.`
          }
        ]
      }
    };
  }

  return {
    project: { ...project, last_updated: enrichedAt, provenance: project.provenance },
    repository: nextRepository
  };
}

async function main(): Promise<void> {
  if (!process.env.GITHUB_TOKEN) {
    console.warn(
      "[enrich-community-health-signals] GITHUB_TOKEN is not set; GitHub rate limits apply."
    );
  }

  const dataset = atlasDatasetSchema.parse(
    JSON.parse(await readFile(ATLAS_PATH, "utf8"))
  ) as AtlasDataset;
  const repositoryByUrl = new Map(
    dataset.repositories.map((repository) => [
      repository.url
        .toLowerCase()
        .replace(/\.git$/, "")
        .replace(/\/+$/, ""),
      repository
    ])
  );
  const now = new Date();
  const projects: Project[] = [];
  const repositories: Repository[] = [];

  for (let index = 0; index < dataset.projects.length; index += 5) {
    const batch = dataset.projects.slice(index, index + 5);
    const enriched = await Promise.all(
      batch.map(async (project) => {
        const url = project.repository_urls.find((candidate) => candidate.includes("github.com"));
        const repository = url
          ? repositoryByUrl.get(
              url
                .toLowerCase()
                .replace(/\.git$/, "")
                .replace(/\/+$/, "")
            )
          : undefined;
        return enrichProject(project, repository, now);
      })
    );
    projects.push(...enriched.map((result) => result.project));
    repositories.push(
      ...enriched
        .map((result) => result.repository)
        .filter((repository): repository is Repository => repository != null)
    );
    if (index + 5 < dataset.projects.length) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    console.log(
      `[enrich-community-health-signals] ${Math.min(index + 5, dataset.projects.length)}/${dataset.projects.length}`
    );
  }

  // Preserve repository records for projects without a GitHub repository in this pass.
  const enrichedRepositoryByUrl = new Map(
    repositories.map((repository) => [
      repository.url
        .toLowerCase()
        .replace(/\.git$/, "")
        .replace(/\/+$/, ""),
      repository
    ])
  );
  const finalRepositories = dataset.repositories.map(
    (repository) =>
      enrichedRepositoryByUrl.get(
        repository.url
          .toLowerCase()
          .replace(/\.git$/, "")
          .replace(/\/+$/, "")
      ) ?? repository
  );

  const finalized: AtlasDataset = {
    ...dataset,
    generated_at: dataset.generated_at,
    projects: finalizeCommunityHealthDataset(projects, finalRepositories, {
      referenceDate: now
    }),
    repositories: finalRepositories
  };

  await writeJsonFile(ATLAS_PATH, finalized, { compact: true });
  await generateDatasets(finalized);
  await generateSearchIndex(finalized);

  const withShare = finalized.repositories.filter(
    (repository) => repository.top_contributor_share != null
  ).length;
  const withScorecard = finalized.repositories.filter(
    (repository) => repository.openssf_score != null
  ).length;
  console.log(
    `[enrich-community-health-signals] ${withShare} repositories have a top-contributor share; ${withScorecard} have a Scorecard result.`
  );
}

main().catch((error) => {
  console.error("[enrich-community-health-signals]", error);
  process.exit(1);
});
