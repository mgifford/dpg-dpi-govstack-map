/**
 * Project-level technical profile aggregation.
 *
 * Repository profiles are evidence, not a claim that a technology is deployed. Languages are
 * aggregated by summing raw bytes across profiled repositories; the share is therefore weighted by
 * repository size, not by project importance or deployment count.
 */
import type { Project, Repository, RepositoryRole } from "./schema.js";
import { normaliseRepositoryUrl, parseGitHubRepository } from "./repository.js";
import type {
  RepositoryTechnicalProfile,
  TechnologyConfidence,
  TechnologyRole
} from "./technology.js";
import { canonicalTechnologyId } from "./technology.js";

export interface ProjectLanguage {
  language: string;
  bytes: number;
  percentage: number;
  repositoryCount: number;
}

export interface ProjectTechnology {
  technologyId: string;
  category: string;
  roles: TechnologyRole[];
  repositoryRoles: RepositoryRole[];
  repositoryCount: number;
  declaredVersions: string[];
  confidence: TechnologyConfidence;
  evidenceCount: number;
}

export interface ProjectTechnicalProfile {
  projectId: string;
  repositoryCount: number;
  profiledRepositoryCount: number;
  languages: ProjectLanguage[];
  technologies: ProjectTechnology[];
  observedAt: string | null;
  complete: boolean;
}

const ROLE_ORDER: TechnologyRole[] = [
  "runtime",
  "testing",
  "development",
  "deployment",
  "external_service",
  "unknown"
];

const CONFIDENCE_RANK: Record<TechnologyConfidence, number> = {
  confirmed: 3,
  declared: 2,
  inferred: 1
};

export interface TechnicalRepositoryInput {
  repositoryId: string;
  role: RepositoryRole;
  profile: RepositoryTechnicalProfile;
}

/**
 * Aggregate repository profiles for one project. Returns null when no repository has a profile so
 * callers can distinguish "not collected" from "no technologies found".
 */
export function buildProjectTechnicalProfile(
  projectId: string,
  repositories: TechnicalRepositoryInput[],
  totalRepositoryCount = repositories.length
): ProjectTechnicalProfile | null {
  if (repositories.length === 0) return null;

  const languageBytes = new Map<string, { bytes: number; repositories: Set<string> }>();
  const technologies = new Map<
    string,
    {
      technologyId: string;
      category: string;
      roles: Set<TechnologyRole>;
      repositoryRoles: Set<RepositoryRole>;
      repositories: Set<string>;
      versions: Set<string>;
      confidence: TechnologyConfidence;
      evidenceCount: number;
    }
  >();
  let observedAt: string | null = null;

  for (const input of repositories) {
    const profile = input.profile;
    if (!observedAt || (profile.observedAt && profile.observedAt > observedAt)) {
      observedAt = profile.observedAt ?? observedAt;
    }
    for (const [language, bytes] of Object.entries(profile.languages ?? {})) {
      if (bytes <= 0) continue;
      const entry = languageBytes.get(language) ?? { bytes: 0, repositories: new Set<string>() };
      entry.bytes += bytes;
      entry.repositories.add(input.repositoryId);
      languageBytes.set(language, entry);
    }
    for (const evidence of profile.technologies) {
      const id = canonicalTechnologyId(evidence.technologyId);
      if (!id) continue;
      const entry = technologies.get(id) ?? {
        technologyId: id,
        category: evidence.category,
        roles: new Set<TechnologyRole>(),
        repositoryRoles: new Set<RepositoryRole>(),
        repositories: new Set<string>(),
        versions: new Set<string>(),
        confidence: evidence.confidence,
        evidenceCount: 0
      };
      entry.roles.add(evidence.role);
      entry.repositoryRoles.add(input.role);
      entry.repositories.add(input.repositoryId);
      if (evidence.declaredVersion) entry.versions.add(evidence.declaredVersion);
      if (CONFIDENCE_RANK[evidence.confidence] > CONFIDENCE_RANK[entry.confidence]) {
        entry.confidence = evidence.confidence;
      }
      entry.evidenceCount += 1;
      technologies.set(id, entry);
    }
  }

  const totalBytes = Array.from(languageBytes.values()).reduce(
    (sum, entry) => sum + entry.bytes,
    0
  );
  const languages = Array.from(languageBytes.entries())
    .map(([language, entry]) => ({
      language,
      bytes: entry.bytes,
      percentage: totalBytes > 0 ? Math.round((entry.bytes / totalBytes) * 1000) / 10 : 0,
      repositoryCount: entry.repositories.size
    }))
    .sort((left, right) => right.bytes - left.bytes || left.language.localeCompare(right.language));

  const technologyList = Array.from(technologies.values())
    .map((entry) => ({
      technologyId: entry.technologyId,
      category: entry.category,
      roles: Array.from(entry.roles).sort(
        (left, right) => ROLE_ORDER.indexOf(left) - ROLE_ORDER.indexOf(right)
      ),
      repositoryRoles: Array.from(entry.repositoryRoles).sort(),
      repositoryCount: entry.repositories.size,
      declaredVersions: Array.from(entry.versions).sort(),
      confidence: entry.confidence,
      evidenceCount: entry.evidenceCount
    }))
    .sort(
      (left, right) =>
        left.category.localeCompare(right.category) ||
        left.technologyId.localeCompare(right.technologyId)
    );

  return {
    projectId,
    repositoryCount: Math.max(totalRepositoryCount, repositories.length),
    profiledRepositoryCount: repositories.length,
    languages,
    technologies: technologyList,
    observedAt,
    complete:
      repositories.length > 0 &&
      repositories.length === Math.max(totalRepositoryCount, repositories.length)
  };
}

/**
 * Match repository profiles to a project through canonical GitHub identities. Returns null when no
 * project repository has a profile, so the page can omit an empty section rather than imply that no
 * technology is used.
 */
export function projectTechnicalProfile(
  project: Project,
  repositories: Repository[],
  profiles: RepositoryTechnicalProfile[]
): ProjectTechnicalProfile | null {
  const githubUrlCount = project.repository_urls.filter(
    (url) => parseGitHubRepository(url) != null
  ).length;
  if (githubUrlCount === 0) return null;

  const profileByIdentity = new Map(
    profiles.map((profile) => [normaliseRepositoryUrl(profile.repositoryId), profile])
  );
  const inputs: TechnicalRepositoryInput[] = [];
  for (const url of project.repository_urls) {
    const profile = profileByIdentity.get(normaliseRepositoryUrl(url));
    if (!profile) continue;
    const repository = repositories.find(
      (candidate) => normaliseRepositoryUrl(candidate.url) === normaliseRepositoryUrl(url)
    );
    inputs.push({
      repositoryId: profile.repositoryId,
      role: repository?.role ?? "unknown",
      profile
    });
  }
  return buildProjectTechnicalProfile(project.id, inputs, githubUrlCount);
}
