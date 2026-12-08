/**
 * Targeted repository collection refresh.
 *
 * Usage:
 *   npm run refresh:collection -- --project bebbo-parenting-app
 *   npm run refresh:collection -- --repo https://github.com/UNICEFECAR/parenting-app-bebbo-mobile
 *   npm run refresh:collection -- --missing
 *   npm run refresh:collection -- --stale
 *   npm run refresh:collection -- --failed
 *   npm run refresh:collection -- --missing --dry-run
 *
 * The refresh only replaces the selected projects and their repository records. Existing SBOM and
 * dependency observations are preserved. A publication guard refuses to drop a large share of the
 * previous repository records unless --allow-drop is passed.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema, type AtlasDataset, type Repository } from "../src/lib/schema.js";
import { enrichProjectRepositories } from "./enrich-github.js";
import { findRepositories } from "../src/lib/community-health.js";
import { discoverProjectRepositories, normaliseRepositoryUrl } from "../src/lib/repository.js";
import { writeJsonFile } from "./lib/io.js";
import { generateDatasets } from "./generate-datasets.js";
import { generateSearchIndex } from "./generate-search-index.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const STALE_AFTER_DAYS = 30;

function valueFor(args: string[], name: string): string[] {
  const values: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === name && args[index + 1]) values.push(args[index + 1]);
  }
  return values;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

function ageDays(iso: string | null | undefined): number | null {
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  return Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));
}

function mergeRepository(previous: Repository | undefined, next: Repository): Repository {
  if (!previous) return next;
  return {
    ...next,
    // A GitHub metadata refresh does not re-run the SBOM/OSV scanner; keep the last good result.
    sbom_package_count: previous.sbom_package_count,
    vulnerable_dependency_packages: previous.vulnerable_dependency_packages,
    vulnerable_dependency_advisories: previous.vulnerable_dependency_advisories,
    dependency_scan_checked_at: previous.dependency_scan_checked_at,
    openssf_score: next.openssf_score ?? previous.openssf_score,
    role: next.role === "unknown" ? previous.role : next.role
  };
}

async function run(): Promise<void> {
  const args = process.argv.slice(2);
  const projectIds = valueFor(args, "--project").flatMap((value) =>
    value
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
  );
  const repositoryUrls = valueFor(args, "--repo");
  const includeMissing = hasFlag(args, "--missing") || hasFlag(args, "--failed");
  const includeStale = hasFlag(args, "--stale");
  const dryRun = hasFlag(args, "--dry-run");
  const allowDrop = hasFlag(args, "--allow-drop");

  if (projectIds.length === 0 && repositoryUrls.length === 0 && !includeMissing && !includeStale) {
    console.error(
      "Specify --project <id>, --repo <url>, --missing, --failed or --stale. Add --dry-run to inspect."
    );
    process.exit(1);
  }

  const dataset: AtlasDataset = atlasDatasetSchema.parse(
    JSON.parse(await readFile(ATLAS_PATH, "utf8"))
  );
  const repositoryByUrl = new Map(
    dataset.repositories.map((repository) => [normaliseRepositoryUrl(repository.url), repository])
  );

  const selected = dataset.projects.filter((project) => {
    if (projectIds.length > 0 && !projectIds.includes(project.id)) return false;
    if (
      repositoryUrls.length > 0 &&
      !repositoryUrls.some((url) =>
        project.repository_urls.some(
          (candidate) => normaliseRepositoryUrl(candidate) === normaliseRepositoryUrl(url)
        )
      )
    ) {
      return false;
    }
    if (includeMissing) {
      const missing = discoverProjectRepositories(project.repository_urls).some(
        (repository) => !repositoryByUrl.has(normaliseRepositoryUrl(repository.originalUrl))
      );
      if (!missing) return false;
    }
    if (includeStale) {
      const stale = findRepositories(project, dataset.repositories).some((repository) => {
        const age = ageDays(repository.provenance?.url?.[0]?.retrieved_at);
        return age == null || age > STALE_AFTER_DAYS;
      });
      if (!stale) return false;
    }
    return true;
  });

  if (selected.length === 0) {
    console.log("[refresh-collection] No projects matched.");
    return;
  }

  if (!process.env.GITHUB_TOKEN) {
    console.warn(
      "[refresh-collection] GITHUB_TOKEN is not set; unauthenticated GitHub limits and GraphQL metrics will be unavailable."
    );
  }

  const before = dataset.repositories.length;
  const nextProjects = new Map(dataset.projects.map((project) => [project.id, project]));
  const nextRepositories = new Map(repositoryByUrl);
  let selectedBefore = 0;
  let selectedAfter = 0;

  for (const project of selected) {
    selectedBefore += findRepositories(project, dataset.repositories).length;
    const result = await enrichProjectRepositories(project);
    nextProjects.set(project.id, result.project);
    for (const repository of result.repositories) {
      const key = normaliseRepositoryUrl(repository.url);
      nextRepositories.set(key, mergeRepository(nextRepositories.get(key), repository));
    }
    selectedAfter += result.repositories.length;
    console.log(
      `[refresh-collection] ${project.id}: ${result.repositories.length} repositories collected`
    );
  }

  if (
    !allowDrop &&
    selectedBefore > 0 &&
    (selectedAfter < selectedBefore * 0.8 || selectedAfter === 0)
  ) {
    console.error(
      `[refresh-collection] Refusing to replace ${selectedBefore} repository records with ${selectedAfter}. Re-run with --allow-drop only after checking the failures.`
    );
    process.exit(1);
  }

  console.log(
    `[refresh-collection] ${selected.length} projects; repositories ${before} → ${nextRepositories.size}; selected ${selectedBefore} → ${selectedAfter}`
  );
  if (dryRun) {
    console.log("[refresh-collection] Dry run; no files written.");
    return;
  }

  const nextDataset: AtlasDataset = {
    ...dataset,
    projects: dataset.projects.map((project) => nextProjects.get(project.id) ?? project),
    repositories: Array.from(nextRepositories.values())
  };
  await writeJsonFile(ATLAS_PATH, nextDataset, { compact: true });
  await generateDatasets(nextDataset);
  await generateSearchIndex(nextDataset);
  console.log(`[refresh-collection] Wrote ${ATLAS_PATH}`);
}

run().catch((error) => {
  console.error("[refresh-collection]", error);
  process.exit(1);
});
