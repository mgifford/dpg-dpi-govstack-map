/**
 * Apply curated organization merges to the current atlas.
 *
 * Usage: npm run organizations:merge [--dry-run]
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema } from "../src/lib/schema.js";
import { mergeOrganizationRecords } from "../src/lib/organization.js";
import { ORGANIZATION_MERGES } from "./lib/organization-merges.js";
import { writeJsonFile } from "./lib/io.js";
import { generateDatasets } from "./generate-datasets.js";
import { generateSearchIndex } from "./generate-search-index.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const dryRun = process.argv.includes("--dry-run");

async function main(): Promise<void> {
  const dataset = atlasDatasetSchema.parse(JSON.parse(await readFile(ATLAS_PATH, "utf8")));
  const removed = new Set<string>();
  const replacements = new Map<string, string>();
  const report: { canonical: string; duplicate: string; reason: string }[] = [];

  for (const merge of ORGANIZATION_MERGES) {
    const canonical = dataset.organizations.find(
      (organization) => organization.id === merge.canonical
    );
    if (!canonical) {
      console.warn(`[organizations:merge] Missing canonical ${merge.canonical}; skipped.`);
      continue;
    }
    for (const duplicateId of merge.duplicates) {
      const duplicate = dataset.organizations.find(
        (organization) => organization.id === duplicateId
      );
      if (!duplicate || duplicate.id === canonical.id) continue;
      const index = dataset.organizations.indexOf(canonical);
      dataset.organizations[index] = mergeOrganizationRecords(canonical, duplicate);
      dataset.organizations = dataset.organizations.filter(
        (organization) => organization.id !== duplicate.id
      );
      removed.add(duplicate.id);
      replacements.set(duplicate.id, canonical.id);
      report.push({ canonical: canonical.id, duplicate: duplicate.id, reason: merge.reason });
    }
  }

  const replace = (value: string) => replacements.get(value) ?? value;
  for (const project of dataset.projects) {
    project.steward_organizations = Array.from(new Set(project.steward_organizations.map(replace)));
  }
  for (const organization of dataset.organizations) {
    organization.partnerships = Array.from(new Set(organization.partnerships.map(replace)));
    organization.funders = Array.from(new Set(organization.funders.map(replace)));
  }
  for (const relationship of dataset.relationships) {
    relationship.source = replace(relationship.source);
    relationship.target = replace(relationship.target);
  }
  for (const person of dataset.people) {
    person.organization = replace(person.organization);
  }
  for (const deployment of dataset.deployments) {
    deployment.implementation_partner = replace(deployment.implementation_partner);
  }

  console.log(
    `[organizations:merge] ${report.length} duplicate records folded into ${ORGANIZATION_MERGES.length} canonical organizations; ${removed.size} IDs removed.`
  );
  for (const entry of report) {
    console.log(`- ${entry.duplicate} → ${entry.canonical}: ${entry.reason}`);
  }
  if (dryRun) {
    console.log("[organizations:merge] Dry run; no files written.");
    return;
  }
  await writeJsonFile(ATLAS_PATH, dataset, { compact: true });
  await generateDatasets(dataset);
  await generateSearchIndex(dataset);
  console.log("[organizations:merge] Wrote atlas and public datasets.");
}

main().catch((error) => {
  console.error("[organizations:merge]", error);
  process.exit(1);
});
