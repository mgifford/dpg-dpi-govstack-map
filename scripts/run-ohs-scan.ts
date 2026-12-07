/**
 * Refresh the OHS and AIC flags without a full monthly update.
 *
 *   npm run ohs:scan                  scan, apply to data/processed/atlas.json, regenerate public/api
 *   npm run ohs:scan -- --dry-run     scan and print what would change; write nothing
 *
 * The monthly update (scripts/run-monthly-update.ts) runs the same scan as one of its steps.
 * Set GITHUB_TOKEN for higher GitHub API limits. See docs/OHS_INTAKE.md.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema, type AtlasDataset } from "../src/lib/schema.js";
import { generateDatasets } from "./generate-datasets.js";
import { generateSearchIndex } from "./generate-search-index.js";
import {
  SCAN_PATH,
  applyOhsScan,
  loadOhsConfig,
  pruneAssociations,
  scanOhsFoundation,
  summarizeScan,
  withOhsOrganization
} from "./ingest-ohs.js";
import { writeJsonFile } from "./lib/io.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  // Validate with the schema, but keep the file's own objects: re-serialising parsed objects
  // would reorder fields in every project and hide the real change in the diff.
  const raw = JSON.parse(await readFile(ATLAS_PATH, "utf8")) as AtlasDataset;
  atlasDatasetSchema.parse(raw);
  const dataset = raw;
  const config = await loadOhsConfig();
  const scan = await scanOhsFoundation({
    config,
    atlasRepoUrls: dataset.projects.flatMap((p) => p.repository_urls)
  });
  const result = applyOhsScan(dataset.projects, scan, config);
  const report = { ...scan, atlas: result.report };

  console.log(`[ohs-scan] ${summarizeScan(report)}`);
  for (const f of result.report.flagged)
    console.log(`  flagged ${f.id}: ${f.flags.join(", ")} (${f.repos.join(", ")})`);
  for (const a of result.report.added)
    console.log(`  added ${a.id}: ${a.flags.join(", ")} (${a.repos.join(", ")})`);
  for (const key of result.report.repos_not_in_atlas) console.log(`  not in the Atlas: ${key}`);

  if (dryRun) {
    console.log("[ohs-scan] Dry run: nothing written.");
    return;
  }

  const projects = result.projects;
  const next: AtlasDataset = {
    ...dataset,
    generated_at: new Date().toISOString(),
    sources: Array.from(new Set([...dataset.sources, "ohs-foundation"])),
    projects,
    organizations: pruneAssociations(
      withOhsOrganization(dataset.organizations, result.organization),
      projects
    )
  };

  await writeJsonFile(ATLAS_PATH, next);
  await writeJsonFile(SCAN_PATH, report);
  await generateDatasets(next);
  await generateSearchIndex(next);
  console.log(
    `[ohs-scan] Wrote ${path.relative(process.cwd(), ATLAS_PATH)}, ${path.relative(process.cwd(), SCAN_PATH)} and public/api.`
  );
  console.log("[ohs-scan] Projects added here get GitHub metrics at the next monthly update.");
}

main().catch((error) => {
  console.error("[ohs-scan] Fatal error:", error);
  process.exit(1);
});
