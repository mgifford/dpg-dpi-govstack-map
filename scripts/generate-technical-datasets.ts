/**
 * Generate the public technology explorer data from repository technical profiles.
 * Writes `public/api/technologies.json` and `.csv`; an empty index is valid when no profiles exist.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema, type AtlasDataset } from "../src/lib/schema.js";
import type { RepositoryTechnicalProfile } from "../src/lib/technology.js";
import { buildTechnologyIndex } from "../src/lib/technology-index.js";
import { buildTechnicalGraph } from "../src/lib/technical-graph.js";
import { buildTechnicalSimilarity } from "../src/lib/technical-similarity.js";
import { writeJsonFile } from "./lib/io.js";
import { writeFile } from "node:fs/promises";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const PROFILES_PATH = path.resolve("data/processed/technical-profiles.json");
const JSON_PATH = path.resolve("public/api/technologies.json");
const CSV_PATH = path.resolve("public/api/technologies.csv");
const GRAPH_PATH = path.resolve("public/api/technical-graph.json");
const SIMILARITY_PATH = path.resolve("public/api/technology-similarity.json");

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function loadProfiles(): Promise<RepositoryTechnicalProfile[]> {
  try {
    const raw = await readFile(PROFILES_PATH, "utf8");
    const parsed = JSON.parse(raw) as { repositories?: RepositoryTechnicalProfile[] };
    return parsed.repositories ?? [];
  } catch {
    return [];
  }
}

async function main(): Promise<void> {
  const dataset: AtlasDataset = atlasDatasetSchema.parse(
    JSON.parse(await readFile(ATLAS_PATH, "utf8"))
  );
  const profiles = await loadProfiles();
  const index = buildTechnologyIndex(dataset, profiles);
  const graph = buildTechnicalGraph(dataset, profiles);
  const similarity = buildTechnicalSimilarity(dataset, profiles);
  const publicIndex = {
    schema_version: index.schemaVersion,
    generated_at: index.generatedAt,
    technologies: index.technologies.map((entry) => ({
      id: entry.id,
      name: entry.name,
      category: entry.category,
      roles: entry.roles,
      projects: entry.projects,
      repositories: entry.repositories.map((repository) => ({
        url: repository.url,
        role: repository.role,
        project_id: repository.projectId
      })),
      declared_versions: entry.declaredVersions,
      evidence_count: entry.evidenceCount,
      last_observed: entry.lastObserved,
      uses: entry.uses.map((use) => ({
        project_id: use.projectId,
        project_name: use.projectName,
        repository_url: use.repositoryUrl,
        repository_role: use.repositoryRole,
        technology_role: use.technologyRole,
        declared_version: use.declaredVersion,
        confidence: use.confidence,
        evidence_count: use.evidenceCount,
        source_paths: use.sourcePaths,
        last_observed: use.lastObserved
      }))
    })),
    stats: {
      technologies: index.stats.technologies,
      projects_with_profiles: index.stats.projectsWithProfiles,
      repositories_with_profiles: index.stats.repositoriesWithProfiles,
      evidence_items: index.stats.evidenceItems,
      categories: index.stats.categories
    }
  };

  await writeJsonFile(JSON_PATH, publicIndex);
  const rows = [
    [
      "technology_id",
      "name",
      "category",
      "roles",
      "project_count",
      "repository_count",
      "projects",
      "declared_versions",
      "evidence_count",
      "last_observed"
    ],
    ...index.technologies.map((entry) => [
      entry.id,
      entry.name,
      entry.category,
      entry.roles.join(";"),
      entry.projects.length,
      entry.repositories.length,
      entry.projects.map((project) => project.name).join(";"),
      entry.declaredVersions.join(";"),
      entry.evidenceCount,
      entry.lastObserved ?? ""
    ])
  ];
  await writeFile(CSV_PATH, `${rows.map((row) => row.map(csvCell).join(",")).join("\n")}\n`);

  await writeJsonFile(GRAPH_PATH, {
    schema_version: graph.schemaVersion,
    generated_at: graph.generatedAt,
    method: graph.method,
    nodes: graph.nodes,
    edges: graph.edges,
    stats: {
      projects: graph.stats.projects,
      technologies: graph.stats.technologies,
      languages: graph.stats.languages,
      edges: graph.stats.edges,
      evidence_items: graph.stats.evidenceItems,
      unprofiled_projects: graph.stats.unprofiledProjects
    }
  });
  await writeJsonFile(SIMILARITY_PATH, {
    schema_version: similarity.schemaVersion,
    generated_at: similarity.generatedAt,
    method: similarity.method,
    pairs: similarity.pairs.map((pair) => ({
      a: pair.a,
      b: pair.b,
      score: pair.score,
      confidence: pair.confidence,
      shared_technologies: pair.sharedTechnologies,
      shared_languages: pair.sharedLanguages,
      coverage: pair.coverage
    })),
    stats: {
      projects_compared: similarity.stats.projectsCompared,
      pairs: similarity.stats.pairs,
      high_confidence_pairs: similarity.stats.highConfidencePairs,
      projects_with_partial_coverage: similarity.stats.projectsWithPartialCoverage
    }
  });

  console.log(
    `[technical-datasets] ${index.stats.technologies} technologies / ${index.stats.projectsWithProfiles} projects with profiles; ${graph.stats.edges} technical edges / ${similarity.stats.pairs} similarity pairs → ${JSON_PATH}`
  );
}

main().catch((error) => {
  console.error("[technical-datasets]", error);
  process.exit(1);
});
