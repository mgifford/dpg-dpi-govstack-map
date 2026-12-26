/**
 * How many of a project's listed GitHub repositories the Atlas has collected.
 *
 * The site and `npm run audit:collection` both use this, so a project page and /data-health/ cannot
 * disagree about what is missing. A missing record is a gap in the Atlas, not a fact about the
 * project.
 */

import {
  discoverProjectRepositories,
  normaliseRepositoryUrl,
  type ProjectRepository
} from "./repository.js";
import type { Project, Repository } from "./schema.js";

export interface RepositoryCoverage {
  listed: number;
  collected: number;
  missing: ProjectRepository[];
}

export function repositoryCoverage(
  project: Pick<Project, "repository_urls">,
  repositories: Pick<Repository, "url">[]
): RepositoryCoverage {
  const collected = new Set(
    repositories.map((repository) => normaliseRepositoryUrl(repository.url))
  );
  const listed = discoverProjectRepositories(project.repository_urls);
  const missing = listed.filter((repository) => !collected.has(repository.id));
  return { listed: listed.length, collected: listed.length - missing.length, missing };
}

/** A short notice for incomplete data, or null when every listed repository was collected. */
export function incompleteDataNotice(coverage: RepositoryCoverage): string | null {
  const { listed, collected, missing } = coverage;
  if (missing.length === 0) return null;
  const noun = listed === 1 ? "repository" : "repositories";
  return `Incomplete data: ${collected} of ${listed} listed GitHub ${noun} collected`;
}
