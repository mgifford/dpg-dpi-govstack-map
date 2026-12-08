/**
 * Rarity-weighted, coverage-aware similarity between projects with technical profiles.
 *
 * A technology shared by many projects contributes less than a rare one. Runtime evidence
 * contributes more than development evidence, and languages contribute less than technologies.
 * This is a discovery aid, not a recommendation, ranking or claim of interoperability.
 */
import type { AtlasDataset } from "./schema.js";
import type { RepositoryTechnicalProfile, TechnologyRole } from "./technology.js";
import { technologyDisplayName } from "./technology.js";
import type { ProjectTechnicalProfile } from "./technical-profile.js";
import { projectTechnicalProfile } from "./technical-profile.js";

export type SimilarityConfidence = "high" | "medium" | "low";

export interface SharedTechnology {
  id: string;
  name: string;
  roles: TechnologyRole[];
  weight: number;
}

export interface ProjectSimilarity {
  a: { id: string; name: string };
  b: { id: string; name: string };
  score: number;
  confidence: SimilarityConfidence;
  sharedTechnologies: SharedTechnology[];
  sharedLanguages: string[];
  coverage: {
    a: { profiled: number; total: number; complete: boolean };
    b: { profiled: number; total: number; complete: boolean };
  };
}

export interface TechnicalSimilarity {
  schemaVersion: string;
  generatedAt: string;
  method: {
    description: string;
    weighting: string;
    threshold: number;
    limitations: string;
  };
  pairs: ProjectSimilarity[];
  stats: {
    projectsCompared: number;
    pairs: number;
    highConfidencePairs: number;
    projectsWithPartialCoverage: number;
  };
}

const ROLE_WEIGHT: Record<TechnologyRole, number> = {
  runtime: 1,
  deployment: 0.7,
  external_service: 0.6,
  testing: 0.5,
  development: 0.35,
  unknown: 0.2
};
const LANGUAGE_WEIGHT = 0.4;
const MIN_SCORE = 0.15;
const MAX_PAIRS_PER_PROJECT = 5;

interface Feature {
  key: string;
  kind: "technology" | "language";
  id: string;
  label: string;
  roles: TechnologyRole[];
  baseWeight: number;
}

interface SimilarityProject {
  id: string;
  name: string;
  profile: ProjectTechnicalProfile;
  features: Map<string, Feature>;
  weights: Map<string, number>;
  norm: number;
}

function maxRoleWeight(roles: TechnologyRole[]): number {
  return Math.max(...roles.map((role) => ROLE_WEIGHT[role] ?? ROLE_WEIGHT.unknown));
}

function featureWeight(feature: Feature, idf: number): number {
  return feature.baseWeight * idf;
}

export function buildTechnicalSimilarity(
  dataset: AtlasDataset,
  profiles: RepositoryTechnicalProfile[]
): TechnicalSimilarity {
  const projects: SimilarityProject[] = [];
  for (const project of dataset.projects) {
    const profile = projectTechnicalProfile(project, dataset.repositories, profiles);
    if (!profile) continue;
    const features = new Map<string, Feature>();
    for (const technology of profile.technologies) {
      features.set(`tech:${technology.technologyId}`, {
        key: `tech:${technology.technologyId}`,
        kind: "technology",
        id: technology.technologyId,
        label: technologyDisplayName(technology.technologyId),
        roles: technology.roles,
        baseWeight: maxRoleWeight(technology.roles)
      });
    }
    for (const language of profile.languages) {
      features.set(`lang:${language.language.toLowerCase()}`, {
        key: `lang:${language.language.toLowerCase()}`,
        kind: "language",
        id: language.language,
        label: language.language,
        roles: ["runtime"],
        baseWeight: LANGUAGE_WEIGHT
      });
    }
    projects.push({
      id: project.id,
      name: project.name,
      profile,
      features,
      weights: new Map(),
      norm: 0
    });
  }

  const documentFrequency = new Map<string, number>();
  for (const project of projects) {
    for (const key of project.features.keys()) {
      documentFrequency.set(key, (documentFrequency.get(key) ?? 0) + 1);
    }
  }
  const total = projects.length;
  const idf = (key: string) => {
    const df = documentFrequency.get(key) ?? 0;
    return Math.log((total + 1) / (df + 1)) + 1;
  };
  for (const project of projects) {
    let sum = 0;
    for (const [key, feature] of project.features) {
      const weight = featureWeight(feature, idf(key));
      project.weights.set(key, weight);
      sum += weight * weight;
    }
    project.norm = Math.sqrt(sum);
  }

  const candidates: ProjectSimilarity[] = [];
  for (let i = 0; i < projects.length; i += 1) {
    for (let j = i + 1; j < projects.length; j += 1) {
      const a = projects[i];
      const b = projects[j];
      if (a.norm === 0 || b.norm === 0) continue;
      let dot = 0;
      const shared: { feature: Feature; weightA: number; weightB: number }[] = [];
      for (const [key, weightA] of a.weights) {
        const weightB = b.weights.get(key);
        if (!weightB) continue;
        dot += weightA * weightB;
        const feature = a.features.get(key);
        if (feature) shared.push({ feature, weightA, weightB });
      }
      const score = Math.round((dot / (a.norm * b.norm)) * 1000) / 1000;
      if (score < MIN_SCORE || shared.length === 0) continue;
      const complete = a.profile.complete && b.profile.complete;
      const confidence: SimilarityConfidence = complete
        ? "high"
        : a.profile.profiledRepositoryCount > 0 && b.profile.profiledRepositoryCount > 0
          ? "medium"
          : "low";
      candidates.push({
        a: { id: a.id, name: a.name },
        b: { id: b.id, name: b.name },
        score,
        confidence,
        sharedTechnologies: shared
          .filter((item) => item.feature.kind === "technology")
          .map((item) => ({
            id: item.feature.id,
            name: item.feature.label,
            roles: item.feature.roles,
            weight: Math.round(Math.min(item.weightA, item.weightB) * 1000) / 1000
          }))
          .sort((left, right) => right.weight - left.weight || left.name.localeCompare(right.name)),
        sharedLanguages: shared
          .filter((item) => item.feature.kind === "language")
          .map((item) => item.feature.id)
          .sort(),
        coverage: {
          a: {
            profiled: a.profile.profiledRepositoryCount,
            total: a.profile.repositoryCount,
            complete: a.profile.complete
          },
          b: {
            profiled: b.profile.profiledRepositoryCount,
            total: b.profile.repositoryCount,
            complete: b.profile.complete
          }
        }
      });
    }
  }

  // Keep the strongest five neighbours for each project, then deduplicate the pair list.
  const kept = new Map<string, ProjectSimilarity>();
  for (const pair of candidates.sort((left, right) => right.score - left.score)) {
    const aCount = Array.from(kept.values()).filter((item) => item.a.id === pair.a.id).length;
    const bCount = Array.from(kept.values()).filter((item) => item.b.id === pair.b.id).length;
    if (aCount >= MAX_PAIRS_PER_PROJECT || bCount >= MAX_PAIRS_PER_PROJECT) continue;
    kept.set(`${pair.a.id}|${pair.b.id}`, pair);
  }
  const pairs = Array.from(kept.values()).sort(
    (left, right) =>
      right.score - left.score ||
      left.a.name.localeCompare(right.a.name) ||
      left.b.name.localeCompare(right.b.name)
  );

  return {
    schemaVersion: "1.0.0",
    generatedAt: dataset.generated_at,
    method: {
      description:
        "Cosine similarity over technologies and languages in the profiled repositories of each project.",
      weighting:
        "Technologies are weighted by role (runtime 1.0, deployment 0.7, external 0.6, testing 0.5, development 0.35, unknown 0.2); languages use 0.4. Feature weights are multiplied by inverse document frequency, so rare shared technologies count more.",
      threshold: MIN_SCORE,
      limitations:
        "A high score is not a recommendation, interoperability claim or quality judgement. Missing repositories and unprofiled projects are not evidence of absence; partial coverage lowers confidence. Projects with no shared controlled technology or language are omitted."
    },
    pairs,
    stats: {
      projectsCompared: projects.length,
      pairs: pairs.length,
      highConfidencePairs: pairs.filter((pair) => pair.confidence === "high").length,
      projectsWithPartialCoverage: projects.filter((project) => !project.profile.complete).length
    }
  };
}
