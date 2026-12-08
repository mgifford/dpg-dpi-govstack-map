import type { AtlasDataset } from "../../src/lib/schema.js";
import { parseGitHubRepository } from "../../src/lib/repository.js";

export interface CoverageGuardResult {
  ok: boolean;
  previousRepositories: number;
  nextRepositories: number;
  previousCoveredProjects: number;
  nextCoveredProjects: number;
  ratio: number;
  message: string;
}

function githubRepositoryCount(dataset: AtlasDataset): number {
  return dataset.repositories.filter((repository) => repository.platform === "github").length;
}

function githubCoveredProjects(dataset: AtlasDataset): number {
  return dataset.projects.filter((project) =>
    project.repository_urls.some((url) => parseGitHubRepository(url) != null)
  ).length;
}

/**
 * Refuse a monthly publication that replaces a large share of successful GitHub collection with
 * missing records. The guard is deliberately coarse: it compares repository and covered-project
 * counts, not every metric, because a single failed endpoint should retain its previous value
 * rather than fail the whole publication.
 */
export function checkRepositoryCoverage(
  previous: AtlasDataset | null,
  next: AtlasDataset,
  options: { minRatio?: number; allowDrop?: boolean } = {}
): CoverageGuardResult {
  const minRatio = options.minRatio ?? 0.8;
  const previousRepositories = previous ? githubRepositoryCount(previous) : 0;
  const nextRepositories = githubRepositoryCount(next);
  const previousCoveredProjects = previous ? githubCoveredProjects(previous) : 0;
  const nextCoveredProjects = githubCoveredProjects(next);
  const ratio =
    previousRepositories === 0
      ? 1
      : Math.round((nextRepositories / previousRepositories) * 1000) / 1000;

  if (previousRepositories === 0) {
    return {
      ok: true,
      previousRepositories,
      nextRepositories,
      previousCoveredProjects,
      nextCoveredProjects,
      ratio,
      message: "No previous GitHub repository records to compare."
    };
  }

  const repositoryDrop = nextRepositories < previousRepositories * minRatio;
  const projectDrop =
    previousCoveredProjects > 0 && nextCoveredProjects < previousCoveredProjects * minRatio;
  const ok = options.allowDrop === true ? true : !repositoryDrop && !projectDrop;
  return {
    ok,
    previousRepositories,
    nextRepositories,
    previousCoveredProjects,
    nextCoveredProjects,
    ratio,
    message: ok
      ? `GitHub repository coverage retained: ${previousRepositories} → ${nextRepositories} records, ${previousCoveredProjects} → ${nextCoveredProjects} covered projects.`
      : `Refusing publication: GitHub repository records would drop ${previousRepositories} → ${nextRepositories} (ratio ${ratio}); covered projects ${previousCoveredProjects} → ${nextCoveredProjects}. Re-run with ALLOW_COLLECTION_COVERAGE_DROP=true only after checking collection failures.`
  };
}
