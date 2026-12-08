/**
 * Repository collection coverage diagnostics.
 *
 * Reports projects whose listed GitHub repositories have no repository record, records that are
 * stale, and the role distribution of the collected repositories. This is a diagnostic, not a
 * quality score.
 *
 * Usage:
 *   npm run audit:collection
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema } from "../../src/lib/schema.js";
import { discoverProjectRepositories, normaliseRepositoryUrl } from "../../src/lib/repository.js";
import { findRepositories } from "../../src/lib/community-health.js";
import { writeJsonFile } from "../lib/io.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const OUT_PATH = path.resolve("data/processed/collection-diagnostics.json");
const STALE_AFTER_DAYS = 30;

function ageDays(iso: string | null | undefined): number | null {
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  return Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));
}

async function run(): Promise<void> {
  const dataset = atlasDatasetSchema.parse(JSON.parse(await readFile(ATLAS_PATH, "utf8")));
  const byUrl = new Map(
    dataset.repositories.map((repository) => [normaliseRepositoryUrl(repository.url), repository])
  );

  const projects = dataset.projects
    .map((project) => {
      const discovered = discoverProjectRepositories(project.repository_urls);
      const matched = findRepositories(project, dataset.repositories);
      const missing = discovered.filter(
        (repository) => !byUrl.has(normaliseRepositoryUrl(repository.originalUrl))
      );
      const stale = matched.filter((repository) => {
        const age = ageDays(repository.provenance?.url?.[0]?.retrieved_at);
        return age == null || age > STALE_AFTER_DAYS;
      });
      return {
        projectId: project.id,
        projectName: project.name,
        listedRepositories: discovered.length,
        collectedRepositories: matched.length,
        missing: missing.map((repository) => ({
          role: repository.role,
          canonicalUrl: repository.canonicalUrl,
          originalUrl: repository.originalUrl
        })),
        staleRepositoryUrls: stale.map((repository) => repository.url)
      };
    })
    .filter((project) => project.listedRepositories > 0)
    .sort((left, right) => left.projectName.localeCompare(right.projectName));

  const roles: Record<string, number> = {};
  for (const repository of dataset.repositories) {
    roles[repository.role] = (roles[repository.role] ?? 0) + 1;
  }

  const complete = projects.filter(
    (project) => project.missing.length === 0 && project.staleRepositoryUrls.length === 0
  );
  const missing = projects.filter((project) => project.missing.length > 0);
  const stale = projects.filter((project) => project.staleRepositoryUrls.length > 0);
  const report = {
    generated_at: dataset.generated_at,
    snapshot: dataset.generated_at,
    method: {
      note: "GitHub repository URLs only. A missing repository record is a collection gap, not evidence that the repository does not exist.",
      stale_after_days: STALE_AFTER_DAYS
    },
    summary: {
      projects_with_listed_repositories: projects.length,
      projects_fully_collected: complete.length,
      projects_with_missing_repositories: missing.length,
      projects_with_stale_repositories: stale.length,
      repositories: dataset.repositories.length,
      roles
    },
    missing: missing.slice(0, 50),
    stale: stale.slice(0, 50)
  };

  await writeJsonFile(OUT_PATH, report);
  console.log(
    `[collection-health] ${report.summary.projects_fully_collected}/${report.summary.projects_with_listed_repositories} projects fully collected; ` +
      `${report.summary.projects_with_missing_repositories} missing, ` +
      `${report.summary.projects_with_stale_repositories} stale`
  );
  for (const project of report.missing.slice(0, 10)) {
    console.log(
      `  missing ${project.projectName}: ${project.missing
        .map((repository) => repository.canonicalUrl)
        .join(", ")}`
    );
  }
  console.log(`[collection-health] Wrote ${OUT_PATH}`);
}

run().catch((error) => {
  console.error("[collection-health]", error);
  process.exit(1);
});
