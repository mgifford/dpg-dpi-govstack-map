/**
 * Generate Lunr.js search index from the Atlas dataset.
 * Outputs: public/api/search-index.json
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import lunr from "lunr";
import type { AtlasDataset } from "../src/lib/schema.js";
import type { RepositoryTechnicalProfile } from "../src/lib/technology.js";
import { buildTechnologyIndex } from "../src/lib/technology-index.js";
import { writeJsonFile } from "./lib/io.js";

const OUT_PATH = "public/api/search-index.json";

export async function generateSearchIndex(dataset: AtlasDataset): Promise<void> {
  let technologyNames = new Map<string, string[]>();
  try {
    const raw = await readFile(path.resolve("data/processed/technical-profiles.json"), "utf8");
    const profiles =
      (JSON.parse(raw) as { repositories?: RepositoryTechnicalProfile[] }).repositories ?? [];
    const technologyIndex = buildTechnologyIndex(dataset, profiles);
    technologyNames = new Map();
    for (const technology of technologyIndex.technologies) {
      for (const project of technology.projects) {
        const names = technologyNames.get(project.id) ?? [];
        names.push(technology.name);
        technologyNames.set(project.id, names);
      }
    }
  } catch {
    technologyNames = new Map();
  }

  // Build a flat document list for Lunr
  const documents = dataset.projects.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    tags: p.tags.join(" "),
    category: p.category,
    // Primary type plus flags (DPG, OHS, AIC), so a search for "OHS" finds flagged projects
    project_type: Array.from(new Set([p.project_type, ...p.project_types])).join(" "),
    countries: p.deployment_countries.join(" "),
    licenses: p.licenses.join(" "),
    sdgs: p.sdgs.join(" "),
    dpi_domains: p.dpi_domains.join(" "),
    standards: p.standards_alignment.join(" "),
    governance: p.governance_model,
    orgs: p.steward_organizations.join(" "),
    technologies: (technologyNames.get(p.id) ?? []).join(" ")
  }));

  const index = lunr(function () {
    this.ref("id");
    this.field("name", { boost: 10 });
    this.field("description", { boost: 5 });
    this.field("tags", { boost: 4 });
    this.field("category", { boost: 3 });
    this.field("project_type", { boost: 3 });
    this.field("countries", { boost: 2 });
    this.field("sdgs", { boost: 2 });
    this.field("dpi_domains", { boost: 2 });
    this.field("standards");
    this.field("governance");
    this.field("orgs");
    this.field("licenses");
    this.field("technologies", { boost: 3 });

    documents.forEach((doc) => this.add(doc));
  });

  // Also store a metadata map for display after search
  const meta: Record<
    string,
    { name: string; category: string; project_type: string; maturity_level: string }
  > = {};
  for (const p of dataset.projects) {
    meta[p.id] = {
      name: p.name,
      category: p.category,
      project_type: p.project_type,
      maturity_level: p.maturity_level
    };
  }

  await writeJsonFile(OUT_PATH, { index: index.toJSON(), meta });

  console.log(`[generate-search-index] Wrote search index for ${documents.length} projects`);
}
