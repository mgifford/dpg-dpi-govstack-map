/**
 * Shared repository identity and role parsing.
 *
 * The collectors used to carry four slightly different `ownerRepo()` regular expressions. They all
 * rejected a valid GitHub URL with a trailing slash, which silently dropped repositories such as
 * Bebbo's. This module is the single place that turns a submitted URL into a canonical repository
 * identity, while preserving the submitted URL for provenance.
 */

import type { Repository } from "./schema.js";

export type RepositoryPlatform = "github" | "gitlab";

export type RepositoryRole =
  | "core application"
  | "frontend"
  | "backend"
  | "mobile application"
  | "documentation"
  | "deployment"
  | "sdk"
  | "auxiliary tooling"
  | "unknown";

export interface ParsedRepository {
  platform: "github";
  owner: string;
  repo: string;
  /** Case-insensitive canonical identity: `github:owner/repo`. */
  id: string;
  /** Canonical repository URL without query, fragment, `.git` or subpath. */
  canonicalUrl: string;
  /** The exact URL submitted by the catalogue, preserved for provenance. */
  originalUrl: string;
}

export interface ProjectRepository extends ParsedRepository {
  role: RepositoryRole;
}

const OWNER_PATTERN = /^[A-Za-z0-9-]+$/;
/** GitHub paths that are site features, not repository owners. */
const RESERVED_OWNERS = new Set([
  "about",
  "apps",
  "collections",
  "contact",
  "customer-stories",
  "enterprise",
  "events",
  "explore",
  "features",
  "join",
  "login",
  "marketplace",
  "new",
  "notifications",
  "orgs",
  "pricing",
  "readme",
  "search",
  "security",
  "settings",
  "site",
  "sponsors",
  "team",
  "topics",
  "trending",
  "users"
]);
const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+$/;

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * Parse a public github.com repository URL.
 *
 * Accepted: https, optional www, trailing slash, `.git`, query, fragment and a subpath after the
 * repository. Rejected: other hosts/protocols, credentials, explicit ports, an owner-only path and
 * invalid owner/repository characters. GitHub repository identity is case-insensitive.
 */
export function parseGitHubRepository(raw: string): ParsedRepository | null {
  const submitted = raw;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }

  if (
    url.protocol !== "https:" ||
    !["github.com", "www.github.com"].includes(url.hostname.toLowerCase()) ||
    url.username ||
    url.password ||
    url.port
  ) {
    return null;
  }

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;

  const owner = decodeSegment(parts[0]);
  const rawRepo = decodeSegment(parts[1]);
  if (!owner || !rawRepo) return null;

  const repo = rawRepo.replace(/\.git$/i, "");
  if (!repo || repo === "." || repo === "..") return null;
  if (RESERVED_OWNERS.has(owner.toLowerCase())) return null;
  if (!OWNER_PATTERN.test(owner) || !REPOSITORY_PATTERN.test(repo)) return null;

  return {
    platform: "github",
    owner,
    repo,
    id: `github:${owner.toLowerCase()}/${repo.toLowerCase()}`,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
    originalUrl: submitted
  };
}

/** Canonical comparison key for a submitted repository URL, or null when it is not a GitHub repo. */
export function repositoryIdentity(url: string): string | null {
  return parseGitHubRepository(url)?.id ?? null;
}

/**
 * Case-insensitive comparison key for any repository URL. GitHub URLs use the canonical
 * `github:owner/repo` identity; other forges fall back to a normalised host and path so existing
 * GitLab records keep matching.
 */
export function normaliseRepositoryUrl(url: string): string {
  const github = parseGitHubRepository(url);
  if (github) return github.id;
  try {
    const parsed = new URL(url.trim());
    const path = parsed.pathname
      .replace(/\/+$/, "")
      .replace(/\.git$/i, "")
      .toLowerCase();
    return `${parsed.hostname.toLowerCase()}${path}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

function roleFromText(text: string): RepositoryRole {
  const value = text.toLowerCase();
  if (/(^|[-_/ ])(docs?|documentation|wiki|handbook)([-_/ ]|$)/.test(value)) {
    return "documentation";
  }
  if (
    /(^|[-_/ ])(deploy|deployment|infra|infrastructure|helm|kubernetes|k8s|terraform|ansible|docker-compose)([-_/ ]|$)/.test(
      value
    )
  ) {
    return "deployment";
  }
  if (/(mobile|android|ios|react-native|flutter)/.test(value)) return "mobile application";
  if (/(^|[-_/ ])(sdk|client-library|api-client|bindings)([-_/ ]|$)/.test(value)) return "sdk";
  if (/(^|[-_/ ])(frontend|front-end|ui|design-system|website)([-_/ ]|$)/.test(value)) {
    return "frontend";
  }
  if (
    /(^|[-_/ ])(backend|back-end|cms|api|server|service|drupal|wordpress)([-_/ ]|$)/.test(value)
  ) {
    return "backend";
  }
  if (/(^|[-_/ ])(tools?|tooling|scripts?|cli|lint|devtools)([-_/ ]|$)/.test(value)) {
    return "auxiliary tooling";
  }
  if (/(^|[-_/ ])([a-z0-9]+)?core([-_/ ]|$)/.test(value)) return "core application";
  return "unknown";
}

/**
 * Infer a repository's role from its name and URL. This is a deterministic hint, not a verified
 * fact; callers should keep the URL and allow a curated role to override it later.
 */
export function inferRepositoryRole(repository: {
  repo?: string;
  canonicalUrl?: string;
  originalUrl?: string;
  name?: string;
}): RepositoryRole {
  return roleFromText(
    [repository.name, repository.repo, repository.canonicalUrl, repository.originalUrl]
      .filter(Boolean)
      .join(" ")
  );
}

/** Deduplicate a project's submitted repository URLs by canonical GitHub identity. */
export function discoverProjectRepositories(urls: string[]): ProjectRepository[] {
  const seen = new Set<string>();
  const repositories: ProjectRepository[] = [];
  for (const url of urls) {
    const parsed = parseGitHubRepository(url);
    if (!parsed || seen.has(parsed.id)) continue;
    seen.add(parsed.id);
    repositories.push({ ...parsed, role: inferRepositoryRole(parsed) });
  }
  return repositories;
}

const PRIMARY_ROLE_ORDER: RepositoryRole[] = [
  "core application",
  "mobile application",
  "frontend",
  "backend",
  "sdk",
  "deployment",
  "auxiliary tooling",
  "documentation",
  "unknown"
];

export function repositoryRolePriority(role: RepositoryRole): number {
  const index = PRIMARY_ROLE_ORDER.indexOf(role);
  return index === -1 ? PRIMARY_ROLE_ORDER.length : index;
}

/**
 * Choose the repository used for project-level headline evidence. All repositories are still
 * collected and reported; this only selects the one whose project-level metrics are shown.
 */
export function primaryRepository(
  repositories: ProjectRepository[]
): ProjectRepository | undefined {
  return [...repositories].sort(
    (left, right) =>
      repositoryRolePriority(left.role) - repositoryRolePriority(right.role) ||
      left.canonicalUrl.localeCompare(right.canonicalUrl)
  )[0];
}

/**
 * Union contributor logins across repository records. GitHub logins are case-insensitive, so the
 * result is lower-cased. The result is marked incomplete when any repository's contributor
 * pagination was incomplete or unknown; callers must not present it as a unique project total.
 */
export function dedupeContributorLogins(repositories: Repository[]): {
  logins: string[];
  complete: boolean;
} {
  const logins = new Set<string>();
  for (const repository of repositories) {
    for (const login of repository.contributor_logins ?? []) {
      if (login.trim()) logins.add(login.trim().toLowerCase());
    }
  }
  return {
    logins: Array.from(logins).sort(),
    complete:
      repositories.length > 0 &&
      repositories.every((repository) => repository.contributors_complete === true)
  };
}
