/**
 * Technology explorer index. Aggregates repository evidence into stable technology entries used by
 * `/technologies/`, detail pages and the public JSON/CSV.
 */
import type { AtlasDataset, RepositoryRole } from "./schema.js";
import { normaliseRepositoryUrl, parseGitHubRepository } from "./repository.js";
import type {
  RepositoryTechnicalProfile,
  TechnologyConfidence,
  TechnologyRole
} from "./technology.js";
import { canonicalTechnologyId, technologyDisplayName } from "./technology.js";

export interface TechnologyUse {
  projectId: string;
  projectName: string;
  repositoryUrl: string;
  repositoryRole: RepositoryRole;
  technologyRole: TechnologyRole;
  declaredVersion: string | null;
  confidence: TechnologyConfidence;
  evidenceCount: number;
  sourcePaths: string[];
  lastObserved: string | null;
}

export interface TechnologyIndexEntry {
  id: string;
  name: string;
  category: string;
  roles: TechnologyRole[];
  projects: { id: string; name: string }[];
  repositories: { url: string; role: RepositoryRole; projectId: string }[];
  declaredVersions: string[];
  evidenceCount: number;
  lastObserved: string | null;
  uses: TechnologyUse[];
}

export interface TechnologyIndex {
  schemaVersion: string;
  generatedAt: string;
  technologies: TechnologyIndexEntry[];
  stats: {
    technologies: number;
    projectsWithProfiles: number;
    repositoriesWithProfiles: number;
    evidenceItems: number;
    categories: number;
  };
}

const ROLE_ORDER: TechnologyRole[] = [
  "runtime",
  "testing",
  "development",
  "deployment",
  "external_service",
  "unknown"
];

export function buildTechnologyIndex(
  dataset: AtlasDataset,
  profiles: RepositoryTechnicalProfile[]
): TechnologyIndex {
  const projectByRepository = new Map<string, { id: string; name: string }>();
  for (const project of dataset.projects) {
    for (const url of project.repository_urls) {
      projectByRepository.set(normaliseRepositoryUrl(url), project);
      const id = parseGitHubRepository(url);
      if (id) projectByRepository.set(`github:${id.owner}/${id.repo}`, project);
    }
  }
  const repositoryRoleByIdentity = new Map(
    dataset.repositories.map((repository) => [
      normaliseRepositoryUrl(repository.url),
      repository.role
    ])
  );

  const technologies = new Map<string, TechnologyIndexEntry>();
  const profiledProjects = new Set<string>();
  const profiledRepositories = new Set<string>();
  let evidenceItems = 0;

  for (const profile of profiles) {
    const identity = normaliseRepositoryUrl(profile.repositoryId);
    const parsedProfile = parseGitHubRepository(profile.repositoryId);
    const project =
      projectByRepository.get(identity) ??
      (parsedProfile
        ? projectByRepository.get(`github:${parsedProfile.owner}/${parsedProfile.repo}`)
        : undefined);
    if (!project) continue;
    profiledProjects.add(project.id);
    profiledRepositories.add(identity);
    const repositoryRole = repositoryRoleByIdentity.get(identity) ?? "unknown";

    for (const evidence of profile.technologies) {
      const id = canonicalTechnologyId(evidence.technologyId);
      if (!id) continue;
      evidenceItems += 1;
      const entry = technologies.get(id) ?? {
        id,
        name: technologyDisplayName(id),
        category: evidence.category,
        roles: [],
        projects: [],
        repositories: [],
        declaredVersions: [],
        evidenceCount: 0,
        lastObserved: null,
        uses: []
      };
      if (!entry.roles.includes(evidence.role)) entry.roles.push(evidence.role);
      if (!entry.projects.some((item) => item.id === project.id)) {
        entry.projects.push({ id: project.id, name: project.name });
      }
      if (!entry.repositories.some((item) => item.url === profile.repositoryId)) {
        entry.repositories.push({
          url: profile.repositoryId,
          role: repositoryRole,
          projectId: project.id
        });
      }
      if (evidence.declaredVersion && !entry.declaredVersions.includes(evidence.declaredVersion)) {
        entry.declaredVersions.push(evidence.declaredVersion);
      }
      const useKey = `${project.id}|${profile.repositoryId}|${evidence.role}|${evidence.declaredVersion ?? ""}`;
      let use = entry.uses.find(
        (candidate) =>
          `${candidate.projectId}|${candidate.repositoryUrl}|${candidate.technologyRole}|${candidate.declaredVersion ?? ""}` ===
          useKey
      );
      if (!use) {
        use = {
          projectId: project.id,
          projectName: project.name,
          repositoryUrl: profile.repositoryId,
          repositoryRole,
          technologyRole: evidence.role,
          declaredVersion: evidence.declaredVersion,
          confidence: evidence.confidence,
          evidenceCount: 0,
          sourcePaths: [],
          lastObserved: null
        };
        entry.uses.push(use);
      }
      use.evidenceCount += 1;
      if (!use.sourcePaths.includes(evidence.sourcePath ?? "")) {
        use.sourcePaths.push(evidence.sourcePath ?? "");
      }
      if (evidence.observedAt && (!use.lastObserved || evidence.observedAt > use.lastObserved)) {
        use.lastObserved = evidence.observedAt;
      }
      entry.evidenceCount += 1;
      if (
        evidence.observedAt &&
        (!entry.lastObserved || evidence.observedAt > entry.lastObserved)
      ) {
        entry.lastObserved = evidence.observedAt;
      }
      technologies.set(id, entry);
    }
  }

  const technologyList = Array.from(technologies.values())
    .map((entry) => ({
      ...entry,
      roles: [...entry.roles].sort(
        (left, right) => ROLE_ORDER.indexOf(left) - ROLE_ORDER.indexOf(right)
      ),
      projects: entry.projects.sort((left, right) => left.name.localeCompare(right.name)),
      repositories: entry.repositories.sort((left, right) => left.url.localeCompare(right.url)),
      declaredVersions: entry.declaredVersions.sort(),
      uses: entry.uses.sort(
        (left, right) =>
          left.projectName.localeCompare(right.projectName) ||
          left.repositoryUrl.localeCompare(right.repositoryUrl) ||
          left.technologyRole.localeCompare(right.technologyRole)
      )
    }))
    .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));

  return {
    schemaVersion: "1.0.0",
    generatedAt: dataset.generated_at,
    technologies: technologyList,
    stats: {
      technologies: technologyList.length,
      projectsWithProfiles: profiledProjects.size,
      repositoriesWithProfiles: profiledRepositories.size,
      evidenceItems,
      categories: new Set(technologyList.map((entry) => entry.category)).size
    }
  };
}
