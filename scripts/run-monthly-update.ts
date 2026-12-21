/**
 * Monthly update orchestrator.
 * Runs: fetch DPG → fetch gov-scans → merge seed → OHS Foundation scan (OHS/AIC flags) →
 * enrich GitHub → generate datasets → search index
 *
 * Usage:
 *   npm run ingest
 *   GITHUB_TOKEN=xxx npm run ingest
 *   SKIP_GOV_SCANS=true npm run ingest   # skip government scan step
 *   SKIP_OHS_SCAN=true npm run ingest    # skip the OHS Foundation scan (no OHS/AIC flags)
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AtlasDataset } from "../src/lib/schema.js";
import { atlasDatasetSchema } from "../src/lib/schema.js";
import { fetchDpgDataset } from "./ingest-dpg.js";
import { fetchGovScanDataset } from "./ingest-gov-scans.js";
import { enrichProjectsBatch } from "./enrich-github.js";
import { finalizeCommunityHealthDataset } from "../src/lib/community-health.js";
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
import { loadManualDataset } from "./lib/manual.js";
import {
  logCountryLabelChanges,
  logOrganizationCountryChanges,
  withCanonicalCountries,
  withCanonicalOrganizationCountries
} from "./lib/normalize.js";
import { checkRepositoryCoverage } from "./lib/publication-guard.js";
import { mergeOrganizationLists } from "../src/lib/organization-merge.js";

const SEED_PATH = path.resolve("data/processed/atlas.json");
const OUT_PATH = path.resolve("data/processed/atlas.json");

async function loadSeed(): Promise<AtlasDataset> {
  try {
    const raw = await readFile(SEED_PATH, "utf8");
    return atlasDatasetSchema.parse(JSON.parse(raw));
  } catch {
    console.warn("[run-monthly-update] Could not load seed; starting fresh.");
    return {
      generated_at: new Date().toISOString(),
      version: "0.1.0",
      sources: [],
      projects: [],
      organizations: [],
      people: [],
      deployments: [],
      repositories: [],
      relationships: [],
      standards: []
    };
  }
}

function mergeProjects(
  seed: AtlasDataset["projects"],
  incoming: AtlasDataset["projects"]
): AtlasDataset["projects"] {
  const map = new Map(seed.map((p) => [p.id, p]));
  for (const p of incoming) {
    if (!map.has(p.id)) {
      // Only add truly new projects; don't overwrite curated seed data
      map.set(p.id, p);
    }
  }
  return Array.from(map.values());
}

async function main(): Promise<void> {
  console.log("=== Digital Public Infrastructure Ecosystem Atlas — Monthly Update ===");
  const startTime = Date.now();

  // 0. Keep the previous published snapshot for the publication guard and skipped enrichment.
  const previousDataset = await loadSeed();

  // 1. Load curated manual dataset, with processed data as a fallback
  console.log("[1/8] Loading manual phase-one dataset…");
  let seed: AtlasDataset;
  try {
    seed = await loadManualDataset();
  } catch (error) {
    console.warn(`[run-monthly-update] Could not load manual dataset: ${(error as Error).message}`);
    seed = await loadSeed();
  }

  // 2. Fetch DPG Registry
  console.log("[2/8] Fetching DPG Registry…");
  const dpgDataset = await fetchDpgDataset();
  console.log(`      → ${dpgDataset.projects.length} DPG projects fetched`);

  // 3. Fetch government website scan feeds (OSI-approved tools in production)
  console.log("[3/8] Fetching government scan feeds…");
  const govScanDataset =
    process.env.SKIP_GOV_SCANS === "true"
      ? { projects: [], organizations: [] }
      : await fetchGovScanDataset();
  console.log(`      → ${govScanDataset.projects.length} gov-scan projects fetched`);

  // 4. Merge all sources (seed wins to preserve curated data)
  console.log("[4/8] Merging datasets…");
  // One canonical name per country in every declared list, whatever the source: the DPG import
  // already does this, and this pass covers curated records and the seed fallback.
  const canonical = withCanonicalCountries(
    mergeProjects(seed.projects, mergeProjects(dpgDataset.projects, govScanDataset.projects))
  );
  logCountryLabelChanges("[run-monthly-update]", canonical.changes);
  const mergedProjects = canonical.projects;
  // Keep the previous snapshot's organizations as the base so curated merges and aliases survive
  // a monthly refresh even when an organization is not present in the manual seed.
  const organizationSeed = mergeOrganizationLists(
    previousDataset.organizations,
    seed.organizations
  );
  const mergedOrganizations = mergeOrganizationLists(
    organizationSeed,
    mergeOrganizationLists(dpgDataset.organizations, govScanDataset.organizations)
  );
  console.log(`      → ${mergedProjects.length} projects total`);

  // 5. Flag Open Health Stack (OHS) and AI Commons (AIC) software from the foundation's own
  //    list of tools; add tools no project covers yet (see docs/OHS_INTAKE.md)
  console.log("[5/8] Scanning the OHS Foundation's tools…");
  let flaggedProjects = mergedProjects;
  let organizations = mergedOrganizations;
  const ohsActive = process.env.SKIP_OHS_SCAN !== "true";
  if (ohsActive) {
    const ohsConfig = await loadOhsConfig();
    const ohsScan = await scanOhsFoundation({
      config: ohsConfig,
      atlasRepoUrls: mergedProjects.flatMap((project) => project.repository_urls)
    });
    const ohs = applyOhsScan(mergedProjects, ohsScan, ohsConfig);
    flaggedProjects = ohs.projects;
    organizations = pruneAssociations(
      withOhsOrganization(mergedOrganizations, ohs.organization),
      flaggedProjects
    );
    const ohsReport = { ...ohsScan, atlas: ohs.report };
    await writeJsonFile(SCAN_PATH, ohsReport);
    console.log(`      → ${summarizeScan(ohsReport)}`);
  }

  // Each organization's country as one canonical name, matching deployment_countries. A merge keeps
  // the earlier record's country, so this pass also rewrites values from curated records and the
  // previous snapshot, not only new imports.
  const canonicalOrganizations = withCanonicalOrganizationCountries(organizations);
  logOrganizationCountryChanges("[run-monthly-update]", canonicalOrganizations.changes);
  organizations = canonicalOrganizations.organizations;

  // 6. Enrich with GitHub metadata
  console.log("[6/8] Enriching with GitHub metadata…");
  const githubEnrichment =
    process.env.SKIP_GITHUB_ENRICHMENT === "true"
      ? { projects: flaggedProjects, repositories: previousDataset.repositories }
      : await enrichProjectsBatch(flaggedProjects);

  // 7. Build final dataset
  const activeSources = ["manual-seed", "dpg-registry"];
  if (process.env.SKIP_GOV_SCANS !== "true") {
    activeSources.push("gov-scans");
  }
  if (ohsActive) {
    activeSources.push("ohs-foundation");
  }
  if (process.env.SKIP_GITHUB_ENRICHMENT !== "true") {
    activeSources.push("github-api");
  }

  // Refresh derived maturity scores and attach the provenance/quality assessment to every
  // project, including projects whose enrichment was skipped or that have no repository.
  const finalizedProjects = finalizeCommunityHealthDataset(
    githubEnrichment.projects,
    githubEnrichment.repositories
  );

  const dataset: AtlasDataset = {
    generated_at: new Date().toISOString(),
    version: seed.version,
    sources: activeSources,
    projects: finalizedProjects,
    organizations,
    people: seed.people,
    deployments: seed.deployments,
    repositories: githubEnrichment.repositories,
    relationships: seed.relationships,
    standards: seed.standards
  };

  // 8. Publication guard: never replace a large share of successful collection with missing data.
  const guard = checkRepositoryCoverage(previousDataset, dataset, {
    allowDrop: process.env.ALLOW_COLLECTION_COVERAGE_DROP === "true"
  });
  console.log(`[run-monthly-update] ${guard.message}`);
  if (!guard.ok) {
    console.error("[run-monthly-update] Publication stopped by the repository coverage guard.");
    process.exit(1);
  }

  // 9. Persist updated dataset
  console.log("[8/8] Persisting dataset…");
  await writeJsonFile(OUT_PATH, dataset, { compact: true });

  // 9. Generate static API outputs
  console.log("[8/8] Generating static API outputs and search index…");
  await generateDatasets(dataset);
  await generateSearchIndex(dataset);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n✓ Monthly update complete in ${elapsed}s`);
  console.log(`  Projects: ${dataset.projects.length}`);
  console.log(`  Organizations: ${dataset.organizations.length}`);
  console.log(`  Relationships: ${dataset.relationships.length}`);
}

main().catch((err) => {
  console.error("[run-monthly-update] Fatal error:", err);
  process.exit(1);
});
