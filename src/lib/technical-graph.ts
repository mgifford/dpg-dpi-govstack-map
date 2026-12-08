/**
 * Typed technical graph: project → technology and project → language edges with evidence.
 *
 * This layer is separate from the recorded-relationship graph. It is derived from repository
 * technical profiles, not from human-curated relationships, and must never be presented as a
 * partnership, integration or deployment claim.
 */
import type { AtlasDataset } from "./schema.js";
import type { RepositoryTechnicalProfile, TechnologyRole } from "./technology.js";
import { canonicalTechnologyId, technologyDisplayName } from "./technology.js";
import { normaliseRepositoryUrl, parseGitHubRepository } from "./repository.js";

export type TechnicalEdgeType =
  | "project-uses-technology"
  | "project-uses-development-technology"
  | "project-has-language";

export interface TechnicalEvidence {
  repositoryUrl: string;
  sourcePath: string | null;
  sourceUrl: string;
  observedAt: string | null;
  confidence: string;
  role: TechnologyRole;
  declaredVersion: string | null;
}

export interface TechnicalNode {
  id: string;
  type: "project" | "technology" | "language";
  label: string;
  category?: string;
}

export interface TechnicalEdge {
  id: string;
  source: string;
  target: string;
  type: TechnicalEdgeType;
  role: TechnologyRole;
  evidence: TechnicalEvidence[];
}

export interface TechnicalGraph {
  schemaVersion: string;
  generatedAt: string;
  method: {
    description: string;
    roles: string;
    limitations: string;
  };
  nodes: TechnicalNode[];
  edges: TechnicalEdge[];
  stats: {
    projects: number;
    technologies: number;
    languages: number;
    edges: number;
    evidenceItems: number;
    unprofiledProjects: number;
  };
}

function languageId(language: string): string {
  return `language:${canonicalTechnologyId(language)}`;
}

export function buildTechnicalGraph(
  dataset: AtlasDataset,
  profiles: RepositoryTechnicalProfile[]
): TechnicalGraph {
  const projectByRepository = new Map<string, { id: string; name: string }>();
  for (const project of dataset.projects) {
    for (const url of project.repository_urls) {
      projectByRepository.set(normaliseRepositoryUrl(url), project);
      const parsed = parseGitHubRepository(url);
      if (parsed) projectByRepository.set(`github:${parsed.owner}/${parsed.repo}`, project);
    }
  }
  const profileByRepository = new Map(
    profiles.map((profile) => [normaliseRepositoryUrl(profile.repositoryId), profile])
  );
  const profileByCanonical = new Map<string, RepositoryTechnicalProfile>();
  for (const profile of profiles) {
    const parsed = parseGitHubRepository(profile.repositoryId);
    if (parsed) profileByCanonical.set(`github:${parsed.owner}/${parsed.repo}`, profile);
  }
  const nodes = new Map<string, TechnicalNode>();
  const edges = new Map<string, TechnicalEdge>();
  const projectsWithProfiles = new Set<string>();
  let evidenceItems = 0;

  function addNode(node: TechnicalNode): void {
    if (!nodes.has(node.id)) nodes.set(node.id, node);
  }

  function addEdge(input: {
    projectId: string;
    target: string;
    type: TechnicalEdgeType;
    role: TechnologyRole;
    evidence: TechnicalEvidence;
  }): void {
    const id = `${input.projectId}|${input.type}|${input.target}|${input.role}`;
    let edge = edges.get(id);
    if (!edge) {
      edge = {
        id,
        source: input.projectId,
        target: input.target,
        type: input.type,
        role: input.role,
        evidence: []
      };
      edges.set(id, edge);
    }
    edge.evidence.push(input.evidence);
    evidenceItems += 1;
  }

  for (const project of dataset.projects) {
    const projectProfiles: RepositoryTechnicalProfile[] = [];
    for (const url of project.repository_urls) {
      const profile =
        profileByRepository.get(normaliseRepositoryUrl(url)) ??
        (() => {
          const parsed = parseGitHubRepository(url);
          return parsed
            ? (profileByRepository.get(`github:${parsed.owner}/${parsed.repo}`) ??
                profiles.find(
                  (candidate) =>
                    normaliseRepositoryUrl(candidate.repositoryId) ===
                    `github:${parsed.owner}/${parsed.repo}`.toLowerCase()
                ))
            : undefined;
        })();
      if (profile && !projectProfiles.includes(profile)) projectProfiles.push(profile);
    }
    if (projectProfiles.length === 0) continue;
    projectsWithProfiles.add(project.id);
    addNode({ id: project.id, type: "project", label: project.name });

    for (const profile of projectProfiles) {
      for (const [language, bytes] of Object.entries(profile.languages ?? {})) {
        if (bytes <= 0) continue;
        const id = languageId(language);
        addNode({ id, type: "language", label: language, category: "language" });
        addEdge({
          projectId: project.id,
          target: id,
          type: "project-has-language",
          role: "runtime",
          evidence: {
            repositoryUrl: profile.repositoryId,
            sourcePath: null,
            sourceUrl: profile.repositoryId,
            observedAt: profile.observedAt,
            confidence: "confirmed",
            role: "runtime",
            declaredVersion: null
          }
        });
      }
      for (const evidence of profile.technologies) {
        const techId = canonicalTechnologyId(evidence.technologyId);
        if (!techId) continue;
        const id = `technology:${techId}`;
        addNode({
          id,
          type: "technology",
          label: technologyDisplayName(techId),
          category: evidence.category
        });
        const runtime = evidence.role === "runtime";
        addEdge({
          projectId: project.id,
          target: id,
          type: runtime ? "project-uses-technology" : "project-uses-development-technology",
          role: evidence.role,
          evidence: {
            repositoryUrl: profile.repositoryId,
            sourcePath: evidence.sourcePath,
            sourceUrl: evidence.sourceUrl,
            observedAt: evidence.observedAt,
            confidence: evidence.confidence,
            role: evidence.role,
            declaredVersion: evidence.declaredVersion
          }
        });
      }
    }
  }

  const edgeList = Array.from(edges.values())
    .map((edge) => ({
      ...edge,
      evidence: edge.evidence.sort(
        (a, b) =>
          a.sourceUrl.localeCompare(b.sourceUrl) ||
          (a.sourcePath ?? "").localeCompare(b.sourcePath ?? "")
      )
    }))
    .sort(
      (a, b) =>
        a.source.localeCompare(b.source) ||
        a.target.localeCompare(b.target) ||
        a.type.localeCompare(b.type) ||
        a.role.localeCompare(b.role)
    );
  const nodeList = Array.from(nodes.values()).sort(
    (a, b) =>
      a.type.localeCompare(b.type) || a.label.localeCompare(b.label) || a.id.localeCompare(b.id)
  );
  const unprofiledProjects = dataset.projects.filter(
    (project) =>
      project.repository_urls.some((url) => parseGitHubRepository(url) != null) &&
      !projectsWithProfiles.has(project.id)
  ).length;

  return {
    schemaVersion: "1.0.0",
    generatedAt: dataset.generated_at,
    method: {
      description:
        "Derived from repository technical profiles: manifest declarations, bounded deployment/testing configuration and GitHub language bytes.",
      roles:
        "Runtime edges are separate from development, testing and deployment edges. A development dependency is never a runtime edge.",
      limitations:
        "A declaration is not a deployed version. The graph does not prove integration, partnership, conformance, deployment or service use. Unprofiled projects are not evidence of absence."
    },
    nodes: nodeList,
    edges: edgeList,
    stats: {
      projects: projectsWithProfiles.size,
      technologies: nodeList.filter((node) => node.type === "technology").length,
      languages: nodeList.filter((node) => node.type === "language").length,
      edges: edgeList.length,
      evidenceItems,
      unprofiledProjects
    }
  };
}
