/**
 * One-off enrichment for the P1 issue signals:
 *   - open issues with no update in 180 days (GitHub GraphQL search)
 *   - sampled median first response (GitHub GraphQL issue + first comments)
 *
 * It does not run the full monthly ingestion and does not change other project data.
 *
 * Usage:
 *   GITHUB_TOKEN=... ./node_modules/.bin/tsx scripts/enrich-issue-signals.ts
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
import { fetchIssueSample, fetchStaleIssueCount } from "./enrich-github.js";
import { writeJsonFile } from "./lib/io.js";
import { generateDatasets } from "./generate-datasets.js";
import { generateSearchIndex } from "./generate-search-index.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const STALE_ISSUE_DAYS = 180;

function ownerRepo(url: string): [string, string] | null {
  const match = url.match(/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/);
  return match ? [match[1], match[2]] : null;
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
  windowStart: Date,
  windowEnd: Date,
  staleCutoff: string
): Promise<{ project: Project; repository: Repository | undefined }> {
  if (!repository || repository.platform !== "github") return { project, repository };
  const pair = ownerRepo(repository.url);
  if (!pair) return { project, repository };
  const [owner, repo] = pair;

  const [sample, stale] = await Promise.all([
    fetchIssueSample(owner, repo, windowStart, windowEnd),
    fetchStaleIssueCount(owner, repo, staleCutoff)
  ]);
  if (!sample && stale == null) return { project, repository };

  const enrichedAt = new Date().toISOString();
  const summary = sample?.summary ?? null;
  const nextRepository: Repository = {
    ...repository,
    stale_open_issue_count: stale,
    stale_issue_cutoff: stale != null ? staleCutoff : null,
    issue_response_sample_size: summary?.responded ?? null,
    issue_response_median_hours: summary?.medianHours ?? null,
    issue_response_issues_sampled: summary?.sampled ?? null,
    issue_response_no_response: summary?.noResponse ?? null,
    issue_response_bots_excluded: summary?.botsExcluded ?? null,
    issue_response_period_start: sample?.windowStart.slice(0, 10) ?? null,
    issue_response_period_end: sample?.windowEnd.slice(0, 10) ?? null,
    provenance: mergeProvenance(repository, {
      ...(stale != null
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
      ...(summary
        ? {
            issue_response_sample: [
              {
                source: "GitHub GraphQL API",
                retrieved_at: enrichedAt,
                confidence: 0.85,
                kind: "scraped" as const,
                note: `First non-author, non-bot comment for ${summary.sampled} issues created between ${sample?.windowStart.slice(0, 10)} and ${sample?.windowEnd.slice(0, 10)}; ${summary.noResponse} had no response; ${summary.botsExcluded} bot comments excluded.`
              }
            ]
          }
        : {})
    })
  };

  return {
    project: { ...project, last_updated: enrichedAt },
    repository: nextRepository
  };
}

async function main(): Promise<void> {
  if (!process.env.GITHUB_TOKEN) {
    console.error("[enrich-issue-signals] GITHUB_TOKEN is required for GraphQL issue search.");
    process.exit(1);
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
  const windowStart = new Date(now.getTime() - ONE_YEAR_MS);
  const staleCutoff = new Date(now.getTime() - STALE_ISSUE_DAYS * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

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
        return enrichProject(project, repository, windowStart, now, staleCutoff);
      })
    );
    projects.push(...enriched.map((result) => result.project));
    repositories.push(
      ...enriched
        .map((result) => result.repository)
        .filter((repository): repository is Repository => repository != null)
    );
    if (index + 5 < dataset.projects.length) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    console.log(
      `[enrich-issue-signals] ${Math.min(index + 5, dataset.projects.length)}/${dataset.projects.length}`
    );
  }

  const byUrl = new Map(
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
      byUrl.get(
        repository.url
          .toLowerCase()
          .replace(/\.git$/, "")
          .replace(/\/+$/, "")
      ) ?? repository
  );

  const finalized: AtlasDataset = {
    ...dataset,
    projects: finalizeCommunityHealthDataset(projects, finalRepositories, { referenceDate: now }),
    repositories: finalRepositories
  };

  await writeJsonFile(ATLAS_PATH, finalized, { compact: true });
  await generateDatasets(finalized);
  await generateSearchIndex(finalized);

  const withStale = finalRepositories.filter(
    (repository) => repository.stale_open_issue_count != null
  ).length;
  const withResponse = finalRepositories.filter(
    (repository) => repository.issue_response_median_hours != null
  ).length;
  console.log(
    `[enrich-issue-signals] ${withStale} repositories have a stale-issue count; ${withResponse} have a first-response median.`
  );
}

main().catch((error) => {
  console.error("[enrich-issue-signals]", error);
  process.exit(1);
});
