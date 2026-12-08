/**
 * Phase 5 diagnostic baseline.
 *
 * Writes deterministic thematic-similarity candidates from explicit catalogue terms. It does not
 * publish a similarity label: the capped list is for review, and the uncapped pairs and shared
 * terms are kept for diagnostics.
 *
 * Usage:
 *   npm run audit:similarity
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema } from "../../src/lib/schema.js";
import { buildSimilarity } from "../../src/lib/graph/similarity.js";
import { writeJsonFile } from "../lib/io.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const OUT_PATH = path.resolve("data/processed/similarity-diagnostics.json");

async function run(): Promise<void> {
  const dataset = atlasDatasetSchema.parse(JSON.parse(await readFile(ATLAS_PATH, "utf8")));
  const report = buildSimilarity(dataset);
  await writeJsonFile(OUT_PATH, report, { compact: true });

  console.log(
    `[similarity] ${report.projects.with_terms}/${report.projects.total} projects have terms; ` +
      `${report.pairs.passing} candidate pairs from ${report.pairs.evaluated} evaluated`
  );
  console.log(
    `[similarity] labels: ${report.pairs.by_label.strong} strong, ` +
      `${report.pairs.by_label.moderate} moderate, ${report.pairs.by_label.weak} weak; ` +
      `${report.pairs.capped} capped across projects`
  );
  console.log(
    `[similarity] ${report.terms.unique} terms (${report.terms.specific} specific), ` +
      `${report.terms.excluded_generic.length} generic terms excluded`
  );
  for (const label of ["strong", "moderate", "weak"] as const) {
    console.log(`\n${label}:`);
    for (const pair of report.sample[label].slice(0, 5)) {
      console.log(
        `  ${pair.sourceName} ↔ ${pair.targetName} — Jaccard ${pair.jaccard}, ` +
          `coverage ${pair.coverage}, terms ${pair.smallerTermCount}, shared: ${pair.sharedTerms.slice(0, 5).join(", ")}`
      );
    }
  }
  console.log(`\n[similarity] Wrote ${OUT_PATH}`);
}

run().catch((error) => {
  console.error("[similarity]", error);
  process.exit(1);
});
